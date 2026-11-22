import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import AdminManagementPanel from './AdminManagementPanel';
import WorkerCalendarPanel from './WorkerCalendarPanel';
import ClientBookingDialog from './ClientBookingDialog';
import AccountPaymentsPanel from './AccountPaymentsPanel';
import api from '../api/axios';

jest.mock('../api/axios', () => ({ get: jest.fn(), patch: jest.fn(), post: jest.fn(), put: jest.fn() }));
beforeEach(() => { jest.clearAllMocks(); api.get.mockResolvedValue({data:{data:[]}}); });

test.each([
  [[{status:422,message:'Choose a valid filter.',source:'status'}]],
  [{status:['Choose a valid filter.']}],
])('Admin displays readable validation errors from the API', async errors => {
  api.get.mockRejectedValue({response:{data:{errors}}});
  render(<AdminManagementPanel section="Rates & categories" />);
  expect(await screen.findByText('Choose a valid filter.')).toBeInTheDocument();
  expect(screen.queryByText('[object Object]')).not.toBeInTheDocument();
});

test('Admin changes account status with a required reason', async () => {
  api.get.mockResolvedValue({data:{data:[{user_id:8,full_name:'Test Worker',email:'worker@example.test',contact_number:'09123456789',role:'worker',account_status:'active'}]}});
  api.patch.mockResolvedValue({data:{message:'Account status saved.'}});
  render(<AdminManagementPanel section="Worker accounts" />);
  await screen.findByText('Test Worker');
  fireEvent.click(screen.getByRole('button',{name:'Manage Test Worker'}));
  fireEvent.change(screen.getByLabelText('Account status'),{target:{value:'suspended'}});
  fireEvent.change(screen.getByLabelText('Reason'),{target:{value:'Identity under review'}});
  fireEvent.click(screen.getByRole('button',{name:'Save account status'}));
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/api/admin/accounts/8/status',{account_status:'suspended',reason:'Identity under review'}));
  expect(await screen.findByText('Account status saved.')).toBeInTheDocument();
});

test('Admin adds a category with an audit reason', async () => {
  api.post.mockResolvedValue({data:{message:'Category saved.'}});
  render(<AdminManagementPanel section="Rates & categories" />);
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/skill-categories',expect.objectContaining({params:expect.objectContaining({page:1})})));
  fireEvent.click(screen.getByRole('button',{name:'Add service category'}));
  await waitFor(() => expect(screen.getByRole('button',{name:'Save category'})).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Category name'),{target:{value:'Gardening'}});
  fireEvent.change(screen.getByLabelText('Reason'),{target:{value:'New local service'}});
  fireEvent.click(screen.getByRole('button',{name:'Save category'}));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/admin/categories',expect.objectContaining({category_name:'Gardening',reason:'New local service',is_active:true})));
});

test('Rates & categories loads with the portal session when the versioned API rejects session-only requests',async()=>{
  api.get.mockImplementation(url=>url==='/api/skill-categories'
    ?Promise.resolve({data:{data:[{category_id:1,category_name:'Electrical Repair',is_active:true}],total:1,last_page:1}})
    :Promise.reject({response:{status:401,data:{message:'Unauthenticated.'}}}));
  render(<AdminManagementPanel section="Rates & categories" />);
  expect(await screen.findByText('Electrical Repair')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Edit Electrical Repair'})).toBeEnabled();
});

test('Admin browses category pages and can inspect an inactive category', async () => {
  const firstPage=Array.from({length:10},(_,index)=>({category_id:index+1,category_name:`Service ${index+1}`,description:'Local service',is_active:true}));
  api.get.mockResolvedValueOnce({data:{data:firstPage,from:1,to:10,total:11,last_page:2,next_page_url:'/api/skill-categories?page=2'}})
    .mockResolvedValueOnce({data:{data:[{category_id:11,category_name:'Retired service',description:'No longer offered',is_active:false}],from:11,to:11,total:11,last_page:2,next_page_url:null}});
  render(<AdminManagementPanel section="Rates & categories" />);
  await screen.findByText('Service 1');
  fireEvent.click(screen.getByRole('button',{name:'Next'}));
  await screen.findByText('Retired service');
  expect(api.get).toHaveBeenLastCalledWith('/api/skill-categories',expect.objectContaining({params:expect.objectContaining({page:2})}));
  expect(screen.getByRole('button',{name:'Next'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Edit Retired service'}));
  expect(screen.getByLabelText('Active')).not.toBeChecked();
});

test('Worker working hours are sent to the schedule API', async () => {
  api.get.mockResolvedValue({data:{jobs:[],availability:[]}}); api.put.mockResolvedValue({data:{message:'Working hours saved.'}});
  render(<WorkerCalendarPanel />);
  await waitFor(() => expect(screen.getByRole('button',{name:'Save working hours'})).toBeEnabled());
  fireEvent.click(screen.getByRole('button',{name:'Add working hours'}));
  fireEvent.change(screen.getByLabelText('Start time'),{target:{value:'09:00'}});
  fireEvent.click(screen.getByRole('button',{name:'Save working hours'}));
  await waitFor(() => expect(api.put).toHaveBeenCalledWith('/api/worker/schedule',{availability:[{day_of_week:1,start_time:'09:00',end_time:'17:00'}]}));
});

test('Client booking submits selected Worker and a timezone-aware schedule', async () => {
  api.get.mockResolvedValue({data:{location:null}}); api.post.mockResolvedValue({data:{request_id:51}});
  const booked=jest.fn();
  render(<ClientBookingDialog worker={{worker_id:7,full_name:'Ready Worker',base_rate:500,skills:[{category_id:2,category_name:'Electrical'}]}} onClose={jest.fn()} onBooked={booked} />);
  fireEvent.change(screen.getByLabelText('Service address'),{target:{value:'Bongabong'}});
  fireEvent.change(screen.getByLabelText('Schedule'),{target:{value:'2026-12-01T09:00'}});
  fireEvent.change(screen.getByLabelText('Job description'),{target:{value:'Repair kitchen outlet'}});
  fireEvent.click(screen.getByRole('button',{name:'Send request'}));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/client/requests',expect.objectContaining({worker_id:7,category_id:2,scheduled_date:new Date('2026-12-01T09:00').toISOString()})));
  expect(booked).toHaveBeenCalledWith(51);
});

test('Account profile saves only account fields instead of blank Worker rate fields', async () => {
  api.get.mockImplementation(url=>Promise.resolve({data:url==='/api/account/profile'?{user:{full_name:'Test Client',contact_number:'09123456789'},worker:null}:{location:null}}));
  api.patch.mockResolvedValue({data:{message:'Profile updated'}});
  render(<AccountPaymentsPanel role="client" section="Settings" />);
  await screen.findByText('Test Client');
  fireEvent.click(screen.getByRole('button',{name:'Edit profile'}));
  fireEvent.click(screen.getByRole('button',{name:'Save profile'}));
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/api/account/profile',{full_name:'Test Client',contact_number:'09123456789'}));
});

test('a cancelled initial settings load cannot clear an Admin’s edits and manual ranking settings are hidden', async () => {
  let resolveStale;
  const settings={login_security:{attempt_limit:5,lockout_minutes:15},payments:{configured:false,webhook_configured:false}};
  api.get.mockImplementationOnce(()=>new Promise(resolve=>{resolveStale=resolve;})).mockResolvedValue({data:settings});
  render(<StrictMode><AdminManagementPanel section="System settings" /></StrictMode>);
  await screen.findByText('Login security');
  expect(screen.queryByText('Worker ranking')).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Edit ranking'})).not.toBeInTheDocument();
  await waitFor(()=>expect(screen.getByRole('button',{name:'Edit login attempts'})).toBeEnabled());
  fireEvent.click(screen.getByRole('button',{name:'Edit login attempts'}));
  fireEvent.change(screen.getByLabelText('Reason'),{target:{value:'Keep this reason'}});
  resolveStale({data:settings});
  await waitFor(()=>expect(screen.getByLabelText('Reason')).toHaveValue('Keep this reason'));
});
