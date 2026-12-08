import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { createURL, openURL } from 'expo-linking';
import { router as expoRouter, useIsFocused, useLocalSearchParams, useRootNavigationState } from 'expo-router';
import { loadAccess, router } from './guards';
import { demo, useDemo } from './store';

export function Button(props: { testID: string; title: string; onPress: () => void }) {
  return (
    <Pressable
      testID={props.testID}
      accessibilityLabel={props.testID}
      onPress={props.onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Text style={styles.buttonText}>{props.title}</Text>
    </Pressable>
  );
}

/** Buttons side by side. */
export function Row(props: { children: ReactNode }) {
  return <View style={styles.row}>{props.children}</View>;
}

export function Pill(props: { testID: string; title: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      testID={props.testID}
      accessibilityLabel={props.testID}
      onPress={props.onPress}
      style={[styles.pill, props.on && styles.pillOn]}>
      <Text style={[styles.pillText, props.on && styles.pillTextOn]}>{props.title}</Text>
    </Pressable>
  );
}

/** One of several values, as a row of pills. */
export function Choice<T extends string>(props: {
  testID: string;
  options: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.pills}>
      {props.options.map((option) => (
        <Pill
          key={option}
          testID={`${props.testID}-${option.replace(/ /g, '-')}`}
          title={option}
          on={option === props.value}
          onPress={() => props.onChange(option)}
        />
      ))}
    </View>
  );
}

export function Section(props: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{props.title}</Text>
      {props.children}
    </View>
  );
}

interface StateLike {
  index?: number;
  routes: readonly { name: string; state?: StateLike }[];
}

/** The root stack as text: `(tabs)/index › form/[module] › detail`. */
function describeStack(root: StateLike | undefined): string {
  const stack = root?.routes.find((route) => route.name === '__root')?.state;
  if (!stack) {
    return '';
  }
  return stack.routes
    .map((route) => {
      const child = route.state;
      const focused = child?.routes[child.index ?? child.routes.length - 1];
      return focused ? `${route.name}/${focused.name}` : route.name;
    })
    .join(' › ');
}

/** Hand a URL to the operating system, the way a deep link from another app arrives. */
export const openSystemLink = (path: string) => {
  void openURL(createURL(path));
};

/** Back to Home with the initial settings. */
export async function resetDemo() {
  demo.reset();
  await loadAccess();
  if (expoRouter.canDismiss()) {
    expoRouter.dismissAll();
  }
  router.navigate('/');
}

let instances = 0;

/** What every screen is drawn in: where the app is, what the guards last reported, then the screen's own controls. */
export function Frame(props: { name: string; children?: ReactNode }) {
  const { events } = useDemo();
  const [instance] = useState(() => ++instances);
  const params = JSON.stringify(useLocalSearchParams());
  const stack = describeStack(useRootNavigationState() as StateLike | undefined);
  const focused = useIsFocused();
  const event = events[0] ?? '';

  useEffect(() => {
    if (focused) {
      console.log(`[demo] ${props.name} #${instance} ${params} | ${stack} | ${event}`);
    }
  }, [event, focused, instance, params, props.name, stack]);

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.screen}>
      <Text testID="screen-name" style={styles.title}>
        {props.name}
      </Text>
      <Text testID="stack-readout" style={styles.readout} numberOfLines={2}>
        {stack}
      </Text>
      <Text testID="instance" style={styles.readout} numberOfLines={1}>
        #{instance} {params}
      </Text>
      <View style={styles.events}>
        {[0, 1, 2].map((index) => (
          <Text key={index} testID={`event-${index}`} style={styles.event} numberOfLines={1}>
            {events[index] ?? ' '}
          </Text>
        ))}
      </View>
      {props.children}
      <Row>
        <Button testID="btn-back" title="Back" onPress={() => router.back()} />
        <Button testID="btn-reset" title="Reset demo" onPress={() => void resetDemo()} />
      </Row>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { padding: 12, gap: 6 },
  title: { fontSize: 20, fontWeight: '700' },
  readout: { fontFamily: 'Menlo', fontSize: 11, color: '#374151', height: 14 },
  events: { backgroundColor: '#F3F4F6', borderRadius: 8, padding: 6 },
  event: { fontFamily: 'Menlo', fontSize: 10, color: '#111827', height: 13 },
  section: { gap: 5, marginTop: 4 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: '#6B7280' },
  row: { flexDirection: 'row', gap: 6 },
  button: { flex: 1, backgroundColor: '#2563EB', paddingVertical: 8, paddingHorizontal: 6, borderRadius: 8 },
  pressed: { opacity: 0.6 },
  buttonText: { color: '#FFFFFF', fontWeight: '600', fontSize: 12, textAlign: 'center' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  pill: { paddingVertical: 5, paddingHorizontal: 9, borderRadius: 14, backgroundColor: '#E5E7EB' },
  pillOn: { backgroundColor: '#111827' },
  pillText: { fontSize: 12, color: '#111827' },
  pillTextOn: { color: '#FFFFFF' },
});
