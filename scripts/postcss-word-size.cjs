/**
 * Draws every size of letters the styles write by the size of the words of the screen the reader chose.
 *
 * A font size written as a length, in px or rem or as one of Tailwind's named sizes, comes out multiplied by
 * `--axe-word-size`, which `WordSizeService` writes on the page. It is done here rather than in the templates, so
 * that a size written there by a utility class is followed without anybody having to think of it. A size told
 * by what surrounds it, in em or percent, follows by itself and is left, and so is one already worked out.
 *
 * Only letters grow: the boxes they stand in keep the lengths they are written with.
 */
const LENGTH = /^(\d*\.?\d+(?:px|rem)|var\(--text-[\w-]+\))$/;

const plugin = () => ({
  postcssPlugin: 'axe-word-size',
  OnceExit(root) {
    root.walkDecls('font-size', (decl) => {
      if (LENGTH.test(decl.value)) decl.value = `calc(${decl.value} * var(--axe-word-size, 1))`;
    });
  },
});
plugin.postcss = true;

module.exports = plugin;
