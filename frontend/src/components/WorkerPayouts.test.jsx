import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import PayoutAccountSettings from './PayoutAccountSettings';
import AdminPayoutPanel from './AdminPayoutPanel';
import WorkerPayoutsPanel from './WorkerPayoutsPanel';
import AccountPaymentsPanel from './AccountPaymentsPanel';
import api from '../api/axios';

jest.mock('../api/axios', () => ({ get:jest.fn(), post:jest.fn(), patch:jest.fn(), put:jest.fn() }));
const account = { id:2, worker_id:7, account_name:'Alice Worker', masked_number:'*******6789', revision:3, verification_status:'Verified', street_line_1:'Barangay Anilao', city:'Bongabong' };
const payout = { id:5, payment_id:9, request_id:38, worker_name:'Alice Worker', account_name:'Alice Worker', masked_number:'*******6789', amount_centavos:50000, status:'Requested', transfer:null };
const response = (rows, ready = true) => ({ payouts:{ data:rows, from:rows.length ? 1 : 0, to:rows.length, total:rows.length, last_page:1, next_page_url:null }, configuration:{ ready, test_mode:true, enabled:ready, source_configured:ready } });
beforeEach(() => { jest.clearAllMocks(); api.get.mockResolvedValue({ data:response([]) }); });

test('Worker receiving account is edited in a password-protected modal and returns to Pending review', async () => {
  api.get.mockResolvedValue({ data:{ account } }); api.put.mockResolvedValue({ data:{ message:'GCash receiving account saved for Admin review.', account:{ ...account, revision:4, verification_status:'Pending' } } });
  render(<PayoutAccountSettings fullName="Alice Worker" />);
  await screen.findByText('*******6789');
  expect(screen.queryByLabelText('GCash mobile number')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name:'Edit receiving account' }));
  expect(screen.getByLabelText('GCash mobile number')).toHaveValue('');
  fireEvent.change(screen.getByLabelText('GCash mobile number'), { target:{ value:'09123456789' } });
  fireEvent.change(screen.getByLabelText('Current password'), { target:{ value:'test-password' } });
  fireEvent.click(screen.getByRole('button', { name:'Save receiving account' }));
  await waitFor(() => expect(api.put).toHaveBeenCalledWith('/api/worker/payout-account', { account_name:'Alice Worker', account_number:'09123456789', street_line_1:'Barangay Anilao', city:'Bongabong', revision:3, current_password:'test-password' }));
  expect(await screen.findByText('Pending')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('Worker requests an eligible payment without providing an amount or triggering a transfer', async () => {
  const payment = { request_id:38, request_status:'Completed', payment_id:9, amount:500, quoted_base_rate:500, payment_provider:'Xendit', payment_method:'online', payment_status:'Paid' };
  api.get.mockImplementation(url => Promise.resolve({ data:url === '/api/worker/payments' ? { data:[payment] } : url === '/api/worker/payout-account' ? { account } : response([]) }));
  api.post.mockResolvedValue({ data:{ message:'Payout requested.', payout_id:5, status:'Requested' } });
  render(<AccountPaymentsPanel role="worker" section="Earnings" />);
  fireEvent.click(await screen.findByRole('button', { name:'Request payout' }));
  await screen.findByText('Receiving account: Alice Worker · GCash *******6789');
  fireEvent.click(screen.getByRole('button', { name:'Confirm payout request' }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/worker/payments/9/payout', {}));
  expect(api.post).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
});

test('Admin reviews the current receiving-account revision in a modal', async () => {
  api.get.mockImplementation(url => Promise.resolve({ data:url === '/api/admin/payout-accounts' ? { data:[{ ...account, verification_status:'Pending', worker_name:'Alice Worker' }] } : url === '/api/admin/payout-accounts/2' ? { account:{ ...account, account_number:'09123456789' }, worker_name:'Alice Worker', profile_verification:'Verified' } : response([]) }));
  api.patch.mockResolvedValue({ data:{ message:'Receiving account review saved.' } });
  render(<AdminPayoutPanel />);
  fireEvent.click(await screen.findByRole('button', { name:'Review receiving account for Alice Worker' }));
  const dialog = await screen.findByRole('dialog');
  expect(await within(dialog).findByText('09123456789')).toBeInTheDocument();
  fireEvent.change(within(dialog).getByLabelText('Review reason'), { target:{ value:'Account details checked with Worker' } });
  fireEvent.click(within(dialog).getByRole('button', { name:'Save account review' }));
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/api/admin/payout-accounts/2', { revision:3, decision:'Verified', reason:'Account details checked with Worker' }));
});

test('Admin sends only the selected sandbox payout and never submits an editable amount or recipient', async () => {
  api.get.mockResolvedValue({ data:response([payout]) });
  api.post.mockResolvedValue({ data:{ message:'Sandbox payout status: Processing. No real funds moved.' } });
  render(<WorkerPayoutsPanel role="admin" />);
  fireEvent.click(await screen.findByRole('button', { name:'Send test payout' }));
  fireEvent.change(screen.getByLabelText('Current password'), { target:{ value:'admin-password' } });
  fireEvent.change(screen.getByLabelText('Reason'), { target:{ value:'Test wallet funds checked' } });
  fireEvent.click(screen.getByRole('button', { name:'Confirm test payout' }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/admin/payouts/5/send', { current_password:'admin-password', reason:'Test wallet funds checked' }));
  expect(screen.queryByText('Test transfer confirmed')).not.toBeInTheDocument();
});

test('pending payouts are checked automatically and only provider-confirmed results show received', async () => {
  let verified = false;
  api.get.mockImplementation(() => Promise.resolve({ data:response([{ ...payout, status:verified ? 'Succeeded' : 'Processing', received_at:verified ? '2026-10-31T09:00:00Z' : null, transfer:{ transfer_id:'tr_one' } }]) }));
  api.post.mockImplementation(async () => { verified = true; return { data:{ status:'Succeeded' } }; });
  render(<WorkerPayoutsPanel />);
  expect(await screen.findByText('Test transfer confirmed')).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith('/api/worker/payouts/5/refresh', {});
  expect(api.post).toHaveBeenCalledTimes(1);
  expect(screen.getByText('Confirmed in sandbox')).toBeInTheDocument();
});

test('missing wallet setup disables sending while preserving the payout records', async () => {
  api.get.mockResolvedValue({ data:response([payout], false) });
  render(<WorkerPayoutsPanel role="admin" />);
  expect(await screen.findByRole('button', { name:'Send test payout' })).toBeDisabled();
  expect(screen.getByText(/Sending is unavailable until/)).toBeInTheDocument();
  expect(api.post).not.toHaveBeenCalled();
});

test('unknown transfer outcomes are reconciled by ID without offering a second send', async () => {
  api.get.mockResolvedValue({ data:response([{ ...payout, status:'Reconciliation Required', transfer:{ reference_number:'HANP5A1REFERENCE' } }]) });
  api.post.mockResolvedValue({ data:{ message:'Provider-verified payout status: Processing' } });
  render(<WorkerPayoutsPanel role="admin" />);
  fireEvent.click(await screen.findByRole('button', { name:'Reconcile' }));
  expect(screen.queryByRole('button', { name:'Send test payout' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Xendit transfer ID'), { target:{ value:'po-11111111-1111-4111-8111-111111111111' } });
  fireEvent.click(screen.getByRole('button', { name:'Verify transfer status' }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/admin/payouts/5/refresh', { transfer_id:'po-11111111-1111-4111-8111-111111111111' }));
});

test('a stale account review stays open and displays the server conflict', async () => {
  api.get.mockImplementation(url => Promise.resolve({ data:url === '/api/admin/payout-accounts' ? { data:[{ ...account, worker_name:'Alice Worker' }] } : url === '/api/admin/payout-accounts/2' ? { account:{ ...account, account_number:'09123456789' }, worker_name:'Alice Worker' } : response([]) }));
  api.patch.mockRejectedValue({ response:{ data:{ message:'The Worker changed their account. Reopen the latest details before reviewing.' } } });
  render(<AdminPayoutPanel />);
  fireEvent.click(await screen.findByRole('button', { name:'Review receiving account for Alice Worker' }));
  await screen.findByLabelText('Review reason');
  fireEvent.change(screen.getByLabelText('Review reason'), { target:{ value:'Check account details' } });
  fireEvent.click(screen.getByRole('button', { name:'Save account review' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('The Worker changed their account');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});
