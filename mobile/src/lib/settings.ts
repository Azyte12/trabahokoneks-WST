import type { Account, Address, Point } from './types.ts';
import { validPoint, type Attachment } from './onboarding.ts';
import { mobilePath } from './client.ts';

export function profilePayload(account: Account, name: string, number: string) {
  const full_name = name.trim(), contact_number = number.trim();
  if (!full_name || full_name.length > 150) throw new Error('Enter your full name using up to 150 characters.');
  if (!contact_number || contact_number.length > 20) throw new Error('Enter your mobile number using up to 20 characters.');
  if (!account.profile_revision) throw new Error('Refresh your account before editing these details.');
  return { full_name, contact_number, expected_revision: account.profile_revision };
}
export function passwordPayload(current_password: string, password: string, password_confirmation: string) {
  if (!current_password) throw new Error('Enter your current password.');
  if (password.length < 8 || password.length > 255) throw new Error('Use 8 to 255 characters for your new password.');
  if (password !== password_confirmation) throw new Error('Your new passwords do not match.');
  return { current_password, password, password_confirmation };
}
export function photoVersion(avatar: string | null | undefined): string | null {
  if (!avatar) return null;
  try { const version = new URL(avatar, 'https://unused.invalid').searchParams.get('v'); return version && /^[a-f0-9]{16}$/.test(version) ? version : null; } catch { return null; }
}
export function photoPath(avatar: string | null | undefined, userId: number): string | null {
  if (!avatar || !Number.isSafeInteger(userId) || userId <= 0) return null;
  try {
    const url = new URL(avatar, 'https://unused.invalid');
    if (url.pathname !== `${mobilePath}/profile-photos/${userId}` || url.username || url.password || url.hash || !photoVersion(avatar)) return null;
    return `/profile-photos/${userId}?v=${photoVersion(avatar)}`;
  } catch { return null; }
}
export function validatePhoto(file: Attachment): Attachment {
  const extension = file.name.split('.').pop()?.toLowerCase();
  const mime = extension === 'png' ? 'image/png' : ['jpg', 'jpeg'].includes(extension || '') ? 'image/jpeg' : '';
  if (!mime || (file.mimeType && ![mime, 'application/octet-stream', ...(mime === 'image/jpeg' ? ['image/jpg'] : [])].includes(file.mimeType))) throw new Error('Choose a JPG or PNG profile picture.');
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > 3 * 1024 * 1024) throw new Error('Choose a non-empty picture no larger than 3 MB.');
  return { ...file, mimeType: mime };
}
export function addressDraft(data: Address) {
  const location = data.location;
  const point = location && location.latitude !== null && location.longitude !== null ? { latitude: Number(location.latitude), longitude: Number(location.longitude) } : null;
  return { address_details: location?.address_details || '', barangay: location?.barangay || '', municipality: location?.municipality || 'Bongabong', province: location?.province || 'Oriental Mindoro', point: validPoint(point) ? point : null as Point | null, revision: data.address_revision };
}
export function addressPayload(draft: ReturnType<typeof addressDraft>) {
  const data = { address_details: draft.address_details.trim(), barangay: draft.barangay.trim(), municipality: draft.municipality.trim(), province: draft.province.trim() };
  if (!data.address_details || data.address_details.length > 255 || Object.entries(data).some(([key, value]) => key !== 'address_details' && (!value || value.length > 100))) throw new Error('Complete your street, barangay, municipality and province.');
  if (!validPoint(draft.point)) throw new Error('Choose your service address on the map.');
  return { ...data, latitude: draft.point.latitude, longitude: draft.point.longitude, expected_revision: draft.revision };
}
