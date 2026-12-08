import { loadAccess } from '../demo/guards';
import { demo } from '../demo/store';
import { Button, Frame, Row } from '../demo/ui';

export default function Reports() {
  const revoke = () => {
    demo.set({ closed: [...demo.get().closed, '/reports'] });
    void loadAccess();
  };
  return (
    <Frame name="Reports">
      <Row>
        <Button testID="btn-revoke" title="Server closes this route" onPress={revoke} />
      </Row>
    </Frame>
  );
}
