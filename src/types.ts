import type { Href, ImperativeRouter, RouteInputParams, RoutePath } from 'expo-router';
import type {
  DeniedCause,
  GuardFailureReason,
  GuardOptions,
  IfOpen,
  NavigationSource,
  OpenOptions,
  PendingGuard,
  ScreenAccess,
} from 'react-navigation-guards';

/**
 * Route pattern → params, read from Expo Router's typed routes
 * (`experiments.typedRoutes`). With typed routes off every path is accepted
 * and params are loose.
 */
export type ExpoRouterParamList = { [Path in RoutePath]: RouteInputParams<Path> };

/** Paths of a param list (`/loan/[id]`). */
export type PathOf<ParamList> = keyof ParamList & string;

type RequiredKeys<Params> = { [Key in keyof Params]-?: {} extends Pick<Params, Key> ? never : Key }[keyof Params];

/** `[path, params, options]` of a redirect; `params` is required exactly when the route has a required param. */
export type RedirectArgs<ParamList, Target extends PathOf<ParamList>> = Target extends unknown
  ? [RequiredKeys<ParamList[Target]>] extends [never]
    ? [path: Target, params?: ParamList[Target], options?: OpenOptions<ParamList[Target]>]
    : [path: Target, params: ParamList[Target], options?: OpenOptions<ParamList[Target]>]
  : never;

export type GuardOutcome =
  | { kind: 'proceed'; params?: object; ifOpen?: IfOpen<any> }
  | { kind: 'redirect'; path: string; params?: object; ifOpen?: IfOpen<any> }
  | { kind: 'block'; message?: string };

export interface GuardContext<ParamList = ExpoRouterParamList, Path extends PathOf<ParamList> = PathOf<ParamList>> {
  /** Route pattern this guard is registered for, without group segments (`/loan/[id]`). */
  path: Path;
  /**
   * Dynamic segments and query params the caller / URL passed (after an earlier
   * redirect: the redirect's params). Values from a URL are strings; values
   * from an href object are whatever the caller passed.
   */
  params: ParamList[Path];
  /** `deeplink`: a system URL handled by `redirectSystemPath`. */
  source: NavigationSource;
  /** Path originally requested (differs from `path` after a redirect). */
  requestedPath: string;
  /** Aborted when the request is cancelled, superseded or timed out. Pass it to your HTTP calls. */
  signal: AbortSignal;

  /** Open this route. `params` replaces the caller's params when given. */
  proceed(params?: ParamList[Path], options?: OpenOptions<ParamList[Path]>): GuardOutcome;
  /** Open another route instead (its own guard runs too). */
  redirect<Target extends PathOf<ParamList>>(...args: RedirectArgs<ParamList, Target>): GuardOutcome;
  /** Open nothing. `message` is handed to `onBlocked`. */
  block(message?: string): GuardOutcome;
}

export type Guard<ParamList = ExpoRouterParamList, Path extends PathOf<ParamList> = PathOf<ParamList>> = (
  context: GuardContext<ParamList, Path>,
) => GuardOutcome | Promise<GuardOutcome>;

export interface RouterGuardsOptions<ParamList = ExpoRouterParamList> {
  /**
   * Route patterns of the app (`/loan/[id]`). They are needed before the app
   * has rendered, which is when a cold-start deep link is checked: a static
   * route next to a guarded dynamic one (`/loan/new` beside `/loan/[id]`) is
   * only told apart when it is listed. Once `GuardHost` is mounted the routes
   * are read from Expo Router by themselves.
   */
  routes?: readonly PathOf<ParamList>[];
  access?: {
    /**
     * A route of the app that a loaded access map does not list.
     * `open` (default): only an explicit `false` closes a route.
     * `closed`: every route the map leaves out is closed.
     */
    unlisted?: 'open' | 'closed';
  };
  /**
   * Where a cold-start deep link lands when its route is closed, blocked or
   * its check fails. Opened without a check. Default `/`.
   */
  initialFallback?: string;
  /** An extra condition for redirect targets, on top of the access map. Default: every path. */
  canOpen?: (path: PathOf<ParamList>) => boolean;
  /**
   * Identity of the current session (user id, token generation, …). A result
   * that arrives after it changed is dropped. Compared with Object.is.
   */
  getSessionKey?: () => unknown;
  /** A guard answered block(). Show `message` if you want to. */
  onBlocked?: (info: { path: string; message?: string; source: NavigationSource }) => void;
  /**
   * A route was refused: by the access map (`cause` navigation / deeplink /
   * revoked), as a redirect target (`redirect`, also when `canOpen` refuses
   * it), or reported by the app (`server`).
   */
  onDenied?: (info: {
    path: string;
    requestedPath: string;
    source: NavigationSource;
    cause: DeniedCause;
    reason?: string | null;
  }) => void;
  /** The check failed (threw, timed out, redirect loop, no outcome). Nothing opened. */
  onFailed?: (info: { path: string; reason: GuardFailureReason; error?: unknown; source: NavigationSource }) => void;
  /** Default 15 000. */
  defaultTimeoutMs?: number;
  /** A redirect chain longer than this fails as a loop. Default 5. */
  maxRedirects?: number;
}

/** What `listeners` of a tab screen receives. */
export interface TabListenerProps {
  navigation: { isFocused(): boolean };
}

export interface CoreRouterGuards<ParamList = ExpoRouterParamList> {
  /**
   * The access map: which routes may open at all, keyed by route pattern.
   * Load it from your server (`access.load` / `setScreens`), forget it on
   * logout (`access.reset`), ask it (`access.isAllowed`).
   */
  access: ScreenAccess;
  /**
   * Expo Router's `router` with the checks in front: `push`, `navigate`,
   * `replace` and `dismissTo` run the access map and the route's guard first;
   * `prefetch` skips a closed or guarded route. Everything else is passed on.
   */
  router: ImperativeRouter;

  /** Register the check that runs before `path` opens. One per path; returns an unregister function. */
  beforeEnter<Path extends PathOf<ParamList>>(path: Path, guard: Guard<ParamList, Path>, options?: GuardOptions): () => void;
  has(path: string): boolean;
  /** Remove every guard (tests). */
  clear(): void;
  /** Is the route of this href closed, or does it have a guard? */
  needsCheck(href: Href): boolean;

  /**
   * `redirectSystemPath` for `app/+native-intent.ts`: checks a system URL
   * before Expo Router opens it. Resolves with the path to open, with
   * `initialFallback` for a refused cold-start URL, and with `null` (stay
   * where you are) for a refused URL while the app is running.
   */
  redirectSystemPath(event: { path: string; initial: boolean }): Promise<string | null>;
  /**
   * `listeners` of a JS tab screen: a press on the tab is held until the
   * checks of `href` have decided.
   *
   *   <Tabs.Screen name="vault" listeners={guards.tabListeners('/vault')} />
   */
  tabListeners(href: Href): (props: TabListenerProps) => { tabPress(event: { preventDefault(): void }): void };

  /** Cancel the check in flight. Nothing opens, nothing is reported. */
  cancel(): void;
  getPending(): PendingGuard | null;
  subscribe(listener: (pending: PendingGuard | null) => void): () => void;
}
