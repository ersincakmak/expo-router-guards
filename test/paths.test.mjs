import assert from 'node:assert/strict';
import { test } from 'node:test';
import paths from '../dist/paths.js';

const { buildHref, createPathMatcher, normalizePath, parseHref, pathOfUrl, sameParams } = paths;

const matcherOf = (...patterns) => {
  const matcher = createPathMatcher();
  patterns.forEach((pattern) => matcher.add(pattern));
  return matcher;
};

test('normalizePath drops group segments and a trailing index', () => {
  assert.equal(normalizePath('/(tabs)/loan/[id]'), '/loan/[id]');
  assert.equal(normalizePath('/(app)/(tabs)/index'), '/');
  assert.equal(normalizePath('loan/index'), '/loan');
  assert.equal(normalizePath('/'), '/');
  assert.equal(normalizePath('/loan/7/'), '/loan/7');
});

test('a pathname matches the most specific pattern', () => {
  const matcher = matcherOf('/loan/[id]', '/loan/new', '/docs/[...slug]', '/docs/[section]/intro', '/');
  assert.deepEqual(matcher.match('/loan/7'), { path: '/loan/[id]', params: { id: '7' } });
  assert.deepEqual(matcher.match('/loan/new'), { path: '/loan/new', params: {} });
  assert.deepEqual(matcher.match('/docs/a/b/c'), { path: '/docs/[...slug]', params: { slug: ['a', 'b', 'c'] } });
  assert.deepEqual(matcher.match('/docs/api/intro'), { path: '/docs/[section]/intro', params: { section: 'api' } });
  assert.deepEqual(matcher.match('/'), { path: '/', params: {} });
  assert.equal(matcher.match('/loan'), undefined);
  assert.equal(matcher.match('/loan/7/edit'), undefined);
  assert.equal(matcher.match('/docs'), undefined);
});

test('patterns are stored without groups, and group segments of a pathname are ignored', () => {
  const matcher = matcherOf('/(tabs)/vault/[id]');
  assert.equal(matcher.has('/vault/[id]'), true);
  assert.deepEqual(matcher.match('/(tabs)/vault/9'), { path: '/vault/[id]', params: { id: '9' } });
});

test('parseHref reads strings: dynamic segments, query, hash', () => {
  const matcher = matcherOf('/loan/[id]');
  assert.deepEqual(parseHref('/loan/42?amount=1000&tag=a&tag=b#terms', matcher), {
    path: '/loan/[id]',
    params: { amount: '1000', tag: ['a', 'b'], id: '42' },
    hash: 'terms',
  });
  assert.deepEqual(parseHref('/loan/a%20b?note=x%26y', matcher), {
    path: '/loan/[id]',
    params: { note: 'x&y', id: 'a b' },
  });
  assert.deepEqual(parseHref('loan/5', matcher), { path: '/loan/[id]', params: { id: '5' } });
  assert.deepEqual(parseHref('/unknown/5?x=1', matcher), { path: '/unknown/5', params: { x: '1' } });
});

test('parseHref reads href objects, with a pattern or a concrete pathname', () => {
  const matcher = matcherOf('/loan/[id]');
  assert.deepEqual(parseHref({ pathname: '/loan/[id]', params: { id: 7, amount: 5 } }, matcher), {
    path: '/loan/[id]',
    params: { id: 7, amount: 5 },
  });
  assert.deepEqual(parseHref({ pathname: '/(app)/loan/8', params: { amount: 5 } }, matcher), {
    path: '/loan/[id]',
    params: { amount: 5, id: '8' },
  });
  assert.deepEqual(parseHref({ pathname: '/other/[slug]', params: { slug: 'a' } }, matcher), {
    path: '/other/[slug]',
    params: { slug: 'a' },
  });
});

test('parseHref leaves external URLs and "go back" alone', () => {
  const matcher = matcherOf('/loan/[id]');
  assert.equal(parseHref('https://example.com/loan/7', matcher), undefined);
  assert.equal(parseHref('mailto:a@example.com', matcher), undefined);
  assert.equal(parseHref('//example.com/loan/7', matcher), undefined);
  assert.equal(parseHref('..', matcher), undefined);
  assert.equal(parseHref('../', matcher), undefined);
});

test('a relative href is resolved against the focused route', () => {
  const matcher = matcherOf('/loan/[id]', '/loan/[id]/docs');
  const location = { segments: ['(app)', 'loan', '[id]'], params: { id: '49' } };
  assert.deepEqual(parseHref('./8?amount=5', matcher, { location }), {
    path: '/loan/[id]',
    params: { amount: '5', id: '8' },
  });
  assert.deepEqual(parseHref('./docs', matcher, { location, relativeToDirectory: true }), {
    path: '/loan/[id]/docs',
    params: { id: '49' },
  });
  assert.deepEqual(parseHref('../status', matcher, { location }), { path: '/status', params: {} });
  assert.deepEqual(parseHref('./x', matcher), { path: '/x', params: {} });
});

test('pathOfUrl gives the in-app path of a system URL', () => {
  assert.equal(pathOfUrl('myapp://loan/7?x=1'), '/loan/7?x=1');
  assert.equal(pathOfUrl('myapp:///loan/7'), '/loan/7');
  assert.equal(pathOfUrl('myapp://'), '/');
  assert.equal(pathOfUrl('https://example.com/loan/7?x=1#top'), '/loan/7?x=1#top');
  assert.equal(pathOfUrl('https://example.com'), '/');
  assert.equal(pathOfUrl('https://example.com?x=1'), '/?x=1');
  assert.equal(pathOfUrl('exp://127.0.0.1:8081/--/loan/7?x=1'), '/loan/7?x=1');
  assert.equal(pathOfUrl('exp://127.0.0.1:8081'), '/');
  assert.equal(pathOfUrl('exp://127.0.0.1:8081/--/'), '/');
  assert.equal(pathOfUrl('/loan/7'), '/loan/7');
  assert.equal(pathOfUrl('loan/7'), '/loan/7');
});

test('buildHref fills dynamic segments and writes the rest as a query', () => {
  assert.equal(buildHref('/loan/[id]', { id: 7, amount: 1000, note: 'a b' }), '/loan/7?amount=1000&note=a%20b');
  assert.equal(buildHref('/docs/[...slug]', { slug: ['a', 'b c'] }), '/docs/a/b%20c');
  assert.equal(buildHref('/', { x: undefined, y: null }), '/');
  assert.equal(buildHref('/status', { id: '1' }, 'top'), '/status?id=1#top');
  assert.equal(buildHref('/loan/[id]', {}), '/loan/');
});

test('sameParams compares the way a URL would carry the values', () => {
  assert.equal(sameParams({ id: 7, a: undefined }, { id: '7' }), true);
  assert.equal(sameParams({ id: '7', tags: [1, 2] }, { tags: ['1', '2'], id: '7' }), true);
  assert.equal(sameParams({ id: '7' }, { id: '8' }), false);
  assert.equal(sameParams(undefined, {}), true);
});
