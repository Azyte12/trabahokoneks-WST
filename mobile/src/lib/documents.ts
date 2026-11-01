import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import { api } from './api';
import { validateAttachment, type Attachment, type DocumentType } from './onboarding';

export async function chooseDocument(): Promise<Attachment | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png', 'application/pdf'], copyToCacheDirectory: true, multiple: false });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const file: Attachment = { uri: asset.uri, name: asset.name, size: asset.size ?? new File(asset.uri).size, mimeType: asset.mimeType || '' };
  try { return validateAttachment(file); } catch (error) { await releaseDocument(file); throw error; }
}
export async function releaseDocument(file: Attachment): Promise<void> {
  const local = new File(file.uri);
  const cache = Paths.cache.uri.replace(/\/$/, '') + '/';
  if (local.uri.startsWith(cache) && local.exists) local.delete();
}
export function uploadDocument(file: Attachment, type: DocumentType, id: string) {
  const form = new FormData();
  form.append('document_type', type); form.append('client_upload_id', id);
  // React Native FormData accepts a local URI descriptor, as defined by its native polyfill.
  form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  return api.request<{ document_id: number }>('/worker/documents', { method: 'POST', form, timeoutMs: 60000 });
}
