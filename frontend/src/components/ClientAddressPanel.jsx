import { useEffect, useState } from 'react';
import api from '../api/axios';
import LoadingSkeleton from './LoadingSkeleton';
import LocationPickerModal, { locationPoint } from './LocationPickerModal';

export default function ClientAddressPanel({ embedded = false, onSaved, onBusyChange = () => {} }) {
  const [form, setForm] = useState({ address_details: '', barangay: '', municipality: 'Bongabong', province: 'Oriental Mindoro', latitude: '', longitude: '' });
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [pickingLocation, setPickingLocation] = useState(false);
  const [pinConfirmed, setPinConfirmed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.get('/api/client/address', { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted && data.location) {
          setForm(data.location);
          if (locationPoint(data.location)) setPinConfirmed(true);
        }
      })
      .catch(e => { if (!controller.signal.aborted) setError(e.response?.data?.message || e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const formattedAddress = [form.address_details, form.barangay && `Barangay ${form.barangay}`, form.municipality, form.province]
    .filter(Boolean)
    .join(', ');

  async function save(e) {
    e.preventDefault();
    if (!locationPoint(form)) {
      setPickingLocation(true);
      return;
    }
    setBusy(true); onBusyChange(true); setError(''); setNotice('');
    try {
      const response = await api.put('/api/client/address', form);
      setNotice(response.data.message);
      onSaved?.(response.data.message);
    } catch (e) {
      setError(e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : e.response?.data?.message || e.message);
    } finally {
      setBusy(false); onBusyChange(false);
    }
  }

  if (loading) return <LoadingSkeleton variant="form" label="Loading address…" />;
  const currentPoint = locationPoint(form);

  return (
    <>
      <form className={embedded ? 'ho-form' : 'ho-card ho-form'} onSubmit={save}>
        {!embedded && <h3>Default service address</h3>}
        {error && <p role="alert" className="ho-error">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <p className="ho-muted">Enter your address below, then pinpoint it on the map to confirm the exact location is accurate.</p>
        {[['address_details', 'Street / house / landmark'], ['barangay', 'Barangay'], ['municipality', 'Municipality'], ['province', 'Province']].map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              required
              maxLength={key === 'address_details' ? 255 : 100}
              value={form[key]}
              onChange={e => {
                setForm({ ...form, [key]: e.target.value });
                setPinConfirmed(false);
              }}
            />
          </label>
        ))}

        <section className="ho-location-summary">
          <div>
            <h3>Map pinpoint confirmation</h3>
            <p>
              {currentPoint
                ? `${pinConfirmed ? 'Confirmed pin' : 'Current pin'}: ${currentPoint.latitude.toFixed(6)}, ${currentPoint.longitude.toFixed(6)}`
                : 'No map pin confirmed yet. Click "Pinpoint address on map" to locate your address and confirm its accuracy.'}
            </p>
          </div>
          <button
            type="button"
            className="ho-button-secondary"
            disabled={busy || loading}
            onClick={() => { setError(''); setPickingLocation(true); }}
          >
            {currentPoint ? 'Verify or adjust pin on map' : 'Pinpoint address on map'}
          </button>
        </section>

        <div className="ho-actions">
          <button disabled={busy || loading || !currentPoint}>Save service address</button>
        </div>
      </form>
      {pickingLocation && (
        <LocationPickerModal
          value={form}
          initialAddress={formattedAddress}
          onClose={() => setPickingLocation(false)}
          onConfirm={point => {
            setForm(prev => ({ ...prev, latitude: point.latitude, longitude: point.longitude }));
            setPinConfirmed(true);
            setPickingLocation(false);
          }}
        />
      )}
    </>
  );
}
