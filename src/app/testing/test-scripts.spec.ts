import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

/** What of angular.json tells what a project of the workspace tests, and with which settings. */
interface Project {
  readonly architect: { readonly test?: { readonly options: { readonly tsConfig: string } } };
}

const { projects } = JSON.parse(readFileSync('angular.json', 'utf8')) as { projects: Record<string, Project> };
const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };

describe('the scripts the unit tests go by', () => {
  it('build every spec at once with a plain ng test, which leaves their types alone', () => {
    const tested = Object.values(projects).flatMap(({ architect: { test } }) => (test ? [test.options.tsConfig] : []));

    expect(scripts['test']).toBe('ng test');
    expect(tested).toEqual(['tsconfig.test.json']);
    expect(readFileSync('tsconfig.test.json', 'utf8')).toContain('"noCheck": true');
  });

  it('check the types of the app and of the specs in a script of its own, before a push and on pull requests', () => {
    expect(scripts['typecheck']).toBe('node scripts/typecheck.mjs');
    expect(readFileSync('tsconfig.typecheck-app.json', 'utf8')).toContain('"extends": "./tsconfig.app.json"');
    expect(readFileSync('tsconfig.typecheck-spec.json', 'utf8')).toContain('"extends": "./tsconfig.spec.json"');
    const hooks = readFileSync('lefthook.yml', 'utf8');
    expect(hooks.slice(hooks.indexOf('pre-push:'))).toContain('run: npm run typecheck\n');
    expect(readFileSync('.github/workflows/ci.yml', 'utf8')).toContain('run: npm run typecheck\n');
  });

  it('throw away the types written down of what the app has no more, which the specs would be checked by', async () => {
    const { typesOfNothing } = (await import(
      /* @vite-ignore */ pathToFileURL(resolve('scripts/typecheck.mjs')).href
    )) as { typesOfNothing: (written: readonly string[], sources: readonly string[]) => string[] };
    const written = ['app/chat/tab.d.ts', 'app/chat/gone.d.ts', 'notes.txt'];

    expect(typesOfNothing(written, ['main.ts', 'app/chat/tab.ts'])).toEqual(['app/chat/gone.d.ts']);
  });

  it('fit the heap Node allows itself, which no script raises', () => {
    expect(Object.values(scripts).filter((script) => script.includes('max-old-space-size'))).toEqual([]);
  });
});
