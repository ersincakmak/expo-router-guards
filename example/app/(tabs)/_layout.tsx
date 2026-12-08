import { Tabs } from 'expo-router/js-tabs';
import { useAllowedScreens } from 'expo-router-guards';
import { guards } from '../../demo/guards';

export default function TabsLayout() {
  const isAllowed = useAllowedScreens(guards);
  return (
    <Tabs screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Protected guard={isAllowed('/campaigns')}>
        {/* A press on the tab waits for the guard of /campaigns. */}
        <Tabs.Screen name="campaigns" options={{ title: 'Campaigns' }} listeners={guards.tabListeners('/campaigns')} />
      </Tabs.Protected>
    </Tabs>
  );
}
