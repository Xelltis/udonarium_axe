import { AFTER_HIT } from '@axe/domain/rules5e/after-hit-spells';
import { type DragonKind, DRAGONS_TOLD } from '@axe/domain/rules5e/gear-kit';
import { lookedUp } from '@axe/domain/rules5e/looked-up';
import { spellOfItem } from '@axe/domain/rules5e/magic-called';
import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { STAFF_DEEDS } from '@axe/domain/rules5e/staff-deeds';

/** The spectral head a ring of the ram sends out, and what a staff of striking adds to a hit. */
export const RAM = 'ring-of-the-ram';
export const STRIKING = 'staff-of-striking';

/** The dazzling hues a robe of scintillating colours shows, and the sphere a bead of force bursts into. */
export const SCINTILLATING = 'robe-of-scintillating-colors';
export const BEAD_OF_FORCE = 'bead-of-force';

/** The motes a ring of shooting stars lets fly, and what a wand of secrets points at. */
export const SHOOTING_STARS = 'ring-of-shooting-stars:stars';
export const LIGHTNING_SPHERES = 'ring-of-shooting-stars:spheres';
export const SECRETS = 'wand-of-secrets';

/** The smoke a cape of the mountebank leaves where it takes its wearer out of, and into. */
export const CAPE_SMOKE = 'cape-of-the-mountebank:smoke';

/** What takes whoever wears a robe of stars off to the Astral Plane, and back. */
export const AMONG_STARS = 'robe-of-stars';

/** The field a shield of the cavalier puts up about whoever holds it. */
export const CAVALIER_FIELD = 'shield-of-the-cavalier:field';

/** The light a rod of alertness sheds planted in the ground, and what it does for those of the side of whoever did it. */
export const ALERT_AURA = 'rod-of-alertness:aura';

/** What finds the nearest dragon of the kind the scales of a suit of armour are of. */
export function scalesOf(dragon: DragonKind): string {
  return `dragon-scale-mail/${dragon}`;
}

/**
 * What something magic does that whoever does it puts one or more of its charges into, or that follows a hit struck
 * with it, told of as spells are so that it is offered, chosen and done as those are. Each is written at the first
 * level, and each charge beyond the first has it done a level higher (see `SpellKnown.upTo`). None of these is a spell.
 */
const DEEDS: Readonly<Record<string, (edition: RulesEdition) => Spell>> = {
  [RAM]: (edition) => ({
    id: RAM,
    name: 'Ring of the Ram',
    level: 1,
    school: 'evocation',
    cast: 'action',
    range: 60,
    lasts: 0,
    kind: 'attack',
    to: 'ranged',
    hit: { damage: [{ dice: '2d10', type: 'force' }], push: 5 },
    slot: { dice: '2d10', push: 5 },
    rams: edition === '5.1' ? 'any' : 'plain',
    notSpell: true,
    text: '',
  }),
  [STRIKING]: () => ({
    ...AFTER_HIT,
    id: STRIKING,
    name: 'Staff of Striking',
    level: 1,
    school: 'evocation',
    kind: 'gives',
    on: 'self',
    afterHit: { by: 'melee', with: [STRIKING] },
    gives: { hits: [{ dice: '1d6', type: 'force' }], hitsBy: 'melee', once: true },
    slot: { dice: '1d6' },
  }),
  ...Object.fromEntries(
    DRAGONS_TOLD.map((dragon) => [
      scalesOf(dragon),
      (): Spell => ({
        id: scalesOf(dragon),
        name: 'Dragon Scale Mail',
        level: 1,
        school: 'divination',
        cast: 'action',
        range: 0,
        lasts: 0,
        kind: 'works',
        on: 'self',
        works: { does: 'tells', telling: { what: 'where', of: [{ dragon }], exact: true } },
        notSpell: true,
        text: '',
      }),
    ])
  ),
  [CAVALIER_FIELD]: () => ({
    id: CAVALIER_FIELD,
    name: 'Protective Field',
    level: 1,
    school: 'abjuration',
    cast: 'reaction',
    range: 0,
    lasts: 10,
    concentration: true,
    kind: 'shell',
    shell: { feet: 15, sealed: true },
    notSpell: true,
    text: '',
  }),
  [ALERT_AURA]: (edition) => ({
    id: ALERT_AURA,
    name: 'Protective Aura',
    level: 1,
    school: 'abjuration',
    cast: 'action',
    range: 5,
    lasts: 100,
    kind: 'zone',
    area: { shape: 'near', size: 60 },
    gives: {
      ac: 1,
      everySave: 1,
      until: 'leaves',
      knows: {
        feet: 120,
        through: true,
        unseen: true,
        within: ALERT_AURA,
        ...(edition === '5.1' ? { foes: true as const } : {}),
      },
    },
    stays: { as: 'zone', grants: true },
    sheds: { bright: 60, dim: 60 },
    planted: 'rod-of-alertness',
    notSpell: true,
    text: '',
  }),
  ...STAFF_DEEDS,
  [SCINTILLATING]: () => ({
    id: SCINTILLATING,
    name: 'Robe of Scintillating Colors',
    level: 0,
    school: 'illusion',
    cast: 'action',
    range: 0,
    lasts: 1,
    kind: 'save',
    on: 'self',
    save: 'wis',
    area: { shape: 'emanation', size: 30 },
    heeds: 'see',
    fail: { conditions: [{ is: 'stunned', until: 'sourceEnd' }] },
    gives: { hardToHit: true, sheds: { bright: 30, dim: 30 }, until: 'sourceEnd' },
    notSpell: true,
    text: '',
  }),
  [SHOOTING_STARS]: (edition) => ({
    id: SHOOTING_STARS,
    name: 'Shooting Stars',
    level: 1,
    school: 'evocation',
    cast: 'action',
    range: 60,
    lasts: 0,
    kind: 'save',
    save: 'dex',
    area: { shape: 'cube', size: 15 },
    places: { most: 1, each: true },
    slot: { places: 1 },
    fail: { damage: [{ dice: '5d4', type: edition === '5.1' ? 'fire' : 'radiant' }] },
    half: true,
    notSpell: true,
    text: '',
  }),
  [LIGHTNING_SPHERES]: () => ({
    id: LIGHTNING_SPHERES,
    name: 'Lightning Spheres',
    level: 1,
    school: 'evocation',
    cast: 'action',
    range: 120,
    lasts: 10,
    concentration: true,
    kind: 'light',
    sheds: { bright: 0, dim: 30 },
    places: { most: 4 },
    area: { shape: 'sphere', size: 30 },
    stays: { as: 'zone', moves: { feet: 30, as: 'bonus' } },
    sparks: true,
    notSpell: true,
    text: '',
  }),
  [SECRETS]: (edition) => ({
    id: SECRETS,
    name: 'Wand of Secrets',
    level: 0,
    school: 'divination',
    cast: 'action',
    range: 0,
    lasts: 0,
    kind: 'works',
    on: 'self',
    works: { does: 'tells', telling: { what: 'where', of: ['traps'], within: edition === '5.1' ? 30 : 60 } },
    notSpell: true,
    text: '',
  }),
  [CAPE_SMOKE]: (edition) => ({
    id: CAPE_SMOKE,
    name: 'Smoke',
    level: 0,
    school: 'conjuration',
    cast: 'free',
    range: 0,
    lasts: 0,
    kind: 'zone',
    area: { shape: 'cube', size: 5 },
    obscures: 'light',
    ...(edition === '5.1' ? { blown: 0 } : {}),
    stays: { as: 'zone', turns: 2 },
    notSpell: true,
    text: '',
  }),
  [BEAD_OF_FORCE]: () => ({
    id: BEAD_OF_FORCE,
    name: 'Bead of Force',
    level: 0,
    school: 'evocation',
    cast: 'action',
    range: 60,
    lasts: 10,
    kind: 'shell',
    save: 'dex',
    fail: { damage: [{ dice: '5d4', type: 'force' }] },
    shell: { feet: 20, sealed: true, rolls: true },
    ofForce: true,
    notSpell: true,
    text: '',
  }),
  [AMONG_STARS]: () => ({
    id: AMONG_STARS,
    name: 'Robe of Stars',
    level: 1,
    school: 'conjuration',
    cast: 'action',
    range: 0,
    lasts: 0,
    kind: 'text',
    on: 'self',
    ways: [
      { id: 'astral', kind: 'works', works: { does: 'leaves' } },
      { id: 'from-astral', kind: 'works', works: { does: 'returns' } },
    ],
    notSpell: true,
    text: '',
  }),
};

/** What something magic does that is told of as a spell is, by its id: calls a creature up, or one of the deeds of its own. */
export function itemSpellOf(id: string, edition: RulesEdition): Spell | undefined {
  return spellOfItem(id, edition) ?? (Object.hasOwn(DEEDS, id) ? DEEDS[id](edition) : undefined);
}

/** The spells a fight looks up, with those among them that only a thing casts. */
export function withItemSpells(
  spellOf: (id: string) => Spell | undefined,
  edition: RulesEdition
): (id: string) => Spell | undefined {
  const own = lookedUp((id) => itemSpellOf(id, edition));
  return (id) => spellOf(id) ?? own(id);
}
