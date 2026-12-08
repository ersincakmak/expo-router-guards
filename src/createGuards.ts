import {
  createNavigationGuards,
  type GuardCommit,
  type NavigationGuards,
  type OpenMode,
  type ScreenAccess,
} from 'react-navigation-guards';
import {
  buildHref,
  createPathMatcher,
  normalizePath,
  parseHref,
  pathOfUrl,
  sameParams,
  type HrefLike,
  type Location,
  type Params,
  type Target,
} from './paths';
import { findOpenRoute, type StateLike } from './state';
import type { CoreRouterGuards, ExpoRouterParamList, GuardContext, RouterGuardsOptions } from './types';

type OpenMethod = 'push' | 'navigate' | 'replace' | 'dismissTo';

/** The part of Expo Router's `router` the guards call. */
export interface RouterLike {
  push(href: any, options?: any): void;
  navigate(href: any, options?: any): void;
  replace(href: any, options?: any): void;
  dismissTo(href: any, options?: any): void;
  prefetch(href: any, options?: any): void;
  setParams(params: any): void;
}

/** What `GuardHost` gives the guards: where the app is, and what is open. */
export interface Host {
  getLocation(): Location;
  getRootState(): StateLike | undefined;
}

export interface Internals {
  /** The guard engine of `react-navigation-guards` (pending state, timeouts, redirects, stale results). */
  engine: NavigationGuards<any>;
  attach(host: Host): () => void;
  /** Make route patterns known (from Expo Router's sitemap). */
  register(paths: readonly string[]): void;
}

/** What a held navigation was, kept on the request until its check has decided. */
interface Intent {
  method: OpenMethod;
  href: HrefLike;
  options?: object;
  target: Target;
  /** A system URL: the result is handed back to Expo Router instead of being navigated to. */
  settle?: (href: string) => void;
}

const ROUTER_METHODS = [
  'back',
  'canGoBack',
  'dismiss',
  'dismissAll',
  'canDismiss',
  'setParams',
  'reload',
  'setTransitionMode',
];

const isDev = (): boolean => typeof process === 'undefined' || process.env?.NODE_ENV !== 'production';
const warn = (message: string) => {
  if (isDev()) {
    console.warn(`[expo-router-guards] ${message}`);
  }
};

/** App callbacks run outside the caller's stack: a throw is logged, not left as an unhandled rejection. */
const defer = (run: () => void) => {
  Promise.resolve()
    .then(run)
    .catch((error) => console.error('[expo-router-guards] a callback threw:', error));
};

const internals = new WeakMap<object, Internals>();

export function internalsOf(guards: object): Internals {
  const found = internals.get(guards);
  if (!found) {
    throw new Error('[expo-router-guards] not a guards object: pass the value of createRouterGuards().');
  }
  return found;
}

const normalizeKeys = (screens: Record<string, boolean>): Record<string, boolean> =>
  Object.fromEntries(Object.entries(screens).map(([path, allowed]) => [normalizePath(path), allowed]));

/**
 * The guards without React: the real router is passed in, so this runs (and
 * is tested) in Node. `createRouterGuards` binds it to Expo Router.
 */
export function createGuards<ParamList = ExpoRouterParamList>(
  real: RouterLike,
  options: RouterGuardsOptions<ParamList> = {},
): CoreRouterGuards<ParamList> {
  const { routes = [], access: accessOptions, initialFallback = '/', ...engineOptions } =
    options as RouterGuardsOptions<any>;
  const closeUnlisted = accessOptions?.unlisted === 'closed';
  const matcher = createPathMatcher();
  const known = new Set<string>();
  const register = (paths: readonly string[]) =>
    paths.forEach((path) => {
      known.add(normalizePath(path));
      matcher.add(path);
    });
  register(routes);

  const engine = createNavigationGuards<any>({
    canOpen: engineOptions.canOpen,
    getSessionKey: engineOptions.getSessionKey,
    onBlocked: engineOptions.onBlocked,
    onDenied: engineOptions.onDenied,
    onFailed: engineOptions.onFailed,
    defaultTimeoutMs: engineOptions.defaultTimeoutMs,
    maxRedirects: engineOptions.maxRedirects,
    access: { isKnown: (path) => closeUnlisted && known.has(path) },
  });

  let host: Host | undefined;
  let warnedNoHost = false;

  const parse = (href: HrefLike, linkOptions?: { relativeToDirectory?: boolean }) =>
    parseHref(href, matcher, { location: host?.getLocation(), relativeToDirectory: linkOptions?.relativeToDirectory });

  const learn = (screens: Record<string, boolean>) => {
    Object.keys(screens).forEach((path) => matcher.add(path));
    return normalizeKeys(screens);
  };
  const access: ScreenAccess = {
    ...engine.access,
    isAllowed: (path) => engine.access.isAllowed(normalizePath(path)),
    setScreens: (screens) => engine.access.setScreens(learn(screens)),
    load: (fetcher) =>
      engine.access.load(async () => {
        const screens = await fetcher();
        return screens ? learn(screens) : screens;
      }),
    denied: (path, cause, reason) => engine.access.denied(normalizePath(path), cause, reason),
  };

  const hrefOf = (path: string, params: Params, hash?: string) => {
    const href = buildHref(path, params, hash);
    if (href.split(/[?#]/)[0].includes('//')) {
      warn(`"${path}" is opened without a value for one of its dynamic segments.`);
    }
    return href;
  };

  /** A check has decided: call the real router (or hand a system URL back). */
  const apply = (commit: GuardCommit) => {
    const intent = commit.action?.payload as Intent;
    const changed = commit.redirected || !sameParams(commit.params, intent.target.params);
    const built = hrefOf(commit.path, commit.params, commit.redirected ? undefined : intent.target.hash);
    if (intent.settle) {
      intent.settle(changed ? built : (intent.href as string));
      return;
    }
    const open = commit.ifOpen ? findOpenRoute(host?.getRootState(), commit.path) : undefined;
    if (!open) {
      real[intent.method](changed ? built : intent.href, intent.options);
      return;
    }
    const mode: OpenMode | undefined =
      typeof commit.ifOpen === 'function'
        ? commit.ifOpen({
            path: commit.path,
            params: commit.params,
            openParams: open.params,
            sameParams: sameParams(commit.params, open.params),
            focused: open.focused,
            above: open.above,
          })
        : commit.ifOpen;
    const current = hrefOf(commit.path, open.params);
    switch (mode) {
      case 'push':
        real.push(built, intent.options);
        return;
      case 'replace':
        if (!open.focused) {
          real.dismissTo(current);
        }
        real.replace(built, intent.options);
        return;
      case 'update':
        if (open.focused) {
          // `setParams` merges: a param the open route has and the new ones lack is cleared.
          const stale = Object.keys(open.params).filter((key) => !(key in commit.params));
          real.setParams({ ...Object.fromEntries(stale.map((key) => [key, undefined])), ...commit.params });
        } else {
          real.dismissTo(built, intent.options);
        }
        return;
      case 'keep':
        if (!open.focused) {
          real.dismissTo(current);
        }
        return;
      default:
        real.navigate(built, intent.options);
    }
  };
  engine.setCommitter(apply);

  const open = (method: OpenMethod, href: HrefLike, linkOptions?: { relativeToDirectory?: boolean }) => {
    if (!host && !warnedNoHost) {
      warnedNoHost = true;
      warn('GuardHost is not mounted: relative hrefs and `ifOpen` need it. Render <GuardHost guards={guards} /> in the root layout.');
    }
    const target = parse(href, linkOptions);
    if (!target) {
      real[method](href, linkOptions);
      return;
    }
    if (!access.isAllowed(target.path)) {
      defer(() => access.denied(target.path, 'navigation'));
      return;
    }
    if (!engine.has(target.path)) {
      real[method](href, linkOptions);
      return;
    }
    const intent: Intent = { method, href, options: linkOptions, target };
    engine
      .request({ path: target.path, params: target.params, source: 'navigation', action: { type: method, payload: intent } })
      .catch((error) => console.error('[expo-router-guards] a callback threw:', error));
  };

  const needsCheck = (href: HrefLike, linkOptions?: { relativeToDirectory?: boolean }) => {
    const target = parse(href, linkOptions);
    return !!target && (!access.isAllowed(target.path) || engine.has(target.path));
  };

  const router: Record<string, unknown> = {};
  [...ROUTER_METHODS, ...Object.keys(real)].forEach((name) => {
    // Looked up on every call: Expo Router fills its `router` object in once the app has rendered.
    router[name] = (...args: unknown[]) => (real as unknown as Record<string, (...a: unknown[]) => unknown>)[name](...args);
  });
  router.push = (href: HrefLike, linkOptions?: object) => open('push', href, linkOptions);
  router.navigate = (href: HrefLike, linkOptions?: object) => open('navigate', href, linkOptions);
  router.replace = (href: HrefLike, linkOptions?: object) => open('replace', href, linkOptions);
  router.dismissTo = (href: HrefLike, linkOptions?: object) => open('dismissTo', href, linkOptions);
  router.prefetch = (href: HrefLike, linkOptions?: object) => {
    // A prefetch mounts the screen: one that is closed or still has to pass its guard is not prefetched.
    if (!needsCheck(href, linkOptions)) {
      real.prefetch(href, linkOptions);
    }
  };

  const guards: CoreRouterGuards<any> = {
    access,
    router: router as unknown as CoreRouterGuards['router'],

    beforeEnter(path, guard, guardOptions) {
      matcher.add(path);
      return engine.beforeEnter(
        normalizePath(path),
        (context) =>
          guard({
            ...(context as unknown as GuardContext<any, any>),
            redirect: (to: string, params?: Params, redirectOptions?: object) => {
              const target = parse(params ? { pathname: to, params } : to);
              return context.redirect(target?.path ?? to, target?.params ?? params, redirectOptions);
            },
          }) as ReturnType<typeof context.proceed>,
        guardOptions,
      );
    },
    has: (path) => engine.has(normalizePath(path)),
    clear: () => engine.clear(),
    needsCheck: (href) => needsCheck(href as HrefLike),

    async redirectSystemPath({ path, initial }) {
      const refused = initial ? initialFallback : null;
      try {
        const target = parse(pathOfUrl(path));
        if (!target) {
          return path;
        }
        if (!access.isAllowed(target.path)) {
          defer(() => access.denied(target.path, 'deeplink'));
          return refused;
        }
        if (!engine.has(target.path)) {
          return path;
        }
        let result = refused;
        const intent: Intent = {
          method: 'navigate',
          href: path,
          target,
          settle: (href) => {
            result = href;
          },
        };
        await engine.request({
          path: target.path,
          params: target.params,
          source: 'deeplink',
          action: { type: 'system', payload: intent },
        });
        return result;
      } catch (error) {
        // Expo Router does not catch what this function throws.
        console.error('[expo-router-guards] redirectSystemPath failed:', error);
        return refused;
      }
    },

    tabListeners: (href) => ({ navigation }) => ({
      tabPress(event) {
        if (navigation.isFocused() || !needsCheck(href as HrefLike)) {
          return;
        }
        event.preventDefault();
        open('navigate', href as HrefLike);
      },
    }),

    cancel: () => engine.cancel(),
    getPending: engine.getPending,
    subscribe: engine.subscribe,
  };

  internals.set(guards, {
    engine,
    register,
    attach(next) {
      host = next;
      return () => {
        if (host === next) {
          host = undefined;
        }
      };
    },
  });
  return guards as CoreRouterGuards<ParamList>;
}
