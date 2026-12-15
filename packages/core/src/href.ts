import { type Segment, parsePathPattern } from './path-pattern.ts';
import { encodeSegment } from './pattern-set.ts';
import { searchParams } from './query.ts';
import {
	type FullPathPattern,
	type RouteParams,
	type RouteQueries,
	type Router,
	compiledRoutesOf,
} from './router.ts';
import type { StandardSchemaV1 } from './standard-schema.ts';

export interface HrefArgs {
	readonly params?: Readonly<Record<string, Primitive | undefined>>;
	readonly query?: Readonly<Record<string, Primitive | readonly Primitive[] | undefined>>;
	// Without the "#"
	readonly hash?: string;
}

// Values href can spell in a URL; any other output has no URL form href knows
type Primitive = string | number | bigint | boolean;

type Linkable<Value> = Value extends Primitive ? Value : never;

type LinkableQuery<Value> = Value extends Primitive
	? Value
	: Value extends readonly (infer Item extends Primitive)[]
		? readonly Item[]
		: never;

// Flattens an intersection so editors show a plain object type
type Prettify<T> = { [Key in keyof T]: T[Key] } & {};

// params can be left out when the pattern requires none
type ParamsArgument<Params> = {} extends Params
	? { readonly params?: { readonly [Name in keyof Params]: Linkable<Params[Name]> } }
	: { readonly params: { readonly [Name in keyof Params]: Linkable<Params[Name]> } };

type QueryNames<Queries> = Queries extends unknown ? keyof Queries : never;

// A name declared by several routes of the chain takes what any of them reads
type QueryValue<Queries, Name> = Queries extends unknown
	? Name extends keyof Queries
		? Queries[Name] extends StandardSchemaV1
			? LinkableQuery<StandardSchemaV1.InferOutput<Queries[Name]>>
			: never
		: never
	: never;

// Every query name is optional: a route works without any of them
type QueryArgument<Queries> = [Queries] extends [never]
	? {}
	: {
			readonly query?: {
				readonly [Name in QueryNames<Queries>]?: QueryValue<Queries, Name> | undefined;
			};
		};

// What href takes for one full pattern of the router; routes built at runtime are not checked
export type HrefArgsOf<R extends Router, Pattern extends FullPathPattern<R>> =
	string extends FullPathPattern<R>
		? HrefArgs
		: Prettify<
				ParamsArgument<RouteParams<R, Pattern>> &
					QueryArgument<RouteQueries<R, Pattern>> & {
						// Without the "#"
						readonly hash?: string;
					}
			>;

// args can be left out when nothing in them is required
type ArgsRest<Args> = {} extends Args ? [args?: Args] : [args: Args];

// The URL of a route by its full path pattern, spelled as the router's canonical URL
export function href<R extends Router, const Pattern extends FullPathPattern<R>>(
	router: R,
	pattern: Pattern,
	// NoInfer: the pattern alone picks the route, args must not widen it
	...args: NoInfer<ArgsRest<HrefArgsOf<R, Pattern>>>
): string;
export function href(router: Router, pattern: string, args: HrefArgs = {}): string {
	const { chains, trailingSlash } = compiledRoutesOf(router);
	const chain = chains.get(pattern);
	if (chain === undefined) {
		throw new TypeError(`Path pattern "${pattern}" is not a route of this router`);
	}
	const params = args.params ?? {};
	const fail = (name: string, reason: string): never => {
		throw new TypeError(`Path param "${name}" of "${pattern}" ${reason}`);
	};
	// The same value match would give back, checked the way match checks it
	const value = (name: string): string => {
		const raw = params[name];
		const text = raw === undefined ? '' : String(raw);
		if (text === '') fail(name, 'must be a non-empty value');
		const constraint = chain.find((node) => node.params?.[name])?.params?.[name];
		const result = constraint?.['~standard'].validate(text);
		if (result && 'issues' in result && result.issues) {
			fail(name, `is rejected by its constraint: ${result.issues[0]?.message}`);
		}
		return text;
	};
	const fill = (segment: Segment): string[] => {
		if (segment.kind === 'static') return [segment.value];
		if (segment.kind === 'param') return [value(segment.name)];
		// A wildcard keeps its slashes, so each of its segments is encoded on its own
		const rest = value('*').split('/');
		if (rest.includes('')) fail('*', 'must not have empty segments');
		return rest;
	};
	const segments = parsePathPattern(pattern).parts.flatMap((part) => {
		if (part.kind !== 'optional') return fill(part);
		const names = part.segments.flatMap((segment) =>
			segment.kind === 'param' ? [segment.name] : [],
		);
		const given = names.filter((name) => params[name] !== undefined).length;
		if (given === 0) return [];
		if (given < names.length) {
			throw new TypeError(
				`Path pattern "${pattern}" needs all or none of the params ${names.join(', ')}`,
			);
		}
		return part.segments.flatMap(fill);
	});
	const path = `/${segments.map(encodeSegment).join('/')}`;
	const search = searchParams();
	for (const [name, given] of Object.entries(args.query ?? {})) {
		for (const item of Array.isArray(given) ? given : [given]) {
			if (item !== undefined) search.append(name, String(item));
		}
	}
	const query = search.toString();
	return (
		(trailingSlash && path !== '/' ? `${path}/` : path) +
		(query ? `?${query}` : '') +
		// Printable ASCII but space, '"', "<", ">" and "`" stays, as the URL parser leaves it
		(args.hash ? `#${args.hash.replace(/[^!#-;=?-_a-~]/gu, encodeURIComponent)}` : '')
	);
}
