import { render, screen } from '@testing-library/react';
import { useParams } from 'react-router-dom';
import ClientDashboard from './ClientDashboard';
import api from '../api/axios';

jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn(), useParams: jest.fn() }));
jest.mock('../components/WorkerMap', () => () => <div>Worker map</div>);
jest.mock('../components/ClientCheckoutPanel', () => () => <div>Sandbox checkout panel</div>);
jest.mock('../components/OperationsPanel', () => ({ section }) => <div>Section: {section}</div>);
jest.mock('../api/axios', () => ({ get: jest.fn() }));

beforeEach(() => { api.get.mockImplementation(url => Promise.resolve({ data: url.includes('saved-workers') ? { worker_ids: [] } : { data: [], total: 0 } })); });

test('Client payments renders the checkout panel directly', async () => {
  useParams.mockReturnValue({ section: 'payments' });
  render(<ClientDashboard />);
  expect(await screen.findByText('Sandbox checkout panel')).toBeInTheDocument();
});

test('Client requests passes a section name to the operations panel', async () => {
  useParams.mockReturnValue({ section: 'requests' });
  render(<ClientDashboard />);
  expect(await screen.findByText('Section: My Requests')).toBeInTheDocument();
});

test('unverified Workers cannot be booked and technical database copy is absent', async () => {
  useParams.mockReturnValue({section:'dashboard'});
  api.get.mockImplementation(url=>Promise.resolve({data:url.includes('saved-workers')?{worker_ids:[]}:{data:[{worker_id:18,full_name:'Pending Worker',verification_status:'Pending',is_available:false,base_rate:0,skills:[]}],total:1}}));
  render(<ClientDashboard />);
  expect(await screen.findByRole('button',{name:'Awaiting verification'})).toBeDisabled();
  expect(screen.queryByText(/live database/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/live profile status/i)).not.toBeInTheDocument();
});
