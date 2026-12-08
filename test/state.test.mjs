import assert from 'node:assert/strict';
import { test } from 'node:test';
import stateModule from '../dist/state.js';

const { findOpenRoute, openPaths } = stateModule;

/** The shape Expo Router 58 reports: its own `__root` route around the app's root layout. */
const tree = (routes, index = routes.length - 1) => ({
  type: 'stack',
  index: 0,
  routes: [{ name: '__root', state: { type: 'stack', index, routes } }],
});

test('findOpenRoute finds the focused route by its pattern', () => {
  const root = tree([{ name: 'index' }, { name: 'loan/[id]', params: { id: '50', amount: '1', __EXPO_ROUTER_key: 'k' } }]);
  assert.deepEqual(findOpenRoute(root, '/loan/[id]'), {
    params: { id: '50', amount: '1' },
    focused: true,
    above: [],
  });
  assert.deepEqual(findOpenRoute(root, '/'), { params: {}, focused: false, above: ['/loan/[id]'] });
  assert.equal(findOpenRoute(root, '/status'), undefined);
  assert.equal(findOpenRoute(undefined, '/status'), undefined);
});

test('findOpenRoute takes the topmost route of a path and lists what is above it', () => {
  const root = tree([
    { name: 'index' },
    { name: 'loan/[id]', params: { id: '1' } },
    { name: 'loan/[id]', params: { id: '2' } },
    { name: 'status' },
    { name: 'kyc' },
  ]);
  assert.deepEqual(findOpenRoute(root, '/loan/[id]'), {
    params: { id: '2' },
    focused: false,
    above: ['/status', '/kyc'],
  });
});

test('findOpenRoute follows the focused branch through groups and nested stacks', () => {
  const root = tree([
    { name: 'index' },
    {
      name: '(app)',
      state: {
        type: 'stack',
        index: 1,
        routes: [{ name: 'loan/[id]', params: { id: '3' } }, { name: 'settings/index' }],
      },
    },
  ]);
  assert.deepEqual(findOpenRoute(root, '/loan/[id]'), { params: { id: '3' }, focused: false, above: ['/settings'] });
  assert.deepEqual(findOpenRoute(root, '/settings'), { params: {}, focused: true, above: [] });
});

test('findOpenRoute ignores tab navigators and branches that are not focused', () => {
  const root = tree([
    {
      name: '(tabs)',
      state: {
        type: 'tab',
        index: 0,
        routes: [{ name: 'index' }, { name: 'vault', state: { type: 'stack', index: 0, routes: [{ name: 'index' }] } }],
      },
    },
  ]);
  assert.equal(findOpenRoute(root, '/'), undefined);
  assert.equal(findOpenRoute(root, '/vault'), undefined);
});

test('openPaths lists every open screen of the tree', () => {
  const root = tree([
    { name: 'index' },
    { name: 'form/[module]', params: { module: 'a' } },
    { name: 'loan/[id]', params: { id: '1' } },
  ]);
  assert.deepEqual(openPaths(root), ['/', '/form/[module]', '/loan/[id]']);
  assert.deepEqual(openPaths(undefined), []);
});

test('openPaths counts only the focused screen of a tab or drawer navigator', () => {
  const tabs = (index) => ({ type: 'tab', index, routes: [{ name: 'index' }, { name: 'vault' }] });
  assert.deepEqual(openPaths(tree([{ name: '(tabs)', state: tabs(0) }, { name: 'status' }])), ['/', '/status']);
  assert.deepEqual(openPaths(tree([{ name: '(tabs)', state: tabs(1) }])), ['/vault']);
  const drawer = { type: 'drawer', index: 1, routes: [{ name: 'index' }, { name: 'help' }] };
  assert.deepEqual(openPaths(tree([{ name: '(drawer)', state: drawer }])), ['/help']);
  assert.deepEqual(openPaths(tree([{ name: '(tabs)' }])), ['/']);
});
