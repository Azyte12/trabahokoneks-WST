import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { ApiError } from '../lib/client';
import { releaseDocument } from '../lib/documents';
import type { Attachment } from '../lib/onboarding';
import { choosePhoto, uploadPhoto } from '../lib/photos';
import { photoVersion } from '../lib/settings';
import ProfileAvatar from './ProfileAvatar';
import { Button, Dialog, Message, styles } from './ui';

export default function PhotoDialog({ onClose }: { onClose(): void }) {
  const { account, refreshAccount } = useSession();
  const colors = useColors();
  const [file, setFile] = useState<Attachment | null>(null), [remove, setRemove] = useState(false), [busy, setBusy] = useState(false), [uncertain, setUncertain] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const selected = useRef<Attachment | null>(null), sending = useRef(false), mounted = useRef(true), version = useRef(photoVersion(account?.user.avatar_url));
  const release = async () => { const current = selected.current; selected.current = null; if (current) await releaseDocument(current).catch(() => {}); if (mounted.current) setFile(null); };
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; if (!sending.current && selected.current) { void releaseDocument(selected.current).catch(() => {}); selected.current = null; } }; }, []);
  const run = async (operation: () => Promise<void>, mutation = false) => {
    if (sending.current) return;
    sending.current = true; setBusy(true); setError(''); setNotice('');
    try { await operation(); }
    catch (e) { if (mounted.current) { setError(e instanceof Error ? e.message : 'Unable to confirm this change. Refresh your photo status.'); if (mutation && (!(e instanceof ApiError) || e.status === 0 || e.status === 409 || e.status >= 500)) setUncertain(true); } }
    finally { sending.current = false; if (mounted.current) setBusy(false); else await release(); }
  };
  const pick = () => void run(async () => { const next = await choosePhoto(); if (!next) return; if (!mounted.current) { await releaseDocument(next); return; } if (selected.current?.uri !== next.uri) await release(); selected.current = next; version.current = photoVersion(account?.user.avatar_url); setFile(next); setRemove(false); });
  const save = () => void run(async () => { if (!file) return; await uploadPhoto(file, version.current); if (!mounted.current) return; await refreshAccount(); await release(); setNotice('Profile picture updated.'); }, true);
  const destroy = () => void run(async () => { await api.request('/account/photo', { method: 'DELETE', body: { expected_avatar_version: version.current } }); if (!mounted.current) return; await refreshAccount(); setRemove(false); setNotice('Profile picture removed.'); }, true);
  const reload = () => void run(async () => { await refreshAccount(); if (!mounted.current) return; await release(); setRemove(false); setUncertain(false); setNotice('Latest profile picture loaded.'); });
  return <Dialog title="Profile picture" onClose={onClose} busy={busy}>
    {account && <ProfileAvatar user={account.user} />}<Message>Choose a JPG or PNG picture up to 3 MB and 4,096 pixels on each side. Your picture is visible to signed-in Hanaply users.</Message>
    {!!error && <Message error>{error}</Message>}{!!notice && <Message>{notice}</Message>}
    {!!file && <Text style={[styles.text, { color: colors.text }]}>{file.name}</Text>}
    {uncertain ? <Button title="Refresh photo status" secondary busy={busy} onPress={reload} /> : <>
      <Button title={file ? 'Choose another picture' : 'Choose picture'} secondary disabled={busy} onPress={pick} />
      {!!file && <Button title="Upload profile picture" busy={busy} onPress={save} />}
      {!!account?.user.avatar_url && !file && (remove ? <><Message>Remove your current profile picture?</Message><Button title="Confirm remove picture" busy={busy} onPress={destroy} /><Button title="Keep picture" secondary disabled={busy} onPress={() => setRemove(false)} /></> : <Button title="Remove picture" secondary disabled={busy} onPress={() => { version.current = photoVersion(account.user.avatar_url); setRemove(true); }} />)}
    </>}
  </Dialog>;
}
