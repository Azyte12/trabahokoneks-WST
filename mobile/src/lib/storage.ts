import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { SessionStorage } from './client';

const key = 'hanaply.session';
let browserPreviewSession: string | null = null;

export const sessionStorage: SessionStorage = {
  read: () => Platform.OS === 'web' ? Promise.resolve(browserPreviewSession) : SecureStore.getItemAsync(key),
  write: async value => {
    if (Platform.OS === 'web') { browserPreviewSession = value; return; }
    await SecureStore.setItemAsync(key, value);
  },
  remove: async () => {
    if (Platform.OS === 'web') { browserPreviewSession = null; return; }
    await SecureStore.deleteItemAsync(key);
  },
};
