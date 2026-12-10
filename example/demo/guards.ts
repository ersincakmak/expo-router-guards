import { createRouterGuards, type IfOpen } from 'expo-router-guards';
import { server } from './server';
import { demo, type LoanAnswer } from './store';

/**
 * Everything the app sets up for expo-router-guards. The screens import
 * `router` and `Link` from here instead of from `expo-router`.
 */
export const guards = createRouterGuards({
  routes: ['/', '/campaigns', '/loan/[id]', '/loan/new', '/status', '/reports', '/settings', '/form/[module]', '/detail'],
  onDenied: ({ path, cause }) => demo.report(`denied: ${path} (${cause})`),
  onBlocked: ({ path, message }) => demo.report(`blocked: ${path} - ${message}`),
  onFailed: ({ path, reason }) => demo.report(`failed: ${path} (${reason})`),
});

export const { router, Link } = guards;

/** Fetch the access map; called at app start, on login and whenever the server changes its answer. */
export const loadAccess = () => guards.access.load(server.screens);

guards.beforeEnter(
  '/loan/[id]',
  async ({ params: { answer, ...params }, source, signal, proceed, redirect, block }) => {
    demo.report(`check started: /loan/[id] (${source})`);
    // `?answer=rejected` in a link chooses the answer: the Home pills are gone after a cold start.
    switch (await server.loanApplication(signal, answer as LoanAnswer | undefined)) {
      case 'active application':
        return redirect('/status', { id: '7' });
      case 'campaign only':
        return redirect('/campaigns');
      case 'rejected':
        return block('You cannot apply right now.');
      default:
        return proceed({ ...params, offer: '4.9' });
    }
  },
  { timeoutMs: 2000 },
);

/** `by case`: leave the open form alone when nothing changed, mount it again when it did, never close what is above. */
const byCase: IfOpen<any> = ({ focused, sameParams }) => (!focused ? 'push' : sameParams ? 'keep' : 'replace');

guards.beforeEnter('/form/[module]', ({ params, proceed }) => {
  const { ifOpen } = demo.get();
  return proceed(params, { ifOpen: ifOpen === 'by case' ? byCase : ifOpen });
});

guards.beforeEnter('/campaigns', async ({ source, proceed }) => {
  demo.report(`check started: /campaigns (${source})`);
  await new Promise((resolve) => setTimeout(resolve, 400));
  return proceed();
});
