import { createRequire } from 'node:module';
import { join } from 'node:path';

interface Declaration {
  value: string;
}
interface WordSizePlugin {
  (): { OnceExit(root: { walkDecls(property: string, visit: (decl: Declaration) => void): void }): void };
  postcss: boolean;
}

const plugin = createRequire(join(process.cwd(), 'package.json'))('./scripts/postcss-word-size.cjs') as WordSizePlugin;

/** What the plugin makes of a font size written so. */
function drawn(value: string): string {
  const decl = { value };
  plugin().OnceExit({
    walkDecls: (property, visit) => {
      if (property === 'font-size') visit(decl);
    },
  });
  return decl.value;
}

describe('postcss-word-size', () => {
  it('multiplies a size written as a length, or as one of the named sizes, by that of the words of the screen', () => {
    expect(drawn('12px')).toBe('calc(12px * var(--axe-word-size, 1))');
    expect(drawn('0.72rem')).toBe('calc(0.72rem * var(--axe-word-size, 1))');
    expect(drawn('var(--text-xs)')).toBe('calc(var(--text-xs) * var(--axe-word-size, 1))');
  });

  it('leaves a size told by what surrounds it, one of a setting of its own, and one already worked out', () => {
    for (const size of ['0.9em', '80%', 'inherit', 'var(--chat-font-size)', 'clamp(16px, 6vw, 32px)']) {
      expect(drawn(size)).toBe(size);
    }
    const once = drawn('12px');
    expect(drawn(once)).toBe(once);
  });

  it('is a plugin the builder takes', () => {
    expect(plugin.postcss).toBe(true);
  });
});
