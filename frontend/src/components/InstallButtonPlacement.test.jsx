import { fireEvent, render, screen } from '@testing-library/react';
import Landing from '../pages/Landing';
import ClientDashboard from '../pages/ClientDashboard';
import PortalDashboard from './PortalDashboard';
import api from '../api/axios';

jest.mock('react-router-dom',()=>({Link:({to,children,...props})=><a href={to} {...props}>{children}</a>,useNavigate:()=>jest.fn(),useParams:()=>({section:'dashboard'})}));
jest.mock('./WorkerMap',()=>()=> <div>Map</div>);
jest.mock('./PortalOverview',()=>()=> <div>Dashboard ready</div>);
jest.mock('../api/axios',()=>({get:jest.fn()}));
beforeEach(()=>{api.get.mockImplementation(url=>Promise.resolve({data:url.includes('saved-workers')?{worker_ids:[]}:{data:[]}}));});

test('landing page offers exactly one install button and its home screen instructions',()=>{
  render(<Landing />);
  expect(screen.getAllByRole('button',{name:'Install Hanaply'})).toHaveLength(1);
  fireEvent.click(screen.getByRole('button',{name:'Install Hanaply'}));
  expect(screen.getByRole('dialog',{name:'Add Hanaply to your phone'})).toBeInTheDocument();
});

test('Client portal does not offer the landing page install button',async()=>{
  render(<ClientDashboard />);
  await screen.findByText('0 matching workers');
  expect(screen.queryByRole('button',{name:'Install Hanaply'})).not.toBeInTheDocument();
});

test.each(['worker','admin'])('%s portal does not offer the landing page install button',role=>{
  render(<PortalDashboard role={role} />);
  expect(screen.getByText('Dashboard ready')).toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Install Hanaply'})).not.toBeInTheDocument();
});

test('worker portal uses a compact 4-item mobile navbar and categorized menu drawer',()=>{
  const { container } = render(<PortalDashboard role="worker" />);
  const mobileNav = screen.getByRole('navigation', { name: 'worker navigation' });
  expect(mobileNav.querySelectorAll('button')).toHaveLength(4);
  expect(screen.getByText('WORK & SCHEDULE')).toBeInTheDocument();
  expect(screen.getByText('SERVICES & PLAN')).toBeInTheDocument();
  expect(screen.getByText('COMMUNICATION & ACCOUNT')).toBeInTheDocument();
  const moreBtn = screen.getByRole('button', { name: 'More navigation options' });
  expect(moreBtn).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(moreBtn);
  expect(moreBtn).toHaveAttribute('aria-expanded', 'true');
  expect(container.querySelector('.hp-side')).toHaveClass('hp-side-open');
  expect(screen.getAllByRole('button', { name: /log out/i })).toHaveLength(1);
});
