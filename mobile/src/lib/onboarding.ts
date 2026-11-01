import { ApiError } from './client.ts';
import type { Onboarding, Point } from './types.ts';

export const documentTypes = ['Government ID', 'Training certificate', 'Other supporting document'] as const;
export type DocumentType = typeof documentTypes[number];
export type Attachment = { uri: string; name: string; size: number; mimeType: string; file?: Blob };
export type ServiceDraft = { bio: string; base_rate: string; operating_radius_km: string; years_experience: string; skills: number[]; point: Point | null; revision: string };
export function validPoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object') return false;
  const point = value as Point;
  return typeof point.latitude === 'number' && Number.isFinite(point.latitude) && Math.abs(point.latitude) <= 90 && typeof point.longitude === 'number' && Number.isFinite(point.longitude) && Math.abs(point.longitude) <= 180;
}
export function workerPoint(data: Onboarding): Point | null {
  if (data.worker.latitude === null || data.worker.longitude === null) return null;
  const point = { latitude: Number(data.worker.latitude), longitude: Number(data.worker.longitude) };
  return validPoint(point) ? point : null;
}
export function serviceDraft(data: Onboarding): ServiceDraft {
  return { bio: data.worker.bio || '', base_rate: String(data.worker.base_rate), operating_radius_km: String(data.worker.operating_radius_km), years_experience: String(data.worker.years_experience ?? 0),
    skills: data.skills.map(Number).filter(id => data.categories.some(category => category.category_id === id)), point: workerPoint(data), revision: data.profile_revision };
}
export function servicePayload(draft: ServiceDraft, categories: Onboarding['categories']) {
  if (!draft.bio.trim() || draft.bio.trim().length > 2000) throw new Error('Describe your services using up to 2,000 characters.');
  const rate = Number(draft.base_rate), radius = Number(draft.operating_radius_km), years = Number(draft.years_experience);
  if (!/^\d+(?:\.\d{1,2})?$/.test(draft.base_rate.trim()) || rate < 1 || rate > 1000000) throw new Error('Enter a base rate between ₱1 and ₱1,000,000 with up to two decimal places.');
  if (!draft.operating_radius_km.trim() || !Number.isFinite(radius) || radius < 1 || radius > 200) throw new Error('Choose a service radius between 1 and 200 km.');
  if (!/^\d+$/.test(draft.years_experience.trim()) || years < 0 || years > 80) throw new Error('Enter experience between 0 and 80 years.');
  if (!validPoint(draft.point)) throw new Error('Choose your service location on the map.');
  if (!draft.skills.length || draft.skills.length > 30 || new Set(draft.skills).size !== draft.skills.length || draft.skills.some(id => !categories.some(category => category.category_id === id))) throw new Error('Choose at least one currently offered service, up to 30.');
  return { bio: draft.bio.trim(), base_rate: rate, operating_radius_km: radius, years_experience: years, skills: draft.skills,
    latitude: Number(draft.point.latitude.toFixed(8)), longitude: Number(draft.point.longitude.toFixed(8)), expected_revision: draft.revision };
}
export function validateAttachment(file: Attachment): Attachment {
  const extension = file.name.split('.').pop()?.toLowerCase();
  const mime = ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' } as Record<string, string>)[extension || ''];
  if (!mime || (file.mimeType && ![mime, 'application/octet-stream', ...(mime === 'image/jpeg' ? ['image/jpg'] : [])].includes(file.mimeType))) throw new Error('Choose a JPG, PNG or PDF document.');
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > 5 * 1024 * 1024) throw new Error('Choose a non-empty document no larger than 5 MB.');
  return { ...file, mimeType: mime };
}

type UploadState = { file: Attachment | null; type: DocumentType; uploadId: string | null; busy: boolean; uncertain: boolean; notice: string; error: string; revision: number };
export class DocumentSubmission {
  private state: UploadState = { file: null, type: 'Government ID', uploadId: null, busy: false, uncertain: false, notice: '', error: '', revision: 0 };
  private listeners = new Set<() => void>();
  private disposed = false;
  private transport: (file: Attachment, type: DocumentType, id: string) => Promise<unknown>;
  private cleanup: (file: Attachment) => Promise<void>;
  private uuid: () => string;
  constructor(transport: DocumentSubmission['transport'], cleanup: DocumentSubmission['cleanup'], uuid: () => string) { this.transport = transport; this.cleanup = cleanup; this.uuid = uuid; }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  snapshot = () => this.state;
  activate() { this.disposed = false; }
  private update(changes: Partial<UploadState>) { this.state = { ...this.state, ...changes }; for (const listener of [...this.listeners]) listener(); }
  async select(file: Attachment) {
    if (this.disposed || this.state.busy || this.state.uncertain) { if (file.uri !== this.state.file?.uri) await this.cleanup(file).catch(() => {}); return; }
    const validated = validateAttachment(file);
    const previous = this.state.file;
    this.update({ file: validated, uploadId: null, error: '', notice: '' });
    if (previous && previous.uri !== validated.uri) await this.cleanup(previous).catch(() => {});
  }
  setType(type: DocumentType) { if (!this.state.busy && !this.state.uncertain && documentTypes.includes(type)) this.update({ type, uploadId: null, error: '', notice: '' }); }
  async submit() {
    if (this.disposed || this.state.busy || !this.state.file) return false;
    const { file, type, uncertain } = this.state;
    let id = this.state.uploadId;
    try { id ||= this.uuid(); } catch { this.update({ error: 'Unable to prepare the upload. Try again.' }); return false; }
    this.update({ busy: true, uploadId: id, error: '', notice: '' });
    try {
      await this.transport(file, type, id);
      this.update({ file: null, uploadId: null, busy: false, uncertain: false, revision: this.state.revision + 1, notice: 'Document submitted for Admin review.' });
      await this.cleanup(file).catch(() => {});
      return true;
    } catch (error) {
      const unknown = uncertain || !(error instanceof ApiError) || error.status === 0 || error.status >= 500;
      this.update({ busy: false, uncertain: unknown, error: unknown ? 'We could not confirm this upload. Use Retry upload to check safely.' : error.message });
      if (this.disposed) await this.cleanup(file).catch(() => {});
      return false;
    }
  }
  async dispose() { this.disposed = true; if (this.state.file && !this.state.busy) await this.cleanup(this.state.file).catch(() => {}); }
}
