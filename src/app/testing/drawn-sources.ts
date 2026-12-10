import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** A source under the app that is drawn, read whole. */
export interface DrawnSource {
  readonly path: string;
  readonly text: string;
}

/**
 * The sources under a folder that are drawn, specs left out: the templates and the components, which
 * are where a class name or a mark can be written.
 */
export function drawnSourcesUnder(directory: string): DrawnSource[] {
  return sourcePathsUnder(directory).map((path) => ({ path, text: readFileSync(path, 'utf8') }));
}

function sourcePathsUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return sourcePathsUnder(path);
    if (path.endsWith('.spec.ts')) return [];
    return path.endsWith('.html') || path.endsWith('.ts') ? [path] : [];
  });
}

/** The opening tags in a source, each read to the bracket that closes it. */
export function openingTags(source: string): string[] {
  const tags: string[] = [];
  for (const match of source.matchAll(/<[a-zA-Z][\w-]*/g)) {
    const end = source.indexOf('>', match.index);
    tags.push(source.slice(match.index, end + 1));
  }
  return tags;
}

/** Whether an opening tag carries an attribute, bound or written as it is. */
export function tagCarries(tag: string, attribute: string): boolean {
  return new RegExp(`\\s(\\[attr\\.)?${attribute}(\\]|\\s|>|=)`).test(tag);
}

/** The classes an opening tag writes as they are, bindings left out. */
export function classesOf(tag: string): string[] {
  return (tag.match(/\sclass="([^"]*)"/)?.[1] ?? '').split(/\s+/).filter(Boolean);
}
