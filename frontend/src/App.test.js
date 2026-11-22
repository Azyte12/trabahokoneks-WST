import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import WorkerOnboardingPanel from './components/WorkerOnboardingPanel';
import api from './api/axios';

jest.mock('./api/axios', () => ({ get: jest.fn(), put: jest.fn(), patch: jest.fn(), post: jest.fn() }));

const onboarding = {
  worker: { verification_status: 'Pending', is_available: false, bio: 'Local electrician', base_rate: 500, operating_radius_km: 10, years_experience: 2, latitude: 12.75, longitude: 121.49 },
  skills: [1], categories: [{ category_id: 1, category_name: 'Electrical' }], documents: [], is_complete: true, has_approved_identity: false,
};
beforeEach(() => { jest.clearAllMocks(); api.get.mockResolvedValue({ data: onboarding }); });

test('pending worker sees onboarding and cannot enable booking availability', async () => {
  render(<WorkerOnboardingPanel />);
  expect(await screen.findByText('Verification: Pending')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start accepting bookings' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Edit service profile' }));
  expect(screen.getByLabelText('Electrical')).toBeChecked();
});

test('saving service profile sends coordinates and selected skills', async () => {
  api.put.mockResolvedValue({ data: { message: 'Service profile saved.' } });
  render(<WorkerOnboardingPanel />);
  await screen.findByText('Verification: Pending');
  fireEvent.click(screen.getByRole('button', { name: 'Edit service profile' }));
  fireEvent.change(screen.getByLabelText('Base rate (PHP)'), { target: { value: '600' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save service profile' }));
  await waitFor(() => expect(api.put).toHaveBeenCalledWith('/api/worker/onboarding', expect.objectContaining({ base_rate: '600', latitude: 12.75, skills: [1] })));
  expect(await screen.findByRole('status')).toHaveTextContent('Service profile saved.');
});

test('verified worker can enable bookings and sees API errors', async () => {
  api.get.mockResolvedValue({ data: { ...onboarding, worker: { ...onboarding.worker, verification_status: 'Verified' }, has_approved_identity: true } });
  api.patch.mockRejectedValue({ response: { data: { errors: { is_available: ['Verification changed.'] } } } });
  render(<WorkerOnboardingPanel />);
  const button = await screen.findByRole('button', { name: 'Start accepting bookings' });
  expect(button).toBeEnabled(); fireEvent.click(button);
  fireEvent.click(screen.getByRole('button', { name: 'Accept bookings' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Verification changed.');
});

test('worker can specify custom other jobs when editing service profile', async () => {
  api.put.mockResolvedValue({ data: { message: 'Service profile saved.' } });
  render(<WorkerOnboardingPanel />);
  await screen.findByText('Verification: Pending');
  fireEvent.click(screen.getByRole('button', { name: 'Edit service profile' }));
  fireEvent.click(screen.getByLabelText('Other (specify job or service)'));
  fireEvent.change(screen.getByLabelText('Other jobs or services'), { target: { value: 'Solar Panel Cleaning, CCTV Repair' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save service profile' }));
  await waitFor(() => expect(api.put).toHaveBeenCalledWith('/api/worker/onboarding', expect.objectContaining({
    skills: [1],
    other_skills: ['Solar Panel Cleaning', 'CCTV Repair'],
  })));
});
