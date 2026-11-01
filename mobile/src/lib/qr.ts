export function paymentRequestId(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d{0,14}$/.test(value)) return null;
  const id = Number(value); return Number.isSafeInteger(id) ? id : null;
}
export function parsePaymentQr(value: string): number {
  if (value.length > 200) throw new Error('This is not a Hanaply booking payment code.');
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error('This is not a Hanaply booking payment code.'); }
  const id = paymentRequestId(url.searchParams.get('requestId'));
  const keys = [...url.searchParams.keys()];
  if (url.protocol !== 'hanaply:' || url.host !== 'payments' || url.pathname || url.username || url.password || url.hash || url.searchParams.get('v') !== '1' || keys.length !== 2 || keys.some(key => !['requestId', 'v'].includes(key)) || !id) throw new Error('This is not a Hanaply booking payment code.');
  return id;
}
