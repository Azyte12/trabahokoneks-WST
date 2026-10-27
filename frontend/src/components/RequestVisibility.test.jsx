import { act, fireEvent, render, screen } from '@testing-library/react';
import OperationsPanel from './OperationsPanel';
import PortalOverview from './PortalOverview';
import ProtectedRoute from './ProtectedRoute';
import api from '../api/axios';

jest.mock('react-router-dom', () => ({Navigate:({to})=><div>Redirect to {to}</div>}));
jest.mock('../api/axios', () => {const client=jest.fn();client.get=jest.fn();return client;});
const pending={request_id:51,client_name:'Azure',worker_name:'Alice',category_name:'Electrical Repair',job_description:'Repair the kitchen electrical outlet',service_address:'Bongabong',scheduled_date:'2026-12-01T01:00:00Z',total_amount:500,status:'Pending',quote_status:'Awaiting quote'};
beforeEach(()=>jest.clearAllMocks());
afterEach(()=>jest.useRealTimers());

test('an already-open Worker requests page receives a newly submitted booking',async()=>{
  jest.useFakeTimers();
  let received=false;
  api.get.mockImplementation(()=>Promise.resolve({data:{data:received?[pending]:[],next_page_url:null}}));
  render(<OperationsPanel role="worker" section="Job requests"/>);
  expect(await screen.findByText('No pending requests')).toBeInTheDocument();
  received=true;
  await act(async()=>{jest.advanceTimersByTime(10000);});
  expect(screen.getByText('#51 — Azure')).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Accept request'})).toBeEnabled();
});

test('the Worker dashboard shows incoming request details and links to the request list',async()=>{
  const navigate=jest.fn();
  api.get.mockImplementation(url=>Promise.resolve({data:url==='/api/portal/overview'?{name:'Alice',counts:{Pending:1},confirmed_payments:0,unread_notifications:1,worker:{verification_status:'Verified',is_available:true}}:{data:[pending],next_page_url:null}}));
  render(<PortalOverview role="worker" navigate={navigate}/>);
  expect(await screen.findByText('#51 — Azure')).toBeInTheDocument();
  expect(screen.getByRole('heading',{name:'Incoming requests'})).toBeInTheDocument();
  expect(screen.queryByLabelText('Scope of work')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'View all requests'}));
  expect(navigate).toHaveBeenCalledWith('/worker/job-requests');
});

test('focusing a tab after the account changes does not retain the old Worker portal',async()=>{
  api.get.mockResolvedValueOnce({data:{user:{user_id:18,full_name:'Alice',role:'worker'}}});
  render(<ProtectedRoute allowedRoles={['worker']}><div>Alice workspace</div></ProtectedRoute>);
  expect(await screen.findByText('Alice workspace')).toBeInTheDocument();
  api.get.mockResolvedValue({data:{user:{user_id:16,full_name:'Azure',role:'client'}}});
  fireEvent.focus(window);
  expect(await screen.findByText('Redirect to /client/dashboard')).toBeInTheDocument();
  expect(screen.queryByText('Alice workspace')).not.toBeInTheDocument();
});
