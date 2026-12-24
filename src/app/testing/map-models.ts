import { bundledMapModels } from '@axe/core/storage/bundled-models';

/** How long the identifier of a model is that a block names it by: a whole hash. */
const WHOLE = 64;

/** The identifier a block drawn as one of the bundled models names it by, as whole as that of the bytes themselves. */
export function mapModelOf(name: string): string {
  const key = bundledMapModels()[name];
  if (!key) throw new Error(`no bundled model is named ${name}`);
  return key.padEnd(WHOLE, '0');
}
