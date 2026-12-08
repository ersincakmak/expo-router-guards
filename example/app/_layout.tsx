import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { GuardHost, useAllowedScreens, useRevokedRouteGuard } from 'expo-router-guards';
import { guards, loadAccess, router } from '../demo/guards';

export default function RootLayout() {
  const isAllowed = useAllowedScreens(guards);
  // `/settings` is not inside Stack.Protected: when the server closes it while it is open, leave it here.
  useRevokedRouteGuard(guards, {
    onRevoked: (path) => {
      if (path === '/settings') {
        router.dismissTo('/');
      }
    },
  });
  useEffect(() => {
    void loadAccess();
  }, []);

  return (
    <>
      <Stack>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="loan/[id]" options={{ title: 'Loan' }} />
        <Stack.Screen name="loan/new" options={{ title: 'New loan' }} />
        <Stack.Screen name="status" options={{ title: 'Loan status' }} />
        <Stack.Screen name="form/[module]" options={{ title: 'Form' }} />
        <Stack.Screen name="detail" options={{ title: 'Detail' }} />
        <Stack.Screen name="settings" options={{ title: 'Settings' }} />
        {/* Expo Router's own protection, driven by the access map: it also stops what bypasses the guarded router. */}
        <Stack.Protected guard={isAllowed('/reports')}>
          <Stack.Screen name="reports" options={{ title: 'Reports' }} />
        </Stack.Protected>
      </Stack>
      <GuardHost guards={guards} />
    </>
  );
}
