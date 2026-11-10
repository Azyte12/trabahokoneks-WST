import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import InstallAppButton, { InstallAppProvider } from './InstallAppButton';

beforeEach(()=>{
  window.matchMedia=jest.fn(()=>({matches:false,addEventListener:jest.fn(),removeEventListener:jest.fn()}));
});

test('provides home screen instructions when the browser cannot prompt',()=>{
  render(<InstallAppProvider><InstallAppButton /></InstallAppProvider>);
  fireEvent.click(screen.getByRole('button',{name:'Install Hanaply'}));
  expect(screen.getByRole('dialog',{name:'Add Hanaply to your phone'})).toBeInTheDocument();
  expect(screen.getByText(/An internet connection is required/)).toBeInTheDocument();
  expect(screen.getByText(/Add to Home Screen/)).toBeInTheDocument();
});

test('uses a one-time browser prompt and hides after installation',async()=>{
  render(<InstallAppProvider><InstallAppButton /></InstallAppProvider>);
  const event=new Event('beforeinstallprompt',{cancelable:true});
  event.prompt=jest.fn().mockResolvedValue(undefined);
  event.userChoice=Promise.resolve({outcome:'dismissed'});
  act(()=>window.dispatchEvent(event));
  expect(event.defaultPrevented).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'Install Hanaply'}));
  await waitFor(()=>expect(screen.getByRole('button',{name:'Install Hanaply'})).toBeEnabled());
  expect(event.prompt).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Install Hanaply'}));
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(event.prompt).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button',{name:'Got it'}));
  act(()=>window.dispatchEvent(new Event('appinstalled')));
  expect(screen.queryByRole('button',{name:'Install Hanaply'})).not.toBeInTheDocument();
});

test('does not offer installation when already running standalone',()=>{
  window.matchMedia.mockReturnValue({matches:true,addEventListener:jest.fn(),removeEventListener:jest.fn()});
  render(<InstallAppProvider><InstallAppButton /></InstallAppProvider>);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
