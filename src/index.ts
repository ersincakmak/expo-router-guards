import { router, type Link } from 'expo-router';
import { createGuards } from './createGuards';
import { createLink } from './react';
import type { CoreRouterGuards, ExpoRouterParamList, RouterGuardsOptions } from './types';

export interface RouterGuards<ParamList = ExpoRouterParamList> extends CoreRouterGuards<ParamList> {
  /**
   * Expo Router's `Link` with the checks in front: a press on a link whose
   * route is closed or guarded goes through `router`.
   */
  Link: typeof Link;
}

/**
 * Guards for Expo Router, keyed by route pattern:
 *
 *   export const guards = createRouterGuards();
 *   export const { router, Link } = guards;
 *   guards.beforeEnter('/loan/[id]', ({ params, redirect, proceed }) =>
 *     params.id ? proceed() : redirect('/'));
 *
 * Navigate with `guards.router` and `guards.Link` instead of Expo Router's own:
 * a call that goes straight to Expo Router is not checked.
 */
export function createRouterGuards<ParamList = ExpoRouterParamList>(
  options: RouterGuardsOptions<ParamList> = {},
): RouterGuards<ParamList> {
  const guards = createGuards<ParamList>(router, options);
  return Object.assign(guards, { Link: createLink(guards) });
}

export {
  GuardHost,
  useAllowedScreens,
  useGuardPending,
  useRevokedRouteGuard,
  useScreenAccess,
  type GuardHostProps,
  type RevokedRouteGuardOptions,
} from './react';
export type {
  ExpoRouterParamList,
  Guard,
  GuardContext,
  GuardOutcome,
  PathOf,
  RedirectArgs,
  RouterGuardsOptions,
  TabListenerProps,
} from './types';
export type {
  AccessFetcher,
  DeniedCause,
  GuardFailureReason,
  GuardOptions,
  IfOpen,
  LoadResult,
  NavigationSource,
  OpenMode,
  OpenOptions,
  OpenScreen,
  PendingGuard,
  ScreenAccess,
  ScreenAccessState,
} from 'react-navigation-guards';
