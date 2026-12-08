import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Every template of the app. */
function templatesIn(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return templatesIn(path);
    return path.endsWith('.html') ? [path] : [];
  });
}

/** Where the block opened by the brace at `open` closes: just past its closing brace. */
function blockEnd(template: string, open: number): number {
  let depth = 0;
  for (let at = open; at < template.length; at++) {
    if (template[at] === '{') depth++;
    else if (template[at] === '}' && --depth === 0) return at + 1;
  }
  return template.length;
}

/**
 * The deferred views of a template, each as the line it starts on and the blocks it is drawn by:
 * the view itself and the `@placeholder`, `@loading` and `@error` blocks that follow it.
 */
function deferredViewsOf(template: string): { readonly line: number; readonly blocks: Map<string, string> }[] {
  const views: { line: number; blocks: Map<string, string> }[] = [];
  for (const start of template.matchAll(/@defer\b/g)) {
    const blocks = new Map<string, string>();
    let end = blockEnd(template, template.indexOf('{', start.index));
    blocks.set('defer', template.slice(start.index, end));
    for (;;) {
      const next = /^\s*@(placeholder|loading|error)\b[^{]*\{/.exec(template.slice(end));
      if (!next) break;
      const open = end + next[0].length - 1;
      const close = blockEnd(template, open);
      blocks.set(next[1], template.slice(open, close));
      end = close;
    }
    views.push({ line: template.slice(0, start.index).split('\n').length, blocks });
  }
  return views;
}

describe('the views deferred into chunks of their own', () => {
  it('each ask the reader to reload where their chunk cannot be fetched, as one left open across a release cannot', () => {
    const silent = templatesIn('src/app').flatMap((path) =>
      deferredViewsOf(readFileSync(path, 'utf8'))
        .filter(({ blocks }) => !/\bappReloadNotice\b/.test(blocks.get('error') ?? ''))
        .map(({ line }) => `${path}:${line}`)
    );

    expect(silent).toEqual([]);
  });

  it('ask it of a component that takes the notice in, which an unknown attribute would leave unsaid', () => {
    const unread = templatesIn('src/app')
      .filter((path) => /\bappReloadNotice\b/.test(readFileSync(path, 'utf8')))
      .map((path) => path.replace(/\.html$/, '.ts'))
      .filter((component) => !/\bReloadNoticeDirective\b/.test(readFileSync(component, 'utf8')));

    expect(unread).toEqual([]);
  });
});
