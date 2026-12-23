import { type Fighter, fighterFrom } from '@axe/domain/rules5e/battle';
import type { Creature } from '@axe/domain/rules5e/rules-data';

/** Nobody at all, for what a trap or a place does to be dealt out by, under a name and from a cell. */
export function nobodyCalled(id: string, name: string, at: number): Fighter {
  const nobody: Creature = {
    id: name,
    name,
    size: 'tiny',
    type: 'construct',
    alignment: 'unaligned',
    ac: 10,
    initiative: 0,
    hp: 1,
    hitDice: '1d4',
    speed: { walk: 0 },
    scores: [10, 10, 10, 10, 10, 10],
    saves: [0, 0, 0, 0, 0, 0],
    passivePerception: 0,
    cr: 0,
    xp: 0,
  };
  return fighterFrom(id, 'foes', nobody, at, 1);
}
