const fs = require('node:fs');
const path = require('node:path');

module.exports = async function checkPayments({ command, evaluate, text, until, navigate, temp, pass, press, fill, signIn, noOverflow, password, mobileNetwork, legacyLabel }) {
  let webSignedIn = false;
  const logout = async () => { await press('Back to workspace'); await navigate('/account'); await text('Account details'); await press('Sign out'); await text('Welcome back'); };
  const openPayments = async worker => { await text(worker ? 'Your services' : 'Client workspace'); await navigate('/account'); await text('Account details'); await press(worker ? 'Earnings and payouts' : 'Online payments'); await text(worker ? 'Earnings & payouts' : 'Online payments'); };
  const webAdmin = async action => {
    await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    if (!webSignedIn) {
      await command('Page.navigate', { url: 'http://localhost:3000/login' }); await text('Log in to manage your bookings');
      await until(() => evaluate(`Boolean(localStorage.getItem('hanaply-appearance'))`), 'Web portal did not finish its initial appearance request');
      await legacyLabel('Email address', 'admin@browser.example.test'); await legacyLabel('Password', password); await press('→  Log in');
      await until(() => evaluate(`location.pathname==='/admin/dashboard'`), 'Web Admin login did not complete'); webSignedIn = true;
    }
    await command('Page.navigate', { url: 'http://localhost:3000/admin/payouts' }); await text('Worker payouts');
    if (action === 'review') {
      await text('Mobile Tradesperson 1'); await press('Review account'); await text('09123456789'); await legacyLabel('Review reason', 'Receiving details checked with the Worker'); await press('Save account review'); await text('Receiving account review saved.');
    } else {
      await press('Send test payout'); await legacyLabel('Current password', password); await legacyLabel('Reason', 'Sandbox request and receiving details reviewed'); await press('Confirm test payout'); await text('Sandbox payout status: Processing');
    }
    await command('Page.navigate', { url: 'http://localhost:8081/sign-in' }); await text('Welcome back'); await command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  };
  await navigate('/'); await text('Welcome back'); await signIn('mobile-worker-1'); await openPayments(true);
  await press('Earnings for request 1'); await press('Show payment QR'); await text('hanaply://payments?requestId=1&v=1'); await noOverflow();
  if (!(await evaluate(`Boolean(document.querySelector('svg'))`))) throw new Error('Worker payment QR was not rendered');
  await press('Close'); await logout();
  await signIn('client'); await openPayments(false); await text('11 records'); await text('Page 1 of 2');
  await press('Scan payment QR'); await fill('Payment code', 'hanaply://payments?requestId=1&v=1'); await press('Review payment code'); await text('Payment for request #1');
  if (mobileNetwork.mutations.some(item => item.path.endsWith('/checkout'))) throw new Error('Scanning must only look up the owned booking');
  await noOverflow(); await press('Close');
  await press('Scan payment QR'); await fill('Payment code', 'https://gcash.com/pay'); await press('Review payment code'); await text('This is not a Hanaply booking payment code.'); await press('Close');
  pass('Worker booking QR and Client scan review for an off-page booking without starting or confirming payment');
  if (await evaluate(`document.querySelectorAll('[aria-label^="Payment for request "]').length`) !== 10) throw new Error('Payment table must display ten records');
  await press('Next'); await text('Page 2 of 2'); await press('Previous'); await text('Page 1 of 2');
  for (const [id, expected] of [[10, 'historical payment'], [9, 'historical payment'], [8, 'Payment refunded.']]) {
    await press('Payment for request ' + id); await text(expected);
    if (await evaluate(`Boolean(document.querySelector('[aria-label="Prepare test checkout"]')||document.querySelector('[aria-label="Resume Xendit checkout"]'))`)) throw new Error('Historical or refunded payments must not start checkout');
    await press('Close');
  }
  await press('Payment for request 11'); await noOverflow();
  await until(() => evaluate(`document.querySelector('[aria-label="Prepare test checkout"]')?.getAttribute('aria-disabled')!=='true'`), 'Server booking details did not finish loading');
  await evaluate(`(()=>{const b=document.querySelector('[aria-label="Prepare test checkout"]');b.click();b.click();})()`); await text('Checkout is ready.');
  const link = await evaluate(`(()=>{const a=Array.from(document.querySelectorAll('a')).find(a=>a.textContent==='Open Xendit checkout');return a?{href:a.href,target:a.target,rel:a.rel}:null;})()`);
  if (!link || !link.href.startsWith('https://checkout-staging.xendit.co/sessions/') || link.target !== '_blank' || !link.rel.includes('noopener')) throw new Error('Checkout link is not safely isolated');
  if (mobileNetwork.mutations.filter(item => item.path === '/api/mobile/v1/client/requests/11/checkout').length !== 1) throw new Error('Duplicate taps created multiple checkout requests');
  await text('Processing'); await press('Check payment status'); await text('Only a confirmed provider payment');
  await press('Close');
  const original = (await command('Target.getTargetInfo')).targetInfo.targetId;
  const background = await command('Target.createTarget', { url: 'about:blank' }); await command('Target.activateTarget', { targetId: background.targetId });
  await until(() => evaluate(`document.visibilityState==='hidden'`), 'Payment page did not enter the background');
  fs.writeFileSync(path.join(temp, 'provider-paid'), '1'); await command('Target.activateTarget', { targetId: original });
  await text('Xendit confirmed the payment.'); await command('Target.closeTarget', { targetId: background.targetId }); await press('Payment for request 11'); await text('Payment completed.'); await new Promise(resolve => setTimeout(resolve, 500));
  const clientShot = await command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(temp, 'mobile-payment-confirmed.png'), Buffer.from(clientShot.data, 'base64')); await noOverflow(); await press('Close'); await logout();
  pass('Ten-row payment table, historical records, duplicate-tap protection, safe sandbox checkout link and server-verified Paid status');

  await signIn('mobile-worker-1'); await openPayments(true); await text('11 records'); await text('Page 1 of 2'); await press('Add receiving account'); await text('GCash receiving account');
  for (const [field, value] of [['GCash account name', 'Mobile Tradesperson 1'], ['GCash mobile number', '09123456789'], ['Street or barangay', 'Barangay Anilao'], ['City or municipality', 'Bongabong'], ['Current password', 'incorrect-password']]) await fill(field, value);
  await press('Save receiving account'); await text('Your current password is incorrect.'); await fill('Current password', password); await press('Save receiving account'); await text('GCash receiving account saved for Admin review.'); await press('Close'); await text('*******6789'); await press('Next'); await text('Page 2 of 2'); await press('Earnings for request 11');
  if (!(await evaluate(`document.querySelector('[aria-label="Request GCash payout"]').getAttribute('aria-disabled')==='true'`))) throw new Error('Unreviewed receiving account can request a payout');
  await press('Close'); await webAdmin('review'); await signIn('mobile-worker-1'); await openPayments(true); await text('Verified'); await press('Next'); await text('Page 2 of 2'); await press('Earnings for request 11'); await press('Request GCash payout'); await text('GCash holder');
  await evaluate(`(()=>{const b=document.querySelector('[aria-label="Confirm payout request"]');b.click();b.click();})()`); await text('Payout requested for Admin review'); await text('Requested'); await press('Close'); await press('Payout history'); await text('Payout #1'); await press('Payout 1 details'); await text('Not confirmed'); await noOverflow(); await press('Close');
  if (mobileNetwork.mutations.filter(item => /\/worker\/payments\/[0-9]+\/payout$/.test(item.path)).length !== 1) throw new Error('Duplicate taps created multiple payout requests');
  pass('Masked GCash account, password confirmation, Admin receiving-account review and duplicate-safe native payout request');

  await webAdmin('send'); await signIn('mobile-worker-1'); await openPayments(true); await press('Payout history'); await text('Processing'); await press('Payout 1 details');
  fs.writeFileSync(path.join(temp, 'payout-succeeded'), '1'); await press('Check payout with Xendit'); await text('Provider-verified payout status: Succeeded'); await text('SandboxTransferProof');
  await until(() => evaluate(`(()=>{const dialog=document.querySelector('[role="dialog"]');const close=dialog?.querySelector('[aria-label="Close"]');return dialog?.innerText.includes('Status\\nSucceeded')&&!dialog.innerText.includes('Not confirmed')&&close?.getAttribute('aria-disabled')!=='true';})()`), 'Confirmed payout did not update the receipt details');
  await new Promise(resolve => setTimeout(resolve, 500)); await noOverflow();
  const payoutShot = await command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(temp, 'mobile-payout-confirmed.png'), Buffer.from(payoutShot.data, 'base64')); await press('Close'); await logout();
  await signIn('mobile-worker-2'); await openPayments(true); await text('Not registered'); await text('0 records'); await press('Payout history'); await text('No records found.');
  pass('Web Admin sandbox sending, provider-verified Worker receipt and isolation from another Worker account');
  console.log('Mobile payment acceptance passed with simulated Xendit responses. Screenshots: ' + temp);
};
