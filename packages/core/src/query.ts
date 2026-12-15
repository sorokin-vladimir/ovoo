import type { ParamConstraints } from './pattern-set.ts';
import type { Route } from './route.ts';
import type { StandardSchemaV1 } from './standard-schema.ts';

// Query params of one route, by the names it declared
export type ParsedQuery = Readonly<Record<string, unknown>>;

interface SearchParams {
	getAll(name: string): string[];
	append(name: string, value: string): void;
	toString(): string;
}

// Every supported runtime has it; the core lib just does not declare it
interface SearchParamsRuntime {
	readonly URLSearchParams: new (search?: string) => SearchParams;
}

// Internal: URLSearchParams, typed for the core lib
export function searchParams(search?: string): SearchParams {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion
	const runtime = globalThis as unknown as SearchParamsRuntime;
	return new runtime.URLSearchParams(search);
}

// What a constraint is given: nothing, the only value, or all of a repeated key
function rawValue(found: SearchParams, name: string): string | string[] | undefined {
	const values = found.getAll(name);
	return values.length > 1 ? values : values[0];
}

function check(
	constraint: StandardSchemaV1,
	name: string,
	value: unknown,
): StandardSchemaV1.Result<unknown> {
	const result = constraint['~standard'].validate(value);
	if (result instanceof Promise) {
		throw new TypeError(
			`Query constraint for "${name}" returned a Promise; constraints must be synchronous`,
		);
	}
	return result;
}

function parseOwn(constraints: ParamConstraints, found: SearchParams): ParsedQuery {
	const parsed: Record<string, unknown> = {};
	for (const [name, constraint] of Object.entries(constraints)) {
		const raw = rawValue(found, name);
		let result = check(constraint, name, raw);
		// An invalid value counts as absent
		if (result.issues && raw !== undefined) result = check(constraint, name, undefined);
		if (!result.issues) parsed[name] = result.value;
	}
	return parsed;
}

// Internal: one parsed query per route of the chain, in the same order
export function parseQueries(chain: readonly Route[], search: string): readonly ParsedQuery[] {
	const found = searchParams(search);
	return chain.map((node) => parseOwn(node.query ?? {}, found));
}
