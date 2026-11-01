const fs = require('node:fs');
const path = require('node:path');

module.exports = async function checkOnboarding({ command, evaluate, text, until, navigate, temp, pass, press, fill, signIn, noOverflow, password, apiOrigin, mobileNetwork, documentFile, legacyLabel }) {
  const name = 'Mobile Onboarding Applicant';
  const logout = async () => { if (await evaluate(`Boolean(document.querySelector('[aria-label="Back to workspace"]'))`)) await press('Back to workspace'); await navigate('/account'); await text('Account details'); await press('Sign out'); await text('Welcome back'); };
  const setup = async () => { await text('Your services'); await press('Manage services and documents'); await text('Service profile & documents'); await text('Submitted documents'); };
  const upload = async failResponse => {
    await press('Submit document'); await text('Submit a document');
    await command('Page.setInterceptFileChooserDialog', { enabled: true }); mobileNetwork.fileChooserNode = null;
    await press('Choose document'); await until(() => !!mobileNetwork.fileChooserNode, 'Document chooser did not open');
    await command('DOM.setFileInputFiles', { backendNodeId: mobileNetwork.fileChooserNode, files: [documentFile] }); await text('identity.pdf');
    mobileNetwork.dropNextSendResponse = failResponse; await press('Upload for review');
    if (failResponse) { await text('We could not confirm this upload.'); await press('Close'); await press('Submit document'); await text('Retry upload'); await press('Retry upload'); }
    await text('Document submitted for Admin review.'); await press('Close');
  };
  const adminReview = async (decision, reason) => {
    await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await command('Page.navigate', { url: 'http://localhost:3000/login' });
    await until(() => evaluate(`document.readyState==='complete'&&location.origin==='http://localhost:3000'`), 'Web login did not load');
    const result = await evaluate(`(async()=>{await fetch('http://localhost:8000/sanctum/csrf-cookie',{credentials:'include'});const cookie=document.cookie.split('; ').find(c=>c.startsWith('XSRF-TOKEN='));const response=await fetch('http://localhost:8000/login',{method:'POST',credentials:'include',headers:{Accept:'application/json','Content-Type':'application/json','X-XSRF-TOKEN':cookie?decodeURIComponent(cookie.slice(11)):''},body:JSON.stringify({email:'admin@browser.example.test',password:${JSON.stringify(password)}})});return response.status;})()`);
    if (result !== 200) throw new Error('Isolated web Admin sign-in failed: ' + result);
    await command('Page.navigate', { url: 'http://localhost:3000/admin/documents' }); await text('Worker verification'); await text(name);
    await press('Verify ' + name); await text('Worker information'); await text('Government ID');
    await press('View'); await until(() => evaluate(`Boolean(document.querySelector('iframe[title="Government ID preview"]'))`), 'Admin private file preview did not open'); await press('Close preview');
    await legacyLabel('Decision reason', reason); await press(decision === 'Verified' ? 'Approve documents & verify' : 'Reject application'); await text('Worker profile and documents reviewed successfully.');
    await command('Page.navigate', { url: 'http://localhost:8081/sign-in' }); await text('Welcome back');
    await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  };
  await navigate('/'); await text('Welcome back'); await signIn('worker'); await setup();
  await until(() => evaluate(`document.querySelectorAll('[aria-label^="Document "][aria-label$=" details"]').length===10`), 'Document table did not paginate to ten rows');
  await press('Next'); await text('Page 2 of 2'); await press('Document 1 details'); await text('Document details'); await press('Close'); await logout();
  await evaluate(`document.querySelector('a[href="/register"]').click()`); await text('Join Hanaply'); await press('Offer my services');
  for (const [field, value] of [['Full name', name], ['Email', 'onboarding-worker@browser.example.test'], ['Mobile number', '09171234567'], ['Password', password], ['Confirm password', password]]) await fill(field, value);
  await press('Create account'); await text('Your services'); await navigate('/account'); await text('Account details'); await text('₱0.00');
  await press('Manage services and documents'); await text('Service profile & documents'); await text('No documents submitted yet.'); await press('Edit services and location'); await text('Edit service profile');
  await fill('About your services', 'Electrical repairs around Bongabong'); await fill('Base rate (PHP)', '650'); await fill('Service radius (km)', '10'); await fill('Years of experience', '2'); await press('Electrical Repair');
  await press('Choose location on map'); await text('Choose service location');
  await until(() => evaluate(`Boolean(document.querySelector('iframe[title="Choose your service location"]'))`), 'Location map did not mount');
  let mapTarget, mapFrame;
  await until(async () => {
    const targets = await command('Target.getTargets'); mapTarget = targets.targetInfos.find(target => target.type === 'iframe' && target.url === 'about:srcdoc');
    if (mapTarget) return true;
    const tree = await command('Page.getFrameTree'); mapFrame = tree.frameTree.childFrames?.find(child => child.frame.url === 'about:srcdoc'); return !!mapFrame;
  }, 'Location renderer unavailable');
  let sessionId, contextId;
  if (mapTarget) { ({ sessionId } = await command('Target.attachToTarget', { targetId: mapTarget.targetId, flatten: true })); }
  else { ({ executionContextId: contextId } = await command('Page.createIsolatedWorld', { frameId: mapFrame.frame.id, worldName: 'location-test' })); }
  const mapValue = async expression => (await command('Runtime.evaluate', { expression, returnByValue: true, ...(contextId ? { contextId } : {}) }, 20000, sessionId)).result.value;
  await until(() => mapValue(`Boolean(document.querySelector('.leaflet-container'))`), 'Location map did not initialize');
  await evaluate(`document.querySelector('iframe[title="Choose your service location"]').scrollIntoView({block:'center'})`);
  const position = await evaluate(`(()=>{const r=document.querySelector('iframe[title="Choose your service location"]').getBoundingClientRect();return {x:r.left+r.width/2+18,y:r.top+r.height/2-12};})()`);
  await command('Emulation.setTouchEmulationEnabled', { enabled: true }); await command('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...position, radiusX: 1, radiusY: 1, force: 1 }] }); await command('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await until(() => evaluate(`document.querySelector('[aria-label="Selected service location"]').textContent.includes(',')`), 'Map tap did not record coordinates'); await command('Emulation.setTouchEmulationEnabled', { enabled: false }); await press('Close');
  await text('Choose where you offer your services.'); await press('Choose location on map');
  await command('Browser.grantPermissions', { permissions: ['geolocation'], origin: 'http://localhost:8081' }); await command('Emulation.setGeolocationOverride', { latitude: 12.756, longitude: 121.501, accuracy: 10 });
  await press('Use my location'); await text('12.756000, 121.501000'); await press('Use this location'); await press('Save service profile'); await text('Service profile saved.'); await noOverflow(); await press('Close');
  await press('Back to workspace'); await text('Account details'); await text('₱650.00'); await press('Manage services and documents'); await text('Service profile & documents');
  await upload(true); await until(() => evaluate(`document.querySelectorAll('[aria-label^="Document "][aria-label$=" details"]').length===1`), 'A retried upload created duplicate documents');
  pass('New Worker profile, map tap/cancel, device location, private upload retry and ten-row document table');

  await adminReview('Rejected', 'Please submit a clearer identity document.'); await signIn('onboarding-worker'); await setup(); await text('Rejected');
  await upload(false); await adminReview('Verified', 'Profile and identity documents checked.'); await signIn('onboarding-worker'); await setup(); await text('Verified'); await text('Approved');
  await until(() => evaluate(`(()=>{const input=document.querySelector('[aria-label="Accept new service requests"]');return input&&!input.disabled&&input.getAttribute('aria-disabled')!=='true';})()`), 'Verified Worker cannot enable availability');
  await evaluate(`document.querySelector('[aria-label="Accept new service requests"]').click()`);
  await until(() => evaluate(`Boolean(document.querySelector('[aria-label="Accept new service requests"]').checked)`), 'Worker availability did not change');
  const screenshot = await command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(temp, 'mobile-worker-onboarding.png'), Buffer.from(screenshot.data, 'base64')); await noOverflow(); await logout();
  await signIn('client'); await text('5 matching workers'); await fill('Search workers or skills', name); await text('1 matching workers'); await press('View profile for ' + name); await text('Available'); await press('Book request');
  await fill('Service address', 'Barangay Anilao, Bongabong'); await fill('Service date', new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)); await fill('Service time', '10:00'); await fill('Job description', 'Repair the kitchen outlet after onboarding'); await press('Send request'); await text('was sent. The Worker will respond');
  pass('Web Admin rejection, resubmission and private preview, combined verification, Worker availability and Client booking');
  console.log('Mobile onboarding acceptance passed. Screenshot: ' + path.join(temp, 'mobile-worker-onboarding.png'));
};
