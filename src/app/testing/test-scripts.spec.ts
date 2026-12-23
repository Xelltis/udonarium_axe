import { readFileSync } from 'node:fs';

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
    expect(scripts['typecheck']).toBe('npm run typecheck:app && npm run typecheck:spec');
    expect(scripts['typecheck:app']).toContain('tsc -p tsconfig.app.json --noEmit');
    expect(scripts['typecheck:spec']).toContain('tsc -p tsconfig.spec.json --noEmit');
    const hooks = readFileSync('lefthook.yml', 'utf8');
    expect(hooks.slice(hooks.indexOf('pre-push:'))).toContain('run: npm run typecheck\n');
    expect(readFileSync('.github/workflows/ci.yml', 'utf8')).toContain('run: npm run typecheck\n');
  });

  it('fit the heap Node allows itself, which no script raises', () => {
    expect(Object.values(scripts).filter((script) => script.includes('max-old-space-size'))).toEqual([]);
  });
});
