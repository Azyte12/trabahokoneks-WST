import type { Earning, PayableRequest, PaymentStatus, ReceivingAccount } from './types.ts';

export function checkoutUrl(value: unknown): string {
  if (typeof value !== 'string') throw new Error('Unexpected checkout URL.');
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Unexpected checkout URL.'); }
  if (url.protocol !== 'https:' || !['checkout-staging.xendit.co', 'dev.xen.to'].includes(url.hostname) || url.username || url.password || url.port) throw new Error('Unexpected checkout URL.');
  return url.href;
}
export function paymentPolicy(row: PayableRequest) {
  if (row.payment_status === 'Paid') return 'paid';
  if (row.payment_status === 'Refunded') return 'refunded';
  if (row.payment_method === 'cash' || (row.payment_provider && row.payment_provider !== 'Xendit')) return 'historical';
  return row.payment_status === 'Processing' ? 'resume' : 'pay';
}
export function paymentStatus(value: unknown): PaymentStatus {
  if (!['Pending', 'Processing', 'Paid', 'Failed', 'Refunded'].includes(value as string)) throw new Error('Unexpected payment status. Refresh your records.');
  return value as PaymentStatus;
}
type Transport = <T>(path: string, options: { method: string }) => Promise<T>;
export async function prepareCheckout(row: PayableRequest, request: Transport): Promise<{ url: string } | { status: PaymentStatus }> {
  const policy = paymentPolicy(row);
  if (!['pay', 'resume'].includes(policy)) throw new Error('This payment cannot start another checkout.');
  if (policy === 'resume') {
    const verified = await request<{ payment_status: PaymentStatus }>(`/client/requests/${row.request_id}/payment-status`, { method: 'POST' });
    const status = paymentStatus(verified.payment_status);
    if (status === 'Paid' || status === 'Refunded') return { status };
  }
  const result = await request<{ checkout_url: string }>(`/client/requests/${row.request_id}/checkout`, { method: 'POST' });
  return { url: checkoutUrl(result.checkout_url) };
}
export function canRequestPayout(row: Earning): boolean {
  return row.request_status === 'Completed' && row.payment_status === 'Paid' && row.payment_method === 'online' && ['Xendit', 'PayMongo'].includes(row.payment_provider || '') && row.currency === 'PHP' && Number(row.amount) >= 1 && Number(row.amount) <= 50000 && (!row.payout_status || ['Failed', 'Cancelled'].includes(row.payout_status));
}
export type ReceivingDraft = { account_name: string; account_number: string; street_line_1: string; city: string; current_password: string; revision: number };
export function receivingDraft(account: ReceivingAccount | null, fullName: string): ReceivingDraft {
  return { account_name: account?.account_name || fullName, account_number: '', street_line_1: account?.street_line_1 || '', city: account?.city || 'Bongabong', current_password: '', revision: account?.revision || 0 };
}
export function receivingPayload(draft: ReceivingDraft) {
  const account_name = draft.account_name.trim(), street_line_1 = draft.street_line_1.trim(), city = draft.city.trim(), account_number = draft.account_number.trim();
  if (!/^\S+\s+\S.*$/u.test(account_name) || account_name.length > 150) throw new Error('Enter the full name registered with GCash.');
  if (!/^(09\d{9}|\+639\d{9}|639\d{9})$/.test(account_number)) throw new Error('Enter a valid Philippine GCash mobile number.');
  if (!street_line_1 || street_line_1.length > 255 || !city || city.length > 100) throw new Error('Enter your street or barangay and municipality.');
  if (!draft.current_password) throw new Error('Enter your current password to confirm these receiving details.');
  return { ...draft, account_name, account_number, street_line_1, city };
}
