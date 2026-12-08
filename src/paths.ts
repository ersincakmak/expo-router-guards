export type Params = Record<string, unknown>;
export type HrefLike = string | { pathname?: string; params?: Params | null };

type Segment =
  | { kind: 'static'; value: string }
  | { kind: 'param'; name: string }
  | { kind: 'rest'; name: string };

interface Compiled {
  pattern: string;
  segments: Segment[];
}

/** Where the app is: what a relative href is resolved against. */
export interface Location {
  /** `useSegments()` of the focused route. */
  segments: readonly string[];
  /** `useGlobalSearchParams()` of the focused route. */
  params: Params;
}

export interface Target {
  /** Route pattern the href points at (`/loan/[id]`), or its pathname when no known pattern matches. */
  path: string;
  /** Dynamic segments and query params together. */
  params: Params;
  hash?: string;
}

const isGroup = (segment: string) => segment.startsWith('(') && segment.endsWith(')');
const isDynamic = (segment: string) => segment.startsWith('[') && segment.endsWith(']');

const decode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

/** `/(tabs)/loan/index` → `/loan`: group segments and a trailing `index` are not part of a path. */
export function normalizePath(path: string): string {
  const segments = path.split('/').filter((segment) => segment && !isGroup(segment));
  if (segments[segments.length - 1] === 'index') {
    segments.pop();
  }
  return `/${segments.join('/')}`;
}

export const isPattern = (path: string) => path.split('/').some(isDynamic);

function compile(pattern: string): Compiled {
  const segments = pattern
    .split('/')
    .filter(Boolean)
    .map<Segment>((segment) => {
      if (!isDynamic(segment)) {
        return { kind: 'static', value: segment };
      }
      const name = segment.slice(1, -1);
      return name.startsWith('...') ? { kind: 'rest', name: name.slice(3) } : { kind: 'param', name };
    });
  return { pattern, segments };
}

const RANK = { static: 3, param: 2, rest: 1 } as const;

function matchOne({ segments }: Compiled, parts: readonly string[]): { params: Params; score: number[] } | undefined {
  const params: Params = {};
  const score: number[] = [];
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i];
    score.push(RANK[segment.kind]);
    if (segment.kind === 'rest') {
      if (parts.length <= i) {
        return undefined;
      }
      params[segment.name] = parts.slice(i).map(decode);
      return { params, score };
    }
    if (parts.length <= i) {
      return undefined;
    }
    if (segment.kind === 'static') {
      if (segment.value !== parts[i]) {
        return undefined;
      }
    } else {
      params[segment.name] = decode(parts[i]);
    }
  }
  return parts.length === segments.length ? { params, score } : undefined;
}

const better = (a: number[], b: number[]) => {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) {
      return diff > 0;
    }
  }
  return false;
};

export interface PathMatcher {
  add(pattern: string): void;
  has(pattern: string): boolean;
  /** The most specific known pattern for a pathname: static segments win over `[param]`, `[param]` over `[...rest]`. */
  match(pathname: string): { path: string; params: Params } | undefined;
}

export function createPathMatcher(): PathMatcher {
  const compiled = new Map<string, Compiled>();
  return {
    add(pattern) {
      const normalized = normalizePath(pattern);
      if (!compiled.has(normalized)) {
        compiled.set(normalized, compile(normalized));
      }
    },
    has: (pattern) => compiled.has(normalizePath(pattern)),
    match(pathname) {
      const parts = normalizePath(pathname).split('/').filter(Boolean);
      let best: { path: string; params: Params; score: number[] } | undefined;
      compiled.forEach((entry) => {
        const found = matchOne(entry, parts);
        if (found && (!best || better(found.score, best.score))) {
          best = { path: entry.pattern, ...found };
        }
      });
      return best && { path: best.path, params: best.params };
    },
  };
}

function parseQuery(query: string): Params {
  const params: Params = {};
  query.split('&').forEach((pair) => {
    if (!pair) {
      return;
    }
    const at = pair.indexOf('=');
    const key = decode((at < 0 ? pair : pair.slice(0, at)).replace(/\+/g, ' '));
    const value = at < 0 ? '' : decode(pair.slice(at + 1).replace(/\+/g, ' '));
    const current = params[key];
    if (current === undefined) {
      params[key] = value;
    } else {
      params[key] = Array.isArray(current) ? [...current, value] : [current, value];
    }
  });
  return params;
}

/** The pathname of the focused route, built the way Expo Router resolves a relative href. */
function basePath({ segments, params }: Location): string[] {
  return segments
    .map((segment) => {
      if (!isDynamic(segment)) {
        return segment;
      }
      const name = segment.slice(1, -1);
      if (name.startsWith('...')) {
        const value = params[name.slice(3)];
        return Array.isArray(value) ? value.join('/') : String(value ?? '').split(',').join('/');
      }
      return String(params[name] ?? '');
    })
    .filter(Boolean)
    .join('/')
    .split('/')
    .filter(Boolean);
}

function resolveRelative(pathname: string, location: Location, relativeToDirectory?: boolean): string {
  const stack = basePath(location);
  if (!relativeToDirectory) {
    stack.pop();
  }
  pathname.split('/').forEach((part) => {
    if (part === '..') {
      stack.pop();
    } else if (part && part !== '.') {
      stack.push(part);
    }
  });
  return `/${stack.join('/')}`;
}

const EXTERNAL = /^([a-zA-Z][a-zA-Z\d+.-]*:|\/\/)/;

export interface ParseOptions {
  location?: Location;
  relativeToDirectory?: boolean;
}

/**
 * What an href opens. `undefined`: nothing inside the app (an external URL, or `..`, which goes back).
 */
export function parseHref(href: HrefLike, matcher: PathMatcher, options: ParseOptions = {}): Target | undefined {
  const raw = typeof href === 'string' ? href : (href.pathname ?? '');
  const given = typeof href === 'string' ? undefined : (href.params ?? undefined);
  if (EXTERNAL.test(raw) || raw === '..' || raw === '../') {
    return undefined;
  }
  const hashAt = raw.indexOf('#');
  const hash = hashAt < 0 ? undefined : raw.slice(hashAt + 1);
  const withoutHash = hashAt < 0 ? raw : raw.slice(0, hashAt);
  const queryAt = withoutHash.indexOf('?');
  const query = queryAt < 0 ? {} : parseQuery(withoutHash.slice(queryAt + 1));
  let pathname = queryAt < 0 ? withoutHash : withoutHash.slice(0, queryAt);
  if (pathname.startsWith('.')) {
    pathname = resolveRelative(pathname, options.location ?? { segments: [], params: {} }, options.relativeToDirectory);
  }
  const normalized = normalizePath(pathname);
  const withHash = hash === undefined ? null : { hash };
  if (isPattern(normalized)) {
    return { path: normalized, params: { ...query, ...given }, ...withHash };
  }
  const found = matcher.match(normalized);
  return {
    path: found?.path ?? normalized,
    params: { ...query, ...given, ...found?.params },
    ...withHash,
  };
}

/**
 * The in-app path of a system URL: `myapp://loan/7?x=1`, `https://example.com/loan/7`,
 * `exp://127.0.0.1:8081/--/loan/7` (Expo Go) and `/loan/7` all give `/loan/7`.
 */
export function pathOfUrl(url: string): string {
  const rooted = (value: string) => (/^[?#]/.test(value) ? `/${value}` : `/${value.replace(/^\/+/, '')}`);
  const scheme = url.match(/^([a-zA-Z][a-zA-Z\d+.-]*):\/\/([\s\S]*)$/);
  if (!scheme) {
    return rooted(url);
  }
  const [, name, rest] = scheme;
  if (/^exps?$/i.test(name)) {
    const at = rest.indexOf('/--/');
    return rooted(at < 0 ? '' : rest.slice(at + 4));
  }
  if (/^https?$/i.test(name)) {
    const at = rest.search(/[/?#]/);
    return rooted(at < 0 ? '' : rest.slice(at));
  }
  return rooted(rest);
}

const encodeValue = (value: unknown): string =>
  Array.isArray(value) ? value.map(encodeValue).join('/') : encodeURIComponent(String(value));

/** `/loan/[id]` + `{ id: 7, amount: 1000 }` → `/loan/7?amount=1000`. */
export function buildHref(path: string, params: Params = {}, hash?: string): string {
  const rest = { ...params };
  const pathname = path
    .split('/')
    .map((segment) => {
      if (!isDynamic(segment)) {
        return segment;
      }
      const name = segment.slice(1, -1).replace(/^\.\.\./, '');
      const value = rest[name];
      delete rest[name];
      return value === undefined || value === null ? '' : encodeValue(value);
    })
    .join('/');
  const query = Object.entries(rest)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');
  return `${pathname || '/'}${query ? `?${query}` : ''}${hash ? `#${hash}` : ''}`;
}

const comparable = (value: unknown): unknown => {
  if (Array.isArray(value)) {
    return value.map(comparable);
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Params)
      .filter(([, v]) => v !== undefined && v !== null)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, v]) => [key, comparable(v)]);
    return Object.fromEntries(entries);
  }
  return typeof value === 'number' || typeof value === 'boolean' ? String(value) : value;
};

/** Same values once written to a URL: `7` equals `'7'`, missing equals `undefined`. */
export const sameParams = (a: Params | undefined, b: Params | undefined): boolean =>
  JSON.stringify(comparable(a ?? {})) === JSON.stringify(comparable(b ?? {}));
