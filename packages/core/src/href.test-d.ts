import { expectTypeOf, test } from 'vitest';
import {
	type Redirect,
	type Route,
	type StandardSchemaV1,
	createRouter,
	href,
	int,
	list,
	oneOf,
	redirect,
	route,
	withDefault,
} from '@ovoo/core';

const router = createRouter([
	route({
		path: '/users',
		children: [
			route({ path: '/' }),
			route({ path: '/:id', params: { id: int } }),
			route({ path: '/:id/files/*' }),
		],
	}),
	route({ path: '/blog/:slug?' }),
]);

test('takes only full patterns of the router and returns a string', () => {
	expectTypeOf(href(router, '/users')).toEqualTypeOf<string>();
	// @ts-expect-error not a full pattern of the router
	href(router, '/user');
	// @ts-expect-error a parent path is not a leaf
	href(router, '/users/:id/files');
});

test('params take the output of their constraints and are required when the pattern needs them', () => {
	expectTypeOf(href(router, '/users/:id', { params: { id: 42 } })).toEqualTypeOf<string>();
	expectTypeOf(
		href(router, '/users/:id/files/*', { params: { id: '7', '*': 'a/b.txt' } }),
	).toEqualTypeOf<string>();
	// @ts-expect-error int takes a number, not its string form
	href(router, '/users/:id', { params: { id: '42' } });
	// @ts-expect-error id is required
	href(router, '/users/:id');
	// @ts-expect-error id is required
	href(router, '/users/:id', {});
});

test('args can be left out when nothing in them is required', () => {
	expectTypeOf(href(router, '/blog/:slug?')).toEqualTypeOf<string>();
	expectTypeOf(href(router, '/blog/:slug?', { params: {} })).toEqualTypeOf<string>();
	expectTypeOf(
		href(router, '/blog/:slug?', { params: { slug: 'hello' } }),
	).toEqualTypeOf<string>();
	// @ts-expect-error the pattern has no such param
	href(router, '/blog/:slug?', { params: { id: 'x' } });
});

test('query keys are the ones the chain declares, all optional, typed by the output', () => {
	const files = createRouter([
		route({
			path: '/files',
			query: { sort: oneOf('name', 'date') },
			children: [
				route({
					path: '/:folder',
					query: {
						sort: oneOf('name', 'size'),
						tags: list(int),
						page: withDefault(int, 1),
					},
				}),
			],
		}),
	]);
	const folder = { folder: 'a' };
	expectTypeOf(
		href(files, '/files/:folder', { params: folder, query: {} }),
	).toEqualTypeOf<string>();
	expectTypeOf(
		href(files, '/files/:folder', {
			params: folder,
			query: { sort: 'date', tags: [1, 2], page: 2 },
			hash: 'top',
		}),
	).toEqualTypeOf<string>();
	expectTypeOf(
		href(files, '/files/:folder', { params: folder, query: { sort: 'size' } }),
	).toEqualTypeOf<string>();
	// @ts-expect-error no route of the chain reads "x" for sort
	href(files, '/files/:folder', { params: folder, query: { sort: 'x' } });
	// @ts-expect-error no route of the chain declares utm_source
	href(files, '/files/:folder', { params: folder, query: { utm_source: 'mail' } });
	// @ts-expect-error tags is a list of numbers
	href(files, '/files/:folder', { params: folder, query: { tags: 1 } });
});

test('a route that declares no query takes none', () => {
	expectTypeOf(href(router, '/users', { hash: 'top' })).toEqualTypeOf<string>();
	// @ts-expect-error /users declares no query
	href(router, '/users', { query: { page: 1 } });
});

test('a tree built at runtime takes any pattern, params and query', () => {
	const routes: Route[] = [{ path: '/users/:id' }];
	const loose = createRouter(routes);
	expectTypeOf(
		href(loose, '/users/:id', { params: { id: 1 }, query: { tab: ['a', 'b'] } }),
	).toEqualTypeOf<string>();
});

test('a guard can redirect to a typed link of its own tree when its return type is written', () => {
	const old = route({
		path: '/old',
		guard: (): Redirect => redirect(href(tree, '/new')),
	});
	const tree = createRouter([old, route({ path: '/new' })]);
	expectTypeOf(old.path).toEqualTypeOf<'/old'>();
	// @ts-expect-error the tree has no such route
	route({ path: '/x', guard: (): Redirect => redirect(href(tree, '/nope')) });
});

test('a constraint whose output is not a primitive cannot be linked to', () => {
	const date: StandardSchemaV1<string, Date> = {
		'~standard': { version: 1, vendor: 'test', validate: () => ({ value: new Date() }) },
	};
	const days = createRouter([route({ path: '/days/:day', params: { day: date } })]);
	expectTypeOf(href).toBeFunction();
	// @ts-expect-error a Date has no URL form href knows
	href(days, '/days/:day', { params: { day: new Date() } });
});
