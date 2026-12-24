import type { HandUse } from '@axe/domain/rules5e/hand';
import { pickedFormsOf, pickedHowsOf } from '@axe/features/dungeon-run/turn-hand-band/picked-forms';

describe('the shapes a spell lets whoever casts it choose', () => {
  const use = (how: string | undefined, form?: string): HandUse => ({ key: `${how}@${form}`, how, form }) as HandUse;
  const ways = [use('into', 'bear'), use('into', 'wolf'), use('out', 'troll'), use('out', 'ogre'), use('bare')];

  it('are those of the way it is cast', () => {
    expect(pickedFormsOf(ways, ways[1])).toEqual([ways[0], ways[1]]);
    expect(pickedFormsOf(ways, ways[2])).toEqual([ways[2], ways[3]]);
    expect(pickedFormsOf(ways, ways[4])).toEqual([]);
  });

  it('go with the ways of it, the one taken up by the shape chosen and the others by their first', () => {
    expect(pickedHowsOf(ways, ways[1])).toEqual([ways[1], ways[2], ways[4]]);
    expect(pickedHowsOf([use(undefined, 'bear'), use(undefined, 'wolf')], use(undefined, 'wolf'))).toEqual([]);
  });
});
