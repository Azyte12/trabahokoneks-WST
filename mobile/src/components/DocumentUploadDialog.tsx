import { useState, useSyncExternalStore } from 'react';
import { Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { chooseDocument } from '../lib/documents';
import { DocumentSubmission, documentTypes } from '../lib/onboarding';
import { Button, Dialog, Message, styles } from './ui';

export default function DocumentUploadDialog({ submission, onClose }: { submission: DocumentSubmission; onClose(): void }) {
  const colors = useColors();
  const state = useSyncExternalStore(submission.subscribe, submission.snapshot, submission.snapshot);
  const [picking, setPicking] = useState(false), [error, setError] = useState('');
  const pick = async () => {
    if (picking || state.busy || state.uncertain) return;
    setPicking(true); setError('');
    try { const file = await chooseDocument(); if (file) await submission.select(file); }
    catch (e) { setError(e instanceof Error ? e.message : 'Unable to choose this document.'); } finally { setPicking(false); }
  };
  return <Dialog title="Submit a document" onClose={onClose} busy={picking}>
    <Message>Submitting a new document returns your profile to Pending and turns availability off until Admin review. Your document is private to you and the reviewing Admin.</Message>
    {(!!error || !!state.error) && <Message error>{error || state.error}</Message>}{!!state.notice && <Message>{state.notice}</Message>}
    <Text style={[styles.label, { color: colors.text }]}>Document type</Text><View style={styles.wrap}>{documentTypes.map(type => <Button key={type} title={type} secondary={state.type !== type} disabled={state.busy || state.uncertain || picking} onPress={() => submission.setType(type)} />)}</View>
    <Text style={[styles.text, { color: colors.text }]}>{state.file ? `${state.file.name} · ${(state.file.size / 1024).toFixed(0)} KB` : 'Choose a JPG, PNG or PDF document, up to 5 MB.'}</Text>
    <Button title={state.file ? 'Choose another document' : 'Choose document'} secondary disabled={state.busy || state.uncertain} busy={picking} onPress={() => void pick()} />
    <Button title={state.uncertain ? 'Retry upload' : 'Upload for review'} busy={state.busy} disabled={!state.file || picking} onPress={() => void submission.submit()} />
  </Dialog>;
}
