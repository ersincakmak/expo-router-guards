import { useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import { router } from '../../demo/guards';
import { Button, Frame, Row } from '../../demo/ui';

export default function Loan() {
  const { id, amount, offer } = useLocalSearchParams<{ id: string; amount?: string; offer?: string }>();
  return (
    <Frame name="Loan">
      <Text testID="loan-offer">
        Loan {id}, amount {amount ?? '-'}, offer {offer ?? 'none: the guard did not run'}
      </Text>
      <Row>
        <Button testID="btn-relative" title="Relative: ./5?amount=500" onPress={() => router.push('./5?amount=500')} />
      </Row>
    </Frame>
  );
}
