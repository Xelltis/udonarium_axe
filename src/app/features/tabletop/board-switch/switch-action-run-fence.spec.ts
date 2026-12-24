import { readdirSync, readFileSync } from 'node:fs';

import { loadedBy } from '@axe/testing/module-imports';

const ROOT = 'src/app/';
const RUN = '@axe/features/tabletop/board-switch/switch-action-run.service';
const HEARING = '@axe/features/tabletop/board-switch/switch-hearing.service';

/** Every source file under the app that runs on the page. */
function sources(): string[] {
  return (readdirSync(ROOT, { recursive: true }) as string[])
    .map((path) => ROOT + path.replaceAll('\\', '/'))
    .filter((path) => path.endsWith('.ts') && !path.endsWith('.spec.ts'));
}

/**
 * What a switch does reaches into much of the room, the cards and the turn order among it, and is
 * fetched the first time a switch does anything (see `SwitchPressService`), so the app starts
 * without it. These guard the ways back to loading it with the app.
 */
describe('the code that does what a switch does', () => {
  it('is loaded by no file as the app starts, only fetched as it is wanted', () => {
    expect(sources().filter((file) => loadedBy(file).includes(RUN))).toEqual([]);
  });

  it('is fetched by the switches pressed', () => {
    const fetchers = sources().filter((file) => readFileSync(file, 'utf8').includes(`import('${RUN}')`));
    expect(fetchers).toEqual([`${ROOT}features/tabletop/board-switch/switch-press.service.ts`]);
  });
});

/** What has the switches hear a line is fetched the first time there may be one to hear it. */
describe('the code that has the switches hear a line', () => {
  it('is loaded by no file as the app starts, only fetched where a line is said', () => {
    expect(sources().filter((file) => loadedBy(file).includes(HEARING))).toEqual([]);
    expect(sources().filter((file) => readFileSync(file, 'utf8').includes(`import('${HEARING}')`))).toEqual([
      `${ROOT}features/tabletop/board-switch/switch-heard-event-handler.service.ts`,
    ]);
  });
});
