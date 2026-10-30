import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Landing from '../pages/Landing';
import Login from '../pages/Login';
import ProfileSettingsPanel from './ProfileSettingsPanel';
import AppearanceProvider, { defaultPalette, contrast, themeVariables, useAppearance } from './AppearanceProvider';
import AppearanceSettings from './AppearanceSettings';
import api from '../api/axios';

jest.mock('../api/axios', () => ({ get:jest.fn(), patch:jest.fn(), put:jest.fn(), post:jest.fn(), delete:jest.fn() }));
jest.mock('react-router-dom', () => ({ MemoryRouter:({ children }) => children, Link:({ to, children, ...props }) => <a href={to} {...props}>{children}</a>, useNavigate:() => jest.fn() }));
const user = { full_name:'Alice Worker', email:'alice@example.test', contact_number:'09123456789', avatar_url:null };
beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockImplementation(url => Promise.resolve({ data:url === '/api/appearance' ? { palette:defaultPalette, revision:0 } : url === '/api/account/profile' ? { user } : { location:null } }));
  URL.createObjectURL = jest.fn(() => 'blob:picture'); URL.revokeObjectURL = jest.fn();
});

test('landing and login are separate and each has one registration link', () => {
  const landing = render(<MemoryRouter><Landing /></MemoryRouter>);
  expect(screen.getByRole('heading', { level:1 })).toHaveTextContent('A helping hand');
  expect(document.querySelectorAll('a[href="/register"]')).toHaveLength(1);
  expect(screen.getByRole('link', { name:'Log in' })).toHaveAttribute('href', '/login');
  expect(screen.queryByLabelText('Email address')).not.toBeInTheDocument();
  landing.unmount();
  render(<MemoryRouter><Login /></MemoryRouter>);
  expect(screen.getByLabelText('Email address')).toBeInTheDocument();
  expect(document.querySelectorAll('a[href="/register"]')).toHaveLength(1);
  expect(screen.getByRole('link', { name:'Back to home' })).toHaveAttribute('href', '/');
});

test.each(['client','worker','admin'])('%s settings use a table and edit profile in a modal', async role => {
  api.patch.mockResolvedValue({ data:{ message:'Profile updated' } });
  render(<ProfileSettingsPanel role={role} />);
  expect(await screen.findByRole('table', { name:'Account settings' })).toBeInTheDocument();
  expect(screen.queryByLabelText('Full name')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name:'Edit profile' }));
  expect(screen.getByRole('dialog', { name:'Edit profile' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Contact number'), { target:{ value:'09999999999' } });
  fireEvent.click(screen.getByRole('button', { name:'Save profile' }));
  await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/api/account/profile', { full_name:user.full_name, contact_number:'09999999999' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(Boolean(screen.queryByRole('button', { name:'Edit address' }))).toBe(role === 'client');
});

test('picture upload sends multipart data, updates the avatar, and can be removed', async () => {
  api.post.mockImplementation(async () => { api.get.mockResolvedValue({ data:{ user:{ ...user, avatar_url:'http://localhost:8000/api/profile-photos/1?v=one' } } }); return { data:{ message:'Profile picture updated.' } }; });
  api.delete.mockResolvedValue({ data:{ message:'Profile picture removed.' } });
  render(<ProfileSettingsPanel role="worker" />);
  fireEvent.click(await screen.findByRole('button', { name:'Change picture' }));
  const file = new File(['png'], 'face.png', { type:'image/png' });
  fireEvent.change(screen.getByLabelText('Choose picture'), { target:{ files:[file] } });
  fireEvent.click(screen.getByRole('button', { name:'Save picture' }));
  await waitFor(() => expect(api.post).toHaveBeenCalledWith('/api/account/photo', expect.any(FormData)));
  expect(api.post.mock.calls[0][1].get('photo')).toBe(file);
  await screen.findByText('Profile picture updated.');
  fireEvent.click(screen.getByRole('button', { name:'Change picture' }));
  fireEvent.click(screen.getByRole('button', { name:'Remove picture' }));
  await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/api/account/photo'));
});

test('invalid pictures are rejected and server errors keep the edit modal open', async () => {
  api.patch.mockRejectedValue({ response:{ data:{ errors:{ contact_number:['Enter a valid contact.'] } } } });
  render(<ProfileSettingsPanel role="worker" />);
  fireEvent.click(await screen.findByRole('button', { name:'Change picture' }));
  fireEvent.change(screen.getByLabelText('Choose picture'), { target:{ files:[new File(['svg'], 'face.svg', { type:'image/svg+xml' })] } });
  expect(screen.getByRole('alert')).toHaveTextContent('Choose a JPEG');
  expect(screen.getByRole('button', { name:'Save picture' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name:'Close review' }));
  fireEvent.click(screen.getByRole('button', { name:'Edit profile' }));
  fireEvent.click(screen.getByRole('button', { name:'Save profile' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Enter a valid contact.');
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

function ThemeHarness() { const appearance = useAppearance(); return <><output aria-label="Current primary">{appearance.palette.primary}</output><AppearanceSettings onBusyChange={() => {}} onSaved={() => {}} /></>; }
test('palette preview stays local until a successful save, then applies system variables', async () => {
  api.put.mockImplementation(async (url, data) => ({ data:{ ...data, revision:1, message:'System colors saved.' } }));
  render(<AppearanceProvider><ThemeHarness /></AppearanceProvider>);
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/appearance', expect.anything()));
  fireEvent.change(screen.getByLabelText('Primary'), { target:{ value:'#6543ab' } });
  expect(screen.getByLabelText('Current primary')).toHaveTextContent(defaultPalette.primary);
  expect(document.documentElement.style.getPropertyValue('--theme-primary')).toBe(defaultPalette.primary);
  expect(screen.getByLabelText('Color preview').style.getPropertyValue('--theme-primary')).toBe('#6543ab');
  fireEvent.change(screen.getByLabelText('Reason'), { target:{ value:'New system appearance' } });
  fireEvent.click(screen.getByRole('button', { name:'Save system colors' }));
  await waitFor(() => expect(document.documentElement.style.getPropertyValue('--theme-primary')).toBe('#6543ab'));
  expect(api.put).toHaveBeenCalledWith('/api/admin/appearance', expect.objectContaining({ revision:0, reason:'New system appearance', palette:expect.objectContaining({ primary:'#6543ab' }) }));
});

test('palette storage changes update another open dashboard', async () => {
  render(<AppearanceProvider><ThemeHarness /></AppearanceProvider>);
  await waitFor(() => expect(document.documentElement.style.getPropertyValue('--theme-primary')).toBe(defaultPalette.primary));
  fireEvent(window, new StorageEvent('storage', { key:'hanaply-appearance', newValue:JSON.stringify({ revision:2, palette:{ ...defaultPalette, primary:'#225588' } }) }));
  expect(await screen.findByLabelText('Current primary')).toHaveTextContent('#225588');
  expect(document.documentElement.style.getPropertyValue('--theme-primary')).toBe('#225588');
});

test.each([defaultPalette, { ...defaultPalette, primary:'#f8cc55', surface:'#202530', background:'#151820', text:'#f4f6fc', muted:'#b7c0d0' }])('derived button and status text stay readable', palette => {
  const vars = themeVariables(palette);
  expect(contrast(vars['--theme-on-primary'], palette.primary)).toBeGreaterThanOrEqual(4.5);
  for (const key of ['success','warning','danger','info']) expect(contrast(vars[`--theme-${key}-ink`], vars[`--theme-${key}-soft`])).toBeGreaterThanOrEqual(4.5);
});
