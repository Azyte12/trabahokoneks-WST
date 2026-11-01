// Run through backend/tests/Browser/run.cjs --mobile-only: all records are isolated SQLite fixtures.
const fs = require('node:fs');
const path = require('node:path');

module.exports = async function checkMobile({ command, evaluate, text, until, navigate, password, temp, pass, bookingsOnly = false, messagingOnly = false, onboardingOnly = false, paymentsOnly = false, settingsOnly = false, apiOrigin, mobileNetwork, documentFile, photoFile, legacyLabel }) {
  async function press(name) {
    let target;
    await until(async () => {
      target = await evaluate(`(()=>{const scope=document.querySelector('[role="dialog"]')||document;const button=Array.from(scope.querySelectorAll('button,[role="button"]')).find(b=>(b.getAttribute('aria-label')===${JSON.stringify(name)}||b.textContent.trim()===${JSON.stringify(name)})&&b.getBoundingClientRect().width>0&&!b.closest('[aria-hidden="true"]')&&b.getAttribute('aria-disabled')!=='true'&&!b.disabled);if(!button)return null;button.scrollIntoView({block:'center'});const r=button.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;const hit=document.elementFromPoint(x,y);return hit&&(hit===button||button.contains(hit))?{x,y}:null;})()`);
      return !!target;
    }, 'Missing mobile button: ' + name);
    await command('Input.dispatchMouseEvent', { type: 'mousePressed', ...target, button: 'left', clickCount: 1 });
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', ...target, button: 'left', clickCount: 1 });
  }
  async function fill(name, value) {
    await until(() => evaluate(`(()=>{const input=Array.from(document.querySelectorAll('input[aria-label='+${JSON.stringify(JSON.stringify(name))}+'],textarea[aria-label='+${JSON.stringify(JSON.stringify(name))}+']')).find(input=>input.getBoundingClientRect().width>0&&!input.closest('[aria-hidden="true"]'));if(!input)return false;const prototype=input.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));return true;})()`), 'Missing mobile input: ' + name);
  }
  async function signIn(role, loginPassword = password) {
    for (let attempt = 0; attempt < 2; attempt++) {
      await text('Welcome back'); await fill('Email', role + '@browser.example.test'); await fill('Password', loginPassword); await press('Sign in');
      await until(() => evaluate(`/Client workspace|Worker workspace|Administrator accounts use|Too Many Requests/i.test(document.body.innerText)`), 'Mobile sign-in did not finish');
      if (!await evaluate(`/Too Many Requests/i.test(document.body.innerText)`) || attempt === 1) return;
      let remaining = Math.min(60, Math.max(1, mobileNetwork.loginRetryAfter || 60)) * 1000;
      console.log('WAIT Mobile sign-in rate limit; respecting the server retry interval');
      while (remaining > 0) { const pause = Math.min(30000, remaining); await new Promise(resolve => setTimeout(resolve, pause)); remaining -= pause; }
    }
  }
  async function noOverflow() {
    if (await evaluate('document.documentElement.scrollWidth>window.innerWidth')) throw new Error('Mobile screen overflows horizontally');
  }
  await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  if (bookingsOnly) return require('./bookings.browser.cjs')({ command, evaluate, text, until, navigate, temp, pass, press, fill, signIn, noOverflow });
  if (messagingOnly) return require('./messaging.browser.cjs')({ command, evaluate, text, until, navigate, temp, pass, press, fill, signIn, noOverflow, password, apiOrigin, mobileNetwork });
  if (onboardingOnly) return require('./onboarding.browser.cjs')({ command, evaluate, text, until, navigate, temp, pass, press, fill, signIn, noOverflow, password, apiOrigin, mobileNetwork, documentFile, legacyLabel });
  if (paymentsOnly) return require('./payments.browser.cjs')({ command, evaluate, text, until, navigate, temp, pass, press, fill, signIn, noOverflow, password, apiOrigin, mobileNetwork, legacyLabel });
  if (settingsOnly) return require('./settings.browser.cjs')({ command, evaluate, text, until, navigate, temp, pass, press, fill, signIn, noOverflow, password, apiOrigin, mobileNetwork, photoFile, legacyLabel });
  await navigate('/'); await text('Welcome back');
  if (await evaluate(`document.querySelectorAll('a[href="/register"]').length`) !== 1) throw new Error('Registration link must appear once');
  await press('Sign in'); await text('Enter your email and password.'); await noOverflow();
  await signIn('client'); await text('Find local help'); await text('4 matching workers'); await text('Page 1 of 2');
  if (await evaluate(`document.querySelectorAll('[aria-label^="View profile for "]').length`) !== 2) throw new Error('Mobile list must show two workers per page');
  const firstName = await evaluate(`document.querySelector('[aria-label^="View profile for "]').getAttribute('aria-label').slice(17)`);
  await press('Save ' + firstName); await text('Saved workers (1)');
  await press('Saved workers (1)'); await text('1 matching workers'); await press('Show all workers'); await text('4 matching workers');
  await press('Next'); await text('Page 2 of 2');
  await fill('Search workers or skills', 'Mobile Tradesperson 1'); await text('1 matching workers'); await text('Page 1 of 1');
  await press('View profile for Mobile Tradesperson 1'); await text('Ranking score'); await text('Available'); await press('Close');
  await fill('Search workers or skills', ''); await text('4 matching workers');
  await until(() => evaluate(`Boolean(document.querySelector('iframe[title="Worker locations around Bongabong"]'))`), 'Mobile map did not mount');
  const frames = await command('Page.getFrameTree');
  const mapFrame = frames.frameTree.childFrames?.find(frame => frame.frame.url === 'about:srcdoc');
  let mapSession, executionContextId;
  if (mapFrame) {
    ({ executionContextId } = await command('Page.createIsolatedWorld', { frameId: mapFrame.frame.id, worldName: 'map-verification' }));
  } else {
    // Chrome may isolate the sandboxed map into its own renderer process.
    const { targetInfos } = await command('Target.getTargets');
    const target = targetInfos.find(target => target.type === 'iframe' && target.url === 'about:srcdoc');
    if (!target) throw new Error('Mobile map renderer did not initialize');
    ({ sessionId: mapSession } = await command('Target.attachToTarget', { targetId: target.targetId, flatten: true }));
    await command('Runtime.enable', {}, 20000, mapSession);
  }
  const mapValue = async expression => (await command('Runtime.evaluate', { expression, ...(executionContextId ? { contextId: executionContextId } : {}), returnByValue: true }, 20000, mapSession)).result.value;
  await until(() => mapValue(`document.querySelectorAll('.leaflet-interactive').length===4`), 'Map must keep all three located workers plus the reference point');
  await mapValue(`document.querySelectorAll('.leaflet-interactive')[1].dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
  await text('Ranking score'); await press('Close'); await noOverflow();
  const image = await command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(temp, 'mobile-client.png'), Buffer.from(image.data, 'base64'));
  pass('Phone-size Client sign-in, shared rankings, two-per-page discovery, map selection, favorites and profile modal');
  await navigate('/account'); await text('Account details'); await text('client@browser.example.test'); await noOverflow(); await press('Sign out'); await text('Welcome back');
  await signIn('worker'); await text('Your services'); await text('Pending requests');
  if (!(await evaluate(`document.querySelector('[aria-label="Accept new requests"]')?.disabled||document.querySelector('[aria-label="Accept new requests"]')?.getAttribute('aria-disabled')==='true'`))) throw new Error('Pending Worker must not become available');
  await noOverflow(); await navigate('/account'); await text('worker@browser.example.test'); await press('Sign out'); await text('Welcome back');
  pass('Worker overview, pending-verification availability guard, account details and logout');
  await evaluate(`document.querySelector('a[href="/register"]').click()`); await text('Join Hanaply'); await press('Offer my services');
  for (const [name, value] of [['Full name', 'New Mobile Worker'], ['Email', 'new-mobile@browser.example.test'], ['Mobile number', '09171234567'], ['Password', password], ['Confirm password', password]]) await fill(name, value);
  await noOverflow(); await press('Create account'); await text('Your services'); await text('Your profile is Pending.'); await navigate('/account'); await text('new-mobile@browser.example.test'); await text('Unavailable'); await press('Sign out'); await text('Welcome back');
  await signIn('admin'); await text('Administrator accounts use the Hanaply web portal.');
  pass('Worker registration creates a Pending unavailable profile; Admin accounts stay in the web portal');
  console.log('Mobile browser acceptance passed. Screenshot: ' + path.join(temp, 'mobile-client.png'));
};
