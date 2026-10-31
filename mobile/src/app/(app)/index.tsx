import DiscoveryScreen from '../../components/DiscoveryScreen';
import WorkerOverviewScreen from '../../components/WorkerOverviewScreen';
import { useSession } from '../../context/SessionContext';

export default function Home() {
  return useSession().account?.user.role === 'worker' ? <WorkerOverviewScreen /> : <DiscoveryScreen />;
}
