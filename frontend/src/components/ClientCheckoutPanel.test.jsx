import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {StrictMode} from 'react';
import ClientCheckoutPanel from './ClientCheckoutPanel';
import api from '../api/axios';

jest.mock('../api/axios',()=>({get:jest.fn(),post:jest.fn()}));
const booking={request_id:38,payment_id:1,job_description:'Completed outlet repair',total_amount:250,payment_method:'online',payment_status:'Processing',completed_at:'2026-10-25T11:00:00Z'};
const page=rows=>({data:rows,next_page_url:null});
const pending=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return {promise,resolve};};
beforeEach(()=>{
  jest.resetAllMocks();window.history.replaceState({},'', '/client/payments');
  api.get.mockResolvedValue({data:page([booking])});
  api.post.mockResolvedValue({data:{payment_status:'Processing'}});
});
afterEach(()=>window.history.replaceState({},'', '/'));

test('opening Payments recovers a server-verified payment without creating or reopening checkout',async()=>{
  api.post.mockResolvedValue({data:{payment_status:'Paid'}});
  render(<ClientCheckoutPanel/>);
  expect(await screen.findByText('Payment completed')).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('PayMongo confirmed payment for request #38.');
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(api.post).toHaveBeenCalledWith('/api/client/requests/38/payment-status');
  expect(screen.queryByRole('button',{name:'Resume PayMongo Checkout'})).not.toBeInTheDocument();
});

test('a browser success parameter never marks an unconfirmed payment as Paid',async()=>{
  window.history.replaceState({},'', '/client/payments?checkout=returned&request_id=38');
  api.get.mockResolvedValue({data:page([{...booking,payment_status:'Pending'}])});
  api.post.mockResolvedValue({data:{payment_status:'Pending'}});
  render(<ClientCheckoutPanel/>);
  const table=await screen.findByRole('table',{name:'Client payment records'});
  expect(within(table).getByText('Pending')).toBeInTheDocument();
  expect(screen.queryByText('Payment completed')).not.toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith('/api/client/requests/38/payment-status');
});

test('a failed server check after returning leaves the payment unconfirmed',async()=>{
  window.history.replaceState({},'', '/client/payments?checkout=returned&request_id=38');
  api.post.mockRejectedValue({response:{data:{message:'PayMongo could not be reached.'}}});
  render(<ClientCheckoutPanel/>);
  expect(await screen.findByRole('alert')).toHaveTextContent('PayMongo could not be reached.');
  expect(screen.getByText('Processing')).toBeInTheDocument();
  expect(screen.queryByText('Payment completed')).not.toBeInTheDocument();
  expect(screen.queryByText(/Payment checked with PayMongo/)).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalledWith('/api/client/requests/38/checkout');
});

test.each(['Refresh payment status','Check payment status'])('%s verifies with the server rather than only reloading the database',async label=>{
  api.post.mockResolvedValueOnce({data:{payment_status:'Processing'}}).mockResolvedValueOnce({data:{payment_status:'Paid'}});
  render(<ClientCheckoutPanel/>);
  await screen.findByRole('table',{name:'Client payment records'});
  fireEvent.click(screen.getByRole('button',{name:label}));
  expect(await screen.findByText('Payment completed')).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledTimes(2);
  expect(api.post).toHaveBeenLastCalledWith('/api/client/requests/38/payment-status');
});

test('resuming an already-paid session checks first and never asks the server to create checkout again',async()=>{
  api.post.mockResolvedValueOnce({data:{payment_status:'Processing'}}).mockResolvedValueOnce({data:{payment_status:'Paid'}});
  render(<ClientCheckoutPanel/>);
  fireEvent.click(await screen.findByRole('button',{name:'Resume PayMongo Checkout'}));
  expect(await screen.findByText('Payment completed')).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalledWith('/api/client/requests/38/checkout');
});

test('failed verification blocks reopening checkout and preserves the current payment state',async()=>{
  api.post.mockResolvedValueOnce({data:{payment_status:'Processing'}}).mockRejectedValueOnce({response:{data:{message:'Verification unavailable'}}});
  render(<ClientCheckoutPanel/>);
  fireEvent.click(await screen.findByRole('button',{name:'Resume PayMongo Checkout'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Verification unavailable');
  expect(screen.getByText('Processing')).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalledWith('/api/client/requests/38/checkout');
});

test('cash history and refunded records have no new payment actions',async()=>{
  api.get.mockResolvedValue({data:page([{...booking,payment_status:'Refunded'}, {...booking,request_id:39,payment_method:'cash',payment_status:'Pending'}])});
  render(<ClientCheckoutPanel/>);
  expect(await screen.findByText('Payment refunded')).toBeInTheDocument();
  expect(screen.getByText('Historical cash record')).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Pay with PayMongo'})).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

test('one failed status check cannot label another unverified payment as Paid',async()=>{
  api.get.mockResolvedValue({data:page([booking,{...booking,request_id:39}])});
  api.post.mockImplementation(url=>url.includes('/38/')?Promise.resolve({data:{payment_status:'Paid'}}):Promise.reject({response:{data:{message:'Second checkout unavailable'}}}));
  render(<ClientCheckoutPanel/>);
  const table=await screen.findByRole('table',{name:'Client payment records'});
  const rows=within(table).getAllByRole('row');
  expect(rows[1]).toHaveTextContent('Payment completed');
  expect(rows[2]).toHaveTextContent('Processing');
  expect(await screen.findByRole('alert')).toHaveTextContent('Second checkout unavailable');
});

test('StrictMode ignores an aborted initial response and performs only the current return verification',async()=>{
  const slow=pending();
  window.history.replaceState({},'', '/client/payments?checkout=returned&request_id=38');
  api.get.mockReturnValueOnce(slow.promise).mockResolvedValue({data:page([{...booking,payment_status:'Pending'}])});
  api.post.mockResolvedValue({data:{payment_status:'Pending'}});
  render(<StrictMode><ClientCheckoutPanel/></StrictMode>);
  await screen.findByRole('table',{name:'Client payment records'});
  await act(async()=>slow.resolve({data:page([{...booking,payment_status:'Paid'}])}));
  expect(screen.getByText('Pending')).toBeInTheDocument();
  expect(screen.queryByText('Payment completed')).not.toBeInTheDocument();
  expect(api.post).toHaveBeenCalledTimes(1);
});

test('checkout cancellation does not imply payment success',async()=>{
  window.history.replaceState({},'', '/client/payments?checkout=cancelled&request_id=38');
  api.get.mockResolvedValue({data:page([{...booking,payment_status:'Pending'}])});
  render(<ClientCheckoutPanel/>);
  expect(await screen.findByRole('status')).toHaveTextContent('Checkout was closed. Check the payment status before trying again.');
  expect(screen.queryByText('Payment completed')).not.toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});
