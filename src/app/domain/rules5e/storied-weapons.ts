import { type GearBook, sharpened, withAction, withBoon, withScore } from '@axe/domain/rules5e/gear-kit';
import { type ItemStore, partOf } from '@axe/domain/rules5e/item-stores';
import { struckAnew } from '@axe/domain/rules5e/magic-arms';
import type { AttackAction, Creature, CreatureTrait, SaveAsked } from '@axe/domain/rules5e/rules-data';
import { danceNamed } from '@axe/domain/rules5e/sword-dance';
import { ANY_SWORD, ONCE, weapon, whileHeld } from '@axe/domain/rules5e/weapon-kit';
import { blowOfItem } from '@axe/domain/rules5e/weapons';

/** What a hammer of thunderbolts asks of the giants it is made to slay, and of all about whom it hits as it is hurled. */
const SLAIN: SaveAsked = { save: 'con', dc: 17, only: ['giant'], byMagic: true, fail: { dies: true } };
const THUNDERCLAP: SaveAsked = {
  save: 'con',
  dc: 17,
  around: 30,
  byMagic: true,
  fail: { conditions: [{ is: 'stunned', until: 'sourceEnd' }] },
};

/** How high the magic of a hammer of thunderbolts takes the strength of whoever has it, and by how much. */
const MIGHT = { most: 30, more: 4 } as const;

const FIVE: ItemStore = { most: 5, back: 'dawn', dice: '1d4+1', charges: true };
const THREE: ItemStore = { most: 3, back: 'dawn', dice: '1d3', charges: true };

const GAUNTLETS = 'gauntlets-of-ogre-power';
const isGiantBelt = (id: string): boolean => /^belt-of-[a-z]+-giant-strength$/.test(id);
/** Whether something is what makes one as strong as a giant or an ogre. */
const isOfMight = (id: string): boolean => id === GAUNTLETS || isGiantBelt(id);

function withTraits(creature: Creature, ...more: readonly CreatureTrait[]): Creature {
  return { ...creature, traits: [...(creature.traits ?? []), ...more] };
}

/** The hammer as it is hurled: at whatever distance a thrown one goes, with a clap of thunder where it hits. */
function hurling(blow: AttackAction, id: string, isOlder: boolean): AttackAction {
  return {
    ...blow,
    to: 'ranged',
    range: [20, 60],
    pool: id,
    ...(isOlder ? { hurled: true } : { hurled: true, returns: true }),
    asks: [...(blow.asks ?? []), isOlder ? THUNDERCLAP : { ...THUNDERCLAP, sparesSelf: true }],
  };
}

/** The curse of an axe that has whoever is attuned to it cling to it, and go for whoever is nearest once they are hurt. */
const FRENZY: GearBook['curse'] = {
  clings: true,
  does: (creature, _, of, edition) => {
    const id = `berserker-axe/${of}`;
    const isOlder = edition === '5.1';
    const blow = blowOfItem(id);
    return withTraits(creature, {
      name: partOf(id, 'curse'),
      text: '',
      boon: { clingsTo: { blow, ...(isOlder ? { within: 60 } : {}) } },
      crazes: { dc: 15, blow, by: isOlder ? 'foes' : 'any' },
    });
  },
};

/** The weapons the books have that do something of their own as they are struck with, let go of or sworn on. */
export const STORIED_WEAPONS: Readonly<Record<string, GearBook>> = Object.fromEntries([
  weapon('berserker-axe', {
    name: 'Berserker Axe',
    rarity: ['rare'],
    attuned: true,
    blow: /^(battleaxe|greataxe|halberd)$/i,
    olderBlow: /axe$/i,
    curse: FRENZY,
    change: (blow) => sharpened(blow, 1),
    also: (creature) => ({ ...creature, hp: creature.hp + Math.max(1, Math.floor(creature.cr)) }),
  }),
  weapon('dancing-sword', {
    name: 'Dancing Sword',
    rarity: ['veryRare'],
    attuned: true,
    blow: /^(greatsword|longsword|rapier|scimitar|shortsword)$/i,
    olderBlow: ANY_SWORD,
    change: (blow) => ({ ...blow, magical: true }),
    also: (creature, { name: holding, bonus }, id) => {
      const dance = danceNamed(id);
      const tosses = { kind: 'spells', name: dance, text: '', bonus, holding, spells: [{ spell: dance }] } as const;
      return withAction(creature, { ...tosses, spells: [...tosses.spells] }, 'bonus');
    },
  }),
  weapon('oathbow', {
    name: 'Oathbow',
    rarity: ['veryRare'],
    attuned: true,
    blow: /^(longbow|shortbow)$/i,
    olderBlow: /^longbow$/i,
    holds: { oath: ONCE },
    change: (blow, _, id) => ({ ...blow, magical: true, swears: partOf(id, 'oath') }),
    also: (creature, _, id) => withTraits(creature, { name: partOf(id, 'oath'), text: '' }),
  }),
  weapon('hammer-of-thunderbolts', {
    name: 'Hammer of Thunderbolts',
    rarity: ['legendary'],
    attuned: true,
    blow: /^(maul|warhammer)$/i,
    olderBlow: /^maul$/i,
    holds: FIVE,
    puts: 'last',
    attunes: (_, __, edition, attuned) =>
      edition !== '5.1' || (attuned.includes(GAUNTLETS) && attuned.some(isGiantBelt)),
    loosely: (blow, edition) => (edition === '5.1' ? sharpened(blow, 1) : blow),
    change: (blow, edition, _, worn) => {
      const isBane = edition === '5.1' || worn.some(isOfMight);
      return { ...sharpened(blow, 1), ...(isBane ? { onTwenty: { then: SLAIN } } : {}) };
    },
    also: (creature, blow, id, edition, worn) => {
      const isOlder = edition === '5.1';
      const hurled = struckAnew(creature, blow.name, (one) => hurling(one, id, isOlder));
      const strength = Math.min(MIGHT.most, creature.scores[0] + MIGHT.more);
      if (isOlder) return whileHeld(hurled, blow, id, { scores: { str: strength } });
      return worn.some(isOfMight) ? withScore(hurled, 'str', () => strength) : hurled;
    },
  }),
  weapon('trident-of-fish-command', {
    name: 'Trident of Fish Command',
    rarity: ['uncommon'],
    attuned: true,
    blow: /^trident$/i,
    holds: THREE,
    change: (blow) => ({ ...blow, magical: true }),
    also: (creature, _, id) =>
      withAction(creature, {
        kind: 'spells',
        name: id,
        text: '',
        dc: 15,
        bonus: 7,
        spells: [{ spell: 'dominate-beast', as: { swimmers: true } }],
      }),
  }),
]);

/** What keeps the shots of others off whoever holds a shield of missile attraction, and what its curse draws onto them. */
export const MISSILE_ATTRACTION: GearBook = {
  name: 'Shield of Missile Attraction',
  rarity: ['rare'],
  where: 'shield',
  attuned: ['5.1', '5.2.1'],
  suits: () => true,
  curse: {
    does: (creature, _, __, edition) =>
      withTraits(creature, {
        name: partOf('shield-of-missile-attraction', 'curse'),
        text: '',
        catches: { feet: 10, forced: true, weapon: edition === '5.1' ? 'afar' : 'shot' },
      }),
  },
  does: (creature, _, __, edition, ___, id) =>
    withBoon(creature, id, { resistsShots: edition === '5.1' ? 'afar' : 'shot' }),
};
