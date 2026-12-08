import { useLocalSearchParams } from 'expo-router';
import { Text } from 'react-native';
import { Frame } from '../demo/ui';

export default function LoanStatus() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  return (
    <Frame name="LoanStatus">
      <Text testID="status-id">Application {id}</Text>
    </Frame>
  );
}
