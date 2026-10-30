import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import CommunicationPanel from './CommunicationPanel';
import api from '../api/axios';

jest.mock('../api/axios',()=>({get:jest.fn(),post:jest.fn(),patch:jest.fn()}));
const alice={request_id:1,client_name:'Azure',worker_name:'Alice',job_description:'Repair the outlet',status:'Accepted',unread_count:0};
const bob={...alice,request_id:2,worker_name:'Bob',job_description:'Repair the sink'};
const page=(rows,extra={})=>({data:rows,from:rows.length?1:null,to:rows.length,total:rows.length,last_page:1,next_page_url:null,...extra});
const message=body=>({id:1,sender_name:'Alice',body,created_at:'2026-10-30T02:00:00Z'});
const pending=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
const open=id=>fireEvent.click(screen.getByRole('button',{name:`Open messages for request ${id}`}));
const thread=id=>screen.getByRole('region',{name:`Messages for request ${id}`});
beforeEach(()=>{
  jest.resetAllMocks();
  api.patch.mockResolvedValue({data:{message:'Read.'}});
  api.post.mockResolvedValue({data:{message:'Message sent.'}});
  api.get.mockImplementation(url=>Promise.resolve({data:url==='/api/conversations'?page([alice,bob]):page([],{read_through_notification_id:0})}));
});

test('opening a thread acknowledges only its loaded notification snapshot and updates the inbox',async()=>{
  let read=false;
  api.patch.mockImplementation(()=>{read=true;return Promise.resolve({data:{}});});
  api.get.mockImplementation(url=>Promise.resolve({data:url==='/api/conversations'?page([{...alice,last_message:'Appointment confirmed',unread_count:read?0:2}]):page([message('<img src=x onerror=alert(1)>')],{read_through_notification_id:12})}));
  render(<CommunicationPanel role="client" section="Messages"/>);
  expect(await screen.findByText('2 unread')).toBeInTheDocument();
  expect(screen.getByRole('table')).toHaveTextContent('Appointment confirmed');
  open(1);
  expect(await within(thread(1)).findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
  await waitFor(()=>expect(api.patch).toHaveBeenCalledWith('/api/requests/1/messages/read',{through_notification_id:12}));
  await waitFor(()=>expect(screen.queryByText('2 unread')).not.toBeInTheDocument());
  expect(thread(1).querySelector('img')).toBeNull();
});

test('switching conversations isolates drafts and discards a late response from the previous booking',async()=>{
  const slow=pending();let firstCalls=0;
  api.get.mockImplementation(url=>{
    if(url==='/api/conversations')return Promise.resolve({data:page([alice,bob])});
    if(url==='/api/requests/1/messages'&&firstCalls++===0)return slow.promise;
    return Promise.resolve({data:page([message(url.includes('/2/')?'Bob conversation':'Alice conversation')])});
  });
  render(<CommunicationPanel role="client" section="Messages"/>);
  await screen.findByText('Alice');open(1);
  fireEvent.change(screen.getByLabelText('Message'),{target:{value:'Draft only for Alice'}});
  expect(screen.getByRole('button',{name:'Send message'})).toBeDisabled();
  open(2);
  expect(await within(thread(2)).findByText('Bob conversation')).toBeInTheDocument();
  expect(screen.getByLabelText('Message')).toHaveValue('');
  await act(async()=>slow.resolve({data:page([message('Old private response')],{read_through_notification_id:99})}));
  expect(screen.queryByText('Old private response')).not.toBeInTheDocument();
  expect(api.patch).not.toHaveBeenCalled();
  open(1);await within(thread(1)).findByText('Alice conversation');
  expect(screen.getByLabelText('Message')).toHaveValue('Draft only for Alice');
});

test('a send completing after a conversation switch cannot clear the new conversations draft',async()=>{
  const send=pending();api.post.mockReturnValue(send.promise);
  render(<CommunicationPanel role="worker" section="Messages"/>);
  await screen.findByText('Repair the outlet');open(1);
  await within(thread(1)).findByText('No messages yet. Start the conversation below.');
  fireEvent.change(screen.getByLabelText('Message'),{target:{value:'Reply to first booking'}});
  fireEvent.submit(screen.getByRole('button',{name:'Send message'}).closest('form'));
  fireEvent.submit(screen.getByRole('button',{name:'Sending…'}).closest('form'));
  expect(api.post).toHaveBeenCalledTimes(1);
  open(2);await within(thread(2)).findByText('No messages yet. Start the conversation below.');
  fireEvent.change(screen.getByLabelText('Message'),{target:{value:'Different reply for second booking'}});
  await act(async()=>send.resolve({data:{message:'Message sent.'}}));
  expect(screen.getByLabelText('Message')).toHaveValue('Different reply for second booking');
  expect(api.post).toHaveBeenCalledWith('/api/requests/1/messages',{body:'Reply to first booking'});
  open(1);await within(thread(1)).findByText('No messages yet. Start the conversation below.');
  expect(screen.getByLabelText('Message')).toHaveValue('');
});

test('late polling results cannot replace newer messages or acknowledge a stale snapshot',async()=>{
  const slow=pending();let calls=0;
  api.get.mockImplementation(url=>{
    if(url==='/api/conversations')return Promise.resolve({data:page([alice])});
    calls++;
    if(calls===2)return slow.promise;
    return Promise.resolve({data:page([message(calls===1?'Initial message':'Fresh message')],{read_through_notification_id:calls>2?102:0})});
  });
  render(<CommunicationPanel role="client" section="Messages"/>);
  await screen.findByText('Alice');open(1);await within(thread(1)).findByText('Initial message');
  fireEvent(window,new Event('focus'));fireEvent(window,new Event('focus'));
  await within(thread(1)).findByText('Fresh message');
  await act(async()=>slow.resolve({data:page([message('Outdated poll')],{read_through_notification_id:100})}));
  expect(screen.queryByText('Outdated poll')).not.toBeInTheDocument();
  expect(api.patch).toHaveBeenCalledWith('/api/requests/1/messages/read',{through_notification_id:102});
  expect(api.patch).not.toHaveBeenCalledWith('/api/requests/1/messages/read',{through_notification_id:100});
});

test('reopening a booking during a pending send prevents a duplicate and refreshes the completed send',async()=>{
  const send=pending();let posted=false;
  api.post.mockReturnValue(send.promise);
  api.get.mockImplementation(url=>Promise.resolve({data:url==='/api/conversations'?page([alice]):page(posted?[message('Confirm the appointment')]:[])}));
  render(<CommunicationPanel role="client" section="Messages"/>);
  await screen.findByText('Alice');open(1);await within(thread(1)).findByText('No messages yet. Start the conversation below.');
  fireEvent.change(screen.getByLabelText('Message'),{target:{value:'Confirm the appointment'}});
  fireEvent.click(screen.getByRole('button',{name:'Send message'}));
  fireEvent.click(screen.getByRole('button',{name:'Close conversation'}));
  open(1);await within(thread(1)).findByText('No messages yet. Start the conversation below.');
  expect(screen.getByLabelText('Message')).toBeDisabled();
  expect(screen.getByRole('button',{name:'Sending…'})).toBeDisabled();
  fireEvent.submit(screen.getByRole('button',{name:'Sending…'}).closest('form'));
  expect(api.post).toHaveBeenCalledTimes(1);
  posted=true;await act(async()=>send.resolve({data:{message:'Message sent.'}}));
  expect(await within(thread(1)).findByText('Confirm the appointment')).toBeInTheDocument();
  expect(screen.getByLabelText('Message')).toHaveValue('');
  expect(screen.getByLabelText('Message')).toBeEnabled();
});

test('finishing a send from a previous inbox page cannot cancel the newly requested page',async()=>{
  const send=pending(),secondPage=pending();let pageSignal;
  api.post.mockReturnValue(send.promise);
  api.get.mockImplementation((url,options)=>{
    if(url==='/api/conversations'){
      if(options.params.page===2){pageSignal=options.signal;return secondPage.promise;}
      return Promise.resolve({data:page([alice],{last_page:2,next_page_url:'?page=2'})});
    }
    return Promise.resolve({data:page([])});
  });
  render(<CommunicationPanel role="client" section="Messages"/>);
  await screen.findByText('Alice');open(1);await within(thread(1)).findByText('No messages yet. Start the conversation below.');
  fireEvent.change(screen.getByLabelText('Message'),{target:{value:'First page reply'}});
  fireEvent.click(screen.getByRole('button',{name:'Send message'}));
  fireEvent.click(within(screen.getByRole('navigation',{name:'Conversations pagination'})).getByRole('button',{name:'Next'}));
  await act(async()=>send.resolve({data:{message:'Message sent.'}}));
  expect(pageSignal.aborted).toBe(false);
  await act(async()=>secondPage.resolve({data:page([bob],{last_page:2})}));
  expect(await screen.findByText('Bob')).toBeInTheDocument();
  expect(screen.queryByText('Alice')).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Refresh'})).toBeEnabled();
});

test('older history pages hide the previous page while loading and do not mark messages read',async()=>{
  const older=pending();
  api.get.mockImplementation((url,options)=>{
    if(url==='/api/conversations')return Promise.resolve({data:page([alice])});
    return options.params.page===2?older.promise:Promise.resolve({data:page([message('Recent message')],{last_page:2,next_page_url:'?page=2',read_through_notification_id:0})});
  });
  render(<CommunicationPanel role="client" section="Messages"/>);
  await screen.findByText('Alice');open(1);await within(thread(1)).findByText('Recent message');
  fireEvent.click(screen.getByRole('button',{name:'Older messages'}));
  expect(screen.queryByText('Recent message')).not.toBeInTheDocument();
  await act(async()=>older.resolve({data:page([message('Earlier message')],{last_page:2,read_through_notification_id:88})}));
  expect(await within(thread(1)).findByText('Earlier message')).toBeInTheDocument();
  expect(within(thread(1)).getByText('Page 2 of 2')).toBeInTheDocument();
  expect(api.patch).not.toHaveBeenCalled();
});

test('a failed thread load is not acknowledged and cannot be sent to',async()=>{
  api.get.mockImplementation(url=>url==='/api/conversations'?Promise.resolve({data:page([alice])}):Promise.reject({response:{data:{message:'Conversation unavailable'}}}));
  render(<CommunicationPanel role="client" section="Messages"/>);
  await screen.findByText('Alice');open(1);
  expect(await within(thread(1)).findByRole('alert')).toHaveTextContent('Conversation unavailable');
  fireEvent.change(screen.getByLabelText('Message'),{target:{value:'Do not send yet'}});
  expect(screen.getByRole('button',{name:'Send message'})).toBeDisabled();
  expect(api.patch).not.toHaveBeenCalled();expect(api.post).not.toHaveBeenCalled();
});

test('a failed send preserves its draft and an explicit retry sends only once',async()=>{
  api.post.mockRejectedValueOnce({response:{data:{message:'Please try again'}}}).mockResolvedValueOnce({data:{message:'Message sent.'}});
  render(<CommunicationPanel role="client" section="Messages"/>);
  await screen.findByText('Alice');open(1);await within(thread(1)).findByText('No messages yet. Start the conversation below.');
  fireEvent.change(screen.getByLabelText('Message'),{target:{value:'   '}});
  expect(screen.getByRole('button',{name:'Send message'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Message'),{target:{value:'  Confirm appointment  '}});
  fireEvent.click(screen.getByRole('button',{name:'Send message'}));
  expect(await within(thread(1)).findByRole('alert')).toHaveTextContent('Please try again');
  expect(screen.getByLabelText('Message')).toHaveValue('  Confirm appointment  ');
  fireEvent.click(screen.getByRole('button',{name:'Send message'}));
  await within(thread(1)).findByText('Message sent.');
  expect(api.post).toHaveBeenCalledTimes(2);
  expect(api.post).toHaveBeenLastCalledWith('/api/requests/1/messages',{body:'Confirm appointment'});
  expect(screen.getByLabelText('Message')).toHaveValue('');
});

test('notification totals span all pages and a late refresh cannot overwrite a newly selected page',async()=>{
  const slow=pending();let firstCalls=0;
  const notification=(id,title)=>({notification_id:id,title,message:'Booking update',created_at:'2026-10-30T01:00:00Z',is_read:false});
  api.get.mockImplementation((url,options)=>{
    if(options.params.page===2)return Promise.resolve({data:page([notification(11,'Second page notification')],{unread_count:11,last_page:2})});
    if(firstCalls++===1)return slow.promise;
    return Promise.resolve({data:page([notification(1,'First page notification')],{unread_count:11,last_page:2,next_page_url:'?page=2'})});
  });
  render(<CommunicationPanel role="admin" section="Notifications"/>);
  await screen.findByText('First page notification');expect(screen.getByText('11 unread notifications')).toBeInTheDocument();
  fireEvent(window,new Event('focus'));
  fireEvent.click(within(screen.getByRole('navigation',{name:'Notifications pagination'})).getByRole('button',{name:'Next'}));
  await screen.findByText('Second page notification');
  await act(async()=>slow.resolve({data:page([notification(2,'Old page refresh')])}));
  expect(screen.queryByText('Old page refresh')).not.toBeInTheDocument();
  expect(screen.queryByText('First page notification')).not.toBeInTheDocument();
  expect(screen.getByText('11 unread notifications')).toBeInTheDocument();
});

test('an inbox load failure offers Refresh without showing a false empty state',async()=>{
  api.get.mockRejectedValueOnce(new Error('Connection unavailable')).mockResolvedValue({data:page([alice])});
  render(<CommunicationPanel role="client" section="Messages"/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection unavailable');
  expect(screen.queryByText('No bookings yet.')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Refresh'}));
  await screen.findByText('Alice');
  await waitFor(()=>expect(screen.queryByRole('alert')).not.toBeInTheDocument());
});
