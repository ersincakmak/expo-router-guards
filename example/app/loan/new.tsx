import { Text } from 'react-native';
import { Frame } from '../../demo/ui';

export default function NewLoan() {
  return (
    <Frame name="NewLoan">
      <Text>A static route next to /loan/[id]. It has no guard.</Text>
    </Frame>
  );
}
