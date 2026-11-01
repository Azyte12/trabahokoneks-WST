const fs = require('node:fs');
const path = require('node:path');

module.exports = async function checkBookings({ command, evaluate, text, until, navigate, temp, pass, press, fill, signIn, noOverflow }) {
  const visible = expression => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(expression)})).filter(node=>node.getBoundingClientRect().width>0&&!node.closest('[aria-hidden="true"]')).length`);
  const logout = async () => { await navigate('/account'); await text('Account details'); await press('Sign out'); await text('Welcome back'); };
  await navigate('/'); await text('Welcome back'); await signIn('client'); await text('4 matching workers');
  await navigate('/requests'); await text('My requests'); await text('13 requests'); await text('Page 1 of 2');
  if (await visible('[aria-label^="View request #"]') !== 10) throw new Error('Request table must paginate to ten rows');
  await press('Next'); await text('Page 2 of 2');
  if (await visible('[aria-label^="View request #"]') !== 3) throw new Error('Second page must show remaining records');
  await press('Previous'); await text('Page 1 of 2'); await press('View request #12'); await text('Client cancellation fixture');
  await press('Cancel request'); await press('Confirm cancel request'); await text('Request updated'); await text('Cancelled'); await press('Close');
  await navigate('/'); await text('Find local help'); await press('View profile for Mobile Tradesperson 1'); await text('Ranking score'); await press('Book request'); await text('Book Mobile Tradesperson 1');
  await press('Send request'); await text('Enter a service address');
  await fill('Service address', 'Barangay Anilao, Bongabong, Oriental Mindoro');
  const future = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  await fill('Service date', future); await fill('Service time', '10:30'); await fill('Job description', 'Repair the kitchen electrical outlet'); await noOverflow();
  await evaluate(`(()=>{const button=document.querySelector('[aria-label="Send request"]');button.click();button.click();})()`);
  await text('was sent. The Worker will respond');
  const id = await evaluate(`Number(document.body.innerText.match(/Request #([0-9]+) was sent/)[1])`);
  await press('View my requests'); await text('14 requests'); await press('View request #' + id); await text('Repair the kitchen electrical outlet'); await text('10:30 AM PHT'); await press('Close'); await logout();
  pass('Client table pagination, cancellation, Philippine-time booking and duplicate-tap protection');

  await signIn('mobile-worker-1'); await text('Your services'); await navigate('/requests'); await text('Job requests'); await text('2 requests');
  await press('View request #13'); await text('Worker decline fixture'); await press('Decline request'); await press('Confirm decline request'); await text('Request updated'); await text('Declined'); await press('Close');
  await press('View request #' + id); await text('Repair the kitchen electrical outlet'); await press('Accept request'); await press('Confirm accept request'); await text('Request updated'); await text('Waiting for the Client to approve');
  if (await visible('[aria-label="Start work"]')) throw new Error('Work cannot start without quote approval');
  await press('Prepare quote'); await fill('Quote amount (PHP)', '700.555'); await fill('Scope of work', 'Outlet repair including materials'); await press('Send quote'); await text('two decimal places');
  await fill('Quote amount (PHP)', '700.50'); await press('Send quote'); await text('Quote sent for Client approval.'); await text('₱700.50'); await press('Close'); await press('Active jobs'); await text('1 request'); await noOverflow();
  await logout(); pass('Worker decline, accept, quote validation and active-job filtering');

  await signIn('client'); await text('4 matching workers'); await navigate('/requests'); await press('View request #' + id); await text('Outlet repair including materials'); await press('Review quote'); await text('Approve ₱700.50');
  await press('Confirm quote acceptance'); await text('Quote accepted.'); await text('Agreed amount'); await press('Close'); await logout();
  await signIn('mobile-worker-1'); await text('Your services'); await navigate('/requests'); await press('Active jobs'); await text('1 request'); await press('View request #' + id); await text('Approved');
  await press('Start work'); await press('Confirm start work'); await text('In Progress'); await press('Complete job'); await press('Confirm complete job'); await text('Completed'); await press('Close'); await text('No requests found.');
  await logout(); pass('Client approves the reviewed amount; Worker starts and completes the job');

  await signIn('client'); await text('4 matching workers'); await navigate('/requests'); await press('View request #' + id); await text('Completed'); await press('Leave a review'); await press('Rate 4 out of 5'); await fill('Review comment', 'The repair was completed successfully.'); await press('Submit review'); await text('Review saved'); await text('4/5');
  if (await visible('[aria-label="Leave a review"]')) throw new Error('A submitted review must not be offered again');
  await noOverflow(); const screenshot = await command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(temp, 'mobile-completed-request.png'), Buffer.from(screenshot.data, 'base64'));
  await press('Close'); pass('Completed request review, saved rating and phone-size modal layout');
  console.log('Mobile booking acceptance passed. Screenshot: ' + path.join(temp, 'mobile-completed-request.png'));
};
