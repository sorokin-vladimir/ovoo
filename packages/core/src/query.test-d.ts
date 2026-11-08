import { expectTypeOf, test } from 'vitest';
import {
	type FullPathPattern,
	createRouter,
	int,
	list,
	oneOf,
	route,
	withDefault,
} from '@ovoo/core';

interface Query {
	page?: number;
	sort: 'new' | 'old';
	ids: number[];
}

test('steps get the query of their route, a key is required when its constraint accepts absence', () => {
	route({
		path: '/',
		query: { page: int, sort: withDefault(oneOf('new', 'old'), 'new'), ids: list(int) },
		guard: ({ query }) => {
			expectTypeOf(query).toEqualTypeOf<Query>();
		},
		load: ({ query }) => {
			expectTypeOf(query).toEqualTypeOf<Query>();
		},
		render: ({ query }) => {
			expectTypeOf(query).toEqualTypeOf<Query>();
		},
	});
});

test('a route without a query gets an empty one', () => {
	route({
		path: '/',
		load: ({ query }) => {
			expectTypeOf(query).toEqualTypeOf<{}>();
		},
	});
});

test('a declared query leaves the rest of the route inference alone', () => {
	const users = route({
		path: '/users/:id',
		params: { id: int },
		query: { page: int },
		load: ({ params, query }) => {
			expectTypeOf(params).toEqualTypeOf<{ id: number }>();
			return query.page;
		},
		render: ({ data }) => {
			expectTypeOf(data).toEqualTypeOf<number | undefined>();
		},
	});
	const router = createRouter([users]);
	expectTypeOf<FullPathPattern<typeof router>>().toEqualTypeOf<'/users/:id'>();
});
