import { type DamageKind, isDamageKind, type Spell } from '@axe/domain/rules5e/rules-data';

/** The rounds the trees of a druid stand, how far from it they are raised, and how far they are moved at a time. */
const STANDS = 10;
const RANGE = 120;
const MOVES = 60;

const NAME = "Nature's Sanctuary";
const GROVE = /^natures-sanctuary-(\w+)$/;

/** The spell that stands for the trees a druid raises, by its id, which holds the kind of damage they ward off. */
export function groveNamed(wardsOff: DamageKind): string {
  return `natures-sanctuary-${wardsOff}`;
}

/**
 * The trees and vines a druid of the fourteenth level raises on the ground by the newer rules, which hide it and those
 * of its side among them by half, and have those of its side resist what it resists itself: for a minute, or until it
 * is incapacitated or dies. It moves them with a bonus action, to ground no further from it than they were raised.
 */
export function groveOf(id: string): Spell | undefined {
  const [, wardsOff] = GROVE.exec(id) ?? [];
  if (!wardsOff || !isDamageKind(wardsOff)) return undefined;
  return {
    id,
    name: NAME,
    level: 0,
    school: 'conjuration',
    cast: 'action',
    range: RANGE,
    lasts: STANDS,
    kind: 'zone',
    area: { shape: 'cube', size: 15 },
    gives: { cover: 2, resists: [wardsOff], until: 'leaves' },
    stays: { as: 'zone', grants: true, moves: { feet: MOVES, as: 'bonus', within: RANGE } },
    whileUp: true,
    notSpell: true,
    text: '',
  };
}
