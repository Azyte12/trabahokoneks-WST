import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import ClientRequestsPanel from './ClientRequestsPanel';
import ClientCheckoutPanel from './ClientCheckoutPanel';
import CommunicationPanel from './CommunicationPanel';
import PortalRecordsPanel from './PortalRecordsPanel';
import api from '../api/axios';

jest.mock('react-router-dom',()=>({useNavigate:()=>jest.fn()}));
jest.mock('../api/axios',()=>({get:jest.fn(),post:jest.fn(),patch:jest.fn()}));
const request={request_id:51,worker_name:'Alice',category_name:'Electrical Repair',service_address:'Bongabong',scheduled_date:'2026-12-01T01:00:00Z',job_description:'Repair kitchen outlet',status:'Pending',quote_status:'Proposed',quote_version:2,total_amount:500,quoted_amount:750,quote_notes:'Parts and labor'};
const page=rows=>({data:rows,from:rows.length?1:null,to:rows.length,total:rows.length,last_page:1,next_page_url:null});
beforeEach(()=>{jest.clearAllMocks();api.get.mockResolvedValue({data:page([request])});});

test('Client requests are table rows and quote approval is available from the details modal',async()=>{
  api.post.mockResolvedValue({data:{message:'Quote accepted.'}});
  render(<ClientRequestsPanel/>);
  const table=screen.getByRole('table',{name:'Client service requests'});
  expect(await within(table).findByText('Alice')).toBeInTheDocument();
  expect(within(table).getAllByRole('row')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button',{name:'View request 51'}));
  const modal=screen.getByRole('dialog',{name:'Request #51 · Alice'});
  expect(within(modal).getByText('Repair kitchen outlet')).toBeInTheDocument();
  fireEvent.click(within(modal).getByRole('button',{name:'Accept quote of ₱750.00'}));
  fireEvent.click(screen.getByRole('button',{name:'Accept this amount'}));
  await waitFor(()=>expect(api.post).toHaveBeenCalledWith('/api/client/requests/51/quote/accept',{quote_version:2}));
  expect(await screen.findByRole('status')).toHaveTextContent('Quote accepted.');
});

test('a completed request can still be reviewed from its table row',async()=>{
  api.get.mockResolvedValue({data:page([{...request,status:'Completed',quote_status:'Accepted'}])});api.post.mockResolvedValue({data:{message:'Review saved'}});
  render(<ClientRequestsPanel/>);fireEvent.click(await screen.findByRole('button',{name:'View request 51'}));
  fireEvent.change(screen.getByLabelText('Rating'),{target:{value:'4'}});fireEvent.change(screen.getByLabelText('Review comment'),{target:{value:'Helpful service'}});
  fireEvent.click(screen.getByRole('button',{name:'Submit review'}));
  await waitFor(()=>expect(api.post).toHaveBeenCalledWith('/api/client/requests/51/review',{rating_score:4,review_comment:'Helpful service'}));
});

test('payment table keeps checkout actions separate from confirmed and historical payments',async()=>{
  api.get.mockResolvedValue({data:page([{request_id:1,total_amount:500,payment_status:'Processing',job_description:'Repair'},{request_id:2,total_amount:700,payment_status:'Paid',job_description:'Painting'},{request_id:3,total_amount:300,payment_method:'cash',payment_status:'Pending',job_description:'Historical job'}])});
  api.post.mockImplementation(url=>url.endsWith('/payment-status')?Promise.resolve({data:{payment_status:'Processing'}}):Promise.reject({response:{data:{message:'Checkout unavailable'}}}));
  render(<ClientCheckoutPanel/>);const table=await screen.findByRole('table',{name:'Client payment records'});
  expect(within(table).getAllByRole('row')).toHaveLength(4);expect(within(table).getByText('Payment completed')).toBeInTheDocument();expect(within(table).getByText('Historical cash record')).toBeInTheDocument();
  fireEvent.click(within(table).getByRole('button',{name:'Resume Xendit Checkout'}));
  await waitFor(()=>expect(api.post).toHaveBeenCalledWith('/api/client/requests/1/checkout'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Checkout unavailable');expect(within(table).getByText('Processing')).toBeInTheDocument();
});

test('booking conversations use a table and still open the message thread',async()=>{
  api.get.mockImplementation(url=>Promise.resolve({data:url==='/api/conversations'?page([{...request,client_name:'Azure'}]):page([{id:1,sender_name:'Alice',body:'Appointment confirmed',created_at:'2026-10-25T01:00:00Z'}])}));
  render(<CommunicationPanel role="client" section="Messages"/>);
  const table=screen.getByRole('table',{name:'Booking conversations'});await within(table).findByText('Alice');
  fireEvent.click(within(table).getByRole('button',{name:'Open messages for request 51'}));
  expect(await screen.findByText('Appointment confirmed')).toBeInTheDocument();expect(screen.getByLabelText('Message')).toBeInTheDocument();
});

test('Client support reports are tabular while the report form remains usable',async()=>{
  api.get.mockResolvedValue({data:page([{report_id:7,request_id:51,report_category:'Service issue',description:'Please review appointment',report_status:'Under Review',resolution_notes:null}])});
  render(<PortalRecordsPanel section="Support"/>);const table=screen.getByRole('table',{name:'Your support reports'});
  expect(await within(table).findByText('Under Review')).toBeInTheDocument();expect(screen.getByLabelText('Request number')).toBeInTheDocument();
});
