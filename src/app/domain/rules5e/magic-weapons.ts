import { acrobatic, ACROBATS_STAFF, asAcrobats, DEFLECTION } from '@axe/domain/rules5e/acrobats-staff';
import { shootingEnergy } from '@axe/domain/rules5e/energy-bow';
import { SUN_BLADE } from '@axe/domain/rules5e/feature-spells';
import {
  blowNamed,
  finesse,
  type GearBook,
  guarded,
  harder,
  isOwn,
  isTagged,
  type Rarity,
  sharpened,
  withAction,
  withArm,
  withBlows,
  withMore,
  withScore,
} from '@axe/domain/rules5e/gear-kit';
import { STRIKING } from '@axe/domain/rules5e/item-spells';
import { type ItemStore, partOf } from '@axe/domain/rules5e/item-stores';
import { lightOf } from '@axe/domain/rules5e/kindled-weapons';
import { mayTakeUp, struckAnew } from '@axe/domain/rules5e/magic-arms';
import {
  type AttackAction,
  type BoonGiven,
  type Creature,
  type CreatureTrait,
  type DamageRoll,
  type Mending,
  RULES_EDITIONS,
  type RulesEdition,
  type SaveAction,
  type SaveAsked,
  type SpellKnown,
} from '@axe/domain/rules5e/rules-data';
import { QUAKE, thundering } from '@axe/domain/rules5e/thunderous-greatclub';
import { coating } from '@axe/domain/rules5e/venomous-dagger';
import { type WeaponId, weaponNamed } from '@axe/domain/rules5e/weapons';

const BOTH = RULES_EDITIONS;

/** What the older edition calls any sword. */
const ANY_SWORD = /sword|scimitar|rapier/i;
/** The swords and the like the newer edition makes most of its blades as. */
const BLADES = /glaive|greatsword|longsword|rapier|scimitar|shortsword/i;
/** The blades that cut, of either edition. */
const CUTTING = /glaive|greatsword|longsword|scimitar/i;

type Change = (blow: AttackAction, edition: RulesEdition, id: string) => AttackAction;

interface WeaponSheet {
  name: string;
  rarity: readonly Rarity[];
  older?: readonly Rarity[];
  attuned?: boolean;
  /** What the name of its blow has to have in it, in the newer edition and in the older. */
  blow?: RegExp;
  olderBlow?: RegExp;
  /** Whether it is struck hand to hand only. */
  melee?: boolean;
  /** Who else it is no good to. */
  suits?: (creature: Creature) => boolean;
  /** Whom alone it lets be attuned to it, where the books ask something of them (see `GearBook.attunes`). */
  attunes?: GearBook['attunes'];
  /** What it does only so often, and when it can again (see `ItemStore`). */
  holds?: GearBook['holds'];
  /** Its blow, changed. */
  change: Change;
  /** What else it does for whoever holds it. */
  also?: (creature: Creature, blow: AttackAction, id: string, edition: RulesEdition) => Creature;
}

/** A weapon by what it does to the blow it is struck as, and to whoever holds it besides. */
function weapon(base: string, sheet: WeaponSheet): [string, GearBook] {
  const { name, rarity, older, attuned, blow, olderBlow, melee, suits, attunes, holds, change, also } = sheet;
  return [
    base,
    {
      name,
      rarity,
      ...(older ? { older } : {}),
      of: 'blow',
      where: 'weapon',
      ...(attuned ? { attuned: BOTH } : {}),
      ...(blow ? { blow } : {}),
      ...(olderBlow ? { olderBlow } : {}),
      ...(attunes ? { attunes } : {}),
      ...(holds ? { holds } : {}),
      suits: (creature, of, edition) => mayTakeUp(creature, of, edition, melee) && (suits?.(creature) ?? true),
      does: (creature, _, of, edition, called) => {
        const id = `${base}/${of}`;
        const armed = withArm(creature, called, (struck) => change(struck, edition, id));
        const struck = blowNamed(armed, called);
        return also && struck ? also(armed, struck, id, edition) : armed;
      },
    },
  ];
}

/** A blow whose own dice deal another kind of harm. */
function dealing(blow: AttackAction, type: DamageRoll['type']): AttackAction {
  const [first, ...rest] = blow.hit?.damage ?? [];
  return first ? { ...blow, magical: true, hit: { ...blow.hit, damage: [{ ...first, type }, ...rest] } } : blow;
}

/** A blow whose magic asks a save of whoever it hits, besides any the blow asks by itself. */
function asking(blow: AttackAction, then: SaveAsked): AttackAction {
  return { ...blow, magical: true, asks: [...(blow.asks ?? []), { ...then, byMagic: true }] };
}

/** A creature given something for as long as it has a weapon of its in hand, by the name of the blows with that. */
function whileHeld(
  creature: Creature,
  { name: holding }: AttackAction,
  id: string,
  boon: BoonGiven,
  more: Pick<CreatureTrait, 'lends' | 'douses'> = {}
): Creature {
  const trait: CreatureTrait = { name: id, text: '', holding, boon, ...more };
  return { ...creature, traits: [...(creature.traits ?? []), trait] };
}

/** A creature that may light a weapon of its and put it out again (see `kindledWeaponOf`). */
function litBy(creature: Creature, id: string, ahead?: SpellKnown['ahead']): Creature {
  const light = lightOf(id);
  return withAction(creature, {
    kind: 'spells',
    name: light,
    text: '',
    spells: [{ spell: light, ...(ahead ? { ahead } : {}) }],
  });
}

/** What is done once, and again from the next dawn on. */
const ONCE: ItemStore = { most: 1, back: 'dawn' };

/** What a blade of luck holds, as parts of what that goes by: its luck, its wishes, and that there is one of those a day. */
const LUCK = 'luck';
const WISH = 'wish';
const DAWNS = 'again';

/** What a javelin deals as it turns into a bolt of lightning, and how far that goes. */
const LIGHTNING: DamageRoll = { dice: '4d6', type: 'lightning' };
const BOLT_FEET = 120;

const UNLIVING = ['construct', 'undead'] as const;

/** Whom the weapons made against what comes of the lower planes and the grave are made against. */
const UNHOLY = ['fiend', 'undead'] as const;

/** The level a paladin has to be of for the aura of a holy avenger to reach farther, and how far it reaches then. */
const AVENGER = { feet: 10, from: 17, farther: 30 };

/**
 * The wound a sword of wounding leaves by the older rules, once in a turn: each such deals 1d4 necrotic damage as a turn
 * of whoever has it begins, after which one save ends them all, or a check of anybody's beside.
 */
const OPEN_WOUND: SaveAsked = {
  save: 'con',
  sure: true,
  onceATurn: true,
  fail: {
    festers: {
      damage: [{ dice: '1d4', type: 'necrotic' }],
      grows: true,
      seals: true,
      closes: { save: 'con', dc: 15 },
      tended: { how: 'stanch', others: true, check: { ability: 'wis', skill: 'medicine', dc: 15 } },
      until: 'cured',
    },
  },
};

/** The weapons the books have that do more than strike better. */
export const MAGIC_WEAPONS: Readonly<Record<string, GearBook>> = Object.fromEntries([
  weapon('flame-tongue', {
    name: 'Flame Tongue',
    rarity: ['rare'],
    attuned: true,
    olderBlow: ANY_SWORD,
    melee: true,
    change: (blow) => ({ ...blow, magical: true }),
    also: (creature, _, id) => litBy(creature, id),
  }),
  weapon('frost-brand', {
    name: 'Frost Brand',
    rarity: ['veryRare'],
    attuned: true,
    blow: BLADES,
    olderBlow: ANY_SWORD,
    holds: { most: 1, back: 'hours', hours: '1' },
    change: (blow) => withMore(blow, { dice: '1d6', type: 'cold' }),
    also: (creature, blow, id) =>
      whileHeld(
        creature,
        blow,
        id,
        { resists: ['fire'], sheds: { bright: 10, dim: 10, freezing: true } },
        { douses: 30 }
      ),
  }),
  weapon('dragon-slayer', {
    name: 'Dragon Slayer',
    rarity: ['rare'],
    olderBlow: ANY_SWORD,
    change: (blow) => withMore(sharpened(blow, 1), { dice: '3d6', type: 'same', vs: ['dragon'] }),
  }),
  weapon('giant-slayer', {
    name: 'Giant Slayer',
    rarity: ['rare'],
    olderBlow: /axe|sword|scimitar|rapier/i,
    change: (blow) =>
      asking(withMore(sharpened(blow, 1), { dice: '2d6', type: 'same', vs: ['giant'] }), {
        save: 'str',
        dc: 15,
        only: ['giant'],
        fail: { conditions: [{ is: 'prone' }] },
      }),
  }),
  weapon('holy-avenger', {
    name: 'Holy Avenger',
    rarity: ['legendary'],
    attuned: true,
    olderBlow: ANY_SWORD,
    attunes: (creature) => isOwn(creature) || creature.id === 'paladin',
    change: (blow) => withMore(sharpened(blow, 3), { dice: '2d10', type: 'radiant', vs: [...UNHOLY] }),
    also: (creature, blow, id) => {
      const feet = creature.cr >= AVENGER.from ? AVENGER.farther : AVENGER.feet;
      return whileHeld(creature, blow, id, { savesWellAgainst: ['magic'] }, { lends: { feet } });
    },
  }),
  weapon('sun-blade', {
    name: 'Sun Blade',
    rarity: ['rare'],
    attuned: true,
    blow: /^longsword$/i,
    change: (blow) =>
      withMore(dealing(sharpened(blow, 2), 'radiant'), { dice: '1d8', type: 'radiant', vs: ['undead'] }),
    also: (creature, blow, id) =>
      withAction(
        withArm(creature, blow.name, (struck) => ({ ...finesse(creature, struck), whileOn: SUN_BLADE })),
        { kind: 'spells', name: id, text: '', spells: [{ spell: SUN_BLADE, ahead: true }] }
      ),
  }),
  weapon('mace-of-disruption', {
    name: 'Mace of Disruption',
    rarity: ['rare'],
    attuned: true,
    blow: /^mace$/i,
    change: (blow) =>
      asking(withMore(blow, { dice: '2d6', type: 'radiant', vs: [...UNHOLY] }), {
        save: 'wis',
        dc: 15,
        only: [...UNHOLY],
        atMostHp: 25,
        fail: { dies: true },
        made: { conditions: [{ is: 'frightened', until: 'sourceEnd' }] },
      }),
    also: (creature, blow, id) => whileHeld(creature, blow, id, { sheds: { bright: 20, dim: 20 } }),
  }),
  weapon('mace-of-smiting', {
    name: 'Mace of Smiting',
    rarity: ['rare'],
    blow: /^mace$/i,
    change: (blow, edition) => {
      const more = edition === '5.1' ? '2d6' : '7';
      return {
        ...withMore(
          sharpened(blow, 1),
          { dice: '2', type: 'same', vs: ['construct'] },
          { dice: more, type: 'same', when: 'twenty' },
          { dice: more, type: 'same', when: 'twenty', vs: ['construct'] }
        ),
        surerOn: { kinds: ['construct'], toHit: 2 },
        onTwenty: { then: { save: 'con', sure: true, only: ['construct'], atMostHp: 25, fail: { dies: true } } },
      };
    },
  }),
  weapon('mace-of-terror', {
    name: 'Mace of Terror',
    rarity: ['rare'],
    holds: { most: 3, back: 'dawn', dice: '1d3', charges: true },
    attuned: true,
    blow: /^mace$/i,
    change: (blow) => ({ ...blow, magical: true }),
    also: (creature, _, id, edition) => {
      const flees = edition === '5.1' ? 'turned' : 'driven';
      const wave: SaveAction = {
        kind: 'save',
        name: id,
        text: '',
        save: 'wis',
        dc: 15,
        area: { shape: 'emanation', size: 30 },
        choosy: true,
        fail: { conditions: [{ is: 'frightened', until: 'minute', saveEnds: true, flees }] },
      };
      return withAction(creature, wave);
    },
  }),
  weapon('dagger-of-venom', {
    name: 'Dagger of Venom',
    rarity: ['rare'],
    holds: ONCE,
    blow: /^dagger$/i,
    change: (blow) => sharpened(blow, 1),
    also: (creature, _, id) => coating(creature, id),
  }),
  weapon('defender', {
    name: 'Defender',
    rarity: ['legendary'],
    attuned: true,
    olderBlow: ANY_SWORD,
    melee: true,
    change: (blow) => ({ ...sharpened(blow, 3), guards: 3 }),
  }),
  weapon('luck-blade', {
    name: 'Luck Blade',
    rarity: ['legendary'],
    attuned: true,
    holds: (edition) => ({
      [LUCK]: ONCE,
      [WISH]: { most: 3, back: 'never', charges: true, found: edition === '5.1' ? '1d4-1' : '1d3' },
      [DAWNS]: ONCE,
    }),
    blow: /glaive|greatsword|longsword|rapier|scimitar|sickle|shortsword/i,
    olderBlow: ANY_SWORD,
    change: (blow) => sharpened(blow, 1),
    also: (creature, { name: holding }, id, edition) => {
      const called: Mending = { tests: ['attack', 'check', 'save'], how: 'again', oneDie: true };
      const mends = [edition === '5.1' ? { ...called, anyTime: true as const } : { ...called, able: true as const }];
      const lucky = guarded(creature, 0);
      const counted = [
        { name: partOf(id, LUCK), text: '', mends },
        { name: partOf(id, DAWNS), text: '' },
      ];
      return withAction(
        { ...lucky, traits: [...(lucky.traits ?? []), ...counted] },
        {
          kind: 'spells',
          name: partOf(id, WISH),
          text: '',
          holding,
          drains: partOf(id, DAWNS),
          asked: true,
          wishes: true,
          without: ['somatic', 'material'],
          spells: [{ spell: 'wish' }],
        }
      );
    },
  }),
  weapon('nine-lives-stealer', {
    name: 'Nine Lives Stealer',
    rarity: ['veryRare'],
    attuned: true,
    olderBlow: ANY_SWORD,
    holds: { most: 9, back: 'never', charges: true, found: '1d8+1' },
    change: (blow, edition, id) => ({
      ...sharpened(blow, 2),
      onTwenty: {
        then: { save: 'con', dc: 15, spares: [...UNLIVING], byMagic: true, fail: { dies: true } },
        mostHp: 99,
        spends: id,
        ...(edition === '5.1' ? { onCrit: true } : {}),
      },
    }),
    also: (creature, _, id) => ({ ...creature, traits: [...(creature.traits ?? []), { name: id, text: '' }] }),
  }),
  weapon('scimitar-of-speed', {
    name: 'Scimitar of Speed',
    rarity: ['veryRare'],
    attuned: true,
    blow: /^scimitar$/i,
    change: (blow) => sharpened(blow, 2),
    also: (creature, blow) => withAction(creature, blow, 'bonus'),
  }),
  weapon('sword-of-life-stealing', {
    name: 'Sword of Life Stealing',
    rarity: ['rare'],
    attuned: true,
    blow: BLADES,
    olderBlow: ANY_SWORD,
    change: (blow, edition) => {
      const drawn: Pick<DamageRoll, 'dice' | 'feeds'> =
        edition === '5.1' ? { dice: '3d6', feeds: 'itself' } : { dice: '15', feeds: 'kind' };
      return withMore(blow, { ...drawn, type: 'necrotic', when: 'twenty', not: [...UNLIVING] });
    },
  }),
  weapon('sword-of-sharpness', {
    name: 'Sword of Sharpness',
    rarity: ['veryRare'],
    attuned: true,
    blow: CUTTING,
    olderBlow: /greatsword|longsword|scimitar/i,
    change: (blow, edition) => ({
      ...withMore(blow, { dice: edition === '5.1' ? '4d6' : '14', type: 'slashing', when: 'twenty' }),
      mostAtThings: true,
      onTwenty: edition === '5.1' ? { lops: true } : { wearies: true },
    }),
    also: (creature, _, id, edition) => (edition === '5.1' ? litBy(creature, id) : creature),
  }),
  weapon('sword-of-wounding', {
    name: 'Sword of Wounding',
    rarity: ['rare'],
    attuned: true,
    blow: BLADES,
    olderBlow: ANY_SWORD,
    change: (blow, edition) =>
      edition === '5.1'
        ? { ...asking(blow, OPEN_WOUND), seals: true }
        : asking(withMore(blow, { dice: '2d6', type: 'necrotic' }), {
            save: 'con',
            dc: 15,
            fail: { gives: { unhealed: true, until: 'hour', saveEnds: true } },
          }),
  }),
  weapon('vorpal-sword', {
    name: 'Vorpal Sword',
    rarity: ['legendary'],
    attuned: true,
    blow: CUTTING,
    olderBlow: /greatsword|longsword|scimitar/i,
    change: (blow, edition) => ({
      ...sharpened(blow, 3),
      through: 'slashing',
      onTwenty: { beheads: { dice: edition === '5.1' ? '6d8' : '30', type: 'slashing' } },
    }),
  }),
  weapon('vicious-weapon', {
    name: 'Vicious Weapon',
    rarity: ['rare'],
    change: (blow, edition) =>
      withMore(blow, { dice: '2d6', type: 'same', ...(edition === '5.1' ? { when: 'twenty' } : {}) }),
  }),
  weapon('weapon-of-warning', {
    name: 'Weapon of Warning',
    rarity: ['uncommon'],
    older: [],
    attuned: true,
    change: (blow) => ({ ...blow, magical: true }),
    also: (creature, _, id) => ({
      ...creature,
      traits: [
        ...(creature.traits ?? []),
        { name: id, text: '', boon: { readier: true, roused: true }, lends: { feet: 30 } },
      ],
    }),
  }),
  weapon('javelin-of-lightning', {
    name: 'Javelin of Lightning',
    rarity: ['uncommon'],
    holds: ONCE,
    blow: /^javelin$/i,
    change: (blow, edition) =>
      edition === '5.1' ? { ...blow, magical: true } : dealing(blow, ['piercing', 'lightning']),
    also: (creature, { name }, id, edition) =>
      struckAnew(creature, name, (thrown) => {
        const bolt: SaveAsked = { save: 'dex', dc: 13, half: true, fail: { damage: [LIGHTNING] } };
        const hurled: AttackAction = { ...thrown, to: 'ranged', range: [BOLT_FEET, BOLT_FEET], pool: id };
        return edition === '5.1'
          ? { ...withMore(hurled, LIGHTNING), bolts: { ...bolt, byMagic: true } }
          : { ...hurled, bolts: { ...bolt, byMagic: true, forgoes: true }, creaturesOnly: true, returns: true };
      }),
  }),
  weapon('dwarven-thrower', {
    name: 'Dwarven Thrower',
    rarity: ['veryRare'],
    attuned: true,
    blow: /^warhammer$/i,
    attunes: (creature, _, edition, attuned) =>
      isTagged(creature, 'dwarf') || (edition !== '5.1' && attuned.includes('belt-of-dwarvenkind')),
    change: (blow, edition) => {
      const type = edition === '5.1' ? 'same' : 'force';
      const flown = { to: 'either', range: blow.range ?? [20, 60], returns: true } as const;
      const thrown: AttackAction = { ...sharpened(blow, 3), ...flown };
      return withMore(
        thrown,
        { dice: '1d8', type, when: 'range' },
        { dice: '1d8', type, when: 'range', vs: ['giant'] }
      );
    },
  }),
  weapon('staff-of-striking', {
    name: 'Staff of Striking',
    rarity: ['veryRare'],
    holds: { most: 10, back: 'dawn', dice: '1d6+4', charges: true, last: { breaks: 'plain' } },
    attuned: true,
    blow: /^quarterstaff$/i,
    change: (blow) => sharpened(blow, 3),
    also: (creature, _, id) =>
      withAction(creature, { kind: 'spells', name: id, text: '', spells: [{ spell: STRIKING, upTo: 3 }] }),
  }),
  weapon('energy-bow', {
    name: 'Energy Bow',
    rarity: ['veryRare'],
    older: [],
    attuned: true,
    blow: /^(longbow|shortbow)$/i,
    change: (blow) => ({ ...dealing(sharpened(blow, 1), 'force'), makesShots: true }),
    also: (creature, { name }, id) => shootingEnergy(creature, name, id),
  }),
  weapon('thunderous-greatclub', {
    name: 'Thunderous Greatclub',
    rarity: ['veryRare'],
    holds: { [QUAKE]: ONCE },
    older: [],
    attuned: true,
    blow: /^greatclub$/i,
    change: (blow) =>
      withMore(blow, { dice: '1d8', type: 'thunder', creature: true }, { dice: '3d8', type: 'thunder', thing: true }),
    also: (creature, { name }, id) =>
      thundering(
        withScore(creature, 'str', () => 20),
        name,
        id
      ),
  }),
  weapon(ACROBATS_STAFF, {
    name: 'Quarterstaff of the Acrobat',
    rarity: ['veryRare'],
    holds: { [DEFLECTION]: { most: 1, back: 'shortRest' } },
    older: [],
    attuned: true,
    blow: /^quarterstaff$/i,
    change: (blow) => asAcrobats(sharpened(blow, 2)),
    also: (creature, { name }, id) => acrobatic(litBy(creature, id, 'asked'), name, id),
  }),
]);

/** The bows an archer's bracers are made for, and their wearer is trained with. */
const BOWS: readonly WeaponId[] = ['longbow', 'shortbow'];

/** Whether a blow is one with a bow an archer's bracers are made for, whatever is magic about it. */
export function isWithBow({ name }: Pick<AttackAction, 'name'>): boolean {
  const id = weaponNamed('5.2.1', name)?.id;
  return id !== undefined && BOWS.includes(id);
}

/** One with bracers made for archers on: its blows with a bow deal more, and are struck as by one trained with those. */
export function bowsHarder(creature: Creature): Creature {
  const { arms } = creature;
  const trained = arms?.trained ?? 'all';
  const fresh = trained === 'all' ? [] : BOWS.filter((one) => !trained.includes(one));
  const drawn = withBlows(creature, (blow) => {
    if (!isWithBow(blow)) return blow;
    const isFresh = blow.arm !== undefined && fresh.includes(blow.arm);
    return { ...harder(blow, 2), bonus: blow.bonus + (isFresh ? (arms?.skill ?? 0) : 0) };
  });
  if (!arms || trained === 'all' || fresh.length < 1) return drawn;
  return { ...drawn, arms: { ...arms, trained: [...trained, ...fresh] } };
}
