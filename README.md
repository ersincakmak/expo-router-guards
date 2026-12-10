# expo-router-guards

Two checks for Expo Router routes, in one package:

- **Route access (`guards.access`)**: a `{ route: mayOpen }` map from your server. A closed route is not opened.
- **Pre-open check (`guards.beforeEnter`)**: an asynchronous check that runs before a route opens. Depending on the
  result the route opens, **another route opens instead**, or nothing opens.

It brings the guards of [react-navigation-guards](https://github.com/ersincakmak/react-navigation-guards) to Expo
Router and uses the same engine (timeouts, redirect chains, superseded and stale results, the loader overlay).

```ts
export const guards = createRouterGuards();
export const { router, Link } = guards;

guards.beforeEnter('/loan/[id]', async ({ params, signal, proceed, redirect, block }) => {
  const s = await loanApi.status(params.id, { signal });
  if (s.activeApplicationId) return redirect('/loan-status/[id]', { id: s.activeApplicationId });
  if (!s.eligible) return block('You cannot apply right now.');
  return proceed({ ...params, offer: s.offer }); // the route opens with the data the check fetched
});
```

```tsx
import { router, Link } from '@/navigation/guards'; // instead of 'expo-router'

router.push('/loan/42?amount=1000');
<Link href={{ pathname: '/loan/[id]', params: { id: 42 } }}>Apply</Link>
```

The route is **not mounted** before the check decides: there is no "open → check → go back".

## Read this first: what is checked and what is not

**The checks run at the navigation call, not inside Expo Router.** `guards.router` and `guards.Link` wrap Expo
Router's `router` and `Link`: they run the access map and the route's guard first and call the real router only
afterwards. System URLs are checked through `+native-intent`. Expo Router itself is not modified and no private API
is used.

That is a weaker guarantee than `react-navigation-guards` gives for React Navigation, where the check sits in the
navigator's router and cannot be skipped. Here, **a navigation that does not go through the wrappers is not
checked**:

| Navigation                                                                   | Access map                            | `beforeEnter` guard |
| ---------------------------------------------------------------------------- | ------------------------------------- | ------------------- |
| `guards.router.push / navigate / replace / dismissTo`                        | checked                               | checked             |
| `guards.Link`                                                                | checked                               | checked             |
| A deep link, universal link or other system URL (`+native-intent`)           | checked                               | checked             |
| A press on a JS tab (`listeners={guards.tabListeners(href)}`)                | checked                               | checked             |
| `router` / `useRouter()` / `Link` imported from `expo-router`                | only inside `Stack.Protected`         | **not checked**     |
| `<Redirect>`, `useNavigation().navigate(...)`, `navigation.dispatch(...)`    | only inside `Stack.Protected`         | **not checked**     |
| The route the app starts on                                                  | only inside `Stack.Protected`         | see [Deep links](#deep-links-and-the-first-route) |
| Native tabs (`expo-router/unstable-native-tabs`), link previews, the web address bar | only inside `Stack.Protected` | **not checked**     |
| Going back to a route that is already open                                   | not checked (it was checked when it opened) | not checked   |

Two things narrow the gap:

- The access map can drive Expo Router's own `Stack.Protected` / `Tabs.Protected` (see
  [Route access](#route-access)). A protected route cannot be opened by anything, and is removed if it is open when
  the map closes it. Use it for every route the map can close.
- A lint rule keeps the plain imports out of the app, for example ESLint's `no-restricted-imports` for `router`,
  `useRouter`, `Link` and `Redirect` from `expo-router`.

A `beforeEnter` guard has no such second line: it is a client-side convenience for the user's path through the app,
and the server must enforce the same rule for the data.

## How it works

1. **Hold.** `guards.router.push('/loan/42')` does not call Expo Router. The href is matched to its route pattern
   (`/loan/[id]`).
2. **Access.** If the access map closes the route, `onDenied` is called and nothing else happens: the guard does not
   run, so no service is called.
3. **Resolve.** The guard runs. Meanwhile the overlay blocks touches and shows a loader if the check takes long.
4. **Open.** On `proceed` the original call is made on Expo Router's `router` (the same method, the same options,
   the params the guard decided on). On `redirect` the target is opened the same way, after its own access check and
   guard. On `block`, an error or a timeout nothing is called.

## Installation

```sh
npm install expo-router-guards
```

Requires Expo SDK 58 (`expo-router` 58, React Native 0.88): this is the only version the package was run on. It uses
public Expo Router API only (`router`, `Link`, `useSegments`, `useGlobalSearchParams`, `useNavigationContainerRef`,
`useSitemap`, `+native-intent`), so earlier SDKs may work, but none was tried.

## Integration (5 steps)

### 1. Create the guards

```ts
// src/navigation/guards.ts
import { createRouterGuards } from 'expo-router-guards';

export const guards = createRouterGuards({
  // All optional:
  routes: ['/', '/loan/[id]', '/loan/new', '/reports'], // the app's routes, for cold-start deep links (below)
  access: { unlisted: 'open' },                          // a route the access map does not list: open (default) or closed
  initialFallback: '/',                                  // where a refused cold-start deep link lands
  canOpen: (path) => featureFlags.isOn(path),            // an EXTRA condition for redirect targets
  getSessionKey: () => session.userId,                   // a pending result is dropped when it changes (logout, …)
  onBlocked: ({ message }) => message && toast.info(message),
  onDenied: ({ path }) => toast.info('You do not have access to this page'),
  onFailed: ({ reason, error }) => toast.error('This cannot be done right now.'),
});

export const { router, Link } = guards;
export const useRouter = () => router;
```

Routes are identified by their **route pattern**, the way Expo Router writes them: `/loan/[id]`, `/docs/[...slug]`,
`/`. Group segments and a trailing `index` are not part of a pattern: `/(tabs)/vault` and `/vault` are the same
route for the guards, and so are `/loan/index` and `/loan`.

`routes` matters before the app has rendered, which is when a cold-start deep link is checked: `/loan/new` is only
told apart from `/loan/[id]` when the guards know that `/loan/new` exists. Once `GuardHost` (step 3) is mounted the
routes are read from Expo Router and the option adds nothing.

### 2. Navigate through the guards

Replace the imports from `expo-router` with the ones from step 1:

```tsx
import { router, Link, useRouter } from '@/navigation/guards';

router.push('/loan/42?amount=1000');
router.replace({ pathname: '/loan/[id]', params: { id: 42 } });
<Link href="/loan/42" push>Apply</Link>
```

`guards.router` has the methods of Expo Router's `router`. `push`, `navigate`, `replace` and `dismissTo` are checked;
`prefetch` skips a closed or guarded route (a prefetch mounts the screen); `back`, `dismiss`, `dismissAll`,
`setParams` and the rest are passed on. Hrefs may be strings, href objects, relative (`./edit`, `../list`) or
external (`https://…`, passed on untouched).

`guards.Link` is Expo Router's `Link` (same props, same static members). A press on a link whose route is closed or
guarded goes through `guards.router`; any other link is left to Expo Router. `prefetch` is dropped on a link that
needs a check.

### 3. Mount `GuardHost` in the root layout

```tsx
// app/_layout.tsx
import { Stack } from 'expo-router';
import { GuardHost } from 'expo-router-guards';
import { guards } from '@/navigation/guards';

export default function RootLayout() {
  return (
    <>
      <Stack />
      <GuardHost guards={guards} />
    </>
  );
}
```

`GuardHost` tells the guards where the app is (relative hrefs), what is open (`ifOpen`) and which routes exist, and
renders the overlay shown while a check runs: touches are blocked at once, the dim and the spinner appear after
`spinnerDelayMs` (default 200), and the Android back button cancels the check. It takes the props of
`GuardOverlay` from `react-navigation-guards` (`spinnerDelayMs`, `renderIndicator`, `indicatorColor`, `dimStyle`,
`cancelOnHardwareBack`, `accessibilityLabel`); `overlay={false}` leaves the overlay out so you can draw your own
with `useGuardPending(guards)`.

### 4. Check system URLs

```ts
// app/+native-intent.ts
import { guards } from '@/navigation/guards';

export const redirectSystemPath = guards.redirectSystemPath;
```

See [Deep links and the first route](#deep-links-and-the-first-route).

### 5. Load the access map and protect its routes

```tsx
// app/_layout.tsx
const isAllowed = useAllowedScreens(guards);

<Stack>
  <Stack.Screen name="index" />
  <Stack.Protected guard={isAllowed('/reports')}>
    <Stack.Screen name="reports" />
  </Stack.Protected>
</Stack>
```

See [Route access](#route-access). Skip this step if you only use `beforeEnter`.

## Pre-open check

```ts
guards.beforeEnter(path, guard, { timeoutMs });
```

One guard per route pattern; registering again replaces it. `beforeEnter` returns a function that removes the
guard. The guard receives:

| Field                         | Meaning                                                                                       |
| ----------------------------- | --------------------------------------------------------------------------------------------- |
| `path`                        | The route pattern the guard is registered for (`/loan/[id]`)                                  |
| `params`                      | Dynamic segments and query params together. Values from a URL are strings (a catch-all is a string array); values from an href object are what the caller passed |
| `source`                      | `'navigation'` or `'deeplink'` (a system URL)                                                 |
| `requestedPath`               | The pattern originally requested (differs from `path` after a redirect)                       |
| `signal`                      | Aborted when the check is cancelled, superseded or timed out. Pass it to your HTTP calls      |
| `proceed(params?, options?)`  | Open this route. `params` replaces the caller's params when given                             |
| `redirect(path, params?, options?)` | Open another route instead: a pattern with params (`redirect('/loan/[id]', { id })`) or a concrete path (`redirect('/loan/7')`). Its access and its own guard apply too |
| `block(message?)`             | Open nothing. `message` is handed to `onBlocked`                                              |

What happens in each case:

| The guard…                              | Result                                                                           |
| --------------------------------------- | -------------------------------------------------------------------------------- |
| returns `proceed()`                     | The caller's own call is made on Expo Router: same method, same href, same options |
| returns `proceed(params)`               | The same method is called with the route's path built from `params`              |
| returns `redirect(...)`                 | The same method is called with the target, after the target's access check and guard |
| redirects to a closed route             | Nothing opens. `onDenied` with `cause: 'redirect'`                               |
| returns `block(message)`                | Nothing opens. `onBlocked`                                                       |
| throws                                  | Nothing opens. `onFailed` with `reason: 'error'`                                 |
| takes longer than `timeoutMs`           | Nothing opens. `onFailed` with `reason: 'timeout'` (default 15 000 ms, `defaultTimeoutMs`) |
| returns nothing                         | Nothing opens. `onFailed` with `reason: 'no-outcome'`                            |
| redirects in a loop / more than `maxRedirects` times | Nothing opens. `onFailed` with `reason: 'redirect-loop'`            |

A newer navigation supersedes the check in flight: the older result is dropped and nothing is reported for it. So is
a result that arrives after `getSessionKey()` changed or the access map was reset. `guards.cancel()` drops the check
in flight.

### A route that is already open: `ifOpen`

`proceed(params, { ifOpen })` and `redirect(path, params, { ifOpen })` say what happens when the route to open is
already open in a stack navigator on the focused branch of the navigation tree (focused, or further down the stack).
A route is "the same route" when its pattern is the same; `/loan/1` and `/loan/2` are both `/loan/[id]`. When
several are open, the topmost one counts.

| `ifOpen`             | The route is focused                                   | The route is further down the stack                                     |
| -------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------- |
| not given            | The caller's own method is used (`push` pushes, …)     | The caller's own method is used                                         |
| `navigate`           | `router.navigate`: Expo Router decides (below)         | `router.navigate`: a new route is pushed on top                         |
| `update`             | Its params become the new ones; it is not mounted again | The routes above it are closed and its params become the new ones; it is not mounted again |
| `replace`            | It is replaced with a new route: the screen mounts again | The routes above it are closed, then it is replaced with a new route  |
| `keep`               | Nothing happens                                        | The routes above it are closed; it stays as it is                       |
| `push`               | A new route is pushed on top                           | A new route is pushed on top; nothing is closed                         |

`ifOpen` may be a function that picks the mode from the open route:

```ts
proceed(params, {
  ifOpen: ({ sameParams, focused, above, params, openParams }) => (sameParams ? 'keep' : 'replace'),
});
```

`sameParams` compares the values the way a URL would carry them (`7` equals `'7'`). `above` lists the patterns of
the routes above the open one. Returning `undefined` means `navigate`.

What `router.navigate` does to a focused route is Expo Router's decision. On SDK 58: when only query params differ
(`/form/a` → `/form/a?step=2`) the screen stays and gets the new params; when a dynamic segment differs (`/form/a` →
`/form/b`) a new screen is pushed. Use `update` to keep the screen in both cases. `update` sets exactly the new
params: a param the open route has and the new ones lack is removed.

All five modes of `react-navigation-guards` exist here; they are expressed with public router calls:
`router.setParams` (`update`, focused), `router.dismissTo` (going back to the open route), `router.replace`,
`router.push` and `router.navigate`. Two cases are left to Expo Router:

- A route inside a tab navigator, or in a stack that is not on the focused branch, is not looked up: the caller's
  own method is used.
- A system URL: the guard runs, but the URL is handed back to Expo Router, which opens it its own way. `ifOpen` is
  not applied.

## Route access

`guards.access` is the access map of `react-navigation-guards`, keyed by route pattern:

```ts
await guards.access.load(() => api.get('/me/routes'));  // resolves with { '/reports': true, '/admin': false, … }
guards.access.setScreens({ '/admin': false });           // or store a map you already have
guards.access.isAllowed('/reports');                     // ask it
guards.access.reset();                                   // logout: forget the map, everything is open again
guards.access.bumpGeneration();                          // login: responses still in flight are dropped
guards.access.denied('/reports', 'server');              // report a 403 of a business API through onDenied
```

Until a map is loaded every route is open. With a map loaded, a route listed as `false` is closed. A route the map
does not list is open, unless `access: { unlisted: 'closed' }` is set: then every route of the app (the `routes`
option and what `GuardHost` reads from Expo Router) that the map leaves out is closed. `load` drops a response that
is out of date by the time it arrives (`reset` / `bumpGeneration` ran, or a later `load` finished first).

Group segments are ignored in the keys as well: `'/(app)/reports'` and `'/reports'` are the same entry.

A closed route is refused by `guards.router`, `guards.Link`, `guards.tabListeners`, `redirectSystemPath` and as a
redirect target; `onDenied` says where (`cause`: `navigation`, `deeplink`, `redirect`, `revoked`, `server`).

### Let Expo Router protect the routes too

Expo Router has its own, synchronous protection: `Stack.Protected` / `Tabs.Protected` with a boolean `guard`. Drive
it with the access map:

```tsx
import { useAllowedScreens } from 'expo-router-guards';

const isAllowed = useAllowedScreens(guards); // re-renders when the map changes

<Stack>
  <Stack.Protected guard={isAllowed('/reports')}>
    <Stack.Screen name="reports" />
  </Stack.Protected>
</Stack>

<Tabs>
  <Tabs.Protected guard={isAllowed('/campaigns')}>
    <Tabs.Screen name="campaigns" />
  </Tabs.Protected>
</Tabs>
```

This is what covers the navigations the wrappers do not see: Expo Router does not open a protected route whoever
asks for it, hides a protected tab, and removes a protected route that is open when its guard turns false. The two
work together: the guarded router reports the refusal (`onDenied`) and leaves the user where they are, and
`Stack.Protected` is the backstop.

Know what the backstop does on SDK 58: when a call that bypasses the guarded router asks for a protected route, or
when a protected route is removed while open, Expo Router shows the stack's first route in its place, which can
leave that route in the stack twice. Nothing is reported for a bypassing call.

### Revoked while open

```tsx
useRevokedRouteGuard(guards, {
  onRevoked: (path) => router.dismissTo('/'),
});
```

When a refreshed map closes a route that is open right now, `onDenied` is called with `cause: 'revoked'` and then
`onRevoked`. Use it for routes that are not inside `Stack.Protected`, or to tell the user why the page went away.
Every route of a stack counts as open; of a tab or drawer navigator only the focused one does.

## Deep links and the first route

`guards.redirectSystemPath` is an implementation of Expo Router's
[`redirectSystemPath`](https://docs.expo.dev/router/advanced/native-intent/). Every URL the operating system hands
to the app goes through it before Expo Router opens it:

| The URL's route…                    | App already running (`initial: false`)        | Cold start (`initial: true`)              |
| ----------------------------------- | --------------------------------------------- | ----------------------------------------- |
| has no guard and is open            | Opens as usual                                | Opens as usual                            |
| is closed by the access map         | Nothing opens. `onDenied`, `cause: 'deeplink'` | `initialFallback` opens. `onDenied` (not run) |
| guard answers `proceed`             | Opens, with the guard's params                | Opens, with the guard's params            |
| guard answers `redirect`            | The target opens                              | The target opens                          |
| guard blocks, throws or times out   | Nothing opens. `onBlocked` / `onFailed`       | `initialFallback` opens. `onBlocked` / `onFailed` |

The guard receives `source: 'deeplink'`. While it runs for a URL that arrived in the running app, the overlay is
shown; on a cold start nothing is rendered until the guard decides (the splash screen, or an empty screen, stays).
A route opened by a cold-start link is the only route of its stack: Expo Router puts nothing below it unless the
layout sets `initialRouteName`.

To do more in `+native-intent` (rewrite third-party URLs, wait for something), wrap it:

```ts
export async function redirectSystemPath(event: { path: string; initial: boolean }) {
  await session.restored;                       // e.g. load the access map before a cold-start link is judged
  return guards.redirectSystemPath({ ...event, path: rewrite(event.path) });
}
```

Things to know:

- **The access map on a cold start.** `redirectSystemPath` runs before the app renders. If the map is loaded later
  (in a layout effect), a cold-start link is judged with no map, which means open. Either wait for it as above, or
  put the route in `Stack.Protected`.
- **`initialFallback` is opened without a check.** Point it at a route that needs none.
- **The app's own first route.** In a development build Expo Router calls `redirectSystemPath` on every cold start,
  a launch without a URL included: the path is then the app's root (`myapp:///`), so a guard
  registered for `/` runs. Expo Go calls it for neither: there a cold start is not checked.
- `onBlocked`, `onDenied` and `onFailed` of a cold-start link fire before any screen is mounted. Keep the message
  and show it once the app is up.
- Only the URL's path decides the route. A custom scheme (`myapp://loan/7`), a universal link
  (`https://example.com/loan/7`) and an Expo Go URL (`exp://…/--/loan/7`) all mean `/loan/7`.

## Tabs

A press on a tab does not go through `router`. For JS tabs (`expo-router/js-tabs`) hold it with a listener:

```tsx
import { Tabs } from 'expo-router/js-tabs';

<Tabs.Screen name="vault" listeners={guards.tabListeners('/vault')} />
```

A press on a tab whose route is closed or guarded is prevented and sent through `guards.router.navigate(href)`; a
press on the focused tab, or on a tab that needs no check, is left alone. Native tabs have no such hook: protect
them with `Tabs.Protected` (access map) only.

## Typed routes

With Expo Router's [typed routes](https://docs.expo.dev/router/reference/typed-routes/) on, `createRouterGuards()`
reads the app's routes from them: `beforeEnter` and `redirect` only compile for a route that exists, with that
route's params. With typed routes off, any path is accepted and params are loose.

You can also pass your own list, which gives the params exact types:

```ts
type Routes = {
  '/': undefined;
  '/loan/[id]': { id: string; amount?: string };
  '/loan-status/[id]': { id: string };
};

const guards = createRouterGuards<Routes>();

guards.beforeEnter('/loan/[id]', ({ params, redirect, proceed }) =>
  params.amount ? proceed() : redirect('/loan-status/[id]', { id: params.id }),
);
```

`redirect` requires `params` exactly when the target has a required param. The types describe what your code
passes; a deep link is not validated against them.

## API

### `createRouterGuards<ParamList>(options?)`

Options are listed in [step 1](#1-create-the-guards). Returns:

| Member                              | Purpose                                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------------------------- |
| `router`                            | Expo Router's `router` with the checks in front                                           |
| `Link`                              | Expo Router's `Link` with the checks in front                                             |
| `access`                            | The access map (`load`, `setScreens`, `isAllowed`, `reset`, `bumpGeneration`, `denied`, `getState`, `subscribe`) |
| `beforeEnter(path, guard, options?)` | Register the guard of a route; returns an unregister function                            |
| `has(path)` / `clear()`             | Is a guard registered for the route; remove every guard                                   |
| `needsCheck(href)`                  | Is the href's route closed, or does it have a guard                                       |
| `redirectSystemPath(event)`         | For `app/+native-intent.ts`                                                               |
| `tabListeners(href)`                | `listeners` of a JS tab screen                                                            |
| `cancel()`                          | Drop the check in flight                                                                  |
| `getPending()` / `subscribe(fn)`    | The check in flight (`{ path, source }` or `null`)                                        |

### Components and hooks

| Export                                      | Purpose                                                                          |
| ------------------------------------------- | -------------------------------------------------------------------------------- |
| `<GuardHost guards />`                      | Required once, in the root layout. Location, open routes, known routes, overlay  |
| `useAllowedScreens(guards)`                 | `isAllowed(path)`, re-rendering when the map changes                             |
| `useScreenAccess(guards, selector?)`        | The access state (`status`, `screens`, `generation`)                             |
| `useRevokedRouteGuard(guards, { onRevoked })` | A refreshed map closed a route that is open                                    |
| `useGuardPending(guards)`                   | The check in flight, for your own loader                                         |

## Compared with react-navigation-guards

|                                   | `react-navigation-guards` (React Navigation 5 / 6 / 7)        | `expo-router-guards` (Expo Router)                              |
| --------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------- |
| Where the check runs              | In each navigator's router                                    | In front of the navigation call                                 |
| Can a navigation skip it          | No: every action passes the router                            | Yes: anything that does not use the wrappers (table at the top) |
| Screens are identified by         | Route name                                                    | Route pattern (`/loan/[id]`)                                    |
| Access map inside the navigator   | The router refuses the action                                 | `Stack.Protected`, driven by the map                            |
| `RESET`, initial state, tab presses | Checked by the router                                       | Deep links through `+native-intent`; JS tab presses through a listener |
| `ifOpen`                          | Applied by the router                                         | Applied with `setParams`, `dismissTo`, `replace`, `push`, `navigate` |

Expo Router 58 keeps one global navigation tree and calls its routers speculatively, so holding an action inside a
router does not stop the screen from mounting there; that is why this is a separate package with a different
mechanism. If you use React Navigation directly, use `react-navigation-guards`.

## What Expo Router already offers

- **`Stack.Protected` / `Tabs.Protected`** close routes by a synchronous boolean. If a boolean you already have in
  React state is all you need (signed in or not), you do not need this package.
- **`<Redirect>`** and redirects in layouts send the user elsewhere after a route has matched.
- **`+native-intent`** rewrites system URLs.

This package adds what those do not: an **asynchronous** check that runs before the route opens (no flash of the
target, no "open then go back"), its outcomes (`proceed` with data, `redirect`, `block`, timeout, cancellation), a
server-driven access map with stale-response handling and a single `onDenied` report, and `ifOpen`.

## What was verified

Run by hand on the iOS simulator (iPhone 18 Pro Max, iOS 27.2) with `expo-router` 58.0.34 and React Native 0.88.2,
using the app in [`example/`](example/README.md), in Expo Go 58.0.7 and as a development build (debug). Its README
lists each scenario with the result that was observed:

- every outcome of a guard through the guarded `router`: proceed with changed params, redirect, redirect to a
  guarded route, redirect to a closed route, block, a thrown error, a timeout with the overlay;
- the guarded `Link`, a relative href, a static route next to a dynamic one;
- the access map through the guarded `router`, with `Stack.Protected` and `Tabs.Protected`, logout, and revocation
  with and without `Stack.Protected`;
- a URL handed to the operating system while the app is running, from inside the app (`Linking.openURL`) and from
  outside it (`xcrun simctl openurl`): proceed, redirect, block, a closed route;
- a cold start (development build): a plain launch, and a deep link whose guard proceeds, redirects (also to a
  guarded route), blocks, throws or times out, or that has no guard;
- a JS tab press held by `tabListeners`;
- all five `ifOpen` modes and the function form, with the route focused and further down the stack;
- what is not covered: Expo Router's own `router` skips the guard and opens a route the map closes.

Not verified:

- A cold-start link to a route the access map closes: the example loads its map after the first render, so such a
  link is judged open, as described above. A release (standalone) build was not made.
- Android, a real device, the web.
- Expo SDKs other than 58.
- Universal links (`https://…`); only the custom scheme was sent.
- `Link` with `replace`, `push`, `dismissTo` or `asChild` (unit tests cover the router methods they map to), native
  tabs, drawers, link previews and `Link.Menu`.

## Tests

```sh
npm test
```

Type-checks the source and the type tests, builds to `dist`, and runs the unit tests in Node (`node:test`): path
matching, the navigation state lookup, and the guards against a stand-in router.

## License

MIT
