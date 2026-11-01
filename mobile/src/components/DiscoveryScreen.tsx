import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useColors } from '../context/ThemeContext';
import { api } from '../lib/api';
import { isBookable, matchingWorkers, pesos, type Sort } from '../lib/discovery';
import type { Directory, Worker } from '../lib/types';
import { Brand, Button, DataRow, Dialog, Input, Message, Page, styles } from './ui';
import WorkerMap from './WorkerMap';
import BookingDialog from './BookingDialog';
import ProfileAvatar from './ProfileAvatar';

export default function DiscoveryScreen() {
  const colors = useColors();
  const [directory, setDirectory] = useState<Directory | null>(null), [saved, setSaved] = useState<number[]>([]);
  const [search, setSearch] = useState(''), [category, setCategory] = useState('All trades'), [sort, setSort] = useState<Sort>('ranking');
  const [savedOnly, setSavedOnly] = useState(false), [page, setPage] = useState(1), [selected, setSelected] = useState<Worker | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(''), [saving, setSaving] = useState<number | null>(null);
  const [booking, setBooking] = useState<Worker | null>(null);
  const version = useRef(0);
  const load = useCallback(async (signal?: AbortSignal) => {
    const current = ++version.current;
    try {
      const [workers, favorites] = await Promise.all([api.request<Directory>('/workers', { signal }), api.request<{ worker_ids: number[] }>('/client/saved-workers', { signal })]);
      if (signal?.aborted || current !== version.current) return;
      setDirectory(workers); setSaved(favorites.worker_ids.map(Number));
    } catch (e) { if (!signal?.aborted && current === version.current) setError(e instanceof Error ? e.message : 'Unable to load workers.'); }
    finally { if (!signal?.aborted && current === version.current) setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]));
  const refresh = () => { setLoading(true); setError(''); void load(); };
  const workers = useMemo(() => matchingWorkers(directory?.data || [], search, category, sort, savedOnly, saved), [directory, search, category, sort, savedOnly, saved]);
  const categories = useMemo(() => ['All trades', ...new Set((directory?.data || []).flatMap(worker => worker.skills.map(skill => skill.category_name)))], [directory]);
  const pages = Math.max(1, Math.ceil(workers.length / 2)), currentPage = Math.min(page, pages);
  const visibleWorkers = workers.slice((currentPage - 1) * 2, currentPage * 2);
  const selectMarker = useCallback((id: number) => setSelected(workers.find(worker => worker.worker_id === id) || null), [workers]);
  const toggleSaved = async (worker: Worker) => {
    if (saving !== null) return;
    setSaving(worker.worker_id); setError('');
    try {
      await api.request('/client/saved-workers/' + worker.worker_id, { method: saved.includes(worker.worker_id) ? 'DELETE' : 'PUT' });
      setSaved(previous => previous.includes(worker.worker_id) ? previous.filter(id => id !== worker.worker_id) : [...previous, worker.worker_id]);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to update saved workers.'); } finally { setSaving(null); }
  };

  return <Page refreshControl={<RefreshControl refreshing={loading && !!directory} onRefresh={refresh} tintColor={colors.primary} />}>
    <Brand subtitle="Client workspace" /><Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Find local help</Text>
    <Text style={[styles.text, { color: colors.muted }]}>Browse skilled workers around Bongabong.</Text>
    <Input label="Search workers or skills" value={search} onChangeText={value => { setSearch(value); setPage(1); }} placeholder="Plumbing, painting, a worker’s name…" autoCorrect={false} />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>{categories.map(value => <Button key={value} title={value} secondary={category !== value} onPress={() => { setCategory(value); setPage(1); }} />)}</ScrollView>
    <View style={styles.wrap}><Button title={savedOnly ? 'Show all workers' : `Saved workers (${saved.length})`} secondary={!savedOnly} onPress={() => { setSavedOnly(value => !value); setPage(1); }} />
      <Button title="Refresh workers" secondary disabled={loading} onPress={refresh} /></View>
    {!!error && <Message error>{error}</Message>}
    {loading && !directory && <ActivityIndicator size="large" color={colors.primary} />}
    {directory && <><View style={{ gap: 10 }}><Text style={[styles.label, { color: colors.text }]}>{directory.origin.label}</Text><WorkerMap workers={workers} origin={directory.origin} onSelect={selectMarker} /></View>
      <View style={styles.wrap}>{([['ranking', 'Highest ranked'], ['price', 'Lowest rate'], ['name', 'Name']] as const).map(([value, title]) => <Button key={value} title={title} secondary={sort !== value} onPress={() => { setSort(value); setPage(1); }} />)}</View>
      <Text accessibilityLiveRegion="polite" style={[styles.heading, { color: colors.text }]}>{workers.length} matching workers</Text>
      <View style={{ backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 18 }}>
        {visibleWorkers.map(worker => <View key={worker.worker_id} style={{ paddingVertical: 20, gap: 14, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <View style={[styles.row, { alignItems: 'flex-start' }]}><ProfileAvatar user={worker} size={42} label={`Profile picture for ${worker.full_name}`} />
            <View style={styles.grow}><Text style={[styles.heading, { color: colors.text }]}>{worker.full_name}</Text><Text style={[styles.small, { color: colors.muted }]}>{worker.skills.map(skill => skill.category_name).join(' · ') || 'No skills listed'}</Text></View>
          </View>
          <View style={styles.row}><Text style={[styles.label, { color: colors.text }]}>{pesos(worker.base_rate)} base rate</Text><Text style={[styles.small, { color: isBookable(worker) ? colors.success : colors.muted }]}>{isBookable(worker) ? 'Available' : 'Unavailable'}</Text></View>
          <Text style={[styles.small, { color: colors.muted }]}>{worker.rating_avg === null ? 'Not yet rated' : Number(worker.rating_avg).toFixed(1) + '/5'} · {worker.completed_jobs} completed jobs{worker.distance_km === null ? '' : ` · ${worker.distance_km} km away`}</Text>
          <Text style={[styles.small, { color: colors.muted }]}>Ranking: {worker.ranking_score}/100 · {worker.verification_status}</Text>
          <View style={styles.wrap}><Button title="View profile" accessibilityLabel={'View profile for ' + worker.full_name} onPress={() => setSelected(worker)} /><Button title={saved.includes(worker.worker_id) ? 'Unsave' : 'Save worker'} accessibilityLabel={(saved.includes(worker.worker_id) ? 'Unsave ' : 'Save ') + worker.full_name} secondary busy={saving === worker.worker_id} disabled={saving !== null} onPress={() => void toggleSaved(worker)} /></View>
        </View>)}
        {!visibleWorkers.length && <Text style={[styles.text, { color: colors.muted, paddingVertical: 22 }]}>No workers match these filters.</Text>}
      </View>
      <View style={styles.row}><Button title="Previous" secondary disabled={currentPage <= 1} onPress={() => setPage(value => value - 1)} /><Text style={[styles.small, { color: colors.text }]}>Page {currentPage} of {pages}</Text><Button title="Next" secondary disabled={currentPage >= pages} onPress={() => setPage(currentPage + 1)} /></View>
    </>}
    {selected && <Dialog title={selected.full_name} onClose={() => setSelected(null)}>
      <ProfileAvatar user={selected} label={`Profile picture for ${selected.full_name}`} />
      <Text style={[styles.text, { color: colors.text }]}>{selected.bio || 'No biography provided.'}</Text>
      <DataRow label="Skills" value={selected.skills.map(skill => skill.category_name).join(', ') || 'Not listed'} /><DataRow label="Base rate" value={pesos(selected.base_rate)} />
      <DataRow label="Verification" value={selected.verification_status} /><DataRow label="Availability" value={isBookable(selected) ? 'Available' : 'Unavailable'} />
      <DataRow label="Experience" value={`${selected.years_experience} years`} /><DataRow label="Completed jobs" value={selected.completed_jobs} /><DataRow label="Ranking score" value={`${selected.ranking_score}/100`} />
      <Button title={saved.includes(selected.worker_id) ? 'Unsave worker' : 'Save worker'} secondary disabled={saving !== null} onPress={() => void toggleSaved(selected)} />
      <Button title="Book request" disabled={!isBookable(selected) || !selected.skills.length} onPress={() => { setBooking(selected); setSelected(null); }} />
    </Dialog>}
    {booking && <BookingDialog key={booking.worker_id} worker={booking} onClose={() => setBooking(null)} />}
  </Page>;
}
