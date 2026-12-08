import { router } from './guards';
import { demo, IF_OPEN, useDemo } from './store';
import { Button, Choice, openSystemLink, Row, Section } from './ui';

/** The controls of scenario 3, shown on Form and on Detail. */
export function FormControls() {
  const { ifOpen } = useDemo();
  return (
    <Section title="ifOpen of /form/[module]">
      <Choice testID="if-open" options={IF_OPEN} value={ifOpen} onChange={(value) => demo.set({ ifOpen: value })} />
      <Row>
        <Button testID="btn-form-personal" title="Form: personal" onPress={() => router.navigate('/form/personal')} />
        <Button testID="btn-form-edu" title="Form: edu" onPress={() => router.navigate('/form/edu')} />
        <Button testID="btn-form-step" title="personal?step=2" onPress={() => router.navigate('/form/personal?step=2')} />
      </Row>
      <Row>
        <Button testID="btn-link-form" title="Link: /form/car" onPress={() => openSystemLink('/form/car')} />
      </Row>
    </Section>
  );
}
