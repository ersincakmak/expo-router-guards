# Example

A small Expo Router app (Expo SDK 58) that exercises every part of `expo-router-guards`: the guarded `router` and
`Link`, the access map with `Stack.Protected` and `Tabs.Protected`, revocation, system deep links, a tab press and
`ifOpen`.

It is for trying the library by hand. It is not part of the published package (`files` in the root `package.json`
leaves `example/` out) and CI does not build it.

## Run

The app is standalone and has its own lockfile. Use the Expo Go that matches SDK 58 (`npm run ios` installs it on
the simulator).

```sh
cd example
npm install
npm run ios          # or: npm start, then open the app in Expo Go
npm run typecheck    # checks the app and the library source
```

Nothing has to be built first: the app reads the library straight from `../src`.

Expo Go does not run `+native-intent` on a cold start (see Known limits). For scenario 5 make a development build:

```sh
npx expo run:ios     # creates ios/ (ignored by git), builds, installs and starts Metro
```

## Layout

```
example/
├── app/
│   ├── _layout.tsx           root Stack, Stack.Protected, useRevokedRouteGuard, GuardHost
│   ├── +native-intent.ts     redirectSystemPath = guards.redirectSystemPath
│   ├── (tabs)/_layout.tsx    JS tabs, Tabs.Protected, tabListeners
│   ├── (tabs)/index.tsx      Home: the controls of every scenario
│   ├── (tabs)/campaigns.tsx  a guarded tab
│   ├── loan/[id].tsx         a guarded dynamic route
│   ├── loan/new.tsx          a static route next to it, without a guard
│   ├── status.tsx            a redirect target
│   ├── reports.tsx           inside Stack.Protected
│   ├── settings.tsx          closed by the access map only
│   ├── form/[module].tsx     the ifOpen route
│   └── detail.tsx            a route to put on top of the form
└── demo/
    ├── guards.ts             everything set up for expo-router-guards
    ├── server.ts             a pretend backend whose answers the Home screen can change
    ├── store.ts              the demo's settings and the last three reports of the guards
    ├── ui.tsx                buttons, pills and the frame every screen is drawn in
    └── FormControls.tsx      the controls of scenario 3
```

Start reading at `demo/guards.ts`, then `app/_layout.tsx`.

## How the library is consumed from source

- **Metro** (`metro.config.js`) resolves `expo-router-guards` to `../src/index.ts`, watches `../src`, and resolves
  every package from the app's own `node_modules`, so there is one copy of `react`, `react-native` and
  `expo-router`. `react-navigation-guards` is the published package from npm.
- **TypeScript** (`tsconfig.json`) maps the same names with `paths`.

## What every screen shows

Under the screen's name:

- the **root stack** as text, for example `(tabs)/index › form/[module] › detail`;
- the screen's **instance number** and its params, for example `#4 {"module":"edu"}`. The number goes up each time a
  screen component mounts, so "the same number" means the screen was not mounted again;
- the last three **reports** of the guards (`check started`, `denied`, `blocked`, `failed`), newest first.

The focused screen also writes the same line to the Metro log: `[demo] Form #4 {"module":"edu"} | (tabs)/index ›
form/[module] | …`. `+native-intent` logs each system URL and its answer: `[native-intent] routerguards://loan/7
initial=true -> /loan/7?offer=4.9`.

`Reset demo` restores the initial settings, reloads the access map and returns to Home.

## Scenarios

"Opens with the offer" means the Loan screen shows `offer 4.9`: the guard of `/loan/[id]` adds that param, so its
presence proves the guard ran before the screen mounted. `Link: …` buttons hand a URL to the operating system
(`Linking.openURL`), the way a deep link from another app arrives in the running app.

### 1. Route access (Home)

The pills are the pretend server's answer. Tapping one closes or opens the route and reloads the map.

| Steps                                                       | Result                                                                                         |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Close `/reports`, tap `Reports`                             | Nothing opens. `denied: /reports (navigation)`                                                 |
| Close `/reports`, tap `Link: /reports`                      | Nothing opens. `denied: /reports (deeplink)`                                                   |
| Close `/settings`, tap `Settings`                           | Nothing opens. `denied: /settings (navigation)`                                                |
| Close `/loan/[id]`, tap `Apply (router)`                    | Nothing opens and the guard does not run. `denied: /loan/[id] (navigation)`                    |
| Close `/campaigns`                                          | The Campaigns tab disappears (`Tabs.Protected`). Nothing is reported while Home is focused     |
| Close `/campaigns`, answer `campaign only`, tap `Apply (router)` | The redirect target is closed: nothing opens. `denied: /campaigns (redirect)`             |
| Open Settings, tap `Server closes this route`               | `denied: /settings (revoked)`, then `onRevoked` returns to Home (`router.dismissTo('/')`)       |
| Open Reports, tap `Server closes this route`                | `denied: /reports (revoked)`. `Stack.Protected` removes Reports; Expo Router puts the stack's first route in its place, so the stack reads `(tabs)/index › (tabs)/index` |
| Close `/loan/[id]`, tap `Log out`, tap `Apply (router)`     | The map is forgotten: every route is open again, the guard runs, Loan opens with the offer     |

### 2. Pre-open check (Home)

The pills are the loan service's answer to the guard of `/loan/[id]` (600 ms, timeout 2 s).

| Answer               | Tap                 | Result                                                                                  |
| -------------------- | ------------------- | --------------------------------------------------------------------------------------- |
| `eligible`           | `Apply (router)`    | `check started: /loan/[id] (navigation)`, then Loan opens with `id 1, amount 1000, offer 4.9` |
| `eligible`           | `Apply (Link)`      | The same through the guarded `Link`: `id 2, amount 2000, offer 4.9`                     |
| `eligible`           | `Link: /loan/2500`  | `check started: /loan/[id] (deeplink)`, then Loan opens with `id 2500, amount 2500, offer 4.9` |
| `eligible`           | `Relative: ./5?amount=500` on Loan | The relative href is resolved to `/loan/[id]`, the guard runs, a second Loan opens with `id 5` |
| `active application` | `Apply (router)`    | LoanStatus opens with `id 7` instead. Loan is never mounted                             |
| `campaign only`      | `Apply (router)`    | Redirect to a guarded route: `check started: /campaigns` follows, then the Campaigns tab is shown |
| `rejected`           | `Apply (router)`    | Nothing opens. `blocked: /loan/[id] - You cannot apply right now.`                      |
| `rejected`           | `Link: /loan/2500`  | Nothing opens. The same report                                                          |
| `error`              | `Apply (router)`    | Nothing opens. `failed: /loan/[id] (error)`                                             |
| `slow`               | `Apply (router)`    | The overlay (dim and spinner) covers Home for 2 s, then `failed: /loan/[id] (timeout)`  |
| any                  | `/loan/new`         | The static route wins over `/loan/[id]`: NewLoan opens at once, no check                |
| any                  | the Campaigns tab   | The press is held: `check started: /campaigns (navigation)`, 400 ms later the tab is shown |

### 3. Already open route (Home, Form, Detail)

`/form/[module]` has a guard that only passes the chosen `ifOpen` on. `Open the form` opens `/form/personal`; `Open
Detail on top` puts Detail above it. `Form: personal`, `Form: edu` and `personal?step=2` call
`router.navigate(...)`.

With the form focused:

| `ifOpen`   | Tap                                         | Result                                                                         |
| ---------- | ------------------------------------------- | ------------------------------------------------------------------------------ |
| `navigate` | `personal?step=2` on `/form/personal`       | Same instance, params `{module: personal, step: 2}`                            |
| `navigate` | `Form: personal` on `/form/personal?step=2` | Same instance, `step` is gone                                                  |
| `navigate` | `Form: edu` on `/form/personal`             | A new Form is pushed on top (Expo Router treats another `module` as another screen) |
| `update`   | `Form: personal` on `/form/edu`             | Same instance, `module` becomes `personal`                                     |
| `update`   | `Form: personal` on `/form/personal?step=2` | Same instance, `step` is gone                                                  |
| `replace`  | `Form: edu`                                 | A new instance in the same place; the stack keeps its length                   |
| `keep`     | `Form: personal` on `/form/edu`             | Nothing changes                                                                |
| `push`     | `Form: personal`                            | A new Form is pushed on top                                                    |
| `by case`  | the same params, then other params          | Nothing changes; then a new instance in the same place (`keep`, then `replace`) |

With Detail on top of the form:

| `ifOpen`   | Tap                                                    | Result                                                                |
| ---------- | ------------------------------------------------------ | --------------------------------------------------------------------- |
| `navigate` | `Form: edu` (the open form is `edu`)                   | A new Form is pushed on top of Detail                                 |
| `update`   | `Form: personal`                                       | Detail closes; the open form keeps its instance and gets the new params |
| `update`   | `Form: personal` (the open form is `personal?step=2`)  | Detail closes; same instance, `step` is gone                          |
| `replace`  | `Form: edu`                                            | Detail closes; the form is a new instance                             |
| `keep`     | `Form: personal`                                       | Detail closes; the form is untouched (still `edu`)                    |
| `push`     | `Form: personal`                                       | A new Form is pushed on top of Detail                                 |
| `by case`  | `Form: personal`                                       | The rule answers `push` when the form is not focused: the same        |

`Link: /form/car` hands the route to the operating system. The guard runs, but `ifOpen` is not applied to a system
URL: Expo Router opens it its own way (a new Form is pushed).

### 4. Not covered: Expo Router called directly (Home)

These buttons call `router` imported from `expo-router`, not the guarded one.

| Steps                              | Result                                                                                        |
| ---------------------------------- | --------------------------------------------------------------------------------------------- |
| Tap `/loan/3`                      | Loan opens with `offer none: the guard did not run`                                           |
| Close `/settings`, tap `/settings` | Settings opens although the map closes it: nothing protects it                                |
| Close `/reports`, tap `/reports`   | Reports does not open (`Stack.Protected`); Expo Router pushes the stack's first route instead: `(tabs)/index › (tabs)/index`. Nothing is reported |

### 5. Cold start (development build)

Stop the app, then hand it a URL, for example with `xcrun simctl openurl booted "routerguards://loan/7?amount=700"`
(iOS asks "Open in router-guards?" first). After a cold start the Home pills are back to their defaults, so a link
chooses the loan service's answer with `?answer=…`.

| URL                                                       | Result                                                                                   |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| none: start the app without a URL (`xcrun simctl launch`) | `[native-intent] routerguards:/// initial=true`; Home opens                              |
| `routerguards://loan/7?amount=700`                        | The guard runs (`deeplink`); Loan opens with `id 7, amount 700, offer 4.9`, alone in its stack |
| `routerguards://loan/7?amount=700&answer=active%20application` | LoanStatus opens with `id 7`; Loan is never mounted                                 |
| `routerguards://loan/7?answer=campaign%20only`            | Redirect to a guarded route: `check started: /campaigns (deeplink)`, then Campaigns      |
| `routerguards://loan/7?answer=rejected`                   | `initialFallback` (`/`): Home opens with `blocked: /loan/[id] - You cannot apply right now.` |
| `routerguards://loan/7?answer=error`                      | Home opens with `failed: /loan/[id] (error)`                                             |
| `routerguards://loan/7?answer=slow`                       | The screen stays empty for 2 s (the example has no splash image), then Home with `failed: /loan/[id] (timeout)` |
| `routerguards://loan/new`                                 | NewLoan opens, no check                                                                  |

The same URLs sent while the app is running are checked with `initial=false`: with `answer=active%20application`
LoanStatus is pushed, with no answer Loan is pushed with the offer.

## Known limits

- **Cold start in Expo Go.** Expo Go does not call `redirectSystemPath` for the URL the app is launched with, and
  it drops that URL's path: `exp://127.0.0.1:8081/--/loan/7` on a stopped app opens Home. A cold-start deep link
  can only be tried in a development or standalone build.
- **`Stack.Protected` and the stack's first route.** When a protected route is refused or removed, Expo Router
  shows the stack's first route in its place, which can leave that route in the stack twice (rows above). This is
  Expo Router's behaviour; the guarded router avoids it for navigations that go through it, because it refuses the
  route before Expo Router sees the call.
- **`ifOpen` and system URLs.** See scenario 3.

## Verification log

Run by hand on the iPhone 18 Pro Max simulator, iOS 27.2, with `expo` 58.1.1, `expo-router` 58.0.34, React Native
0.88.2, `react-navigation-guards` 0.2.0 and Node 22.18. Results were read from the `[demo]` and `[native-intent]`
lines in the Metro log and from screenshots (overlay, hidden tab, the empty screen of a slow cold start).

- 2026-12-09, Expo Go 58.0.7: every row of scenarios 1 to 4 gave the result written in its row.
- 2026-12-10, development build (`npx expo run:ios`, debug, Xcode 27.2): every row of scenario 5, and the URLs of
  scenario 5 sent from outside the app while it was running.
- `npm run typecheck` passes with typed routes generated (`.expo/types/router.d.ts`) and without them.

Not run:

- A cold-start link to a route the access map closes: the map is loaded after the first render, so it would be
  judged open.
- A release build, Android, a physical device, the web, universal links.
- `Link` with `replace`, `push`, `dismissTo` or `asChild`, link previews, native tabs, a drawer.
