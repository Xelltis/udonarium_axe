import { staffFormOf } from '@axe/domain/rules5e/acrobats-staff';
import { afterHitSpellOf } from '@axe/domain/rules5e/after-hit-spells';
import { flamesOfHelm } from '@axe/domain/rules5e/brilliant-helm';
import { freedFromFlask } from '@axe/domain/rules5e/captives';
import { creatureCallOf } from '@axe/domain/rules5e/creature-calls';
import { creatureZoneOf } from '@axe/domain/rules5e/creature-zones';
import { forceCubeOf } from '@axe/domain/rules5e/cube-faces';
import { energyLadderOf } from '@axe/domain/rules5e/energy-bow';
import { giantBoonOf } from '@axe/domain/rules5e/giant-boons';
import { groveOf } from '@axe/domain/rules5e/groves';
import { kindledWeaponOf } from '@axe/domain/rules5e/kindled-weapons';
import { laidGearOf } from '@axe/domain/rules5e/laid-gear';
import { lookedUp } from '@axe/domain/rules5e/looked-up';
import { lordlyDeedOf } from '@axe/domain/rules5e/lordly-rod';
import type { RulesEdition, Spell, SpellKnown, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { danceOf } from '@axe/domain/rules5e/sword-dance';
import { greatclubDeedOf } from '@axe/domain/rules5e/thunderous-greatclub';
import { venomousDaggerOf } from '@axe/domain/rules5e/venomous-dagger';
import { vesselDeedOf } from '@axe/domain/rules5e/vessel-deeds';
import { wildShapeAsked } from '@axe/domain/rules5e/wild-shapes';
import { wonderOf } from '@axe/domain/rules5e/wonder-tables';

/** The rounds of a day, of an hour, of ten minutes, and of a minute. */
const DAY = 14400;
const HOUR = 600;
const TEN_MINUTES = 100;
const MINUTE = 10;
/** The feet of the aura of a paladin of the twentieth level, which its holy nimbus fills by the newer rules. */
const NIMBUS_FEET = 30;
/** The feet by which the light of a sun blade is made wider or narrower, and the least and the most of it. */
const SUN_BLADE_LIGHT = { by: 5, least: 10, most: 30 };

/** What a priest of the older rules spends a slot on for its blows from near to deal radiant damage besides. */
const DIVINE_EMINENCE = 'divine-eminence';

/** What a paladin of the older rules ends a spell on whoever it touches by. */
export const CLEANSING_TOUCH = 'cleansing-touch';

/** What a sorcerer of a dragon's blood fills the air about it with by the older rules, and how far. */
export const DRACONIC_PRESENCE = 'draconic-presence';
const PRESENCE_FEET = 60;

/** What a sun blade's blade is cast as, its light that of the sun (see `spellOfFeature`). */
export const SUN_BLADE = 'sun-blade';

/** The spell that stands for the holy nimbus of a paladin, by its id, which holds the radiant damage it deals. */
export function holyNimbusOf(damage: number): string {
  return `holy-nimbus-${damage}`;
}

/**
 * What a calling does that works as a spell does, though no book lists it among the spells: so it is cast, shown and
 * ended as any spell is. A druid turns itself into a beast, as an action by the older rules and as a bonus action by
 * the newer ones, for half its level in hours (see `wildShapeAsked`), or for an hour where its level is not told, as it
 * was written once. A paladin of the older rules, which have no spell for it, smites with a slot, and a priest of
 * theirs has its blows from near deal radiant damage besides till the turn ends, more of it out of a higher slot. A
 * darkmantle fills the space about it with magical darkness for as long as it keeps its mind on it, up to ten minutes:
 * one that goes round corners and puts out the spells of light of the second level and lower it overlaps by the older
 * rules, and one no light shines into by the newer. A paladin's holy nimbus sheds sunlight about it and burns the foes
 * that start their turns near it, and has it save the better against fiends and undead: for a minute and with an action
 * by the older rules, against their spells alone, with bright light for 30 feet and dim for 30 more; for ten minutes
 * and with a bonus action by the newer, filling its aura, idle while it is, with bright light alone. A sorcerer of a
 * dragon's blood of the older rules has the foes that start their turns near it charmed or frightened. What some
 * creatures leave lying about is told of by itself (see `creatureZoneOf`), and so are the trees a druid raises (see
 * `groveOf`), and so is what some callings do as part of a hit (see `afterHitSpellOf`), and what those descended from
 * giants do by that (see `giantBoonOf`), and what some weapons are lit by, turned into, or do besides being struck with
 * (see `kindledWeaponOf`, `staffFormOf`, `energyLadderOf`, `greatclubDeedOf` and `venomousDaggerOf`). None of these is a spell (see
 * `Spell.notSpell`).
 */
export function spellOfFeature(id: string, edition: RulesEdition): Spell | undefined {
  const [, most, level] = /^wild-shape-([\d.]+)(?:-(\d+))?$/.exec(id) ?? [];
  const newer = edition === '5.2.1';
  if (most) {
    return {
      id,
      name: 'Wild Shape',
      level: 0,
      school: 'transmutation',
      cast: newer ? 'bonus' : 'action',
      range: 0,
      lasts: level ? Math.floor(Number(level) / 2) * HOUR : HOUR,
      kind: 'shape',
      shape: level
        ? wildShapeAsked(Number(level), edition)
        : { kinds: ['beast'], most: Number(most), on: 'self', mind: true, ...(newer ? { hp: 'level' } : {}) },
      notSpell: true,
      text: '',
    };
  }
  if (id === 'darkness-aura') {
    return {
      id,
      name: 'Darkness Aura',
      level: 0,
      school: 'evocation',
      cast: 'action',
      range: 0,
      lasts: TEN_MINUTES,
      concentration: true,
      kind: 'light',
      on: 'self',
      dark: true,
      area: { shape: 'emanation', size: 15, ...(newer ? {} : { spreads: true }) },
      ...(newer ? { unlit: true } : { quenches: { light: 2 } }),
      notSpell: true,
      text: '',
    };
  }
  const nimbus = /^holy-nimbus-(\d+)$/.exec(id)?.[1];
  if (nimbus) {
    return {
      id,
      name: 'Holy Nimbus',
      level: 0,
      school: 'evocation',
      cast: newer ? 'bonus' : 'action',
      range: 0,
      lasts: newer ? TEN_MINUTES : MINUTE,
      kind: 'gives',
      on: 'self',
      gives: {
        sheds: { bright: NIMBUS_FEET, dim: newer ? 0 : NIMBUS_FEET, sun: true },
        savesWellFrom: { kinds: ['fiend', 'undead'], ...(newer ? {} : { spells: true }) },
      },
      area: { shape: 'emanation', size: NIMBUS_FEET },
      stays: {
        as: 'zone',
        on: ['start'],
        save: 'none',
        fail: { damage: [{ dice: nimbus, type: 'radiant' }] },
      },
      ...(newer ? { aura: true } : {}),
      notSpell: true,
      text: '',
    };
  }
  if (id === DRACONIC_PRESENCE) {
    const laying = (is: 'charmed' | 'frightened'): Spell['stays'] => ({
      as: 'zone',
      on: ['start'],
      enemies: true,
      save: 'wis',
      fail: { conditions: [{ is, until: 'spell' }] },
    });
    return {
      id,
      name: 'Draconic Presence',
      level: 0,
      school: 'enchantment',
      cast: 'action',
      range: 0,
      lasts: MINUTE,
      concentration: true,
      kind: 'gives',
      on: 'self',
      gives: {},
      area: { shape: 'emanation', size: PRESENCE_FEET },
      stays: laying('frightened'),
      ways: [
        { id: 'fear', stays: laying('frightened') },
        { id: 'awe', stays: laying('charmed') },
      ],
      inures: { after: 'made' },
      notSpell: true,
      text: '',
    };
  }
  if (id === CLEANSING_TOUCH) {
    return {
      id,
      name: 'Cleansing Touch',
      level: 0,
      school: 'abjuration',
      cast: 'action',
      range: 5,
      lasts: 0,
      kind: 'dispel',
      dispelsOne: true,
      notSpell: true,
      text: '',
    };
  }
  if (id === DIVINE_EMINENCE) {
    return {
      id,
      name: 'Divine Eminence',
      level: 1,
      school: 'evocation',
      cast: 'bonus',
      range: 0,
      lasts: 0,
      kind: 'gives',
      on: 'self',
      gives: { hits: [{ dice: '3d6', type: 'radiant' }], hitsBy: 'melee', until: 'turnEnd' },
      slot: { dice: '1d6' },
      notSpell: true,
      text: '',
    };
  }
  if (id === SUN_BLADE) {
    return {
      id,
      name: 'Sun Blade',
      level: 0,
      school: 'evocation',
      cast: 'bonus',
      range: 0,
      lasts: DAY,
      kind: 'gives',
      on: 'self',
      gives: { sheds: { bright: 15, dim: 15, sun: true } },
      toggles: true,
      resizes: SUN_BLADE_LIGHT,
      notSpell: true,
      item: true,
      text: '',
    };
  }
  if (id === 'divine-smite' && !newer) {
    return {
      id,
      name: 'Divine Smite',
      level: 1,
      school: 'evocation',
      cast: 'free',
      range: 0,
      lasts: 0,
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
      slot: { dice: '1d8', most: 3 },
      afterHit: { by: 'melee', creature: true },
      notSpell: true,
      text: '',
    };
  }
  return (
    groveOf(id) ??
    afterHitSpellOf(id, edition) ??
    giantBoonOf(id) ??
    creatureZoneOf(id, edition) ??
    creatureCallOf(id, edition) ??
    kindledWeaponOf(id, edition) ??
    energyLadderOf(id) ??
    greatclubDeedOf(id) ??
    venomousDaggerOf(id, edition) ??
    staffFormOf(id) ??
    danceOf(id) ??
    lordlyDeedOf(id, edition) ??
    forceCubeOf(id, edition) ??
    flamesOfHelm(id) ??
    wonderOf(id, edition) ??
    vesselDeedOf(id, edition) ??
    freedFromFlask(id) ??
    laidGearOf(id, edition)
  );
}

/** The spells a fight looks up, with those among them that only a calling casts. */
export function withFeatureSpells(
  spellOf: (id: string) => Spell | undefined,
  edition: RulesEdition
): (id: string) => Spell | undefined {
  const own = lookedUp((id) => spellOfFeature(id, edition));
  return (id) => spellOf(id) ?? own(id);
}

/**
 * Something a calling does by casting what only it casts, so many times between two rests, or out of a store it shares
 * with something else, `cost` uses of that at a time; `as` being what of it is otherwise for whoever does it.
 */
export function castOfFeature(
  name: string,
  spell: string,
  {
    cost,
    as,
    ...more
  }: Partial<
    Pick<SpellsAction, 'text' | 'pool' | 'perDay' | 'shortRest' | 'restoredBySlot' | 'ability' | 'dc' | 'without'>
  > &
    Pick<SpellKnown, 'cost' | 'as'> = {}
): SpellsAction {
  return {
    kind: 'spells',
    name,
    text: '',
    ...more,
    spells: [{ spell, ...(cost ? { cost } : {}), ...(as ? { as } : {}) }],
  };
}
