import { loadAccess } from '../demo/guards';
import { demo } from '../demo/store';
import { Button, Frame, Row } from '../demo/ui';

export default function Settings() {
  const revoke = () => {
    demo.set({ closed: [...demo.get().closed, '/settings'] });
    void loadAccess();
  };
  return (
    <Frame name="Settings">
      <Row>
        <Button testID="btn-revoke" title="Server closes this route" onPress={revoke} />
      </Row>
    </Frame>
  );
}
