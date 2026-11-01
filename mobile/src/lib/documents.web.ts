import * as DocumentPicker from 'expo-document-picker';
import { api } from './api';
import { validateAttachment, type Attachment, type DocumentType } from './onboarding';

export async function chooseDocument(): Promise<Attachment | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png', 'application/pdf'], multiple: false, base64: false });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const file: Attachment = { uri: asset.uri, name: asset.name, size: asset.size ?? asset.file?.size ?? 0, mimeType: asset.mimeType || asset.file?.type || '', file: asset.file };
  try { return validateAttachment(file); } catch (error) { await releaseDocument(file); throw error; }
}
export async function releaseDocument(file: Attachment): Promise<void> { if (file.uri.startsWith('blob:')) URL.revokeObjectURL(file.uri); }
export function uploadDocument(file: Attachment, type: DocumentType, id: string) {
  if (!file.file) throw new Error('Choose the document again before uploading.');
  const form = new FormData(); form.append('document_type', type); form.append('client_upload_id', id); form.append('file', file.file, file.name);
  return api.request<{ document_id: number }>('/worker/documents', { method: 'POST', form, timeoutMs: 60000 });
}
