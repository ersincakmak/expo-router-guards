import { useSyncExternalStore } from 'react';
import type { OpenMode } from 'expo-router-guards';

export type LoanAnswer = 'eligible' | 'active application' | 'campaign only' | 'rejected' | 'error' | 'slow';
export type IfOpenChoice = OpenMode | 'by case';

export const LOAN_ANSWERS: readonly LoanAnswer[] = [
  'eligible',
  'active application',
  'campaign only',
  'rejected',
  'error',
  'slow',
];
export const IF_OPEN: readonly IfOpenChoice[] = ['navigate', 'update', 'replace', 'keep', 'push', 'by case'];
/** Routes the pretend server can close. */
export const SERVER_ROUTES = ['/reports', '/settings', '/campaigns', '/loan/[id]'] as const;
export type ServerRoute = (typeof SERVER_ROUTES)[number];

export interface Demo {
  /** Routes the server closes for this user. */
  closed: readonly ServerRoute[];
  loanAnswer: LoanAnswer;
  ifOpen: IfOpenChoice;
  /** What the guards reported, newest first. */
  events: readonly string[];
}

const initial: Demo = { closed: [], loanAnswer: 'eligible', ifOpen: 'navigate', events: [] };
let state = initial;
const listeners = new Set<() => void>();

export const demo = {
  get: () => state,
  set(patch: Partial<Demo>) {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  },
  reset: () => demo.set(initial),
  report: (event: string) => demo.set({ events: [event, ...state.events].slice(0, 3) }),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export const useDemo = (): Demo => useSyncExternalStore(demo.subscribe, demo.get, demo.get);
