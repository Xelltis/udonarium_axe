import type { RulesEdition, Spell, SpellsAction } from '@axe/domain/rules5e/rules-data';

/** The rounds of an hour. */
const HOUR = 600;

/** The most challenge a druid turns itself into a beast of, by the levels it grows at. */
const WILD_SHAPES: readonly (readonly [from: number, most: number])[] = [
  [8, 1],
  [4, 0.5],
  [2, 0.25],
];

/** The spell that stands for the shape a druid of a level takes, by its id. */
export function wildShapeOf(level: number): string {
  return `wild-shape-${WILD_SHAPES.find(([from]) => level >= from)?.[1] ?? 0.25}`;
}

/**
 * What a calling does that works as a spell does, though no book lists it among the spells: so it is cast,
 * shown and ended as any spell is. A druid turns itself into a beast, as an action by the older rules and
 * with the hit points of the beast, as a bonus action by the newer ones and with as many hit points over
 * its own as its level. A paladin of the older rules, which have no spell for it, smites with a slot.
 */
export function spellOfFeature(id: string, edition: RulesEdition): Spell | undefined {
  const most = /^wild-shape-([\d.]+)$/.exec(id)?.[1];
  const newer = edition === '5.2.1';
  if (most) {
    return {
      id,
      name: 'Wild Shape',
      level: 0,
      school: 'transmutation',
      cast: newer ? 'bonus' : 'action',
      range: 0,
      lasts: HOUR,
      kind: 'shape',
      shape: { kinds: ['beast'], most: Number(most), on: 'self', mind: true, ...(newer ? { hp: 'level' } : {}) },
      text: '',
    };
  }
  if (id === 'divine-smite' && !newer) {
    return {
      id,
      name: 'Divine Smite',
      level: 1,
      school: 'evocation',
      cast: 'bonus',
      range: 0,
      lasts: 10,
      classes: [],
      kind: 'gives',
      on: 'self',
      gives: {
        hits: [
          { dice: '2d8', type: 'radiant' },
          { dice: '1d8', type: 'radiant', vs: ['undead', 'fiend'] },
        ],
        hitsBy: 'melee',
        once: true,
      },
      slot: { dice: '1d8' },
      text: '',
    };
  }
  return undefined;
}

/** The spells a fight looks up, with those among them that only a calling casts. */
export function withFeatureSpells(
  spellOf: (id: string) => Spell | undefined,
  edition: RulesEdition
): (id: string) => Spell | undefined {
  return (id) => spellOf(id) ?? spellOfFeature(id, edition);
}

/** Something a calling does by casting what only it casts, so many times between two rests. */
export function castOfFeature(
  name: string,
  spell: string,
  more: Pick<SpellsAction, 'perDay' | 'shortRest'> = {}
): SpellsAction {
  return { kind: 'spells', name, text: '', ...more, spells: [{ spell }] };
}
