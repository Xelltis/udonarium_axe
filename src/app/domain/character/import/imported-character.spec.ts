import { paletteWords } from '@axe/domain/character/import/imported-character';
import { describe, expect, it } from 'vitest';

describe('paletteWords', () => {
  it('lays a name from a sheet on one line, its braces made full width, so that it reads as no reference', () => {
    expect(paletteWords(' 杖{命中}\n\tの改 ')).toBe('杖｛命中｝ の改');
  });
});
