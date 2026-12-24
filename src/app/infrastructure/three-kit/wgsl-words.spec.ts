import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const INFRASTRUCTURE = resolve(__dirname, '..');

/** The words the shading language of WebGPU keeps to itself, which nothing handed to a shader may go by. */
const KEPT_WORDS = new Set(
  (
    'NULL Self abstract active alignas alignof as asm asm_fragment async attribute auto await become binding_array cast ' +
    'catch class co_await co_return co_yield coherent column_major common compile compile_fragment concept const_cast ' +
    'consteval constexpr constinit crate debugger decltype delete demote demote_to_helper do dynamic_cast enum explicit ' +
    'export extends extern external fallthrough filter final finally friend from fxgroup get goto groupshared highp impl ' +
    'implements import inline instanceof interface layout lowp macro macro_rules match mediump meta mod module move mut ' +
    'mutable namespace new nil noexcept noinline nointerpolation non_coherent noncoherent noperspective null nullptr of ' +
    'operator package packoffset pass patch pixelfragment precise precision premerge priv protected pub public readonly ' +
    'ref regardless register reinterpret_cast require resource restrict self set shared sizeof smooth snorm static ' +
    'static_assert static_cast std subroutine super target template this thread_local throw trait try type typedef typeid ' +
    'typename typeof union unless unorm unsafe unsized use using varying virtual volatile wgsl where with writeonly yield'
  ).split(' ')
);

function sourcesIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((one) => {
    const path = join(folder, one.name);
    if (one.isDirectory()) return sourcesIn(path);
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

it('hands nothing to a shader by a word the shading language of WebGPU keeps to itself', () => {
  const names = sourcesIn(INFRASTRUCTURE).flatMap((path) =>
    [...readFileSync(path, 'utf8').matchAll(/\b(?:attribute|setAttribute|varying|toVarying|toVar)\('(\w+)'/g)].map(
      ([, name]) => name
    )
  );
  expect(names).toContain('onWall');
  expect(names.filter((name) => KEPT_WORDS.has(name))).toEqual([]);
});
