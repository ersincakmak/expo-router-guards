import assert from 'node:assert/strict';
import { test } from 'node:test';
import createGuardsModule from '../dist/createGuards.js';

const { createGuards, internalsOf } = createGuardsModule;

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

/** A stand-in for Expo Router's `router` that records what it was asked to do. */
function setup(options = {}) {
  const calls = [];
  const events = [];
  const real = {};
  ['push', 'navigate', 'replace', 'dismissTo', 'prefetch', 'setParams', 'back', 'dismiss'].forEach((name) => {
    real[name] = (...args) => calls.push([name, ...args.filter((arg) => arg !== undefined)]);
  });
  const guards = createGuards(real, {
    onBlocked: (info) => events.push(['blocked', info.path, info.message, info.source]),
    onDenied: (info) => events.push(['denied', info.path, info.cause, info.requestedPath]),
    onFailed: (info) => events.push(['failed', info.path, info.reason, info.source]),
    ...options,
  });
  return { guards, calls, events, real };
}

const stackOf = (...routes) => ({
  type: 'stack',
  index: 0,
  routes: [{ name: '__root', state: { type: 'stack', index: routes.length - 1, routes } }],
});

const attach = (guards, { state, location = { segments: [], params: {} } } = {}) =>
  internalsOf(guards).attach({ getLocation: () => location, getRootState: () => state });

test('a route without a guard goes straight to the router, href and options untouched', async () => {
  const { guards, calls } = setup();
  const href = { pathname: '/status', params: { id: 1 } };
  const options = { withAnchor: true };
  guards.router.push(href, options);
  guards.router.replace('/status?id=2');
  assert.equal(calls[0][0], 'push');
  assert.equal(calls[0][1], href);
  assert.equal(calls[0][2], options);
  assert.deepEqual(calls[1], ['replace', '/status?id=2']);
});

test('the guard runs before the router is called', async () => {
  const { guards, calls } = setup();
  const seen = [];
  guards.beforeEnter('/loan/[id]', async ({ path, params, source, requestedPath, proceed }) => {
    seen.push({ path, params, source, requestedPath, callsSoFar: calls.length });
    await tick(5);
    return proceed();
  });
  guards.router.push('/loan/42?amount=1000');
  assert.deepEqual(guards.getPending(), { path: '/loan/[id]', source: 'navigation' });
  assert.equal(calls.length, 0);
  await tick(20);
  assert.deepEqual(seen, [
    {
      path: '/loan/[id]',
      params: { amount: '1000', id: '42' },
      source: 'navigation',
      requestedPath: '/loan/[id]',
      callsSoFar: 0,
    },
  ]);
  assert.deepEqual(calls, [['push', '/loan/42?amount=1000']]);
  assert.equal(guards.getPending(), null);
});

test('proceed without new params replays the very href and options of the caller', async () => {
  const { guards, calls } = setup();
  guards.beforeEnter('/loan/[id]', ({ proceed }) => proceed());
  const href = { pathname: '/(app)/loan/[id]', params: { id: 7 } };
  const options = { dangerouslySingular: true };
  guards.router.navigate(href, options);
  await tick();
  assert.equal(calls[0][0], 'navigate');
  assert.equal(calls[0][1], href);
  assert.equal(calls[0][2], options);
});

test('proceed with params opens the route with those params, keeping the method and the hash', async () => {
  const { guards, calls } = setup();
  guards.beforeEnter('/loan/[id]', ({ params, proceed }) => proceed({ ...params, offer: '4.9' }));
  guards.router.replace('/loan/42?amount=1000#terms');
  await tick();
  assert.deepEqual(calls, [['replace', '/loan/42?amount=1000&offer=4.9#terms']]);
});

test('redirect opens another route, and runs that route\'s guard too', async () => {
  const { guards, calls } = setup();
  const order = [];
  guards.beforeEnter('/loan/[id]', ({ redirect }) => {
    order.push('loan');
    return redirect('/kyc/[step]', { step: 1, from: 'loan' });
  });
  guards.beforeEnter('/kyc/[step]', ({ params, path, requestedPath, proceed }) => {
    order.push(`kyc ${JSON.stringify(params)} ${path} ${requestedPath}`);
    return proceed();
  });
  guards.router.push('/loan/42');
  await tick();
  assert.deepEqual(order, ['loan', 'kyc {"step":1,"from":"loan"} /kyc/[step] /loan/[id]']);
  assert.deepEqual(calls, [['push', '/kyc/1?from=loan']]);
});

test('a redirect given as a concrete path is matched to its pattern', async () => {
  const { guards, calls } = setup();
  const seen = [];
  guards.beforeEnter('/start', ({ redirect }) => redirect('/loan/7?amount=5'));
  guards.beforeEnter('/loan/[id]', ({ params, proceed }) => {
    seen.push(params);
    return proceed();
  });
  guards.router.push('/start');
  await tick();
  assert.deepEqual(seen, [{ amount: '5', id: '7' }]);
  assert.deepEqual(calls, [['push', '/loan/7?amount=5']]);
});

test('block, a thrown error, a timeout and a missing outcome open nothing', async () => {
  const { guards, calls, events } = setup();
  guards.beforeEnter('/a', ({ block }) => block('not now'));
  guards.beforeEnter('/b', () => {
    throw new Error('boom');
  });
  guards.beforeEnter('/c', () => new Promise(() => {}), { timeoutMs: 10 });
  guards.beforeEnter('/d', () => undefined);
  for (const path of ['/a', '/b', '/c', '/d']) {
    guards.router.push(path);
    await tick(30);
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(events, [
    ['blocked', '/a', 'not now', 'navigation'],
    ['failed', '/b', 'error', 'navigation'],
    ['failed', '/c', 'timeout', 'navigation'],
    ['failed', '/d', 'no-outcome', 'navigation'],
  ]);
  assert.equal(guards.getPending(), null);
});

test('a newer navigation supersedes the check in flight', async () => {
  const { guards, calls } = setup();
  guards.beforeEnter('/loan/[id]', async ({ params, proceed }) => {
    await tick(params.id === '1' ? 30 : 5);
    return proceed();
  });
  guards.router.push('/loan/1');
  await tick(2);
  guards.router.push('/loan/2');
  await tick(50);
  assert.deepEqual(calls, [['push', '/loan/2']]);
});

test('cancel drops the check in flight without reporting', async () => {
  const { guards, calls, events } = setup();
  guards.beforeEnter('/loan/[id]', async ({ proceed }) => {
    await tick(10);
    return proceed();
  });
  guards.router.push('/loan/1');
  guards.cancel();
  assert.equal(guards.getPending(), null);
  await tick(20);
  assert.deepEqual(calls, []);
  assert.deepEqual(events, []);
});

test('a result that arrives for another session is dropped', async () => {
  let session = 'a';
  const { guards, calls } = setup({ getSessionKey: () => session });
  guards.beforeEnter('/loan/[id]', async ({ proceed }) => {
    await tick(10);
    return proceed();
  });
  guards.router.push('/loan/1');
  session = 'b';
  await tick(20);
  assert.deepEqual(calls, []);
});

test('the access map closes a route before its guard runs', async () => {
  const { guards, calls, events } = setup();
  let ran = 0;
  guards.beforeEnter('/admin', ({ proceed }) => {
    ran += 1;
    return proceed();
  });
  guards.access.setScreens({ '/(app)/admin/index': false, '/loan/[id]': false, '/status': true });
  guards.router.push('/admin');
  guards.router.navigate({ pathname: '/loan/[id]', params: { id: 1 } });
  guards.router.replace('/(app)/loan/2');
  guards.router.push('/status');
  guards.router.push('/not-listed');
  await tick();
  assert.equal(ran, 0);
  assert.deepEqual(calls, [
    ['push', '/status'],
    ['push', '/not-listed'],
  ]);
  assert.deepEqual(events, [
    ['denied', '/admin', 'navigation', '/admin'],
    ['denied', '/loan/[id]', 'navigation', '/loan/[id]'],
    ['denied', '/loan/[id]', 'navigation', '/loan/[id]'],
  ]);
  assert.equal(guards.access.isAllowed('/(tabs)/admin'), false);
  guards.access.reset();
  assert.equal(guards.access.isAllowed('/admin'), true);
});

test('unlisted: closed closes the app routes a loaded map leaves out', async () => {
  const { guards, calls } = setup({ routes: ['/', '/status', '/admin'], access: { unlisted: 'closed' } });
  assert.equal(guards.access.isAllowed('/admin'), true);
  await guards.access.load(async () => ({ '/': true, '/(app)/status': true }));
  assert.equal(guards.access.isAllowed('/status'), true);
  assert.equal(guards.access.isAllowed('/admin'), false);
  assert.equal(guards.access.isAllowed('/typo'), true);
  internalsOf(guards).register(['/late']);
  assert.equal(guards.access.isAllowed('/late'), false);
  guards.router.push('/admin');
  await tick();
  assert.deepEqual(calls, []);
});

test('a redirect to a closed route, or one canOpen refuses, opens nothing', async () => {
  const { guards, calls, events } = setup({ canOpen: (path) => path !== '/beta' });
  guards.access.setScreens({ '/admin': false });
  guards.beforeEnter('/a', ({ redirect }) => redirect('/(app)/admin'));
  guards.beforeEnter('/b', ({ redirect }) => redirect('/beta'));
  guards.router.push('/a');
  await tick();
  guards.router.push('/b');
  await tick();
  assert.deepEqual(calls, []);
  assert.deepEqual(events, [
    ['denied', '/admin', 'redirect', '/a'],
    ['denied', '/beta', 'redirect', '/b'],
  ]);
});

test('a registered static route is not taken for the dynamic one beside it', async () => {
  const { guards, calls } = setup({ routes: ['/loan/new'] });
  let ran = 0;
  guards.beforeEnter('/loan/[id]', ({ proceed }) => {
    ran += 1;
    return proceed();
  });
  guards.router.push('/loan/new');
  guards.router.push('/loan/7');
  await tick();
  assert.equal(ran, 1);
  assert.deepEqual(calls, [
    ['push', '/loan/new'],
    ['push', '/loan/7'],
  ]);
});

test('a relative href is resolved against the location the host reports', async () => {
  const { guards, calls } = setup();
  const seen = [];
  guards.beforeEnter('/loan/[id]', ({ params, proceed }) => {
    seen.push(params);
    return proceed({ ...params, checked: 1 });
  });
  attach(guards, { location: { segments: ['loan', '[id]'], params: { id: '49' } } });
  guards.router.push('./8?amount=5');
  await tick();
  assert.deepEqual(seen, [{ amount: '5', id: '8' }]);
  assert.deepEqual(calls, [['push', '/loan/8?amount=5&checked=1']]);
});

test('external URLs and everything that does not open a route are passed on', async () => {
  const { guards, calls } = setup();
  guards.beforeEnter('/loan/[id]', ({ block }) => block());
  guards.router.push('https://example.com/loan/7');
  guards.router.back();
  guards.router.dismiss(2);
  guards.router.setParams({ a: 1 });
  await tick();
  assert.deepEqual(calls, [['push', 'https://example.com/loan/7'], ['back'], ['dismiss', 2], ['setParams', { a: 1 }]]);
});

test('router methods are looked up when called, not when the guards are created', async () => {
  const real = {
    push: () => {
      throw new Error('before first render');
    },
  };
  const guards = createGuards(real);
  const calls = [];
  real.push = (href) => calls.push(['push', href]);
  real.back = () => calls.push(['back']);
  guards.router.push('/status');
  guards.router.back();
  assert.deepEqual(calls, [['push', '/status'], ['back']]);
});

test('prefetch skips a closed or guarded route', async () => {
  const { guards, calls } = setup();
  guards.beforeEnter('/loan/[id]', ({ proceed }) => proceed());
  guards.access.setScreens({ '/admin': false });
  guards.router.prefetch('/loan/7');
  guards.router.prefetch('/admin');
  guards.router.prefetch('/status');
  assert.deepEqual(calls, [['prefetch', '/status']]);
  assert.equal(guards.needsCheck('/loan/7'), true);
  assert.equal(guards.needsCheck('/admin'), true);
  assert.equal(guards.needsCheck('/status'), false);
  assert.equal(guards.needsCheck('https://example.com'), false);
  assert.equal(guards.has('/(app)/loan/[id]'), true);
});

test('beforeEnter returns an unregister function', async () => {
  const { guards, calls } = setup();
  const remove = guards.beforeEnter('/loan/[id]', ({ block }) => block());
  remove();
  assert.equal(guards.has('/loan/[id]'), false);
  guards.router.push('/loan/1');
  assert.deepEqual(calls, [['push', '/loan/1']]);
});

const openLoan = { name: 'loan/[id]', params: { id: '50', amount: '1' } };

const ifOpenCalls = async (ifOpen, state, method = 'navigate') => {
  const { guards, calls } = setup();
  guards.beforeEnter('/loan/[id]', ({ proceed }) => proceed(undefined, { ifOpen }));
  attach(guards, { state });
  guards.router[method]('/loan/50?amount=2');
  await tick();
  return calls;
};

test('ifOpen on the focused route', async () => {
  const state = stackOf({ name: 'index' }, openLoan);
  assert.deepEqual(await ifOpenCalls('navigate', state, 'push'), [['navigate', '/loan/50?amount=2']]);
  assert.deepEqual(await ifOpenCalls('update', state), [['setParams', { amount: '2', id: '50' }]]);
  assert.deepEqual(await ifOpenCalls('replace', state), [['replace', '/loan/50?amount=2']]);
  assert.deepEqual(await ifOpenCalls('keep', state), []);
  assert.deepEqual(await ifOpenCalls('push', state), [['push', '/loan/50?amount=2']]);
});

test('ifOpen update clears the params the open route has and the new ones lack', async () => {
  const state = stackOf({ name: 'index' }, { name: 'loan/[id]', params: { id: '50', amount: '1', step: '2' } });
  assert.deepEqual(await ifOpenCalls('update', state), [['setParams', { step: undefined, amount: '2', id: '50' }]]);
});

test('ifOpen on a route further down the stack', async () => {
  const state = stackOf({ name: 'index' }, openLoan, { name: 'status' }, { name: 'kyc' });
  assert.deepEqual(await ifOpenCalls('navigate', state), [['navigate', '/loan/50?amount=2']]);
  assert.deepEqual(await ifOpenCalls('update', state), [['dismissTo', '/loan/50?amount=2']]);
  assert.deepEqual(await ifOpenCalls('replace', state), [
    ['dismissTo', '/loan/50?amount=1'],
    ['replace', '/loan/50?amount=2'],
  ]);
  assert.deepEqual(await ifOpenCalls('keep', state), [['dismissTo', '/loan/50?amount=1']]);
  assert.deepEqual(await ifOpenCalls('push', state), [['push', '/loan/50?amount=2']]);
});

test('ifOpen as a function is told about the open route', async () => {
  const state = stackOf({ name: 'index' }, openLoan, { name: 'status' });
  const seen = [];
  const calls = await ifOpenCalls((screen) => {
    seen.push(screen);
    return screen.sameParams ? 'keep' : 'replace';
  }, state);
  assert.deepEqual(seen, [
    {
      path: '/loan/[id]',
      params: { amount: '2', id: '50' },
      openParams: { id: '50', amount: '1' },
      sameParams: false,
      focused: false,
      above: ['/status'],
    },
  ]);
  assert.equal(calls.length, 2);
});

test('ifOpen does nothing special when the route is not open', async () => {
  assert.deepEqual(await ifOpenCalls('keep', stackOf({ name: 'index' }), 'push'), [['push', '/loan/50?amount=2']]);
  assert.deepEqual(await ifOpenCalls('replace', undefined, 'replace'), [['replace', '/loan/50?amount=2']]);
});

test('ifOpen of a redirect applies to the redirect target', async () => {
  const { guards, calls } = setup();
  guards.beforeEnter('/start', ({ redirect }) => redirect('/loan/[id]', { id: '50', amount: '2' }, { ifOpen: 'update' }));
  attach(guards, { state: stackOf({ name: 'index' }, openLoan, { name: 'status' }) });
  guards.router.push('/start');
  await tick();
  assert.deepEqual(calls, [['dismissTo', '/loan/50?amount=2']]);
});

test('redirectSystemPath leaves an unguarded or unchanged URL as it is', async () => {
  const { guards } = setup();
  guards.beforeEnter('/loan/[id]', ({ source, proceed }) => {
    assert.equal(source, 'deeplink');
    return proceed();
  });
  assert.equal(await guards.redirectSystemPath({ path: 'myapp://status?id=1', initial: false }), 'myapp://status?id=1');
  assert.equal(await guards.redirectSystemPath({ path: 'myapp://loan/7?a=1', initial: true }), 'myapp://loan/7?a=1');
  assert.equal(await guards.redirectSystemPath({ path: 'https://example.com', initial: false }), 'https://example.com');
});

test('redirectSystemPath returns the path a guard decided on', async () => {
  const { guards, calls } = setup();
  guards.beforeEnter('/loan/[id]', ({ params, proceed, redirect }) =>
    params.id === '0' ? redirect('/status', { id: '7' }) : proceed({ ...params, offer: '4.9' }),
  );
  assert.equal(
    await guards.redirectSystemPath({ path: 'exp://127.0.0.1:8081/--/loan/60?amount=9', initial: false }),
    '/loan/60?amount=9&offer=4.9',
  );
  assert.equal(await guards.redirectSystemPath({ path: 'myapp://loan/0', initial: true }), '/status?id=7');
  assert.deepEqual(calls, []);
});

test('redirectSystemPath refuses: null while running, the fallback on a cold start', async () => {
  const { guards, events } = setup({ initialFallback: '/home' });
  guards.beforeEnter('/loan/[id]', ({ block }) => block('no'));
  guards.beforeEnter('/broken', () => {
    throw new Error('boom');
  });
  guards.access.setScreens({ '/admin': false });
  assert.equal(await guards.redirectSystemPath({ path: 'myapp://loan/1', initial: false }), null);
  assert.equal(await guards.redirectSystemPath({ path: 'myapp://loan/1', initial: true }), '/home');
  assert.equal(await guards.redirectSystemPath({ path: 'myapp://broken', initial: true }), '/home');
  assert.equal(await guards.redirectSystemPath({ path: 'https://example.com/admin', initial: false }), null);
  assert.equal(await guards.redirectSystemPath({ path: 'https://example.com/admin', initial: true }), '/home');
  await tick();
  assert.deepEqual(events, [
    ['blocked', '/loan/[id]', 'no', 'deeplink'],
    ['blocked', '/loan/[id]', 'no', 'deeplink'],
    ['failed', '/broken', 'error', 'deeplink'],
    ['denied', '/admin', 'deeplink', '/admin'],
    ['denied', '/admin', 'deeplink', '/admin'],
  ]);
});

test('tabListeners hold a tab press until the check has decided', async () => {
  const { guards, calls, events } = setup();
  let allow = false;
  guards.beforeEnter('/tabs/vault', ({ proceed, block }) => (allow ? proceed() : block('locked')));
  const press = (href, focused = false) => {
    let prevented = false;
    guards
      .tabListeners(href)({ navigation: { isFocused: () => focused } })
      .tabPress({ preventDefault: () => (prevented = true) });
    return prevented;
  };
  assert.equal(press('/tabs/home'), false);
  assert.equal(press('/tabs/vault', true), false);
  assert.equal(press('/tabs/vault'), true);
  await tick();
  assert.deepEqual(calls, []);
  assert.deepEqual(events, [['blocked', '/tabs/vault', 'locked', 'navigation']]);
  allow = true;
  assert.equal(press('/tabs/vault'), true);
  await tick();
  assert.deepEqual(calls, [['navigate', '/tabs/vault']]);
});

test('internalsOf rejects anything that is not a guards object', () => {
  assert.throws(() => internalsOf({}), /not a guards object/);
});
