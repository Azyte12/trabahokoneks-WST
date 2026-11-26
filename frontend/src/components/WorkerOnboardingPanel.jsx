import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api/axios';
import LocationPickerModal, { locationPoint } from './LocationPickerModal';
import PortalModal from './PortalModal';
import useConfirmation from './useConfirmation';
import LoadingSkeleton from './LoadingSkeleton';
import { StatusBadge } from './AdminVerificationPanel';

const message = e => e.response?.data?.errors ? Object.values(e.response.data.errors).flat().join(' ') : e.response?.data?.message || e.message;

export default function WorkerOnboardingPanel() {
  const [data, setData] = useState(null), [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [file, setFile] = useState(null), [documentType, setDocumentType] = useState('Government ID');
  const [otherChecked, setOtherChecked] = useState(false), [otherSkillsText, setOtherSkillsText] = useState('');
  const [serviceAddress, setServiceAddress] = useState('Bongabong, Oriental Mindoro');
  const [pickingLocation, setPickingLocation] = useState(false);
  const [modal, setModal] = useState(null);
  const [activeTab, setActiveTab] = useState('overview');
  const hasInitializedDocType = useRef(false);
  const sectionRefs = {
    overview: useRef(null),
    services: useRef(null),
    location: useRef(null),
  };
  const { confirm, confirmation } = useConfirmation();

  const load = useCallback(async (signal) => {
    const { data } = await api.get('/api/worker/onboarding', { signal });
    if (signal?.aborted) return;
    setData(data);
    setForm({
      bio: data.worker.bio || '',
      base_rate: data.worker.base_rate ?? '',
      operating_radius_km: data.worker.operating_radius_km ?? 10,
      years_experience: data.worker.years_experience ?? '',
      latitude: data.worker.latitude ?? '',
      longitude: data.worker.longitude ?? '',
      skills: data.skills.map(Number),
    });
    setOtherChecked(false);
    setOtherSkillsText('');
    if (!hasInitializedDocType.current) {
      hasInitializedDocType.current = true;
      const hasGovId = (data.documents || []).some(d => d.document_type === 'Government ID');
      setDocumentType(hasGovId ? 'Background clearance' : 'Government ID');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch(e => { if (!controller.signal.aborted) setError(message(e)); });
    return () => controller.abort();
  }, [load]);

  function openProfileModal(targetTab = 'overview') {
    setError('');
    setActiveTab(targetTab);
    setModal('profile');
    setTimeout(() => {
      const node = sectionRefs[targetTab]?.current;
      if (node && typeof node.scrollIntoView === 'function') {
        node.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
  }

  function jumpToSection(tabKey) {
    setActiveTab(tabKey);
    const node = sectionRefs[tabKey]?.current;
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function act(action) {
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await action();
      await load();
      setNotice(response.data.message || 'Availability updated.');
      setModal(null);
      setFile(null);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function availability() {
    const stopping = Boolean(data.worker.is_available);
    if (!await confirm({
      title: stopping ? 'Stop accepting bookings?' : 'Start accepting bookings?',
      message: stopping
        ? 'Clients will not be able to send new bookings. Your existing jobs will stay in your workspace.'
        : 'Your verified profile will be available for new client bookings.',
      label: stopping ? 'Stop bookings' : 'Accept bookings',
    })) return;
    act(() => api.patch('/api/worker/availability', { is_available: !stopping }));
  }

  async function saveProfile(event) {
    event.preventDefault();
    if (data.worker.verification_status === 'Verified' && !await confirm({
      title: 'Submit profile changes for review?',
      message: 'Changing your service profile requires Admin review again and pauses new bookings until you are verified.',
      label: 'Save and submit for review',
    })) return;
    const customSkills = otherChecked
      ? otherSkillsText.split(',').map(s => s.trim()).filter(Boolean)
      : [];
    const payload = customSkills.length > 0 ? { ...form, other_skills: customSkills } : form;
    act(() => api.put('/api/worker/onboarding', payload));
  }

  async function download(id) {
    try {
      const response = await api.get(`/api/documents/${id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data), link = document.createElement('a');
      const extension = response.data.type === 'application/pdf' ? 'pdf' : response.data.type === 'image/png' ? 'png' : 'jpg';
      link.href = url; link.download = `document-${id}.${extension}`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setError(message(e));
    }
  }

  const parsedCustomSkills = otherChecked
    ? otherSkillsText.split(',').map(s => s.trim()).filter(Boolean)
    : [];
  const totalSelectedSkills = (form?.skills?.length || 0) + parsedCustomSkills.length;
  const skillsLimit = data?.skills_limit ?? null;
  const hasMapPin = Boolean(form && locationPoint(form));
  const selectedCategoryNames = data
    ? data.categories
        .filter(category => data.skills.map(Number).includes(Number(category.category_id)))
        .map(category => category.category_name)
    : [];

  return (
    <section className="ho-panel">
      <h2>Profile &amp; services</h2>

      {error && !modal && <p className="ho-error" role="alert">{error}</p>}
      {notice && <p className="ho-success" role="status">{notice}</p>}
      {!data && !error && <LoadingSkeleton variant="profile" label="Loading service profile…" />}

      {data && (
        <>
          <div className="ho-profile-status ho-worker-status-card">
            <div className="ho-worker-status-top">
              <div>
                <strong>Verification: {data.worker.verification_status}</strong>
                <p>Service profile: {data.is_complete ? 'Complete' : 'Incomplete'} · Identity: {data.has_approved_identity ? 'Approved' : 'Awaiting approved Government ID'}</p>
              </div>
              <StatusBadge value={data.worker.verification_status} />
            </div>
            <p>Complete your services, upload identification and background check credentials, then wait for Admin verification to receive your automatic starting rank.</p>
            <div className="ho-onboarding-steps" aria-label="Onboarding checklist">
              <button type="button" className={`ho-step-pill ${data.worker.bio && Number(data.worker.base_rate) > 0 ? 'done' : ''}`} onClick={() => openProfileModal('overview')}>
                <span>{data.worker.bio && Number(data.worker.base_rate) > 0 ? '✓' : '1'}</span>
                <span>1. Bio &amp; Base Rate</span>
              </button>
              <button type="button" className={`ho-step-pill ${selectedCategoryNames.length > 0 ? 'done' : ''}`} onClick={() => openProfileModal('services')}>
                <span>{selectedCategoryNames.length > 0 ? '✓' : '2'}</span>
                <span>2. Services ({selectedCategoryNames.length}{skillsLimit ? `/${skillsLimit}` : ''})</span>
              </button>
              <button type="button" className={`ho-step-pill ${locationPoint(data.worker) ? 'done' : ''}`} onClick={() => openProfileModal('location')}>
                <span>{locationPoint(data.worker) ? '✓' : '3'}</span>
                <span>3. Map Location</span>
              </button>
              <button type="button" className={`ho-step-pill ${data.has_approved_identity ? 'done' : ''}`} onClick={() => { setError(''); setModal('documents'); }}>
                <span>{data.has_approved_identity ? '✓' : '4'}</span>
                <span>4. ID &amp; Clearances ({data.documents.length})</span>
              </button>
            </div>
          </div>

          <div className="ho-table-wrap">
            <table className="ho-data-table ho-settings-table">
              <caption className="ho-sr-only">Worker profile and services settings</caption>
              <thead>
                <tr>
                  <th scope="col">Setting</th>
                  <th scope="col">Details</th>
                  <th scope="col" className="ho-cell-actions">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Service profile</th>
                  <td>
                    {data.worker.bio || 'Tell clients about your work.'}
                    <small>Base rate: ₱{Number(data.worker.base_rate || 0).toLocaleString('en-PH')} · {data.worker.years_experience || 0} years of experience</small>
                  </td>
                  <td className="ho-cell-actions">
                    <button className="ho-button-secondary" onClick={() => openProfileModal('overview')}>Edit service profile</button>
                  </td>
                </tr>
                <tr>
                  <th scope="row">Services &amp; work area</th>
                  <td>
                    {selectedCategoryNames.join(', ') || 'No services selected'}
                    <small>{locationPoint(data.worker) ? 'Map location selected' : 'Choose your location'} · {data.worker.operating_radius_km || 10} km service radius</small>
                  </td>
                  <td className="ho-cell-actions">
                    <button className="ho-button-secondary" onClick={() => openProfileModal('services')}>Edit services &amp; location</button>
                  </td>
                </tr>
                <tr>
                  <th scope="row">Verification documents</th>
                  <td>
                    {data.documents.length} uploaded
                    <small>Government ID: {data.has_approved_identity ? 'Approved' : 'Awaiting approval'}</small>
                  </td>
                  <td className="ho-cell-actions">
                    <button className="ho-button-secondary" onClick={() => { setError(''); setModal('documents'); }}>Manage documents</button>
                  </td>
                </tr>
                <tr>
                  <th scope="row">Booking availability</th>
                  <td>
                    {data.worker.is_available ? 'Accepting new bookings' : 'Not accepting bookings'}
                    <small>Requires a complete, verified profile and approved ID.</small>
                  </td>
                  <td className="ho-cell-actions">
                    <button
                      disabled={busy || (!data.worker.is_available && (data.worker.verification_status !== 'Verified' || !data.is_complete || !data.has_approved_identity))}
                      onClick={availability}
                    >
                      {data.worker.is_available ? 'Stop accepting bookings' : 'Start accepting bookings'}
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {modal === 'profile' && (
            <PortalModal title="Edit service profile" busy={busy} onClose={() => setModal(null)} wide>
              {error && <p className="ho-error" role="alert">{error}</p>}

              <nav className="ho-profile-tabs" aria-label="Service profile sections">
                <button
                  type="button"
                  className={`ho-profile-tab ${activeTab === 'overview' ? 'active' : ''}`}
                  onClick={() => jumpToSection('overview')}
                >
                  <span>1</span>
                  <div>
                    <strong>Bio &amp; Rates</strong>
                    <small>{form.base_rate ? `₱${Number(form.base_rate).toLocaleString('en-PH')}` : 'Set base rate'}</small>
                  </div>
                </button>
                <button
                  type="button"
                  className={`ho-profile-tab ${activeTab === 'services' ? 'active' : ''}`}
                  onClick={() => jumpToSection('services')}
                >
                  <span>2</span>
                  <div>
                    <strong>Services Offered</strong>
                    <small>{totalSelectedSkills} selected{skillsLimit ? ` (max ${skillsLimit})` : ''}</small>
                  </div>
                </button>
                <button
                  type="button"
                  className={`ho-profile-tab ${activeTab === 'location' ? 'active' : ''}`}
                  onClick={() => jumpToSection('location')}
                >
                  <span>3</span>
                  <div>
                    <strong>Location &amp; Radius</strong>
                    <small>{hasMapPin ? 'Pin confirmed' : 'Pin required'}</small>
                  </div>
                </button>
              </nav>

              <p className="ho-muted">Use the section tabs above to jump quickly. Save your bio, rates, skills, and work area together.</p>

              <form className="ho-form ho-profile-editor-form" onSubmit={saveProfile}>
                <section
                  ref={sectionRefs.overview}
                  className={`ho-editor-section ${activeTab === 'overview' ? 'ho-editor-section-active' : ''}`}
                  onFocus={() => setActiveTab('overview')}
                >
                  <div className="ho-editor-section-head">
                    <span className="ho-editor-step">1</span>
                    <div>
                      <h3>Service overview &amp; pricing</h3>
                      <p className="ho-muted">Describe your trade background and starting rate for on-site jobs.</p>
                    </div>
                  </div>
                  <label>
                    About your services
                    <textarea
                      required
                      maxLength={2000}
                      placeholder="Describe your specialty, tools, and typical jobs you handle…"
                      value={form.bio}
                      onChange={e => setForm({ ...form, bio: e.target.value })}
                    />
                  </label>
                  <div className="ho-field-grid2">
                    <label>
                      Base rate (PHP)
                      <input
                        required
                        type="number"
                        min={1}
                        max={1000000}
                        step="0.01"
                        value={form.base_rate}
                        onChange={e => setForm({ ...form, base_rate: e.target.value })}
                      />
                    </label>
                    <label>
                      Years of experience
                      <input
                        required
                        type="number"
                        min={0}
                        max={80}
                        step="1"
                        value={form.years_experience}
                        onChange={e => setForm({ ...form, years_experience: e.target.value })}
                      />
                    </label>
                  </div>
                </section>

                <section
                  ref={sectionRefs.services}
                  className={`ho-editor-section ${activeTab === 'services' ? 'ho-editor-section-active' : ''}`}
                  onFocus={() => setActiveTab('services')}
                >
                  <div className="ho-editor-section-head">
                    <span className="ho-editor-step">2</span>
                    <div>
                      <h3>Services offered</h3>
                      <p className="ho-muted">
                        Choose the trades you offer, or select &ldquo;Other&rdquo; to add specific jobs.
                        {skillsLimit ? ` Free Plan includes up to ${skillsLimit} categories (${totalSelectedSkills}/${skillsLimit} selected).` : ` (${totalSelectedSkills} selected)`}
                      </p>
                    </div>
                  </div>
                  <fieldset className="ho-skill-fieldset">
                    <legend>Services offered</legend>
                    <div className="ho-skill-grid">
                      {data.categories.map(category => {
                        const checked = form.skills.includes(Number(category.category_id));
                        return (
                          <label key={category.category_id} className={`ho-skill-pill ${checked ? 'checked' : ''}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={e => setForm({
                                ...form,
                                skills: e.target.checked
                                  ? [...form.skills, Number(category.category_id)]
                                  : form.skills.filter(id => id !== Number(category.category_id)),
                              })}
                            />
                            <span>{category.category_name}</span>
                          </label>
                        );
                      })}
                      <label className={`ho-skill-pill ho-skill-pill-other ${otherChecked ? 'checked' : ''}`}>
                        <input
                          type="checkbox"
                          checked={otherChecked}
                          onChange={e => {
                            setOtherChecked(e.target.checked);
                            if (!e.target.checked) setOtherSkillsText('');
                          }}
                        />
                        <span>Other (specify job or service)</span>
                      </label>
                    </div>
                  </fieldset>
                  {otherChecked && (
                    <div className="ho-other-skills-box">
                      <label>
                        Other jobs or services
                        <input
                          type="text"
                          maxLength={250}
                          placeholder="e.g. Solar Panel Cleaning, CCTV Installation"
                          value={otherSkillsText}
                          onChange={e => setOtherSkillsText(e.target.value)}
                        />
                      </label>
                      {parsedCustomSkills.length > 0 && (
                        <div className="ho-custom-tags" aria-label="Custom services preview">
                          {parsedCustomSkills.map(tag => (
                            <span key={tag} className="ho-custom-tag">+ {tag}</span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                <section
                  ref={sectionRefs.location}
                  className={`ho-editor-section ${activeTab === 'location' ? 'ho-editor-section-active' : ''}`}
                  onFocus={() => setActiveTab('location')}
                >
                  <div className="ho-editor-section-head">
                    <span className="ho-editor-step">3</span>
                    <div>
                      <h3>Work area &amp; map pinpoint</h3>
                      <p className="ho-muted">Enter your street or barangay address, pinpoint it on the map, and set your travel radius.</p>
                    </div>
                  </div>
                  <div className="ho-field-grid2">
                    <label>
                      Service address
                      <input
                        type="text"
                        maxLength={255}
                        placeholder="e.g. Barangay Anilao, Bongabong, Oriental Mindoro"
                        value={serviceAddress}
                        onChange={e => setServiceAddress(e.target.value)}
                      />
                    </label>
                    <label>
                      Service radius (km)
                      <input
                        required
                        type="number"
                        min={1}
                        max={200}
                        step="0.01"
                        value={form.operating_radius_km}
                        onChange={e => setForm({ ...form, operating_radius_km: e.target.value })}
                      />
                    </label>
                  </div>
                  <section className="ho-location-summary">
                    <div>
                      <h3>Service location</h3>
                      <p>
                        {hasMapPin
                          ? `Confirmed map pin (${Number(form.latitude).toFixed(5)}, ${Number(form.longitude).toFixed(5)}). Save your service profile to keep it.`
                          : 'Enter your service address above, then pinpoint and confirm it on the map.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="ho-button-secondary"
                      disabled={busy}
                      onClick={() => setPickingLocation(true)}
                    >
                      {hasMapPin ? 'Change location on map' : 'Choose location on map'}
                    </button>
                  </section>
                </section>

                <div className="ho-editor-footer">
                  <div className="ho-editor-summary">
                    <span>{totalSelectedSkills > 0 ? `✓ ${totalSelectedSkills} service${totalSelectedSkills === 1 ? '' : 's'}` : '○ Select at least 1 service'}</span>
                    <span>·</span>
                    <span>{hasMapPin ? '✓ Map pin confirmed' : '○ Map pin required'}</span>
                  </div>
                  <div className="ho-table-actions">
                    <button type="button" className="ho-button-secondary" disabled={busy} onClick={() => setModal(null)}>Cancel</button>
                    <button disabled={busy || (!form.skills.length && (!otherChecked || !otherSkillsText.trim())) || !hasMapPin}>
                      Save service profile
                    </button>
                  </div>
                </div>
              </form>
            </PortalModal>
          )}

          {modal === 'documents' && (
            <PortalModal title="Verification documents" busy={busy} onClose={() => { setFile(null); setModal(null); }} wide>
              {error && <p className="ho-error" role="alert">{error}</p>}
              <form
                className="ho-form"
                onSubmit={async e => {
                  e.preventDefault();
                  if (data.worker.verification_status === 'Verified' && !await confirm({
                    title: 'Upload a new document?',
                    message: 'Your profile will need Admin review again before accepting new bookings.',
                    label: 'Upload for review',
                  })) return;
                  const payload = new FormData();
                  payload.append('document_type', documentType);
                  payload.append('file', file);
                  act(() => api.post('/api/worker/documents', payload));
                }}
              >
                <h3>Private verification documents</h3>
                <p>Government ID is required. Upload background clearance or training certificates to boost your starting rank after Admin verification. JPG, PNG or PDF, up to 5 MB.</p>
                <div className="ho-field-grid2">
                  <label>
                    Document type
                    <select value={documentType} onChange={e => setDocumentType(e.target.value)}>
                      {['Government ID', 'Background clearance', 'Training certificate', 'Other supporting document'].map(type => (
                        <option key={type}>{type}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    File
                    <input required type="file" accept=".jpg,.jpeg,.png,.pdf" onChange={e => setFile(e.target.files[0])} />
                  </label>
                </div>
                <button disabled={busy || !file}>Upload for review</button>
              </form>
              <div className="ho-table-wrap">
                <table className="ho-data-table">
                  <caption className="ho-sr-only">Uploaded verification documents</caption>
                  <thead>
                    <tr>
                      <th scope="col">Document</th>
                      <th scope="col">Review status</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.documents.map(doc => (
                      <tr key={doc.document_id}>
                        <td>{doc.document_type}</td>
                        <td><StatusBadge value={doc.review_status} /></td>
                        <td>
                          <button className="ho-button-secondary" onClick={() => download(doc.document_id)}>Download</button>
                        </td>
                      </tr>
                    ))}
                    {!data.documents.length && (
                      <tr><td colSpan={3}>No documents uploaded yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </PortalModal>
          )}
        </>
      )}

      {pickingLocation && (
        <LocationPickerModal
          value={form}
          initialAddress={serviceAddress}
          onClose={() => setPickingLocation(false)}
          onConfirm={point => {
            if (point.address) setServiceAddress(point.address);
            setForm(value => ({ ...value, latitude: point.latitude, longitude: point.longitude }));
            setPickingLocation(false);
          }}
        />
      )}
      {confirmation}
    </section>
  );
}
