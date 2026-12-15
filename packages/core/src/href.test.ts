import { describe, expect, test } from 'vitest';
import { href } from './href.ts';
import { match } from './match.ts';
import { int, list, oneOf, withDefault } from './param-constraints.ts';
import { route } from './route.ts';
import { createRouter } from './router.ts';

const user = route({ path: '/:id', params: { id: int } });
const userList = route({ path: '/' });
const users = route({ path: '/users', children: [userList, user] });
const tag = route({ path: '/tags/:name' });
const file = route({ path: '/files/*' });
const blog = route({ path: '/blog/:slug?' });
const archive = route({ path: '/archive{/:year/:month}?', params: { year: int, month: int } });
const router = createRouter([users, tag, file, blog, archive]);

// The core lib has no DOM types; every supported runtime has URL at run time
type URLConstructor = new (input: string) => { readonly hash: string };
// oxlint-disable-next-line typescript/no-unsafe-type-assertion
const NativeURL = (globalThis as unknown as { URL: URLConstructor }).URL;

describe('href', () => {
	test('builds the canonical URL that matches back to the same route and params', () => {
		const all = href(router, '/users');
		const one = href(router, '/users/:id', { params: { id: 42 } });
		expect(all).toBe('/users');
		expect(one).toBe('/users/42');
		expect(match(router, all)).toMatchObject({ pattern: '/users', params: {} });
		expect(match(router, one)).toMatchObject({ pattern: '/users/:id', params: { id: 42 } });
	});

	test('encodes a param like a browser would, plus "%" and "/"', () => {
		const url = href(router, '/tags/:name', { params: { name: 'c# 100%/ü' } });
		expect(url).toBe('/tags/c%23%20100%25%2F%C3%BC');
		expect(match(router, url)?.params).toEqual({ name: 'c# 100%/ü' });
	});

	test('keeps the slashes of a wildcard and encodes each of its segments', () => {
		const url = href(router, '/files/*', { params: { '*': 'docs/a b.txt' } });
		expect(url).toBe('/files/docs/a%20b.txt');
		expect(match(router, url)?.params).toEqual({ '*': 'docs/a b.txt' });
	});

	test('takes an optional group when all its params are given and leaves it out when none are', () => {
		expect(href(router, '/blog/:slug?')).toBe('/blog');
		expect(href(router, '/blog/:slug?', { params: { slug: 'hello' } })).toBe('/blog/hello');
		expect(href(router, '/archive{/:year/:month}?')).toBe('/archive');
		expect(
			href(router, '/archive{/:year/:month}?', { params: { year: 2026, month: 12 } }),
		).toBe('/archive/2026/12');
	});

	test('adds query and hash; a list repeats its key and undefined leaves a key out', () => {
		const search = route({
			path: '/search',
			query: { q: oneOf('a b', 'c'), tags: list(int), page: withDefault(int, 1) },
		});
		const withSearch = createRouter([search]);
		const url = href(withSearch, '/search', {
			query: { q: 'a b', tags: [1, 2], page: undefined },
			hash: 'top x',
		});
		expect(url).toBe('/search?q=a+b&tags=1&tags=2#top%20x');
		expect(href(withSearch, '/search', { query: {}, hash: '' })).toBe('/search');
	});

	test('encodes the hash the way a browser does', () => {
		const hash = '100% ü"<>`{}|^#a';
		const encoded = '100%%20%C3%BC%22%3C%3E%60{}|^#a';
		expect(href(router, '/users', { hash })).toBe(`/users#${encoded}`);
		// The URL parser of the runtime is the reference
		expect(new NativeURL(`https://example.com/#${hash}`).hash).toBe(`#${encoded}`);
	});

	test('follows the trailing slash policy of the router', () => {
		const home = route({ path: '/' });
		const always = createRouter([home, users], { trailingSlash: 'always' });
		expect(href(always, '/users/:id', { params: { id: 42 } })).toBe('/users/42/');
		expect(href(always, '/')).toBe('/');
		const ignore = createRouter([home, users], { trailingSlash: 'ignore' });
		expect(href(ignore, '/users/:id', { params: { id: 42 } })).toBe('/users/42');
	});

	// Values that slip past the types, as from untyped code, must not produce a dead link
	test('a pattern the router does not have is a usage error', () => {
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion
		const loose = href as (router: unknown, pattern: string, args?: object) => string;
		expect(() => loose(router, '/users/:id/posts', { params: { id: 1 } })).toThrow(
			'Path pattern "/users/:id/posts" is not a route of this router',
		);
	});

	test('a missing or empty param is a usage error', () => {
		// oxlint-disable-next-line typescript/no-unsafe-type-assertion
		const loose = href as (router: unknown, pattern: string, args?: object) => string;
		expect(() => loose(router, '/tags/:name')).toThrow(
			'Path param "name" of "/tags/:name" must be a non-empty value',
		);
		expect(() => href(router, '/tags/:name', { params: { name: '' } })).toThrow(
			'Path param "name" of "/tags/:name" must be a non-empty value',
		);
		expect(() => href(router, '/files/*', { params: { '*': '' } })).toThrow(
			'Path param "*" of "/files/*" must be a non-empty value',
		);
		expect(() => href(router, '/files/*', { params: { '*': 'a//b' } })).toThrow(
			'Path param "*" of "/files/*" must not have empty segments',
		);
	});

	test('a value its constraint rejects is a usage error', () => {
		expect(() => href(router, '/users/:id', { params: { id: 1.5 } })).toThrow(
			'Path param "id" of "/users/:id" is rejected by its constraint: Expected an integer',
		);
	});

	test('an optional group given only some of its params is a usage error', () => {
		expect(() => href(router, '/archive{/:year/:month}?', { params: { year: 2026 } })).toThrow(
			'Path pattern "/archive{/:year/:month}?" needs all or none of the params year, month',
		);
	});
});
