import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import ProtectedRoute from './ProtectedRoute';
import PortalOverview from './PortalOverview';
import ClientRequestsPanel from './ClientRequestsPanel';
import api from '../api/axios';

jest.mock('react-router-dom',()=>({Navigate:({to})=><p>Redirect: {to}</p>,useNavigate:()=>jest.fn()}));
jest.mock('../api/axios',()=>({get:jest.fn()}));
jest.mock('./OperationsPanel',()=>()=> <p>Incoming requests</p>);
const pending=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return {promise,resolve,reject};};
beforeEach(()=>jest.resetAllMocks());

test.each(['client','worker','admin'])('%s receives an account skeleton until authentication finishes',async role=>{
  const request=pending();api.get.mockReturnValue(request.promise);
  render(<ProtectedRoute allowedRoles={[role]}><button>Account action</button></ProtectedRoute>);
  expect(screen.getByRole('status')).toHaveTextContent(new RegExp(`Loading ${role} workspace`,'i'));
  expect(screen.getByRole('status')).toHaveAttribute('aria-busy','true');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  await act(async()=>request.resolve({data:{user:{user_id:1,role}}}));
  expect(screen.getByRole('button',{name:'Account action'})).toBeEnabled();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

test('failed authentication removes the skeleton and redirects without exposing portal content',async()=>{
  const request=pending();api.get.mockReturnValue(request.promise);
  render(<ProtectedRoute allowedRoles={['admin']}><button>Private action</button></ProtectedRoute>);
  await act(async()=>request.reject({response:{status:401}}));
  expect(screen.getByText('Redirect: /login')).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

test('background account refresh keeps the loaded workspace visible',async()=>{
  const refresh=pending();api.get.mockResolvedValueOnce({data:{user:{user_id:1,role:'worker'}}}).mockReturnValue(refresh.promise);
  render(<ProtectedRoute allowedRoles={['worker']}><button>Current work</button></ProtectedRoute>);
  await screen.findByRole('button',{name:'Current work'});
  fireEvent(window,new Event('focus'));
  expect(screen.getByRole('button',{name:'Current work'})).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  await act(async()=>refresh.resolve({data:{user:{user_id:1,role:'worker'}}}));
});

test.each(['worker','admin'])('%s dashboard skeleton is replaced by real counts without returning on refresh',async role=>{
  const first=pending(),refresh=pending();api.get.mockReturnValueOnce(first.promise).mockReturnValue(refresh.promise);
  render(<PortalOverview role={role} navigate={jest.fn()} />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading dashboard');
  expect(screen.queryByText('Pending requests')).not.toBeInTheDocument();
  const data={name:'Test User',counts:{Pending:3},confirmed_payments:0,worker:{verification_status:'Pending',is_available:false}};
  await act(async()=>first.resolve({data}));
  expect(screen.getByText('Pending requests')).toBeInTheDocument();
  expect(screen.getByText('3')).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Refresh dashboard'}));
  expect(screen.getByText('3')).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  await act(async()=>refresh.resolve({data}));
});

test('a failed dashboard load displays an error and permits retry instead of an endless skeleton',async()=>{
  api.get.mockRejectedValueOnce(new Error('Connection unavailable')).mockResolvedValue({data:{name:'Admin',counts:{},confirmed_payments:0}});
  render(<PortalOverview role="admin" navigate={jest.fn()} />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection unavailable');
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button',{name:'Refresh dashboard'}));
  await screen.findByText('Pending requests');
});

test('a request table shows skeleton rows until a genuine empty response arrives',async()=>{
  const request=pending();api.get.mockReturnValue(request.promise);
  render(<ClientRequestsPanel />);
  expect(screen.getByRole('status')).toHaveTextContent('Loading requests');
  expect(screen.queryByText(/No requests yet/)).not.toBeInTheDocument();
  await act(async()=>request.resolve({data:{data:[],total:0}}));
  expect(screen.getByText(/No requests yet/)).toBeInTheDocument();
  await waitFor(()=>expect(screen.queryByRole('status')).not.toBeInTheDocument());
});
