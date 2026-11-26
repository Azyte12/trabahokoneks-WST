import { useEffect, useRef, useState } from 'react';
import api from '../api/axios';

export default function ClientPostJobDialog({
  categories = [],
  workers = [],
  preferredCategory = '',
  initialDescription = '',
  onClose,
  onPosted,
}) {
  const dialog = useRef(null);

  // Derive category list from active worker skills + API categories if needed
  const [skillCategories, setSkillCategories] = useState(() => {
    const map = new Map();
    workers.forEach(w => {
      (w.skills || []).forEach(s => {
        if (s.category_id && s.category_name && !map.has(Number(s.category_id))) {
          map.set(Number(s.category_id), {
            category_id: Number(s.category_id),
            category_name: s.category_name,
          });
        }
      });
    });
    return Array.from(map.values());
  });

  const matchedCat = skillCategories.find(
    c =>
      preferredCategory &&
      preferredCategory !== 'All trades' &&
      String(c.category_name).toLowerCase() === String(preferredCategory).toLowerCase()
  ) || skillCategories[0];

  const [form, setForm] = useState({
    category_id: matchedCat?.category_id || '',
    service_address: '',
    scheduled_date: '',
    budget_amount: '',
    job_description: initialDescription && initialDescription.length >= 10 ? initialDescription : '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.focus();
    return () => previous?.focus();
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get('/api/skill-categories')
      .then(({ data }) => {
        if (!active) return;
        const rows = Array.isArray(data?.data) ? data.data : [];
        const list = rows
          .map(item => ({
            category_id: Number(item.category_id ?? item.id ?? item.attributes?.category_id),
            category_name: item.category_name ?? item.attributes?.category_name,
          }))
          .filter(c => c.category_id && c.category_name);
        if (list.length > 0) {
          setSkillCategories(prev => {
            const map = new Map(prev.map(c => [Number(c.category_id), c]));
            list.forEach(c => map.set(Number(c.category_id), c));
            const merged = Array.from(map.values());
            setForm(current => {
              if (current.category_id) return current;
              const match =
                merged.find(
                  c =>
                    preferredCategory &&
                    preferredCategory !== 'All trades' &&
                    String(c.category_name).toLowerCase() === String(preferredCategory).toLowerCase()
                ) || merged[0];
              return { ...current, category_id: match?.category_id || '' };
            });
            return merged;
          });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [preferredCategory]);

  useEffect(() => {
    let active = true;
    api
      .get('/api/client/address')
      .then(({ data }) => {
        if (active && data.location) {
          setForm(value => ({
            ...value,
            service_address:
              value.service_address ||
              [
                data.location.address_details,
                data.location.barangay,
                data.location.municipality,
                data.location.province,
              ]
                .filter(Boolean)
                .join(', '),
          }));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const selectedCategoryName =
    skillCategories.find(c => Number(c.category_id) === Number(form.category_id))?.category_name ||
    'selected service';

  const matchingWorkerCount = workers.filter(
    w =>
      w.verification_status === 'Verified' &&
      (w.skills || []).some(s => Number(s.category_id) === Number(form.category_id))
  ).length;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        category_id: Number(form.category_id),
        service_address: form.service_address,
        scheduled_date: new Date(form.scheduled_date).toISOString(),
        job_description: form.job_description,
      };
      if (form.budget_amount !== '' && Number(form.budget_amount) > 0) {
        payload.budget_amount = Number(form.budget_amount);
      }
      const { data } = await api.post('/api/client/requests', payload);
      onPosted(data);
    } catch (err) {
      setError(
        err.response?.data?.errors
          ? Object.values(err.response.data.errors).flat().join(' ')
          : err.response?.data?.message || 'Unable to post job request.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="ho-dialog-backdrop"
      onClick={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <section
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="post-job-title"
        className="ho-dialog"
        onKeyDown={e => {
          if (e.key === 'Escape' && !busy) onClose();
          if (e.key === 'Tab') {
            const items = dialog.current.querySelectorAll('button:not(:disabled),input,textarea,select');
            const first = items[0],
              last = items[items.length - 1];
            if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
              e.preventDefault();
              last?.focus();
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault();
              first?.focus();
            }
          }
        }}
      >
        <h2 id="post-job-title">Post a job request</h2>
        <p className="ho-muted">
          Post what you need done and Hanaply will automatically notify verified workers who offer that service.
        </p>
        {error && (
          <p role="alert" className="ho-error">
            {error}
          </p>
        )}
        <form className="ho-form" onSubmit={submit}>
          <label>
            Service needed
            <select
              required
              value={form.category_id}
              onChange={e => setForm({ ...form, category_id: e.target.value })}
            >
              {!skillCategories.length && <option value="">Select service category</option>}
              {skillCategories.map(cat => (
                <option key={cat.category_id} value={cat.category_id}>
                  {cat.category_name}
                </option>
              ))}
            </select>
          </label>
          {form.category_id && (
            <div className="ho-sub-modal-summary" role="note">
              <strong>
                🔔 Service notification target: {selectedCategoryName}
                {matchingWorkerCount > 0
                  ? ` (${matchingWorkerCount} verified ${matchingWorkerCount === 1 ? 'worker' : 'workers'} will be notified)`
                  : ' (all verified workers in this service will be notified)'}
              </strong>
              <p>
                Matching workers will receive an instant notification and can accept or send you a quote.
              </p>
            </div>
          )}
          <div className="ho-field-grid2">
            <label>
              Preferred schedule
              <input
                required
                type="datetime-local"
                value={form.scheduled_date}
                onChange={e => setForm({ ...form, scheduled_date: e.target.value })}
              />
            </label>
            <label>
              Estimated budget (PHP, optional)
              <input
                type="number"
                min="1"
                max="1000000"
                step="0.01"
                placeholder="e.g. 500.00"
                value={form.budget_amount}
                onChange={e => setForm({ ...form, budget_amount: e.target.value })}
              />
            </label>
          </div>
          <label>
            Service address
            <input
              required
              maxLength={255}
              placeholder="Street / Purok, Barangay, Bongabong, Oriental Mindoro"
              value={form.service_address}
              onChange={e => setForm({ ...form, service_address: e.target.value })}
            />
          </label>
          <label>
            Job description
            <textarea
              required
              minLength={10}
              maxLength={3000}
              placeholder="Describe the repair or service needed so matching workers can prepare an accurate quote…"
              value={form.job_description}
              onChange={e => setForm({ ...form, job_description: e.target.value })}
            />
          </label>
          <div className="ho-actions">
            <button type="button" className="ho-button-secondary" disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button disabled={busy || !form.category_id}>
              {busy ? 'Posting & notifying workers…' : 'Post job & notify workers'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
