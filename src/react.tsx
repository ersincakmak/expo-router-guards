import { useCallback, useEffect, useRef, useSyncExternalStore, type ComponentProps } from 'react';
import { Link, useGlobalSearchParams, useNavigationContainerRef, useSegments, useSitemap } from 'expo-router';
import type { PendingGuard, ScreenAccessState } from 'react-navigation-guards';
import { GuardOverlay, type GuardOverlayProps } from 'react-navigation-guards/react-native';
import { internalsOf } from './createGuards';
import { openPaths, type StateLike } from './state';
import type { CoreRouterGuards } from './types';

type AnyGuards = CoreRouterGuards<any>;
type Sitemap = NonNullable<ReturnType<typeof useSitemap>>;

const isLayout = (contextKey: string) => /(^|\/)_layout\.[tj]sx?$/.test(contextKey);

/** Route patterns of the app's screens, from Expo Router's sitemap. */
const routesOf = (node: Sitemap): string[] => [
  ...(node.isInternal || node.isGenerated || isLayout(node.contextKey) || typeof node.href !== 'string' ? [] : [node.href]),
  ...node.children.flatMap(routesOf),
];

export interface GuardHostProps extends Omit<GuardOverlayProps, 'guards'> {
  guards: AnyGuards;
  /** Render the loader shown while a check runs. Default true. */
  overlay?: boolean;
}

/**
 * Mount once in the root layout, after the navigator. It tells the guards
 * where the app is (relative hrefs), what is open (`ifOpen`) and which routes
 * exist, and renders the overlay shown while a check runs: touches are
 * blocked at once, the dim and the spinner appear after `spinnerDelayMs`.
 */
export function GuardHost({ guards, overlay = true, ...overlayProps }: GuardHostProps) {
  const { engine, attach, register } = internalsOf(guards);
  const segments = useSegments();
  const params = useGlobalSearchParams();
  const container = useNavigationContainerRef();
  const sitemap = useSitemap();
  const location = useRef({ segments, params });
  location.current = { segments, params };

  useEffect(
    () =>
      attach({
        getLocation: () => location.current,
        getRootState: () => (container.isReady() ? (container.getRootState() as StateLike) : undefined),
      }),
    [attach, container],
  );
  useEffect(() => {
    if (sitemap) {
      register(routesOf(sitemap));
    }
  }, [register, sitemap]);

  return overlay ? <GuardOverlay guards={engine} {...overlayProps} /> : null;
}

/** The check in flight (or null). Re-renders when it changes. */
export function useGuardPending(guards: AnyGuards): PendingGuard | null {
  return useSyncExternalStore(guards.subscribe, guards.getPending, guards.getPending);
}

/** Subscribe a component to the access state. The selector must return a stored value (no new objects). */
export function useScreenAccess(guards: AnyGuards): ScreenAccessState;
export function useScreenAccess<T>(guards: AnyGuards, selector: (state: ScreenAccessState) => T): T;
export function useScreenAccess<T>(guards: AnyGuards, selector?: (state: ScreenAccessState) => T) {
  const { access } = guards;
  const get = () => (selector ? selector(access.getState()) : access.getState());
  return useSyncExternalStore(access.subscribe, get, get);
}

/**
 * `isAllowed(path)`, re-rendering when the access map changes. Drives
 * Expo Router's own protection, which also covers what does not go through
 * the guarded router:
 *
 *   const isAllowed = useAllowedScreens(guards);
 *   <Stack.Protected guard={isAllowed('/admin')}>
 *     <Stack.Screen name="admin" />
 *   </Stack.Protected>
 */
export function useAllowedScreens(guards: AnyGuards): (path: string) => boolean {
  const { access } = guards;
  const screens = useScreenAccess(guards, (state) => state.screens);
  const status = useScreenAccess(guards, (state) => state.status);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- screens / status are what isAllowed reads
  return useCallback((path: string) => access.isAllowed(path), [access, screens, status]);
}

export interface RevokedRouteGuardOptions {
  /**
   * A refreshed access map closed a route that is open right now. Move the
   * user somewhere safe; a route inside `Stack.Protected` is removed by Expo
   * Router itself.
   */
  onRevoked: (path: string) => void;
}

/**
 * Mid-session revocation: when a refreshed access map closes a route that is
 * open right now, report it (`onDenied`, cause `revoked`) and call `onRevoked`.
 */
export function useRevokedRouteGuard(guards: AnyGuards, options: RevokedRouteGuardOptions): void {
  const { access } = guards;
  const container = useNavigationContainerRef();
  const latest = useRef(options);
  latest.current = options;
  useEffect(
    () =>
      access.subscribe((state, previous) => {
        if (state.screens === previous.screens || !container.isReady()) {
          return;
        }
        const revoked = openPaths(container.getRootState() as StateLike).find((path) => !access.isAllowed(path));
        if (revoked) {
          access.denied(revoked, 'revoked');
          latest.current.onRevoked(revoked);
        }
      }),
    [access, container],
  );
}

type LinkProps = ComponentProps<typeof Link>;

/**
 * Expo Router's `Link` for these guards. A press on a link whose route is
 * closed or guarded goes through the guarded router; any other link behaves
 * exactly like `Link`.
 */
export function createLink(guards: AnyGuards): typeof Link {
  function GuardedLink(props: LinkProps) {
    const { href, onPress, prefetch, relativeToDirectory, withAnchor, dangerouslySingular } = props;
    const { router } = guards;
    const checked = guards.needsCheck(href);
    return (
      <Link
        {...props}
        prefetch={checked ? false : prefetch}
        onPress={(event) => {
          onPress?.(event);
          if (event.defaultPrevented || !guards.needsCheck(href)) {
            return;
          }
          event.preventDefault();
          const linkOptions = { relativeToDirectory, withAnchor, dangerouslySingular };
          if (props.dismissTo) {
            router.dismissTo(href, linkOptions);
          } else if (props.replace) {
            router.replace(href, linkOptions);
          } else if (props.push) {
            router.push(href, linkOptions);
          } else {
            router.navigate(href, linkOptions);
          }
        }}
      />
    );
  }
  return Object.assign(GuardedLink, Link);
}
