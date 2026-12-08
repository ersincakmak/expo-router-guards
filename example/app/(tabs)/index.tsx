import { router as expoRouter } from 'expo-router';
import { Text } from 'react-native';
import { useScreenAccess } from 'expo-router-guards';
import { guards, Link, loadAccess, router } from '../../demo/guards';
import { demo, IF_OPEN, LOAN_ANSWERS, SERVER_ROUTES, useDemo, type ServerRoute } from '../../demo/store';
import { Button, Choice, Frame, openSystemLink, Pill, Row, Section } from '../../demo/ui';

export default function Home() {
  const { closed, loanAnswer, ifOpen } = useDemo();
  const access = useScreenAccess(guards);
  const closedNow = Object.keys(access.screens).filter((path) => !access.screens[path]);

  const toggle = (route: ServerRoute) => {
    demo.set({ closed: closed.includes(route) ? closed.filter((r) => r !== route) : [...closed, route] });
    void loadAccess();
  };

  return (
    <Frame name="Home">
      <Section title="1. Route access (the server's answer)">
        <Text testID="access-map" style={{ fontSize: 12 }}>
          {access.status === 'idle'
            ? 'not loaded, every route is open'
            : closedNow.length
              ? `closed: ${closedNow.join(', ')}`
              : 'loaded, every route is open'}
        </Text>
        <Row>
          {SERVER_ROUTES.map((route) => (
            <Pill key={route} testID={`server-${route}`} title={route} on={!closed.includes(route)} onPress={() => toggle(route)} />
          ))}
        </Row>
        <Row>
          <Button testID="btn-open-reports" title="Reports" onPress={() => router.push('/reports')} />
          <Button testID="btn-open-settings" title="Settings" onPress={() => router.push('/settings')} />
          <Button testID="btn-link-reports" title="Link: /reports" onPress={() => openSystemLink('/reports')} />
        </Row>
        <Row>
          <Button testID="btn-logout" title="Log out" onPress={() => guards.access.reset()} />
          <Button testID="btn-login" title="Log in" onPress={() => void loadAccess()} />
        </Row>
      </Section>

      <Section title="2. Pre-open check (the loan service's answer)">
        <Choice testID="loan-answer" options={LOAN_ANSWERS} value={loanAnswer} onChange={(value) => demo.set({ loanAnswer: value })} />
        <Row>
          <Button testID="btn-apply" title="Apply (router)" onPress={() => router.push('/loan/1?amount=1000')} />
          <Button testID="btn-link-loan" title="Link: /loan/2500" onPress={() => openSystemLink('/loan/2500?amount=2500')} />
          <Button testID="btn-loan-new" title="/loan/new" onPress={() => router.push('/loan/new')} />
        </Row>
        <Link
          testID="link-apply"
          href={{ pathname: '/loan/[id]', params: { id: '2', amount: '2000' } }}
          style={{ color: '#2563EB', fontWeight: '600', paddingVertical: 4 }}>
          Apply (Link)
        </Link>
      </Section>

      <Section title="3. Already open route (ifOpen of /form/[module])">
        <Choice testID="if-open" options={IF_OPEN} value={ifOpen} onChange={(value) => demo.set({ ifOpen: value })} />
        <Row>
          <Button testID="btn-open-form" title="Open the form" onPress={() => router.push('/form/personal')} />
        </Row>
      </Section>

      <Section title="4. Not covered: Expo Router called directly">
        <Row>
          <Button testID="btn-plain-loan" title="/loan/3" onPress={() => expoRouter.push('/loan/3')} />
          <Button testID="btn-plain-settings" title="/settings" onPress={() => expoRouter.push('/settings')} />
          <Button testID="btn-plain-reports" title="/reports" onPress={() => expoRouter.push('/reports')} />
        </Row>
      </Section>
    </Frame>
  );
}
