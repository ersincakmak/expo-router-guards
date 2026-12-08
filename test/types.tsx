/** Compile-time checks (`npm run typecheck`); never executed. */
import { createRouterGuards, GuardHost, useAllowedScreens, useRevokedRouteGuard } from '../src';

type Routes = {
  '/': undefined;
  '/loan/[id]': { id: string; amount?: string };
  '/status': { id?: string };
};

const guards = createRouterGuards<Routes>({
  routes: ['/', '/loan/[id]'],
  canOpen: (path) => {
    const known: '/' | '/loan/[id]' | '/status' = path;
    return known !== '/';
  },
});
// @ts-expect-error unknown route
createRouterGuards<Routes>({ routes: ['/nope'] });

guards.beforeEnter('/loan/[id]', async ({ params, path, proceed, redirect, block }) => {
  const id: string = params.id;
  const self: '/loan/[id]' = path;
  // @ts-expect-error not a param of `/loan/[id]`
  params.nope;

  if (id) return redirect('/status', { id });
  if (self) return redirect('/');
  if (params.amount) return redirect('/status');
  if (params) return block('no');

  // @ts-expect-error unknown route
  redirect('/nope');
  // @ts-expect-error `/loan/[id]` requires params
  redirect('/loan/[id]');
  // @ts-expect-error wrong param type
  redirect('/loan/[id]', { id: 1 });
  // @ts-expect-error not the params of `/loan/[id]`
  proceed({ step: 1 });

  redirect('/loan/[id]', { id: '2' }, { ifOpen: 'replace' });
  redirect('/loan/[id]', { id: '2' }, {
    ifOpen: ({ sameParams, params: next, openParams, focused, above }) =>
      sameParams || next.id === openParams.id ? 'keep' : focused || above.includes('/status') ? 'update' : 'replace',
  });
  // @ts-expect-error not an open mode
  redirect('/status', {}, { ifOpen: 'reset' });
  // @ts-expect-error params are still required with options
  redirect('/loan/[id]', undefined, { ifOpen: 'replace' });
  const either = '/status' as '/status' | '/loan/[id]';
  // @ts-expect-error a union of paths: `/loan/[id]` requires params
  redirect(either);

  return proceed({ id, amount: '1' }, { ifOpen: 'update' });
});
// @ts-expect-error unknown route
guards.beforeEnter('/nope', ({ proceed }) => proceed());
// @ts-expect-error a guard returns an outcome
guards.beforeEnter('/status', () => true);

// Without a param list the routes are Expo Router's typed routes; with typed routes off, any path.
const loose = createRouterGuards({ access: { unlisted: 'closed' }, initialFallback: '/home' });
loose.beforeEnter('/anything/[id]', ({ params, redirect, proceed }) =>
  params.id ? redirect('/elsewhere') : proceed({ id: 1 }),
);
loose.router.push('/loan/1');
loose.router.replace({ pathname: '/loan/[id]', params: { id: 1 } });
loose.router.back();
const allowed: boolean = loose.access.isAllowed('/loan/[id]');
const pending: boolean = loose.needsCheck('/loan/1') && allowed;
export const redirectSystemPath = loose.redirectSystemPath;
export const listeners = loose.tabListeners('/vault');

export function Layout() {
  const isAllowed = useAllowedScreens(guards);
  useRevokedRouteGuard(guards, { onRevoked: (path) => path.length });
  return (
    <>
      <guards.Link href="/status" replace>
        {String(isAllowed('/status') && pending)}
      </guards.Link>
      <guards.Link.Trigger>trigger</guards.Link.Trigger>
      <GuardHost guards={guards} spinnerDelayMs={100} overlay={false} />
      {/* @ts-expect-error not guards */}
      <GuardHost guards={{}} />
    </>
  );
}
