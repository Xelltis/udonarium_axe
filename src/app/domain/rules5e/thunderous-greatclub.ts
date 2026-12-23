import { withAction } from '@axe/domain/rules5e/gear-kit';
import { partOf, wholeOfPart } from '@axe/domain/rules5e/item-stores';
import type { Creature, Spell, SpellsAction } from '@axe/domain/rules5e/rules-data';

/** What a thunderous greatclub does besides striking, as parts of what that goes by (see `partOf`). */
const CLAP = 'clap';
export const QUAKE = 'quake';

/** How hard the saves are that each of those asks. */
const CLAP_DC = 15;
const QUAKE_DC = 20;

/** What both are, whatever they do: neither is a spell. */
const DEED = {
  level: 0,
  school: 'evocation',
  cast: 'action',
  lasts: 0,
  kind: 'save',
  notSpell: true,
  item: true,
  text: '',
} as const;

/** What a greatclub that thunders lets whoever holds it do, by the name of its blows and its own. */
export function thundering(creature: Creature, holding: string, id: string): Creature {
  const deedOf = (part: string, dc: number): SpellsAction => {
    const name = partOf(id, part);
    return { kind: 'spells', name, text: '', magic: true, holding, dc, spells: [{ spell: name }] };
  };
  return withAction(withAction(creature, deedOf(CLAP, CLAP_DC)), deedOf(QUAKE, QUAKE_DC));
}

/**
 * What striking such a greatclub against something hard, or against the ground, is cast as, by what that goes by: a clap
 * of thunder that knocks down those in a cone and harms what stands there of itself, heard 300 feet off; or a quake
 * about where it strikes that knocks down everybody on the ground there, harms structures, and may open a fissure.
 * Nothing for anything else.
 */
export function greatclubDeedOf(name: string): Spell | undefined {
  const { id, part } = wholeOfPart(name);
  if (!id.startsWith('thunderous-greatclub/')) return undefined;
  if (part === CLAP) {
    return {
      ...DEED,
      id: name,
      name,
      range: 0,
      save: 'str',
      area: { shape: 'cone', size: 30 },
      fail: { damage: [{ dice: '3d8', type: 'thunder', thing: true }], conditions: [{ is: 'prone' }] },
      objects: 'plain',
      heard: 300,
    };
  }
  if (part !== QUAKE) return undefined;
  return {
    ...DEED,
    id: name,
    name,
    range: 5,
    save: 'dex',
    area: { shape: 'sphere', size: 50 },
    fail: { conditions: [{ is: 'prone' }] },
    quakes: { when: 'once', loosens: true, fissures: { count: 1, deep: 30 } },
  };
}
