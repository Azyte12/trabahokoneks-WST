import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ClientRequestsPanel from './ClientRequestsPanel';
import OperationsPanel from './OperationsPanel';
import api from '../api/axios';

jest.mock('react-router-dom',()=>({useNavigate:()=>jest.fn()}));
jest.mock('../api/axios',()=>Object.assign(jest.fn(),{get:jest.fn(),post:jest.fn()}));
const row={request_id:7,worker_name:'Alice',client_name:'Azure',status:'Pending',quote_status:'Awaiting',category_name:'Carpentry',total_amount:500,scheduled_date:'2026-12-01T09:00:00Z',job_description:'Repair the kitchen cabinet'};
beforeEach(()=>{jest.clearAllMocks();api.get.mockResolvedValue({data:{data:[row]}});api.post.mockResolvedValue({data:{message:'Cancelled'}});api.mockResolvedValue({data:{message:'Updated'}});});

test('cancel request requires confirmation; Escape returns to the request dialog',async()=>{
  render(<ClientRequestsPanel />);
  fireEvent.click(await screen.findByRole('button',{name:'View request 7'}));
  fireEvent.click(screen.getByRole('button',{name:'Cancel request'}));
  expect(api.post).not.toHaveBeenCalled();
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Cancel this service request?');
  fireEvent.keyDown(document,{key:'Escape'});
  expect(screen.getByRole('dialog')).toHaveAccessibleName('Request #7 · Alice');
  expect(api.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Cancel request'}));
  fireEvent.click(screen.getByRole('button',{name:'Yes, cancel request'}));
  await waitFor(()=>expect(api.post).toHaveBeenCalledWith('/api/client/requests/7/cancel',undefined));
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(document.body.style.overflow).toBe('');
});

test('worker decline stays pending until confirmed',async()=>{
  render(<OperationsPanel role="worker" section="Job requests" />);
  fireEvent.click(await screen.findByRole('button',{name:'Decline request'}));
  expect(api).not.toHaveBeenCalled();
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button',{name:'Go back'}));
  expect(api).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Decline request'}));
  fireEvent.click(screen.getByRole('button',{name:'Confirm change'}));
  await waitFor(()=>expect(api).toHaveBeenCalledWith(expect.objectContaining({url:'/api/worker/requests/7/status'})));
});
