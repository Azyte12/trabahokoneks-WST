const fs = require('node:fs');
const path = require('node:path');

module.exports = async function checkMessaging({ command, evaluate, text, until, navigate, temp, pass, press, fill, signIn, noOverflow, password, apiOrigin, mobileNetwork }) {
  const visibleCount = selector => evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(selector)})).filter(node=>node.getBoundingClientRect().width>0&&!node.closest('[aria-hidden="true"]')).length`);
  const draft = () => evaluate(`Array.from(document.querySelectorAll('textarea[aria-label="Message"]')).find(node=>node.getBoundingClientRect().width>0&&!node.closest('[aria-hidden="true"]'))?.value`);
  const unread = count => until(() => evaluate(`Boolean(document.querySelector('[aria-label="Request 1: ${count} unread messages"]'))`), 'Unexpected conversation unread count: ' + count);
  const logout = async () => { await navigate('/account'); await text('Account details'); await press('Sign out'); await text('Welcome back'); };
  const openThread = async id => {
    await press('Open messages for request ' + id);
    await until(() => evaluate(`document.querySelector('[role="dialog"]')?.innerText.includes(${JSON.stringify('Request #') }+${id}+' messages')`), 'Conversation modal did not open: ' + id);
  };
  await navigate('/'); await text('Welcome back'); await signIn('client'); await text('4 matching workers');
  await navigate('/notifications'); await text('43 unread notifications');
  if (await visibleCount('[aria-label^="View notification "]') !== 10) throw new Error('Notifications must paginate to ten rows');
  await press('Next'); await text('Page 2 of 5'); await text('43 unread notifications'); await press('Previous');
  await evaluate(`(()=>{history.pushState(history.state,'','/notifications?notificationId=1');window.dispatchEvent(new PopStateEvent('popstate',{state:history.state}));})()`); await text('Received'); await text('New booking message');
  await noOverflow(); await press('Close'); await text('43 unread notifications');
  pass('Notification links open an owned alert beyond the current page without marking it read');
  await navigate('/messages'); await text('History message 31');
  if (await visibleCount('[aria-label^="Open messages for request "]') !== 10) throw new Error('Conversations must paginate to ten rows');
  await press('Next'); await text('Page 2 of 2'); await press('Previous'); await openThread(1); await text('History message 31'); await unread(0);
  await press('Older messages'); await text('History message 01');
  const newMessage = await evaluate(`(async()=>{
    const headers={Accept:'application/json','Content-Type':'application/json'};
    const login=await fetch(${JSON.stringify(apiOrigin + '/api/v1/auth/login')},{method:'POST',credentials:'omit',headers,body:JSON.stringify({email:'mobile-worker-1@browser.example.test',password:${JSON.stringify(password)}})});
    if(!login.ok)return {login:login.status};
    const token=(await login.json()).data.access_token;
    try{const sent=await fetch(${JSON.stringify(apiOrigin + '/api/mobile/v1/requests/1/messages')},{method:'POST',credentials:'omit',headers:{...headers,Authorization:'Bearer '+token},body:JSON.stringify({body:'Arrived while viewing older history'})});return {status:sent.status};}
    finally{await fetch(${JSON.stringify(apiOrigin + '/api/v1/auth/logout')},{method:'POST',credentials:'omit',headers:{...headers,Authorization:'Bearer '+token}});}
  })()`);
  if (newMessage.status !== 201) throw new Error('Isolated incoming message failed: ' + JSON.stringify(newMessage));
  await press('Refresh messages'); await text('History message 01'); await press('Close'); await press('Refresh inbox'); await unread(1);
  await openThread(1); await text('Arrived while viewing older history'); await unread(0); await fill('Message', 'Client draft for appointment one'); await press('Close');
  await openThread(2); await text('No messages yet. Start the conversation below.'); await fill('Message', 'Draft for appointment two'); await press('Close');
  await openThread(1); await text('Arrived while viewing older history');
  await until(async () => await draft() === 'Client draft for appointment one', 'Conversation draft was lost or crossed requests');
  await until(() => evaluate(`document.querySelector('[aria-label="Send message"]')?.getAttribute('aria-disabled')!=='true'`), 'Conversation did not finish loading before send');
  mobileNetwork.holdNextSend = true; mobileNetwork.dropNextSendResponse = true;
  await evaluate(`(()=>{const button=document.querySelector('[aria-label="Send message"]');button.click();button.click();})()`);
  await until(() => mobileNetwork.held.length === 1, 'Pending message was not intercepted'); await press('Close'); await openThread(1);
  await until(() => evaluate(`document.querySelector('[aria-label="Send message"]')?.getAttribute('aria-disabled')==='true'`), 'Reopening a thread allowed another send');
  await mobileNetwork.release(); await text('We could not confirm delivery.'); await press('Retry send'); await text('Message sent.');
  await until(async () => await draft() === '', 'Confirmed message did not clear its draft');
  await until(() => evaluate(`document.querySelector('[aria-label="Conversation history"]')?.innerText.includes('Client draft for appointment one')`), 'Confirmed message did not appear in history'); await noOverflow();
  const screenshot = await command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(temp, 'mobile-message-thread.png'), Buffer.from(screenshot.data, 'base64'));
  await press('Close'); await openThread(2);
  await until(async () => await draft() === 'Draft for appointment two', 'Sending another conversation erased this draft');
  await press('Close');
  if (await evaluate(`document.body.innerText.includes('Outside private text')`)) throw new Error('An unrelated conversation leaked');
  pass('Conversation/history pagination, snapshot acknowledgements, per-request drafts and safe retry after a lost response');

  await logout(); await signIn('mobile-worker-1'); await text('Your services'); await navigate('/messages'); await text('Client draft for appointment one'); await unread(1);
  await openThread(1); await text('Client draft for appointment one'); await unread(0);
  if (await draft() !== '') throw new Error('A Client draft leaked to the Worker account');
  await fill('Message', 'Worker acknowledgement'); await press('Send message'); await text('Message sent.'); await press('Close'); await logout();
  await signIn('client'); await text('4 matching workers'); await navigate('/notifications'); await text('13 unread notifications');
  await evaluate(`document.querySelector('[aria-label="Account notifications"] [aria-label^="View notification "]').click()`); await text('New booking message'); await press('Mark notification read'); await press('Open conversation'); await text('Request #1 messages'); await text('Worker acknowledgement'); await press('Close');
  await navigate('/notifications'); await text('12 unread notifications');
  await press('View notification 43'); await text('Booking status 12'); await press('Open request'); await text('Request #1'); await text('Historical mobile service 1'); await press('Close');
  await navigate('/notifications'); await press('Mark all as read'); await text('including those on other pages'); await press('Confirm mark all read'); await text('0 unread notifications'); await noOverflow();
  if (await evaluate(`document.body.innerText.includes('Outside private alert')`)) throw new Error('An unrelated notification leaked');
  pass('Worker reply, account isolation, individual/global unread counts and notification links to conversations and requests');
  console.log('Mobile messaging acceptance passed. Screenshot: ' + path.join(temp, 'mobile-message-thread.png'));
};
