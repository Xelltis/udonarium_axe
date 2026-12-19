import {
  blowNamed,
  type GearBook,
  harder,
  isKnownAs,
  isOwn,
  type Rarity,
  sharpened,
  withAction,
  withBlow,
  withMore,
  withResists,
  withScore,
  withTrait,
} from '@axe/domain/rules5e/gear-kit';
import {
  type AttackAction,
  type Creature,
  type DamageRoll,
  RULES_EDITIONS,
  type RulesEdition,
  type SaveAction,
  type SaveAsked,
} from '@axe/domain/rules5e/rules-data';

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
  /** Its blow, changed. */
  change: Change;
  /** What else it does for whoever holds it. */
  also?: (creature: Creature, blow: AttackAction, id: string, edition: RulesEdition) => Creature;
}

/** A weapon by what it does to the blow it is struck as, and to whoever holds it besides. */
function weapon(base: string, sheet: WeaponSheet): [string, GearBook] {
  const { name, rarity, older, attuned, blow, olderBlow, melee, suits, change, also } = sheet;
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
      suits: (creature, of) => {
        const struck = blowNamed(creature, of);
        return struck !== undefined && (!melee || struck.to !== 'ranged') && (suits?.(creature) ?? true);
      },
      does: (creature, _, of, edition) => {
        const id = `${base}/${of}`;
        const armed = withBlow(creature, of, (struck) => change(struck, edition, id));
        const struck = blowNamed(armed, of);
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

/** A blow that asks a save of whoever it hits, unless it asks one already. */
function asking(blow: AttackAction, then: SaveAsked): AttackAction {
  return blow.then ? blow : { ...blow, then };
}

/** One more way of striking a blow, called by the thing it is struck with, so many times a day. */
function oncePer(
  blow: AttackAction,
  id: string,
  perDay: number,
  change: (blow: AttackAction) => AttackAction
): AttackAction {
  return { ...change(blow), name: id, perDay };
}

const UNLIVING = ['construct', 'undead'] as const;

/** The weapons the books have that do more than strike better. */
export const MAGIC_WEAPONS: Readonly<Record<string, GearBook>> = Object.fromEntries([
  weapon('flame-tongue', {
    name: 'Flame Tongue',
    rarity: ['rare'],
    attuned: true,
    olderBlow: ANY_SWORD,
    melee: true,
    change: (blow) => withMore(blow, { dice: '2d6', type: 'fire' }),
  }),
  weapon('frost-brand', {
    name: 'Frost Brand',
    rarity: ['veryRare'],
    attuned: true,
    blow: BLADES,
    olderBlow: ANY_SWORD,
    change: (blow) => withMore(blow, { dice: '1d6', type: 'cold' }),
    also: (creature) => withResists(creature, 'fire'),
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
    suits: (creature) => isOwn(creature) || creature.id === 'paladin',
    change: (blow) => withMore(sharpened(blow, 3), { dice: '2d10', type: 'radiant', vs: ['fiend', 'undead'] }),
    also: (creature, _, id) =>
      creature.traits?.some(({ does }) => does === 'magicResistance')
        ? creature
        : withTrait(creature, id, 'magicResistance'),
  }),
  weapon('sun-blade', {
    name: 'Sun Blade',
    rarity: ['rare'],
    attuned: true,
    blow: /^longsword$/i,
    change: (blow) =>
      withMore(dealing(sharpened(blow, 2), 'radiant'), { dice: '1d8', type: 'radiant', vs: ['undead'] }),
  }),
  weapon('mace-of-disruption', {
    name: 'Mace of Disruption',
    rarity: ['rare'],
    attuned: true,
    blow: /^mace$/i,
    change: (blow) =>
      asking(withMore(blow, { dice: '2d6', type: 'radiant', vs: ['fiend', 'undead'] }), {
        save: 'wis',
        dc: 15,
        only: ['fiend', 'undead'],
        atMostHp: 25,
        fail: { killsOfChallenge: 99 },
      }),
  }),
  weapon('mace-of-smiting', {
    name: 'Mace of Smiting',
    rarity: ['rare'],
    blow: /^mace$/i,
    change: (blow) =>
      withMore(
        sharpened(blow, 1),
        { dice: '2', type: 'same', vs: ['construct'] },
        { dice: '7', type: 'same', when: 'twenty' },
        { dice: '7', type: 'same', when: 'twenty', vs: ['construct'] }
      ),
  }),
  weapon('mace-of-terror', {
    name: 'Mace of Terror',
    rarity: ['rare'],
    attuned: true,
    blow: /^mace$/i,
    change: (blow) => ({ ...blow, magical: true }),
    also: (creature, _, id) => {
      const wave: SaveAction = {
        kind: 'save',
        name: id,
        text: '',
        save: 'wis',
        dc: 15,
        area: { shape: 'emanation', size: 30 },
        choosy: true,
        fail: { conditions: [{ is: 'frightened', until: 'minute' }] },
        perDay: 3,
      };
      return withAction(creature, wave);
    },
  }),
  weapon('dagger-of-venom', {
    name: 'Dagger of Venom',
    rarity: ['rare'],
    blow: /^dagger$/i,
    change: (blow) => sharpened(blow, 1),
    also: (creature, blow, id) =>
      withAction(
        creature,
        oncePer(blow, id, 1, (coated) =>
          asking(coated, {
            save: 'con',
            dc: 15,
            fail: { damage: [{ dice: '2d10', type: 'poison' }], conditions: [{ is: 'poisoned', until: 'minute' }] },
          })
        )
      ),
  }),
  weapon('defender', {
    name: 'Defender',
    rarity: ['legendary'],
    attuned: true,
    olderBlow: ANY_SWORD,
    melee: true,
    change: (blow) => sharpened(blow, 3),
  }),
  weapon('luck-blade', {
    name: 'Luck Blade',
    rarity: ['legendary'],
    attuned: true,
    blow: /glaive|greatsword|longsword|rapier|scimitar|sickle|shortsword/i,
    olderBlow: ANY_SWORD,
    change: (blow) => sharpened(blow, 1),
    also: (creature, _, id) => {
      const lucky = { ...creature, saves: creature.saves.map((save) => save + 1) };
      return lucky.traits?.some(({ does }) => does === 'inspired') ? lucky : withTrait(lucky, id, 'inspired');
    },
  }),
  weapon('nine-lives-stealer', {
    name: 'Nine Lives Stealer',
    rarity: ['veryRare'],
    attuned: true,
    olderBlow: ANY_SWORD,
    change: (blow) => ({
      ...sharpened(blow, 2),
      onTwenty: {
        then: { save: 'con', dc: 15, spares: [...UNLIVING], atMostHp: 99, fail: { killsOfChallenge: 99 } },
      },
    }),
  }),
  weapon('scimitar-of-speed', {
    name: 'Scimitar of Speed',
    rarity: ['veryRare'],
    attuned: true,
    blow: /^scimitar$/i,
    change: (blow) => sharpened(blow, 2),
    also: (creature, blow, id) => withAction(creature, { ...blow, name: id }, 'bonus'),
  }),
  weapon('sword-of-life-stealing', {
    name: 'Sword of Life Stealing',
    rarity: ['rare'],
    attuned: true,
    blow: BLADES,
    olderBlow: ANY_SWORD,
    change: (blow, edition) => {
      const drawn = edition === '5.1' ? 10 : 15;
      return {
        ...withMore(blow, { dice: `${drawn}`, type: 'necrotic', when: 'twenty', not: [...UNLIVING] }),
        onTwenty: { feeds: { tempHp: drawn, not: [...UNLIVING] } },
      };
    },
  }),
  weapon('sword-of-sharpness', {
    name: 'Sword of Sharpness',
    rarity: ['veryRare'],
    attuned: true,
    blow: CUTTING,
    olderBlow: /greatsword|longsword|scimitar/i,
    change: (blow, edition) =>
      withMore(blow, { dice: edition === '5.1' ? '4d6' : '14', type: 'slashing', when: 'twenty' }),
  }),
  weapon('sword-of-wounding', {
    name: 'Sword of Wounding',
    rarity: ['rare'],
    older: [],
    attuned: true,
    blow: BLADES,
    change: (blow) => withMore(blow, { dice: '2d6', type: 'necrotic' }),
  }),
  weapon('vorpal-sword', {
    name: 'Vorpal Sword',
    rarity: ['legendary'],
    attuned: true,
    blow: CUTTING,
    olderBlow: /greatsword|longsword|scimitar/i,
    change: (blow, edition) => ({
      ...sharpened(blow, 3),
      onTwenty: { beheads: { dice: edition === '5.1' ? '6d8' : '30', type: 'slashing' } },
    }),
  }),
  weapon('vicious-weapon', {
    name: 'Vicious Weapon',
    rarity: ['rare'],
    change: (blow, edition) =>
      withMore(blow, edition === '5.1' ? { dice: '7', type: 'same', when: 'twenty' } : { dice: '2d6', type: 'same' }),
  }),
  weapon('weapon-of-warning', {
    name: 'Weapon of Warning',
    rarity: ['uncommon'],
    attuned: true,
    suits: (creature) => !creature.traits?.some(({ does }) => does === 'quickToAct'),
    change: (blow) => ({ ...blow, magical: true }),
    also: (creature, _, id) => withTrait(creature, id, 'quickToAct'),
  }),
  weapon('javelin-of-lightning', {
    name: 'Javelin of Lightning',
    rarity: ['uncommon'],
    blow: /^javelin$/i,
    change: (blow, edition) =>
      edition === '5.1' ? { ...blow, magical: true } : dealing(blow, ['piercing', 'lightning']),
    also: (creature, _, id) => {
      const bolt: SaveAction = {
        kind: 'save',
        name: id,
        text: '',
        save: 'dex',
        dc: 13,
        area: { shape: 'line', size: 120, width: 5 },
        fail: { damage: [{ dice: '4d6', type: 'lightning' }] },
        half: true,
        perDay: 1,
      };
      return withAction(creature, bolt);
    },
  }),
  weapon('dwarven-thrower', {
    name: 'Dwarven Thrower',
    rarity: ['veryRare'],
    attuned: true,
    blow: /^warhammer$/i,
    suits: (creature) => isKnownAs(creature, 'dwarf'),
    change: (blow, edition) => {
      const type = edition === '5.1' ? 'same' : 'force';
      const thrown: AttackAction = { ...sharpened(blow, 3), to: 'either', range: blow.range ?? [20, 60] };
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
    attuned: true,
    blow: /^quarterstaff$/i,
    change: (blow) => sharpened(blow, 3),
    also: (creature, blow, id) =>
      withAction(
        creature,
        oncePer(blow, id, 3, (charged) => withMore(charged, { dice: '3d6', type: 'force' }))
      ),
  }),
  weapon('energy-bow', {
    name: 'Energy Bow',
    rarity: ['veryRare'],
    older: [],
    attuned: true,
    blow: /^(longbow|shortbow)$/i,
    change: (blow) => dealing(sharpened(blow, 1), 'force'),
  }),
  weapon('thunderous-greatclub', {
    name: 'Thunderous Greatclub',
    rarity: ['veryRare'],
    older: [],
    attuned: true,
    blow: /^greatclub$/i,
    change: (blow) => withMore(blow, { dice: '1d8', type: 'thunder' }),
    also: (creature, _, id) => {
      const clap: SaveAction = {
        kind: 'save',
        name: id,
        text: '',
        save: 'str',
        dc: 15,
        area: { shape: 'cone', size: 30 },
        fail: { conditions: [{ is: 'prone' }] },
      };
      return withAction(
        withScore(creature, 'str', () => 20),
        clap
      );
    },
  }),
  weapon('quarterstaff-of-the-acrobat', {
    name: 'Quarterstaff of the Acrobat',
    rarity: ['veryRare'],
    older: [],
    attuned: true,
    blow: /^quarterstaff$/i,
    change: (blow) => ({ ...sharpened(blow, 2), to: 'either', range: blow.range ?? [30, 120] }),
    also: (creature, _, id) => ({
      ...creature,
      reactions: [
        ...(creature.reactions ?? []),
        { kind: 'parry', name: id, text: '', ac: 5, range: 120, perDay: 1, shortRest: 'all' },
      ],
    }),
  }),
]);

/** What bracers made for archers add to the blows of a bow. */
export function bowsHarder(creature: Creature): Creature {
  return ['Longbow', 'Shortbow'].reduce((armed, bow) => withBlow(armed, bow, (blow) => harder(blow, 2)), creature);
}
