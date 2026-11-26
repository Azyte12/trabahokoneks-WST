import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { useParams } from 'react-router-dom';
import ClientDashboard from './ClientDashboard';
import api from '../api/axios';

jest.mock('react-router-dom', () => ({ useNavigate: () => jest.fn(), useParams: jest.fn() }));
jest.mock('../components/WorkerMap', () => () => <div>Worker map</div>);
jest.mock('../components/ClientCheckoutPanel', () => () => <div>Sandbox checkout panel</div>);
jest.mock('../components/OperationsPanel', () => ({ section }) => <div>Section: {section}</div>);
jest.mock('../api/axios', () => ({ get: jest.fn(), post: jest.fn() }));

beforeEach(() => { api.get.mockImplementation(url => Promise.resolve({ data: url.includes('saved-workers') ? { worker_ids: [] } : { data: [], total: 0 } })); });

test('worker name opens a bio dialog without enabling an unavailable booking', async () => {
  useParams.mockReturnValue({section:'dashboard'});
  api.get.mockImplementation(url=>Promise.resolve({data:url.includes('saved-workers')?{worker_ids:[]}:{data:[{worker_id:18,full_name:'Alice',bio:'Experienced local carpenter',verification_status:'Pending',is_available:false,skills:[{category_id:1,category_name:'Carpentry'}]}]}}));
  render(<ClientDashboard />);
  const name=await screen.findByRole('button',{name:'Alice'});name.focus();fireEvent.click(name);
  const dialog=screen.getByRole('dialog',{name:'Alice'});
  expect(within(dialog).getByText('Experienced local carpenter')).toBeInTheDocument();
  expect(within(dialog).getByRole('button',{name:'Booking unavailable'})).toBeDisabled();
  fireEvent.keyDown(document,{key:'Escape'});
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Alice'})).toHaveFocus();
});

test('logout waits for confirmation and cancellation keeps the session', async () => {
  api.post.mockClear();api.post.mockResolvedValue({data:{}});
  useParams.mockReturnValue({section:'messages'});render(<ClientDashboard />);
  fireEvent.click(screen.getByRole('button',{name:/Log out/}));
  expect(api.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Stay signed in'}));
  expect(api.post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:/Log out/}));
  fireEvent.click(screen.getByRole('button',{name:'Yes, log out'}));
  await waitFor(()=>expect(api.post).toHaveBeenCalledWith('/logout'));
  expect(api.post).toHaveBeenCalledTimes(1);
});

test('Client payments renders the checkout panel directly', async () => {
  useParams.mockReturnValue({ section: 'payments' });
  render(<ClientDashboard />);
  expect(await screen.findByText('Sandbox checkout panel')).toBeInTheDocument();
});

test('Client requests passes a section name to the operations panel', async () => {
  useParams.mockReturnValue({ section: 'requests' });
  render(<ClientDashboard />);
  expect(await screen.findByText('Section: My Requests')).toBeInTheDocument();
});

test('unverified Workers cannot be booked and technical database copy is absent', async () => {
  useParams.mockReturnValue({section:'dashboard'});
  api.get.mockImplementation(url=>Promise.resolve({data:url.includes('saved-workers')?{worker_ids:[]}:{data:[{worker_id:18,full_name:'Pending Worker',verification_status:'Pending',is_available:false,base_rate:0,skills:[]}],total:1}}));
  render(<ClientDashboard />);
  expect(await screen.findByRole('button',{name:'Awaiting verification'})).toBeDisabled();
  expect(screen.getByText(/Ranking score: Awaiting Admin verification/)).toBeInTheDocument();
  expect(screen.queryByLabelText('Recommended worker')).not.toBeInTheDocument();
  expect(screen.queryByText(/live database/i)).not.toBeInTheDocument();
  expect(screen.queryByText(/live profile status/i)).not.toBeInTheDocument();
});

test('recommends the best verified available worker for a selected job category and natural-language service query', async () => {
  useParams.mockReturnValue({section:'dashboard'});
  api.get.mockImplementation(url=>Promise.resolve({data:url.includes('saved-workers')?{worker_ids:[]}:{data:[
    {worker_id:21,full_name:'Ramon Plumber',verification_status:'Verified',is_available:true,base_rate:450,ranking_score:82.5,starting_rank_applied:false,distance_km:1.4,operating_radius_km:10,skills:[{category_id:2,category_name:'Plumbing',completed_jobs:6,rating_avg:4.9,years_experience:5}]},
    {worker_id:22,full_name:'Ben Electrician',verification_status:'Verified',is_available:true,base_rate:500,ranking_score:88.0,starting_rank_applied:false,distance_km:2.0,operating_radius_km:10,skills:[{category_id:1,category_name:'Electrical',completed_jobs:8,rating_avg:5.0,years_experience:6},{category_id:2,category_name:'Plumbing',completed_jobs:0,rating_avg:null,years_experience:0}]}
  ],total:2}}));
  render(<ClientDashboard />);
  const recommendBox = await screen.findByLabelText('Recommended worker');
  expect(within(recommendBox).getByText('Ben Electrician')).toBeInTheDocument();

  // Clicking Plumbing recommends Ramon Plumber because of his 6 completed Plumbing jobs & 4.9 Plumbing rating, even though Ben has a higher overall ranking_score from Electrical!
  fireEvent.click(screen.getByRole('button', { name: 'Plumbing' }));
  expect(within(screen.getByLabelText('Recommended worker')).getByText(/Recommended best match for Plumbing/)).toBeInTheDocument();
  expect(within(screen.getByLabelText('Recommended worker')).getByText('Ramon Plumber')).toBeInTheDocument();
  expect(within(screen.getByLabelText('Recommended worker')).getByText(/6 completed Plumbing jobs/)).toBeInTheDocument();

  // Reset to All trades and type a natural-language plumbing issue ("leaking faucet")
  fireEvent.click(screen.getByRole('button', { name: 'All trades' }));
  fireEvent.change(screen.getByLabelText('Search workers by name or service'), { target: { value: 'leaking faucet' } });
  expect(within(screen.getByLabelText('Recommended worker')).getByText(/Recommended best match for Plumbing \(leaking faucet\)/)).toBeInTheDocument();
  expect(within(screen.getByLabelText('Recommended worker')).getByText('Ramon Plumber')).toBeInTheDocument();
});

test('AI ML recommender uses trained review sentiment and learned feedback keywords to recommend the best worker for a client query', async () => {
  useParams.mockReturnValue({ section: 'dashboard' });
  api.get.mockImplementation(url => Promise.resolve({
    data: url.includes('saved-workers')
      ? { worker_ids: [] }
      : {
          data: [
            {
              worker_id: 31,
              full_name: 'General Electrician A',
              verification_status: 'Verified',
              is_available: true,
              base_rate: 500,
              ranking_score: 84.0,
              skills: [{ category_id: 1, category_name: 'Electrical Repair', completed_jobs: 3, rating_avg: 4.5, years_experience: 3 }],
              ml_profile: {
                trained_on_reviews: 3,
                bayesian_rating: 4.35,
                sentiment_score: 76,
                sentiment_label: 'Positive',
                strength_highlights: ['good'],
                learned_terms: { outlet: 2.2 },
                category_posteriors: {},
              },
            },
            {
              worker_id: 32,
              full_name: 'Breaker Specialist Marco',
              verification_status: 'Verified',
              is_available: true,
              base_rate: 500,
              ranking_score: 82.0,
              skills: [{ category_id: 1, category_name: 'Electrical Repair', completed_jobs: 4, rating_avg: 5.0, years_experience: 4 }],
              ml_profile: {
                trained_on_reviews: 4,
                bayesian_rating: 4.88,
                sentiment_score: 96,
                sentiment_label: 'Highly Positive',
                strength_highlights: ['professional', 'fast'],
                learned_terms: { breaker: 6.0, panel: 4.5, rewiring: 3.5 },
                category_posteriors: { 1: { bayesian_rating: 4.88, sentiment_score: 96 } },
              },
            },
          ],
          total: 2,
        },
  }));
  render(<ClientDashboard />);
  const recommendBox = await screen.findByLabelText('Recommended worker');
  fireEvent.change(screen.getByLabelText('Search workers by name or service'), { target: { value: 'tripping breaker panel' } });
  expect(within(recommendBox).getByText('Breaker Specialist Marco')).toBeInTheDocument();
  expect(within(recommendBox).getByText(/AI Sentiment: 96% Highly Positive/)).toBeInTheDocument();
  expect(within(recommendBox).getByText(/Past reviews mention "breaker, panel"/)).toBeInTheDocument();
});

test('Client portal does not expose a Subscription plan tab (subscriptions are Worker-only)', async () => {
  useParams.mockReturnValue({ section: 'dashboard' });
  render(<ClientDashboard />);
  await screen.findByText('0 matching workers');
  expect(screen.queryByRole('button', { name: /Subscription plan/i })).not.toBeInTheDocument();
});

test('Client can post an open job request that notifies workers offering the selected service', async () => {
  useParams.mockReturnValue({ section: 'dashboard' });
  api.get.mockImplementation(url => Promise.resolve({
    data: url.includes('saved-workers')
      ? { worker_ids: [] }
      : url.includes('client/address')
        ? { location: { address_details: 'Purok 2', barangay: 'Poblacion', municipality: 'Bongabong', province: 'Oriental Mindoro' } }
        : {
            data: [
              { worker_id: 21, full_name: 'Ramon Plumber', verification_status: 'Verified', is_available: true, base_rate: 450, ranking_score: 82.5, skills: [{ category_id: 2, category_name: 'Plumbing' }] },
              { worker_id: 22, full_name: 'Carlo Plumber', verification_status: 'Verified', is_available: true, base_rate: 500, ranking_score: 80.0, skills: [{ category_id: 2, category_name: 'Plumbing' }] },
            ],
            total: 2,
          },
  }));
  api.post.mockResolvedValue({
    data: {
      message: 'Job request posted! Notified 2 verified Plumbing workers.',
      request_id: 99,
      notified_workers_count: 2,
      category_name: 'Plumbing',
    },
  });

  render(<ClientDashboard />);
  const postBtn = await screen.findByRole('button', { name: '+ Post a job request' });
  fireEvent.click(postBtn);

  const dialog = await screen.findByRole('dialog', { name: 'Post a job request' });
  expect(within(dialog).getByText(/Service notification target: Plumbing \(2 verified workers will be notified\)/)).toBeInTheDocument();

  fireEvent.change(within(dialog).getByLabelText('Preferred schedule'), { target: { value: '2026-12-15T09:00' } });
  fireEvent.change(within(dialog).getByLabelText('Estimated budget (PHP, optional)'), { target: { value: '550' } });
  fireEvent.change(within(dialog).getByLabelText('Job description'), { target: { value: 'Replace broken kitchen faucet and inspect sink trap' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Post job & notify workers' }));

  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/client/requests', expect.objectContaining({
    category_id: 2,
    budget_amount: 550,
    job_description: 'Replace broken kitchen faucet and inspect sink trap',
  })));
});
