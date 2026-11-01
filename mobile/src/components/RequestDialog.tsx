import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useSession } from '../context/SessionContext';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { pesos } from '../lib/discovery';
import { canPropose, canReview, formatSchedule, jobActions, mutationFor, quoteAmount, type JobAction } from '../lib/requests';
import type { Job } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import { Button, DataRow, Dialog, Input, Message, styles } from './ui';

const actionLabels: Record<JobAction, string> = { accept: 'Accept request', decline: 'Decline request', start: 'Start work', complete: 'Complete job', cancel: 'Cancel request', approve: 'Review quote' };
type QuoteDraft = { amount: string; notes: string; version: number };

export default function RequestDialog({ requestId, onClose, onChanged }: { requestId: number; onClose(): void; onChanged(): Promise<unknown> }) {
  const colors = useColors();
  const { account } = useSession();
  const role = account?.user.role || 'client';
  const resource = useApiResource<{ request: Job }>(`/requests/${requestId}`);
  const job = resource.data?.request;
  const [intent, setIntent] = useState<{ action: JobAction; snapshot: Job } | null>(null);
  const [quote, setQuote] = useState<QuoteDraft | null>(null), [review, setReview] = useState(false), [rating, setRating] = useState(5), [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const sending = useRef(false);
  const act = async (path: string, method: string, body: unknown) => {
    if (sending.current) return;
    sending.current = true; setBusy(true); setError(''); setNotice('');
    try {
      const response = await api.request<{ message: string }>(path, { method, body });
      setNotice(response.message); setQuote(null); setReview(false);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to confirm this change. Refresh the request before trying again.'); }
    finally {
      setIntent(null);
      // Read the server state after any outcome; never repeat a mutation automatically.
      await Promise.all([resource.refresh(), onChanged()]);
      sending.current = false; setBusy(false);
    }
  };
  const confirm = () => {
    if (!intent) return;
    try { const mutation = mutationFor(intent.snapshot, intent.action, role); void act(mutation.path, mutation.method, mutation.body); }
    catch (e) { setError(e instanceof Error ? e.message : 'Refresh the request.'); setIntent(null); }
  };
  const sendQuote = () => {
    if (!quote) return;
    try {
      const amount = quoteAmount(quote.amount);
      if (quote.notes.trim().length < 5 || quote.notes.trim().length > 2000) throw new Error('Describe the scope of work using 5 to 2,000 characters.');
      void act(`/worker/requests/${requestId}/quote`, 'PUT', { quoted_amount: amount, quote_notes: quote.notes.trim(), expected_quote_version: quote.version });
    } catch (e) { setError(e instanceof Error ? e.message : 'Check your quote details.'); }
  };
  const blocked = busy || !!resource.error || !job;
  return <Dialog title={`Request #${requestId}`} onClose={onClose} busy={busy}>
    {(!!error || !!resource.error) && <Message error>{error || resource.error}</Message>}{!!notice && <Message>{notice}</Message>}
    {resource.loading && !job && <ActivityIndicator color={colors.primary} />}
    {!busy && <Button title="Refresh details" secondary disabled={resource.loading} onPress={() => void resource.refresh()} />}
    {job && <><View><DataRow label={role === 'client' ? 'Worker' : 'Client'} value={(role === 'client' ? job.worker_name : job.client_name) || 'Unavailable'} />
      <DataRow label="Service" value={job.category_name} /><DataRow label="Status" value={job.status} /><DataRow label="Schedule" value={formatSchedule(job.scheduled_date)} />
      <DataRow label="Service address" value={job.service_address} /><DataRow label={['Accepted', 'Legacy'].includes(job.quote_status) ? 'Agreed amount' : 'Initial estimate'} value={pesos(job.total_amount)} />
      <DataRow label="Quote" value={job.quote_status === 'Accepted' ? 'Approved' : job.quote_status} />
      {job.quoted_amount !== null && job.quote_status !== 'Accepted' && <DataRow label="Quoted amount" value={pesos(job.quoted_amount)} />}
      {job.submitted_rating != null && <DataRow label="Client rating" value={`${job.submitted_rating}/5`} />}
    </View><Text style={[styles.label, { color: colors.text }]}>Job description</Text><Text style={[styles.text, { color: colors.text }]}>{job.job_description}</Text>
      {!!job.quote_notes && <><Text style={[styles.label, { color: colors.text }]}>Scope of work</Text><Text style={[styles.text, { color: colors.text }]}>{job.quote_notes}</Text></>}
      <Button title="Open messages" secondary disabled={busy} onPress={() => { onClose(); router.push({ pathname: '/messages', params: { requestId: String(requestId) } }); }} />
      <Button title="Report a booking issue" secondary disabled={busy} onPress={() => { onClose(); router.push({ pathname: '/support', params: { requestId: String(requestId) } }); }} />
      {job.status === 'Completed' && <Button title={role === 'client' ? 'Open payments' : 'Open earnings'} secondary disabled={busy} onPress={() => { onClose(); router.push('/payments'); }} />}
      {intent ? <View style={styles.stack}>
        <Message>{intent.action === 'approve' ? `Approve ${pesos(intent.snapshot.quoted_amount || 0)} for this scope of work? This is quote version ${intent.snapshot.quote_version}.` : `${actionLabels[intent.action]} for request #${requestId}?`}</Message>
        <Button title={intent.action === 'approve' ? 'Confirm quote acceptance' : 'Confirm ' + actionLabels[intent.action].toLowerCase()} busy={busy} disabled={blocked} onPress={confirm} />
        <Button title="Go back" secondary disabled={busy} onPress={() => setIntent(null)} />
      </View> : quote ? <View style={styles.stack}>
        <Message>The Client must approve this quote before work starts. A revised quote requires approval again.</Message>
        {quote.version !== job.quote_version && <><Message error>This quote changed while you were editing. Review the latest quote before sending another proposal.</Message><Button title="Review latest quote" secondary disabled={busy} onPress={() => { setQuote(null); setError(''); }} /></>}
        <Input label="Quote amount (PHP)" value={quote.amount} onChangeText={amount => setQuote({ ...quote, amount })} keyboardType="decimal-pad" editable={!busy} maxLength={12} />
        <Input label="Scope of work" value={quote.notes} onChangeText={notes => setQuote({ ...quote, notes })} multiline maxLength={2000} editable={!busy} style={{ minHeight: 100, textAlignVertical: 'top' }} />
        <Button title="Send quote" busy={busy} disabled={blocked || quote.version !== job.quote_version} onPress={sendQuote} /><Button title="Discard quote changes" secondary disabled={busy} onPress={() => setQuote(null)} />
      </View> : review ? <View style={styles.stack}>
        <Text style={[styles.label, { color: colors.text }]}>Your rating</Text><View style={styles.wrap}>{[1, 2, 3, 4, 5].map(value => <Button key={value} title={`${value}`} accessibilityLabel={`Rate ${value} out of 5`} compact secondary={rating !== value} disabled={busy} onPress={() => setRating(value)} />)}</View>
        <Input label="Review comment" value={comment} onChangeText={setComment} maxLength={2000} multiline editable={!busy} />
        <Button title="Submit review" busy={busy} disabled={blocked} onPress={() => void act(`/client/requests/${requestId}/review`, 'POST', { rating_score: rating, review_comment: comment.trim() })} /><Button title="Discard review" secondary disabled={busy} onPress={() => setReview(false)} />
      </View> : <View style={styles.stack}>
        {jobActions(job, role).map(action => <Button key={action} title={actionLabels[action]} disabled={blocked || (action === 'accept' && account?.worker?.verification_status !== 'Verified')} onPress={() => { setError(''); setNotice(''); setIntent({ action, snapshot: { ...job } }); }} />)}
        {canPropose(job, role) && <Button title={job.quote_status === 'Proposed' || job.quote_status === 'Accepted' ? 'Revise quote' : 'Prepare quote'} secondary disabled={blocked} onPress={() => { setError(''); setQuote({ amount: String(job.quoted_amount ?? job.total_amount), notes: job.quote_notes || '', version: job.quote_version }); }} />}
        {job.status === 'Accepted' && role === 'worker' && !['Accepted', 'Legacy'].includes(job.quote_status) && <Message>Waiting for the Client to approve your quote before starting work.</Message>}
        {canReview(job, role) && <Button title="Leave a review" secondary disabled={blocked} onPress={() => setReview(true)} />}
      </View>}
    </>}
  </Dialog>;
}
