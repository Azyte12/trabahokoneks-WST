import { useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { photoPath } from '../lib/settings';
import { foreground } from '../lib/theme';
import type { User } from '../lib/types';

export default function ProfileAvatar({ user, size = 88, label = 'Your profile picture' }: { user: Pick<User, 'user_id' | 'full_name' | 'avatar_url'>; size?: number; label?: string }) {
  const colors = useColors();
  const path = photoPath(user.avatar_url, user.user_id);
  const [loaded, setLoaded] = useState<{ path: string; uri: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    void api.request<string>(path, { image: true, signal: controller.signal }).then(uri => { if (!controller.signal.aborted) setLoaded({ path, uri }); }).catch(() => {});
    return () => controller.abort();
  }, [path]);
  return <View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}>
    {path && loaded?.path === path && failed !== path ? <Image accessibilityLabel={label} source={{ uri: loaded.uri }} style={{ width: size, height: size }} resizeMode="cover" resizeMethod="resize" onError={() => setFailed(path)} /> : <Text accessibilityLabel="Your initials" style={{ color: foreground(colors.primary), fontSize: Math.round(size / 3), fontWeight: '800' }}>{user.full_name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</Text>}
  </View>;
}
