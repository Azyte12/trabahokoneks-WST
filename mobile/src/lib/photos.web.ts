import * as DocumentPicker from 'expo-document-picker';
import { api } from './api';
import { releaseDocument } from './documents';
import type { Attachment } from './onboarding';
import { validatePhoto } from './settings';

export async function choosePhoto(): Promise<Attachment | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png'], multiple: false, base64: false });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const file = { uri: asset.uri, name: asset.name, size: asset.size ?? asset.file?.size ?? 0, mimeType: asset.mimeType || asset.file?.type || '', file: asset.file };
  try { return validatePhoto(file); } catch (e) { await releaseDocument(file); throw e; }
}
export function uploadPhoto(file: Attachment, version: string | null) {
  if (!file.file) throw new Error('Choose the picture again before uploading.');
  const form = new FormData(); form.append('photo', file.file, file.name); form.append('expected_avatar_version', version || '');
  return api.request<{ message: string }>('/account/photo', { method: 'POST', form, timeoutMs: 60000 });
}
