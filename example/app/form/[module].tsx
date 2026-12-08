import { FormControls } from '../../demo/FormControls';
import { router } from '../../demo/guards';
import { Button, Frame, Row } from '../../demo/ui';

export default function Form() {
  return (
    <Frame name="Form">
      <FormControls />
      <Row>
        <Button testID="btn-detail" title="Open Detail on top" onPress={() => router.push('/detail')} />
      </Row>
    </Frame>
  );
}
