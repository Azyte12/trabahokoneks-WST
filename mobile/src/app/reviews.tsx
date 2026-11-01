import { useState } from 'react';
import { Text } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { messageDate } from '../lib/messaging';
import type { Page, WorkerReview } from '../lib/types';
import { useApiResource } from '../lib/useApiResource';
import PaymentTable from '../components/PaymentTable';
import WorkspacePage from '../components/WorkspacePage';
import { Button, DataRow, Dialog, Message, styles } from '../components/ui';

export default function ReviewsScreen() { return <WorkspacePage title="Client reviews" workerOnly><Reviews /></WorkspacePage>; }
function Reviews() {
  const colors = useColors();
  const [page, setPage] = useState(1), [selected, setSelected] = useState<WorkerReview | null>(null);
  const resource = useApiResource<Page<WorkerReview>>(`/worker/reviews?per_page=10&page=${page}`, 30000);
  return <>
    {!!resource.error && <Message error>{resource.error}</Message>}<Button title="Refresh reviews" secondary disabled={resource.loading} onPress={() => void resource.refresh()} />
    <PaymentTable title="Client review history" rows={(resource.data?.data || []).map(review => ({ key: review.review_id, label: `Request #${review.request_id}`, detail: review.client_name, status: `${review.rating_score}/5`, accessibilityLabel: `Review ${review.review_id} details`, open: () => setSelected(review) }))} page={page} pages={resource.data?.last_page || 1} total={resource.data?.total || 0} loading={resource.loading} disabled={false} onPage={setPage} />
    {selected && <Dialog title="Review details" onClose={() => setSelected(null)}><DataRow label="Request" value={`#${selected.request_id}`} /><DataRow label="Client" value={selected.client_name} /><DataRow label="Rating" value={`${selected.rating_score}/5`} /><DataRow label="Submitted" value={messageDate(selected.created_at)} /><Text style={[styles.text, { color: colors.text }]}>{selected.review_comment || 'No written feedback.'}</Text></Dialog>}
  </>;
}
