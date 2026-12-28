import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { SkinService } from '@axe/application/ui/skin.service';
import { STARTED_BESIDE_MAIN } from '@axe/composition/beside-main';
import { STARTED_IN_MAIN } from '@axe/composition/started-in-main';
import { inStartOrder, START_ORDER } from '@axe/composition/started-with-screen';

/** The event handlers every feature keeps, by the names of their classes; the voice call, only in some builds, starts its own. */
function handlersOfFeatures(dir = join(process.cwd(), 'src/app/features')): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.name === 'voice') return [];
    if (entry.isDirectory()) return handlersOfFeatures(path);
    if (!entry.name.endsWith('-event-handler.service.ts')) return [];
    return [...readFileSync(path, 'utf-8').matchAll(/export class (\w+EventHandlerService)\b/g)].map(
      ([, name]) => name
    );
  });
}

describe('what starts with the screen', () => {
  it('is handed over once each, in the first file or beside it, and starts in the one order', () => {
    const [inMain, beside] = [Object.keys(STARTED_IN_MAIN), Object.keys(STARTED_BESIDE_MAIN)];
    expect([...inMain, ...beside].sort()).toEqual([...START_ORDER].sort());

    const all: Record<string, unknown> = { ...STARTED_BESIDE_MAIN, ...STARTED_IN_MAIN };
    expect(inStartOrder([STARTED_BESIDE_MAIN, STARTED_IN_MAIN])).toEqual(START_ORDER.map((name) => all[name]));
  });

  it('fails where part of it was not handed over', () => {
    expect(() => inStartOrder([STARTED_IN_MAIN])).toThrow('nothing starts as');
  });

  it('starts the event handler of every feature', () => {
    const started = new Set(
      inStartOrder([STARTED_BESIDE_MAIN, STARTED_IN_MAIN]).map((each) => each.name.replace(/^_/, ''))
    );
    expect(handlersOfFeatures().filter((name) => !started.has(name))).toEqual([]);
  });

  it('starts the skins, which nothing else asks for until their picker is opened, so a seat is dressed on load', () => {
    expect(inStartOrder([STARTED_BESIDE_MAIN, STARTED_IN_MAIN])).toContain(SkinService);
  });
});
