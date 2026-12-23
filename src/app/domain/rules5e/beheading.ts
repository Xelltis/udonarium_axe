import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { headsLeft } from '@axe/domain/rules5e/battle';
import { die, dropHead, takesAs } from '@axe/domain/rules5e/harm';
import { resistancesOf } from '@axe/domain/rules5e/lairs';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * The creatures with no head to lose, or that do without one, which the books leave to be told by how they look: things
 * that move by magic, the plain elementals, and what is but a body with a mouth in it. No ooze and no plant has any.
 */
const HEADLESS: readonly string[] = [
  'air-elemental',
  'animated-armor',
  'animated-flying-sword',
  'animated-rug-of-smothering',
  'cloaker',
  'darkmantle',
  'earth-elemental',
  'fire-elemental',
  'flying-sword',
  'gibbering-mouther',
  'invisible-stalker',
  'mimic',
  'roper',
  'rug-of-smothering',
  'water-elemental',
  'will-o-wisp',
  'xorn',
];

/** How many heads the creatures have that live on with one of them, where nothing else about them hangs on that. */
const HEADS: Readonly<Record<string, number>> = { chimera: 3, 'death-dog': 2, ettin: 2 };

/**
 * Whether somebody keeps their heads from a blade that takes one off (see `TwentyEffect.beheads`), and what is told of
 * how: one with none, one no blade cuts, a swarm, by the older rules one with legendary actions, and by the newer one
 * that comes through as a legend does, spending one of the times a day it may.
 */
export function keepsHeads(battle: Battle, target: Fighter): { readonly keeps: boolean; readonly beats: Beat[] } {
  const { creature, used } = target;
  const isWhole =
    creature.swarm === true ||
    creature.type === 'ooze' ||
    creature.type === 'plant' ||
    HEADLESS.includes(creature.id) ||
    takesAs(target, 'slashing', true) === 0;
  if (isWhole) return { keeps: true, beats: [] };
  if (battle.edition === '5.1') return { keeps: (creature.legendary?.length ?? 0) > 0, beats: [] };
  const trait = creature.traits?.find(({ does }) => does === 'legendaryResistance');
  if (!trait) return { keeps: false, beats: [] };
  const key = trait.pool ?? trait.name;
  const most = resistancesOf(battle.ground.grid, target, trait.perDay) ?? 0;
  if ((used[key] ?? 0) >= most) return { keeps: false, beats: [] };
  used[key] = (used[key] ?? 0) + 1;
  return { keeps: true, beats: [{ is: 'use', who: target.id, name: trait.name, as: 'trait', targets: [] }] };
}

/** Cuts one of the heads off somebody, who dies of it where that leaves them none (see `keepsHeads`). */
export function takeHead(battle: Battle, target: Fighter, draw: Draw): Beat[] {
  if (target.dead || target.gone) return [];
  const { creature, heads } = target;
  const many = heads?.of === creature.id ? heads.left : (HEADS[creature.id] ?? headsLeft(target));
  if (many > 1) return dropHead(battle, target, many, draw);
  target.headless = true;
  return die(battle, target, draw);
}
