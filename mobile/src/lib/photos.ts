import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { api } from './api';
import { releaseDocument } from './documents';
import type { Attachment } from './onboarding';
import { validatePhoto } from './settings';

export async function choosePhoto(): Promise<Attachment | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['image/jpeg', 'image/png'], copyToCacheDirectory: true, multiple: false });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const file = { uri: asset.uri, name: asset.name, size: asset.size ?? new File(asset.uri).size, mimeType: asset.mimeType || '' };
  try { return validatePhoto(file); } catch (e) { await releaseDocument(file); throw e; }
}
export function uploadPhoto(file: Attachment, version: string | null) {
  const form = new FormData();
  form.append('photo', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob); form.append('expected_avatar_version', version || '');
  return api.request<{ message: string }>('/account/photo', { method: 'POST', form, timeoutMs: 60000 });
}
