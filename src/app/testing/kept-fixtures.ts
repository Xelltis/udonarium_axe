/** What Vitest makes the fixtures of a test with: the class of them, which lists every one of it ever made. */
interface FixtureMaker {
  clearDefinitions(): void;
}

function fixtureMakerOf(context: unknown): FixtureMaker | undefined {
  const fixtures = (context as { getFixtures?: () => object } | undefined)?.getFixtures?.();
  const maker = fixtures?.constructor as Partial<FixtureMaker> | undefined;
  return typeof maker?.clearDefinitions === 'function' ? (maker as FixtureMaker) : undefined;
}

/**
 * Lets go of what Vitest keeps of the fixtures of every test a worker has run, and answers whether it was found.
 *
 * Vitest lists the fixtures of each test, of which the specs here have none, till the worker ends, goes over the list
 * as each file ends, and does so again as the worker ends, once for every file it ran. A worker that runs file after
 * file has tens of thousands of tests on that list, and is not done going over it within the time it is given to end
 * in. The list is Vitest's own and come to through its `it`; a Vitest that keeps it elsewhere is left to itself.
 */
export function forgetKeptFixtures(): boolean {
  const own = it as unknown as Record<symbol, unknown>;
  const makers = Object.getOwnPropertySymbols(it).map((symbol) => fixtureMakerOf(own[symbol]));
  const maker = makers.find((one) => one !== undefined);
  maker?.clearDefinitions();
  return maker !== undefined;
}
