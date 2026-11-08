import { describe, expect, test } from 'vitest';
import { int, list, oneOf, withDefault } from './param-constraints.ts';
import type { ParamConstraints } from './pattern-set.ts';
import { resolve } from './resolve.ts';
import { route } from './route.ts';
import { createRouter } from './router.ts';
import type { StandardSchemaV1 } from './standard-schema.ts';

async function queryOf(query: ParamConstraints, url: string): Promise<unknown> {
	const router = createRouter([route({ path: '/', query, load: (input) => input.query })]);
	const outcome = await resolve(router, url);
	return outcome.type === 'ok' ? outcome.value : outcome;
}

describe('query params', () => {
	test('a step gets the declared keys parsed by their constraints, and only those', async () => {
		expect(await queryOf({ page: int }, '/?page=2&utm_source=mail')).toEqual({ page: 2 });
	});

	test.each([
		['absent', '/'],
		['invalid', '/?page=abc'],
	])('an %s value takes the default, or leaves the key out without one', async (_, url) => {
		expect(await queryOf({ page: withDefault(int, 1) }, url)).toEqual({ page: 1 });
		expect(await queryOf({ page: int }, url)).toEqual({});
	});

	test('a key written several times reaches the constraint as an array', async () => {
		const seen: unknown[] = [];
		const spy: StandardSchemaV1 = {
			'~standard': {
				version: 1,
				vendor: 'test',
				validate: (value) => {
					seen.push(value);
					return { value };
				},
			},
		};
		await queryOf({ one: spy, many: spy }, '/?one=a&many=b&many=c');
		expect(seen).toEqual(['a', ['b', 'c']]);
	});

	test('a constraint returning a promise is a usage error', async () => {
		const asynchronous: StandardSchemaV1 = {
			'~standard': {
				version: 1,
				vendor: 'test',
				validate: async (value) => ({ value }),
			},
		};
		await expect(queryOf({ page: asynchronous }, '/?page=1')).rejects.toThrow(
			new TypeError(
				'Query constraint for "page" returned a Promise; constraints must be synchronous',
			),
		);
	});

	test.each([
		['/?id=1&id=abc&id=3', [1, 3]],
		['/?id=2', [2]],
		['/?id=abc', []],
		['/', []],
	])('list() collects the valid values of %s', async (url, id) => {
		expect(await queryOf({ id: list(int) }, url)).toEqual({ id });
	});

	test('a value is decoded like a submitted form, and an empty one is an empty string', async () => {
		const text: StandardSchemaV1 = {
			'~standard': { version: 1, vendor: 'test', validate: (value) => ({ value }) },
		};
		expect(await queryOf({ q: text, e: text, flag: text }, '/?q=a+b%21&e=&flag')).toEqual({
			q: 'a b!',
			e: '',
			flag: '',
		});
	});

	test('an exception inside a constraint rejects the resolution', async () => {
		const failure = new Error('bug in the schema');
		const broken: StandardSchemaV1 = {
			'~standard': {
				version: 1,
				vendor: 'test',
				validate: () => {
					throw failure;
				},
			},
		};
		await expect(queryOf({ page: broken }, '/?page=1')).rejects.toBe(failure);
	});

	test('query never redirects and never changes which route is chosen', async () => {
		const page = route({ path: '/', query: { page: int }, load: () => 'home' });
		const outcome = await resolve(createRouter([page]), '/?b=2&page=abc&a=1');
		expect(outcome.type).toBe('ok');
	});

	test('guard, load and render each see only the keys their own route declared', async () => {
		const seen: unknown[] = [];
		const router = createRouter([
			route({
				path: '/users',
				query: { page: int },
				guard: ({ query }) => {
					seen.push(['guard /users', query]);
				},
				render: ({ query }) => {
					seen.push(['render /users', query]);
				},
				children: [
					route({
						path: '/:id',
						query: { tab: oneOf('posts', 'likes') },
						load: ({ query }) => {
							seen.push(['load /:id', query]);
						},
					}),
				],
			}),
		]);
		await resolve(router, '/users/1?page=2&tab=likes');
		expect(seen).toEqual([
			['guard /users', { page: 2 }],
			['load /:id', { tab: 'likes' }],
			['render /users', { page: 2 }],
		]);
	});

	test('a strategy gets one parsed query per route of the chain', async () => {
		const parent = route({
			path: '/users',
			query: { page: int },
			children: [route({ path: '/' })],
		});
		const router = createRouter([parent], {
			strategy: ({ queries }) => queries,
		});
		const outcome = await resolve(router, '/users?page=2');
		expect(outcome.type === 'ok' && outcome.value).toEqual([{ page: 2 }, {}]);
	});
});
