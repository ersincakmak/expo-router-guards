import { normalizePath, type Params } from './paths';

interface RouteLike {
  name: string;
  key?: string;
  params?: object;
  state?: StateLike;
}
export interface StateLike {
  type?: string;
  index?: number;
  routes: readonly RouteLike[];
}

export interface OpenRoute {
  params: Params;
  /** It is the focused screen. */
  focused: boolean;
  /** Paths of the screens above it in its stack, bottom to top. */
  above: string[];
}

const INTERNAL = /^__/;

/** Params of a route without Expo Router's own bookkeeping (`__EXPO_ROUTER_key`, …). */
export function publicParams(params: object | undefined): Params {
  const result: Params = {};
  Object.entries(params ?? {}).forEach(([key, value]) => {
    if (!INTERNAL.test(key)) {
      result[key] = value;
    }
  });
  return result;
}

/** `__root` is Expo Router's own wrapper around the app's root layout, not a path segment. */
const join = (prefix: string, name: string) => (INTERNAL.test(name) ? prefix : `${prefix}/${name}`);

/** Tab and drawer states list every screen; only the focused one is open. */
const openRoutes = (state: StateLike): readonly RouteLike[] => {
  if ((state.type === 'tab' || state.type === 'drawer') && state.routes.length > 0) {
    const index = Math.min(Math.max(state.index ?? 0, 0), state.routes.length - 1);
    return [state.routes[index]];
  }
  return state.routes;
};

/** Every open screen (leaf route) of the tree with its path. */
export function openPaths(state: StateLike | undefined, prefix = ''): string[] {
  if (!state) {
    return [];
  }
  return openRoutes(state).flatMap((route) => {
    const full = join(prefix, route.name);
    return route.state ? openPaths(route.state, full) : [normalizePath(full)];
  });
}

/** The topmost open route of `path` in a stack navigator on the focused branch of the tree. */
export function findOpenRoute(root: StateLike | undefined, path: string): OpenRoute | undefined {
  let found: OpenRoute | undefined;
  let state = root;
  let prefix = '';
  while (state) {
    const { routes } = state;
    const focusedIndex = state.index ?? routes.length - 1;
    if (state.type === 'stack') {
      for (let i = routes.length - 1; i >= 0; i -= 1) {
        const route = routes[i];
        if (!route.state && normalizePath(join(prefix, route.name)) === path) {
          found = {
            params: publicParams(route.params),
            focused: i === focusedIndex,
            above: routes.slice(i + 1).map((r) => normalizePath(join(prefix, r.name))),
          };
          break;
        }
      }
    }
    const focused = routes[focusedIndex];
    if (!focused) {
      break;
    }
    prefix = join(prefix, focused.name);
    state = focused.state;
  }
  return found;
}
