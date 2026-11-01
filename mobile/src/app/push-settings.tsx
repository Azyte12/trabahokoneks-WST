import { Linking } from 'react-native';
import WorkspacePage from '../components/WorkspacePage';
import { Button, Message } from '../components/ui';
import { usePush } from '../context/PushContext';

export default function PushSettings() {
  const push = usePush();
  return <WorkspacePage title="Device notifications"><Message>{push.message}</Message>
    {!['unsupported', 'unconfigured'].includes(push.phase) && <>
      <Button title={push.phase === 'enabled' ? 'Refresh notification connection' : 'Enable device notifications'} busy={push.phase === 'busy'} onPress={() => void push.enable()} />
      <Button title="Disable device notifications" secondary disabled={push.phase === 'busy'} onPress={() => void push.disable()} />
      {push.phase === 'denied' && <Button title="Open Android settings" secondary onPress={() => void Linking.openSettings()} />}
    </>}
  </WorkspacePage>;
}
