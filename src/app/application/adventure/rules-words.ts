import { ledWords, risingWords } from '@axe/application/adventure/calling-words';
import { chargeWords, freezingWords, handlingWords, skyWords } from '@axe/application/adventure/charge-words';
import { creatureTypeKey } from '@axe/application/adventure/creature-types.service';
import {
  animalWords,
  countedWords,
  deviceWords,
  gearDeedWords,
  goodDoesWords,
  goodWords,
  materialWords,
  priceWords,
  weaponWords,
} from '@axe/application/adventure/gear-words';
import { storeLine } from '@axe/application/adventure/item-words';
import {
  eyeWords,
  findsWords,
  learntWords,
  type OutsideNames,
  raisingWords,
  tellingWords,
  workingWords,
  wroughtWords,
} from '@axe/application/adventure/outside-words';
import { linkWords, type PlaceNames, placeWords, wayOfThing } from '@axe/application/adventure/place-spell-words';
import { outOfThingWords, type ShapeNames, shapeWords } from '@axe/application/adventure/shape-words';
import { letOutOfFlask, WONDER, WONDERS_TOLD } from '@axe/application/adventure/wonder-words';
import { encodeI18nList, encodeI18nMessage, isI18nMessage } from '@axe/application/i18n/i18n-message';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { ammoOf, MAGIC_AMMO } from '@axe/domain/rules5e/ammo';
import type { AskOption } from '@axe/domain/rules5e/asking';
import type { School } from '@axe/domain/rules5e/auras';
import { READING_HELPS } from '@axe/domain/rules5e/bared-thoughts';
import type { Corrodible, SpellKept, SpellStored } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { armsOnly, giftAt, mostAlong, type SpellCast, type SpellScaled } from '@axe/domain/rules5e/blows';
import { isHelper } from '@axe/domain/rules5e/conjured-helpers';
import { CREATURE_TYPES, type CreatureType } from '@axe/domain/rules5e/creature-types';
import { quarryOfWay } from '@axe/domain/rules5e/finding';
import { burstOfWay } from '@axe/domain/rules5e/fixtures';
import { type Quarry, SOUGHT_THINGS } from '@axe/domain/rules5e/floor-facts';
import { goodOf } from '@axe/domain/rules5e/gear-goods';
import { DRAGON_SCALES, type DragonKind } from '@axe/domain/rules5e/gear-kit';
import { DEVICE, gearBehind } from '@axe/domain/rules5e/gear-names';
import { THIEVES_TOOLS } from '@axe/domain/rules5e/helping';
import { type HouseName, isHouseName } from '@axe/domain/rules5e/house-names';
import { itemOfWay } from '@axe/domain/rules5e/identifying';
import { sharperAt } from '@axe/domain/rules5e/imbued';
import { isUnknown, trueName } from '@axe/domain/rules5e/item-names';
import { type ItemStore, partOf, wholeOfPart } from '@axe/domain/rules5e/item-stores';
import { SOUL_FEET } from '@axe/domain/rules5e/jar-bodies';
import type { LampDeed } from '@axe/domain/rules5e/lamp-deeds';
import { burnsOil, fullOf, isThrown, reachOf } from '@axe/domain/rules5e/lamps';
import { type MadnessId, madnessNameOf } from '@axe/domain/rules5e/madness-tables';
import {
  curseOn,
  HEALING_POTIONS,
  isAttuned,
  isCurse,
  isOfSeveral,
  itemBehind,
  type MagicItem,
  magicItemOf,
  placeOf,
  potionOf,
  storesOf,
} from '@axe/domain/rules5e/magic-items';
import { beadsIn } from '@axe/domain/rules5e/magic-wonders';
import type { Working, Wrought } from '@axe/domain/rules5e/outside-spells';
import { MADE_BY_PACT } from '@axe/domain/rules5e/pact-arms';
import { isTool } from '@axe/domain/rules5e/proficiencies';
import { ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import type {
  Ability,
  ActionStep,
  Ailing,
  AttackAction,
  BoonGiven,
  ConditionGiven,
  ConditionName,
  Corroding,
  Creature,
  CreatureAction,
  CreatureSize,
  Curable,
  DamageKind,
  DamageRoll,
  DoneQuickly,
  EffectArea,
  EffectEnd,
  Escapes,
  Festering,
  Fitting,
  Going,
  Haunting,
  HitEffect,
  LeapOnto,
  Lessening,
  Mending,
  MultiAction,
  Need,
  PlacesAsked,
  PooledHealing,
  Raging,
  Reacting,
  RulesEdition,
  RulesNames,
  SaveAction,
  SaveAsked,
  SaveHold,
  SaveTopic,
  Shed,
  SlainRise,
  SlotTrade,
  SmallAction,
  Spell,
  SpellKnown,
  SpellRay,
  SpellsAction,
  Splitting,
  StepsFollowed,
  StepSwap,
  SummonAsked,
  Swallowing,
  Tide,
  Under,
  WallAsked,
  Wasting,
  WayOut,
} from '@axe/domain/rules5e/rules-data';
import {
  ABILITIES,
  ALL_HIT_POINTS,
  DAMAGE_KINDS,
  DEFAULT_RULES_EDITION,
  isAbility,
  isConditionName,
  isDamageKind,
  modifierOf,
  spellInWay,
  waysCrossed,
  WHOEVER,
} from '@axe/domain/rules5e/rules-data';
import { moreDice } from '@axe/domain/rules5e/rules-dice';
import { isSent } from '@axe/domain/rules5e/sent-weapons';
import type { Sick } from '@axe/domain/rules5e/sick-with';
import { isSkill } from '@axe/domain/rules5e/skills';
import { SNARE_STOPS } from '@axe/domain/rules5e/snare-rules';
import { snareCalled, type SnareKind } from '@axe/domain/rules5e/snares';
import { isLooseStuff, materialBehind, type MaterialNeeded } from '@axe/domain/rules5e/spell-materials';
import { readKeptWay } from '@axe/domain/rules5e/spells-kept';
import type { Learnt, Question } from '@axe/domain/rules5e/telling';
import { QUESTIONS } from '@axe/domain/rules5e/telling';
import { LOCK_DC } from '@axe/domain/rules5e/thieving';
import { readTurnedThing } from '@axe/domain/rules5e/turned-things';
import type { VersedCheck } from '@axe/domain/rules5e/versed';
import { ammoBehind, animalBehind, animalSheetOf, magicBehind, weaponBehind } from '@axe/domain/rules5e/wares';
import { BY_POWER, itemOfBlow, OFF_HAND, UNARMED, weaponNameOf, weaponOf } from '@axe/domain/rules5e/weapons';
import type { CorrodedThing } from '@axe/domain/rules5e/wearing';

const GROUP = 'feature.dungeonRun.rules';
/** Where the ways of seeing to a trap are named. */
const SNARE_STOP = 'feature.dungeonRun.snare.stop';
const FIXTURE = 'feature.dungeonRun.tale.fixture';
/** What a deed that is the use of something by its name begins with (see `EndingDeed`). */
const USING = 'uses ';
/** The potions the books tell the look of, those of healing being all alike, and one of poison looking like them. */
const LOOKS = [
  'elixir-of-health',
  'oil-of-etherealness',
  'oil-of-slipperiness',
  'philter-of-love',
  'potion-of-animal-friendship',
  'potion-of-clairvoyance',
  'potion-of-diminution',
  'potion-of-gaseous-form',
  'potion-of-giant-strength',
  'potion-of-growth',
  'potion-of-healing',
  'potion-of-heroism',
  'potion-of-invisibility',
  'potion-of-invulnerability',
  'potion-of-climbing',
  'potion-of-flying',
  'potion-of-longevity',
  'potion-of-mind-reading',
  'potion-of-speed',
  'potion-of-vitality',
  'potion-of-water-breathing',
  'restorative-ointment',
] as const;

/** What potion one looks like, by what that goes by. */
function lookOf({ id, base }: MagicItem): string {
  const isLikeHealing = HEALING_POTIONS.includes(trueName(id)) || base === 'potion-of-poison';
  return isLikeHealing ? 'potion-of-healing' : base;
}

/** What a spell of the books goes by, by the name they print it under. */
function spellIdOf(name: string): string {
  return name
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, '-');
}

/** Whether a name is one of something magic, known or not. */
function isOfItem(name: string): boolean {
  return itemBehind(name) !== null;
}

/** What striking with a magic weapon by the power of it is called by, as a part of what that does. */
const POWER = 'power';

/** What something magic goes by that a name is of, or of the blows with it, or nothing where it is of none. */
function itemIn(name: string): string | undefined {
  if (isOfItem(name)) return name;
  if (name.startsWith(BY_POWER)) return partOf(itemOfBlow(name) ?? '', POWER);
  const id = name.startsWith(OFF_HAND) ? undefined : itemOfBlow(name);
  return id !== undefined && isOfItem(id) ? id : undefined;
}

/** The words for how often something may be done, by what a short rest brings back of it. */
const PER = { all: 'perRest', one: 'perRestOne', none: 'perDay' } as const;

/** The words each way of fleeing is told in, by what it is called. */
const FLIGHT_WORDS = {
  safe: 'flees',
  far: 'fleesFar',
  turned: 'turned',
  driven: 'drivenOff',
  off: 'fleesOff',
} as const;

/** How what scatters somebody's wits is told of, by how it does. */
const ADDLED: Readonly<Record<string, string>> = { true: 'addled', babble: 'babbled', insane: 'insane' };

/** How the saves rolled again as one is hurt are told of, by what the condition says of them. */
const HURT_SAVES = { true: 'savesOnHurt', eased: 'savesOnHurtEased', others: 'savesOnHurtByOthers' } as const;

/** How the saves rolled again far from the one who brought something are told of, by when they are. */
const FAR_SAVES = { atOnce: 'savesAfarAtOnce', dayLater: 'savesAfarDayLater', anywhere: 'savesDaily' } as const;

/** How the saves rolled again at the end of a turn are told of, by what the condition says of them. */
const SAVES_AGAIN: Readonly<Record<string, string>> = { next: 'savesNextEnd', worseSeen: 'savesWorseSeen' };

/** The ends of what an effect lays that are told with it: the rest are told by what brings them, or by the spell. */
const TOLD_ENDS: readonly EffectEnd[] = [
  'sourceStart',
  'sourceEnd',
  'targetStart',
  'targetEnd',
  'turnEnd',
  'minute',
  'hour',
  'cured',
];

/** What one may have to be for something to be done to it that no condition names, each with words of its own. */
const TOLD_NEEDS = ['held', 'unheld', 'bound', 'charmed', 'down', 'charged', 'flesh', 'staked', 'formed'] as const;

/** What a spell that calls up others is told as by who comes: a familiar, a copy, one that serves, or one that fights. */
function comesAs({ familiar, copies, tame, block }: Partial<SummonAsked> = {}): string {
  if (copies) return 'callsCopy';
  if (familiar) return 'callsFamiliar';
  return tame || isHelper(block ?? '') ? 'callsServing' : 'summons';
}

/** What goes before the name of a weapon that is in the other hand, plated with something or made of it, by its words. */
const WEAPONS_AS: Readonly<Record<string, string>> = {
  [OFF_HAND]: 'offHand',
  'Silvered ': 'silvered',
  'Adamantine ': 'adamantine',
  [MADE_BY_PACT]: 'byPact',
};

function isToldAsNeeded(need: Need): need is (typeof TOLD_NEEDS)[number] {
  return (TOLD_NEEDS as readonly Need[]).includes(need);
}

/** The alignments a creature may have that have words of their own, by those its book gives; any other is left open. */
const ALIGNMENTS: readonly string[] = [
  'lawfulGood',
  'neutralGood',
  'chaoticGood',
  'lawfulNeutral',
  'neutral',
  'chaoticNeutral',
  'lawfulEvil',
  'neutralEvil',
  'chaoticEvil',
  'unaligned',
];

/** Feet from which on something reaches whoever is there: what no book gives a number for. */
const FAR_OFF = 1000;

/** How what lets one regain hit points in but one way is told of (see `BoonGiven.unhealed`). */
const UNHEALED = { ashore: 'unhealedAshore', mundane: 'unhealedMundane' } as const;

/** How each thing that keeps one from breathing is told of (see `BoonGiven.airless`). */
const AIRLESS: Readonly<Record<string, string>> = { true: 'airless', water: 'airlessInWater', air: 'airlessInAir' };

/** The words of a boon that has blows at whom it is on struck with advantage: by whom, from when, or the next alone. */
function easyToHitKeyOf({ easyToHit, laterTurns, once, ownOnly }: BoonGiven): string {
  if (laterTurns) return 'easyToHitLater';
  if (ownOnly) return 'easyToHitOwn';
  if (once) return 'easyToHitOnce';
  return easyToHit === 'seen' ? 'easyToHitSeen' : 'easyToHit';
}

/** The words for a bane on blows: on the next one only, on those at whoever laid it, or on all of them. */
function attacksBadlyKeyOf({ once, attacksBadly }: BoonGiven): string {
  if (once) return 'attacksBadlyOnce';
  return attacksBadly === 'source' ? 'attacksBadlySource' : 'attacksBadly';
}

/** The words for each way a boon has whoever has it be of another size than it is (see `BoonGiven.grows`). */
const GROWN: Readonly<Record<`${NonNullable<BoonGiven['grows']>}`, string>> = {
  true: 'grows',
  cramped: 'grows',
  large: 'growsLarge',
  larger: 'growsLarger',
  smaller: 'growsSmaller',
};

/** The words for whose blows at one a boon makes the worse. */
const HARD_TO_HIT: Readonly<Record<string, string>> = {
  true: 'hardToHit',
  others: 'hardToHitOthers',
  seen: 'hardToHitSeen',
};

/**
 * The words for what a boon adds to blows: to the next one only, to those from near, to those at whoever is so near, to
 * those with a weapon grown as large as it is, to those with a weapon in hand, or to all with a weapon.
 */
function hitsKeyOf({ once, hitsBy, hitsWithin }: BoonGiven): string {
  if (hitsWithin !== undefined) return 'hitsWithin';
  if (once) return hitsBy ? 'hitsOnce' : 'hitsOnceAny';
  if (hitsBy === 'anyStrength') return 'hitsStrong';
  if (hitsBy === 'sized') return 'hitsSized';
  if (hitsBy === 'weapon') return 'hitsArmed';
  return hitsBy ? 'hitsNear' : 'hits';
}

/**
 * The words the rules of an adventure are told in: the names of the books in the language the screen is
 * in where there are any, in English where there are not, and short lines of what an action does.
 *
 * A name a book prints is never made up here. Where the names of a language lack one it stays as the
 * book has it, so a monster or a spell added to the data shows up with its own name.
 */
export class RulesWords {
  constructor(
    private readonly t: TranslateFn,
    private readonly names: RulesNames | null,
    private readonly spellNamed: (id: string) => Spell | undefined = () => undefined,
    private readonly edition: RulesEdition = DEFAULT_RULES_EDITION
  ) {}

  /** The names what a shape is told with goes by. */
  private get shapeNames(): ShapeNames {
    return { kinds: (kinds) => this.kindsNamed(kinds), size: (size) => this.size(size) };
  }

  /** The name of a monster, of one of the ready adventurers, or of a thing somebody has been turned into. */
  creature({ id, name }: Pick<Creature, 'id' | 'name'>): string {
    const thing = readTurnedThing(id);
    if (thing) {
      const { size, stuff } = thing;
      return this.t(`${GROUP}.turnedThing`, { size: this.size(size), stuff: this.t(`${GROUP}.stuff.${stuff}`) });
    }
    return this.names?.monsters[id] ?? name;
  }

  /** The name of a monster known by its id alone. */
  private creatureOf(id: string): string {
    return this.creature({ id, name: id.charAt(0).toUpperCase() + id.slice(1) });
  }

  /** The name of something a creature does, or of something magic it does it with. */
  action(name: string): string {
    if (isHouseName(name)) return this.house(name);
    const gear = gearBehind(name);
    if (gear) return gear.deed ? gearDeedWords(this.t, gear.deed, this.good(gear.id)) : this.good(gear.id);
    const thing = itemIn(name);
    if (thing) return this.item(thing);
    return this.names?.actions[name] ?? this.weaponIn(name) ?? name;
  }

  /** The name of something of the gear, by what it goes by. */
  good(id: string): string {
    return goodWords(this.t, id, (one) => this.creatureOf(one));
  }

  /** What a material with a price is called that a spell takes, with what it is worth. */
  material(needed: MaterialNeeded): string {
    return materialWords(this.t, needed);
  }

  /** The name of something a shop sells or takes, by what it goes by there (see `wares`). */
  ware(id: string): string {
    const weapon = weaponBehind(id);
    if (weapon) {
      const name = this.action(weaponNameOf(weapon.of));
      return weapon.isSilvered ? this.t(`${GROUP}.weapon.silvered`, { name }) : name;
    }
    const ammo = ammoBehind(id);
    if (ammo) return this.ammo(`${ammo.isSilvered ? 'silvered/' : ''}${ammo.kind}`);
    const animal = animalBehind(id);
    if (animal) return this.creatureOf(animal);
    const magic = magicBehind(id);
    return magic === undefined ? this.good(id) : this.item(magic);
  }

  /** So many pieces of something a shop sells or takes: what is counted by its worth by that, a kit whole. */
  wares(id: string, count: number): string {
    const material = materialBehind(id);
    if (material && isLooseStuff(material.stuff)) return this.material({ stuff: material.stuff, gp: count });
    const { uses = 1 } = goodOf(id, this.edition) ?? {};
    return countedWords(this.t, this.ware(id), Math.ceil(count / uses));
  }

  /** What something a shop sells or takes is for, in a line or two; blank for what its name says all of. */
  wareDoes(id: string): string {
    const { of } = weaponBehind(id) ?? {};
    const sheet = of && weaponOf(this.edition, of);
    if (sheet) {
      return weaponWords(this.t, sheet, { damage: (kind) => this.damage(kind), ammo: (kind) => this.ammo(kind) });
    }
    const animal = animalBehind(id);
    if (animal) return animalWords(this.t, animalSheetOf(animal, this.edition));
    const magic = magicBehind(id);
    if (magic !== undefined) return this.itemDoes(magic);
    return ammoBehind(id) || materialBehind(id) ? '' : this.goodDoes(id);
  }

  /** So much money, by the copper piece, in gold, silver and copper. */
  price(copper: number): string {
    return priceWords(this.t, copper);
  }

  /** What something of the gear is for by the book in use, in a line or two. */
  goodDoes(id: string): string {
    return goodDoesWords(this.t, id, this.edition, (one) => this.creatureOf(one));
  }

  /** The name of a weapon as it is struck with or made, in the other hand or silvered, out of that of the weapon itself. */
  private weaponIn(name: string): string | undefined {
    const [start, how] = Object.entries(WEAPONS_AS).find(([said]) => name.startsWith(said)) ?? [];
    if (start === undefined) return undefined;
    return this.t(`${GROUP}.weapon.${how}`, { name: this.action(name.slice(start.length)) });
  }

  /**
   * The name of something magic by what it goes by, with its bonus and with what tells it from others of
   * the name, as `Longsword +1`; of what nobody knows no more than what sort of thing it is, and of what passes for
   * something else the name of that.
   */
  item(id: string): string {
    if (isUnknown(id)) return this.unknownItem(id);
    const item = magicItemOf(id);
    if (!item) return id;
    if (item.takenFor && item.takenFor !== trueName(id)) return this.item(item.takenFor);
    const { part = '' } = item;
    if (part && !isCurse(id)) {
      const name = this.item(wholeOfPart(id).id);
      return this.t(`${GROUP}.item.part`, { name, part: this.t(`${GROUP}.itemPart.${item.base}.${part}`) });
    }
    const of = this.toldBy(id);
    const name = this.names?.items[item.base] ?? item.name;
    if (item.sort === 'scroll') return this.t(`${GROUP}.item.scroll`, { name, of });
    if (item.base === 'weapon' || item.base === MAGIC_AMMO) {
      return this.t(`${GROUP}.item.plus`, { name: of, plus: item.plus });
    }
    const suit = item.suit ? this.good(item.suit) : '';
    if (item.base === 'armour' && suit) return this.t(`${GROUP}.item.plus`, { name: suit, plus: item.plus });
    if (item.plus > 0) return this.t(`${GROUP}.item.plus`, { name, plus: item.plus });
    const told = [of, isOfSeveral(item, this.edition) ? suit : ''].filter((one) => one !== '');
    return told.length < 1 ? name : this.t(`${GROUP}.item.of`, { name, of: told.join(this.t(`${GROUP}.comma`)) });
  }

  /** What something magic is called that nobody knows what it is: the sort of thing it is, and a weapon of what kind. */
  private unknownItem(id: string): string {
    const item = itemBehind(id);
    if (!item) return id;
    if (item.arms === 'shot') return this.t(`${GROUP}.unknown.weapon`, { of: this.toldBy(trueName(id)) });
    const where = item.sort === 'gear' ? placeOf(item) : item.thrown ? 'bag' : item.sort;
    if (item.suit) return this.t(`${GROUP}.unknown.weapon`, { of: this.good(item.suit) });
    const key = where === 'weapon' && !item.of ? 'staff' : where;
    return this.t(`${GROUP}.unknown.${key}`, { of: this.names?.actions[item.of] ?? item.of });
  }

  /**
   * What something magic does, in a line, with how often it does it and whether it has to be attuned to; and of what
   * nobody knows, what it looks like where the books tell, or how to learn what it is.
   */
  itemDoes(id: string): string {
    if (isUnknown(id)) return this.unknownDoes(id);
    const item = magicItemOf(id);
    if (!item) return '';
    if (item.takenFor && item.takenFor !== trueName(id)) return this.itemDoes(item.takenFor);
    if (item.sort === 'potion' && !item.arms) {
      const drunk = potionOf(item);
      if (drunk.kind === 'heal') return this.line(drunk);
    }
    const isKnownCursed = !item.takenFor && curseOn(id) !== undefined;
    return this.joined([
      item.suit ? this.goodDoes(item.suit) : '',
      this.t(`${GROUP}.itemDoes.${item.base}`, { of: this.toldBy(id), plus: item.plus, kind: this.scalesProof(item) }),
      ...[...storesOf(id, this.edition)].map(([name, store]) => this.storeOf(name, store)),
      isAttuned(id, this.edition) ? this.t(`${GROUP}.itemNeeds`) : '',
      isKnownCursed ? this.t(`${GROUP}.itemCurse`) : '',
    ]);
  }

  /** What a boon does for the checks its bearer makes to climb or to swim. */
  private checksTo({ checksTo }: BoonGiven): string[] {
    if (!checksTo) return [];
    const { to, plus, better } = checksTo;
    const what = to.map((one) => this.t(`${GROUP}.boon.checksTo.${one}`)).join(this.t(`${GROUP}.comma`));
    const said = (how: 'plus' | 'better'): string =>
      this.t(`${GROUP}.boon.checksTo.${how}`, { what, by: signed(plus ?? 0) });
    return [...(plus ? [said('plus')] : []), ...(better ? [said('better')] : [])];
  }

  /** What the scales of the dragon something is told by are proof against, or nothing. */
  private scalesProof({ toldBy, of }: MagicItem): string {
    return toldBy === 'dragon' ? this.damage(DRAGON_SCALES[of as DragonKind]) : '';
  }

  /** How often one part of something magic does what it does, by the name of the part where it has several. */
  private storeOf(name: string, store: ItemStore): string {
    const line = storeLine(this.t, store, (id) => this.item(id));
    const { part } = wholeOfPart(name);
    if (!part) return line;
    const base = magicItemOf(name)?.base ?? '';
    return this.t(`${GROUP}.item.part`, { name: this.t(`${GROUP}.itemPart.${base}.${part}`), part: line });
  }

  /** What is told of something nobody knows what it is. */
  private unknownDoes(id: string): string {
    const item = itemBehind(id);
    if (!item) return '';
    if (item.sort !== 'potion') return this.t(`${GROUP}.unknownDoes.${item.sort}`);
    if (item.thrown || item.arms === 'shot') return this.t(`${GROUP}.unknownDoes.gear`);
    const look = LOOKS.find((base) => base === lookOf(item));
    return this.joined([look ? this.t(`${GROUP}.look.${look}`) : '', this.t(`${GROUP}.unknownDoes.potion`)]);
  }

  /** What tells something magic from others of the name: a kind of harm, a blow, a spell, or what is shot and at whom. */
  private toldBy(id: string): string {
    const { of = '', toldBy } = magicItemOf(id) ?? {};
    if (toldBy === 'ammo') {
      const what = ammoOf(id);
      const name = what ? this.t(`${GROUP}.ammo.${what.kind}`) : of;
      return what?.slays ? this.joined([this.creatureType(what.slays), name]) : name;
    }
    if (toldBy === 'harm') return this.damage(of as DamageKind);
    if (toldBy === 'beads') {
      return beadsIn(of)
        .map((bead) => this.t(`${GROUP}.bead.${bead}`))
        .join(this.t(`${GROUP}.comma`));
    }
    if (toldBy === 'dragon') return this.t(`${GROUP}.dragon.${of}`);
    if (toldBy === 'spell') return this.spell(of);
    if (toldBy === 'ability') return this.ability(of as Ability);
    return toldBy === 'blow' ? (this.names?.actions[of] ?? of) : '';
  }

  /** What the die thrown for what something does brings: a line of its own, a creature, or a spell by its name. */
  wonder(came: string): string {
    if (this.names?.monsters[came] && !WONDERS_TOLD.has(came)) return this.creature({ id: came, name: came });
    return WONDERS_TOLD.has(came) ? this.t(`${GROUP}.wonder.came.${came}`) : this.spell(came);
  }

  /** The name of what a creature always has about it. */
  trait(name: string): string {
    return this.names?.traits[name] ?? (isOfItem(name) ? this.item(name) : name);
  }

  /** What is told of one of the ready adventurers, or of something it has or does, by the English of it. */
  told(text: string): string {
    return this.names?.told?.[text] ?? text;
  }

  /**
   * The name of a spell by its id. One only a thing casts goes by the name of the thing, and one only a
   * calling casts by the name of what the calling does.
   */
  spell(id: string): string {
    const known = this.names?.spells[id];
    if (known) return known;
    if (isOfItem(id)) return this.item(id);
    if (id.startsWith(WONDER)) return this.t(`${GROUP}.wonder.deed.${id.slice(WONDER.length)}`);
    const freed = letOutOfFlask(id);
    if (freed !== undefined)
      return this.t(`${GROUP}.freedFromFlask`, { who: this.creature({ id: freed, name: freed }) });
    const gear = gearBehind(id);
    if (gear) return this.good(gear.id);
    const called = this.names?.items[id];
    if (called) return called;
    const name = this.spellNamed(id)?.name;
    return name ? (this.names?.actions[name] ?? name) : id;
  }

  /**
   * The name of whatever a fight tells something came of: something magic by what it goes by, an action or a trait by
   * its English name, a spell by either.
   */
  doing(name: string): string {
    const gear = gearBehind(name);
    if (gear) return this.good(gear.id);
    if (this.spellNamed(name)) return this.spell(name);
    const thing = itemIn(name);
    if (thing) return this.item(thing);
    const snare = snareCalled(name);
    if (snare) return this.snare(snare);
    if (isHouseName(name)) return this.house(name);
    const known = this.names?.actions[name] ?? this.names?.traits[name];
    const spell = known ? '' : spellIdOf(name);
    return known ?? (this.spellNamed(spell) ? this.spell(spell) : this.trait(name));
  }

  /** The name of what no book has one for. */
  private house(name: HouseName): string {
    return this.t(`${GROUP}.house.${name}`);
  }

  /** What a deed done with a light that burns with a flame does: how far one shines, and for how long, as it is lit. */
  private ofLamp({ does, id }: LampDeed): string {
    if (does !== 'lights') return this.t(`${GROUP}.small.lamp.${does}`);
    const { bright, dim } = reachOf({ id, left: 0 });
    const said = { bright, dim, hours: fullOf(id) / ROUNDS_AN_HOUR };
    const how = isThrown(id) ? 'thrown' : burnsOil(id) ? 'oil' : 'plain';
    return this.t(`${GROUP}.small.lamp.lights.${how}`, said);
  }

  /** What a madness is called and what it does to whoever has it. */
  madness(of: MadnessId): { readonly name: string; readonly does: string } {
    return { name: this.house(madnessNameOf(of)), does: this.t(`${GROUP}.madness.${of}`) };
  }

  /** What a sickness does to whoever has it, by the book it goes by. */
  sickness({ id, newer }: Sick): string {
    return this.t(`${GROUP}.sickness.${id}.${newer ? 'newer' : 'earlier'}`);
  }

  /** What a demon that is in somebody does to it. */
  haunted(): string {
    return this.t(`${GROUP}.possession`);
  }

  /** What the pull of a face of stone does to whoever is in it. */
  lured(): string {
    return this.t(`${GROUP}.lured`);
  }

  /** The name of a kind of trap. */
  snare(kind: SnareKind): string {
    return this.t(`${GROUP}.snare.${kind}`);
  }

  /**
   * The same words for a line said to the room: the names as this screen has them, and the rest packed,
   * for each reader to have it in their own language.
   */
  said(): RulesWords {
    return new RulesWords(encodeI18nMessage, this.names, this.spellNamed, this.edition);
  }

  ability(ability: Ability): string {
    return this.t(`${GROUP}.ability.${ability}`);
  }

  /** The name of a skill, or of a tool one is as proficient with. */
  skill(skill: string): string {
    return this.t(`${GROUP}.${isTool(skill) ? 'tool' : 'skill'}.${skill}`);
  }

  /** The name of one of the ways something is done: an ability, a condition, a skill or a kind of damage by its own. */
  way(way: string): string {
    const crossed = waysCrossed(way);
    if (crossed.length > 1) return crossed.map((one) => this.way(one)).join(this.t(`${GROUP}.comma`));
    if (isAbility(way)) return this.ability(way);
    if (isConditionName(way)) return this.condition(way);
    if (isSkill(way) || way === THIEVES_TOOLS) return this.skill(way);
    if (SNARE_STOPS.some((stop) => stop === way)) return this.t(`${SNARE_STOP}.${way}`);
    const burst = burstOfWay(way);
    if (burst) return this.t(`${FIXTURE}.${burst}`);
    const kind = CREATURE_TYPES.find((one) => one === way);
    if (kind) return this.t(creatureTypeKey(kind));
    const thing = wayOfThing(this.t, way, { ...this.placeNames, good: (of) => this.good(of) });
    if (thing !== null) return thing;
    const moved = /^(push|pull)-(\d+)$/.exec(way);
    if (moved) return this.t(`feature.dungeonRun.hand.way.${moved[1]}Feet`, { feet: Number(moved[2]) });
    const chains = /^chains-(\d)$/.exec(way);
    if (chains) return this.t('feature.dungeonRun.hand.way.chains', { count: Number(chains[1]) });
    const kept = readKeptWay(way);
    if (kept) return [this.spell(kept.spell), ...(kept.way ? [this.way(kept.way)] : [])].join(this.t(`${GROUP}.comma`));
    const quarry = quarryOfWay(way);
    if (quarry) return this.sought(quarry);
    if (way.startsWith(DEVICE)) return deviceWords(this.t, way);
    const touched = itemOfWay(way);
    if (touched !== undefined) return this.action(touched);
    return isDamageKind(way) ? this.damage(way) : this.t(`feature.dungeonRun.hand.way.${way}`);
  }

  /** The name of a check on what somebody is versed in, with what it is about. */
  versedCheck({ about, ability, skill }: Pick<VersedCheck, 'about' | 'ability' | 'skill'>): string {
    return this.t(`${GROUP}.versed.check`, {
      check: skill ? this.skill(skill) : this.ability(ability),
      about: this.t(`${GROUP}.versed.${about}`),
    });
  }

  /** What an alignment a book gives is called, one it leaves open told as that. */
  alignment(alignment: string): string {
    const [order, side = ''] = alignment.split(' ');
    const key = `${order}${side.charAt(0).toUpperCase()}${side.slice(1)}`;
    return this.t(`${GROUP}.alignment.${ALIGNMENTS.includes(key) ? key : 'any'}`);
  }

  damage(kind: DamageKind): string {
    return this.t(`${GROUP}.damage.${kind}`);
  }

  /** What a calling somebody follows is called. */
  role(id: string): string {
    return this.t(`feature.dungeonRun.role.${id}`);
  }

  creatureType(type: CreatureType): string {
    return this.t(creatureTypeKey(type));
  }

  /**
   * The name of what a spell is asked after (see `Quarry`): a thing, a kind of creature, or a weapon, that of `whom`
   * where it is known whose.
   */
  sought(sought: Quarry, whom?: string): string {
    if (typeof sought === 'object') {
      if ('kind' in sought) return this.creatureOf(sought.kind);
      if ('dragon' in sought) return this.t(`${GROUP}.dragon.${sought.dragon}`);
      if (!('arm' in sought)) return this.t(`${GROUP}.sought.one`);
      const name = weaponNameOf(sought.arm);
      const what = this.names?.actions[name] ?? name;
      return whom === undefined ? what : this.t(`${GROUP}.sought.armOf`, { who: whom, what });
    }
    const isThing = (SOUGHT_THINGS as readonly string[]).includes(sought);
    return isThing ? this.t(`${GROUP}.sought.${sought}`) : this.creatureType(sought as CreatureType);
  }

  /** What a spell may be asked by its caster, as a hand lays it out. */
  question(question: Question | Quarry): string {
    const isQuestion = (QUESTIONS as readonly (typeof question)[]).includes(question);
    return isQuestion ? this.t(`${GROUP}.question.${question as Question}`) : this.sought(question as Quarry);
  }

  /** The name of a school of magic. */
  school(school: School): string {
    return this.t(`${GROUP}.school.${school}`);
  }

  /** Several names in a row. */
  listed(names: readonly string[]): string {
    return names.join(this.t(`${GROUP}.comma`));
  }

  /** What a spell has told somebody, told with who cast it and what; the others about by the names given. */
  learnt(
    learnt: Learnt,
    said: { readonly who: string; readonly what: string },
    { fighter, list }: Pick<OutsideNames, 'fighter' | 'list'>
  ): string {
    const names: OutsideNames = {
      sought: (one) => this.sought(one),
      question: (one) => this.question(one),
      kind: (id) => this.creatureOf(id),
      snare: (one) => this.snare(one),
      spell: (one) => this.spell(one),
      creatureType: (one) => this.creatureType(one),
      damage: (one) => this.damage(one),
      item: (id) => this.item(id),
      itemDoes: (id) => this.itemDoes(id),
      school: (one) => this.school(one),
      fighter,
      list,
    };
    return learntWords(this.t, names, learnt, said);
  }

  /** What a spell has done to a door or a wall, or where it has taken its caster, told with who cast it and what. */
  wrought(wrought: Wrought, said: { readonly who: string; readonly what: string }): string {
    return wroughtWords(this.t, wrought, said, {
      spell: (one) => this.spell(one),
      question: (one) => this.question(one),
      thing: (one) => (magicItemOf(one) ? this.item(one) : this.good(one)),
    });
  }

  condition(name: ConditionName): string {
    return this.t(`${GROUP}.condition.${name}`);
  }

  /** What a save may be against, by its name (see `SaveTopic`). */
  private topic(name: SaveTopic): string {
    switch (name) {
      case 'poison':
      case 'spell':
      case 'aimedSpell':
      case 'magic':
      case 'turning':
      case 'plants':
      case 'vapours':
        return this.t(`${GROUP}.topic.${name}`);
      default:
        return this.condition(name);
    }
  }

  /** What a store of healing may end, by its name. */
  curable(name: Curable): string {
    return name === 'disease' ? this.t(`${GROUP}.ailing.disease`) : this.condition(name);
  }

  /** The badge of one that is out of the world, on another plane or in no place there is. */
  elsewhere(): string {
    return this.t(`${GROUP}.elsewhere`);
  }

  /** The badge of one that has burrowed into the ground. */
  inGround(): string {
    return this.t(`${GROUP}.inGround`);
  }

  /** The badge of one that gets away as mist with no hit points left. */
  asMist(): string {
    return this.t(`${GROUP}.asMist`);
  }

  /** The badge of a guardian that holds a spell for whoever wears its amulet. */
  stored({ known: { spell, level } }: SpellStored): string {
    return this.t(`${GROUP}.stored`, { what: this.spell(spell), level });
  }

  /** The badge of one with a spell on them that keeps another till something comes to pass. */
  keeping({ name, keeps }: { readonly name: string; readonly keeps: SpellKept }): string {
    const said = { name: this.spell(name), what: this.spell(keeps.known.spell) };
    return this.t(`${GROUP}.keeping`, { ...said, when: this.question(keeps.when ?? 'hurt') });
  }

  /** What the badge of one whose body another has the use of says of that. */
  possessed(): string {
    return this.t(`${GROUP}.possessed`);
  }

  /** The badge of one that is in the body of another. */
  inBody(): string {
    return this.t(`${GROUP}.inBody`);
  }

  /** The badge of one whose soul is in a container. */
  inJar(): string {
    return this.t(`${GROUP}.inJar`);
  }

  /** The badge of one on the ethereal plane. */
  onEthereal(): string {
    return this.t(`${GROUP}.ethereal`);
  }

  /** The badge of one who keeps a spell going by concentrating. */
  holding(spell: string): string {
    return this.t(`${GROUP}.holding`, { spell: this.doing(spell) });
  }

  /**
   * A thing somebody wears or holds: a weapon by its name, what it shoots by what that is counted by, and its armour or
   * its shield as that.
   */
  gear({
    what,
    item,
  }: Pick<Corrodible, 'item'> & {
    readonly what: Exclude<AskOption['thing'], 'good' | undefined>;
  }): string {
    if (item === undefined) return this.t(`${GROUP}.thing.${what}`);
    return what === 'ammo' ? this.ammo(item) : this.doing(item);
  }

  /** So many pieces of some ammunition in a line, by what each is counted by. */
  shots(found: Readonly<Record<string, number>>): string {
    return this.joined(
      Object.entries(found).map(([id, count]) => this.t(`${GROUP}.ammo.count`, { name: this.ammo(id), count }))
    );
  }

  /** The name of a piece of ammunition by what it is counted by: of its kind, silvered, coated, or magic. */
  ammo(id: string): string {
    const what = ammoOf(id);
    if (!what) return id;
    if (isOfItem(id)) return this.item(id);
    const plain = this.t(`${GROUP}.ammo.${what.kind}`);
    const name = what.silvered ? this.t(`${GROUP}.weapon.silvered`, { name: plain }) : plain;
    return what.coated ? this.t(`${GROUP}.weapon.coated`, { name }) : name;
  }

  /** The badge of one with things that have corroded: how much the worse each is, or that it is ruined. */
  corroded(things: readonly CorrodedThing[]): string {
    const said = things.map(({ less, ruined, ...one }) =>
      this.t(`${GROUP}.corroded.${ruined ? 'ruined' : 'one'}`, { what: this.gear(one), less })
    );
    return this.t(`${GROUP}.corroded.all`, { what: said.join(this.t(`${GROUP}.comma`)) });
  }

  /** The badge of one up off the ground, and how high: hung there where it would fall, aloft where it flies. */
  aloft(feet: number, isHung: boolean): string {
    return this.t(`${GROUP}.${isHung ? 'hung' : 'aloft'}`, { feet });
  }

  /** The badge of one who goes unseen, and what that came to. */
  hiding(total: number): { name: string; info: string } {
    return { name: this.t(`${GROUP}.hiding`), info: this.t(`${GROUP}.hidingAt`, { total }) };
  }

  /** What it does to foes to be struck first by a party they had not noticed, as an edition has it. */
  ambushed(edition: RulesEdition): string {
    return this.t(`${GROUP}.ambushed.${edition === '5.1' ? 'still' : 'slow'}`);
  }

  /** What a boon or a bane does, as short as a badge has room for, or nothing where its name says it all. */
  boon(boon: BoonGiven): string {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.boon.${key}`, params);
    const speed = (boon.speed ?? 0) - (boon.slows ?? 0);
    return this.joined([
      ...this.ailing(boon),
      boon.ac ? said('ac', { by: signed(boon.ac) }) : '',
      ...this.geared(boon),
      boon.rolls ? this.boonDice(boon) : '',
      ...this.aided(boon),
      boon.hits ? said(hitsKeyOf(boon), { harm: this.more(boon.hits), feet: boon.hitsWithin }) : '',
      boon.marked ? said(boon.markedBy ? 'markedByWeapon' : 'marked', { harm: this.more(boon.marked) }) : '',
      boon.soughtWell ? said('soughtWell') : '',
      speed !== 0 ? said('speed', { by: signed(Math.trunc(speed / FEET_A_CELL)) }) : '',
      boon.speedTimes === undefined
        ? ''
        : boon.speedTimes > 0
          ? said('speedTimes', { times: boon.speedTimes })
          : said('speedNone'),
      boon.attacksWell ? said(boon.once ? 'attacksWellOnce' : 'attacksWell') : '',
      boon.attacksBadly ? said(attacksBadlyKeyOf(boon)) : '',
      boon.unhealed ? said(boon.unhealed === true ? 'unhealed' : UNHEALED[boon.unhealed]) : '',
      boon.unshielded ? said('unshielded') : '',
      boon.airless ? said(AIRLESS[String(boon.airless)]) : '',
      boon.overWater ? said('overWater') : '',
      boon.floats ? said('floats') : '',
      boon.hoursADay ? said('hoursADay', { hours: boon.hoursADay }) : '',
      boon.leastFace
        ? said('leastFace', { ability: this.ability(boon.leastFace.ability), face: boon.leastFace.face })
        : '',
      boon.breathesWater ? said('breathesWater') : '',
      boon.noSpells ? said(boon.noSpells === 'verbal' ? 'noWords' : 'noSpells') : '',
      boon.noMagic ? said(boon.noMagic === 'items' ? 'noMagicItems' : 'noMagicActions') : '',
      boon.scores ? said('scores', { scores: this.scores(boon.scores) }) : '',
      boon.checksBadly ? this.checksBadly(boon.checksBadly) : '',
      boon.weak ? said('weak') : '',
      boon.testsBadly?.length ? said('testsBadly', { abilities: this.abilities(boon.testsBadly) }) : '',
      boon.harmLess ? said('harmLess', { dice: boon.harmLess }) : '',
      boon.blowsLess ? said('blowsLess', { dice: boon.blowsLess }) : '',
      boon.easyToHit ? said(easyToHitKeyOf(boon)) : '',
      boon.struckBetter ? said('struckBetter', { by: signed(boon.struckBetter) }) : '',
      boon.meets ? said(`meets.${boon.meets.how}`, { spell: this.spell(boon.meets.spell) }) : '',
      boon.hardToHit ? said(HARD_TO_HIT[String(boon.hardToHit)]) : '',
      boon.leavesWell ? said('leavesWell') : '',
      boon.resists?.length === DAMAGE_KINDS.length ? said('resistsAll') : '',
      boon.resists?.length && boon.resists.length < DAMAGE_KINDS.length
        ? said('resists', { kinds: boon.resists.map((kind) => this.damage(kind)).join(this.t(`${GROUP}.comma`)) })
        : '',
      boon.immune?.length
        ? said('immune', { kinds: boon.immune.map((kind) => this.damage(kind)).join(this.t(`${GROUP}.comma`)) })
        : '',
      boon.proofAgainst?.length
        ? said(boon.suspends ? 'proofAndSuspends' : 'proofAgainst', {
            conditions: boon.proofAgainst.map((one) => this.condition(one)).join(this.t(`${GROUP}.comma`)),
          })
        : '',
      boon.unbound ? said(`unbound.${boon.unbound}`) : '',
      boon.mends ? said('mends', { hp: boon.mends }) : '',
      boon.regrows === undefined
        ? ''
        : said(boon.regrows > 0 ? 'regrows' : 'regrown', { minutes: Math.ceil(boon.regrows / 10) }),
      boon.maimed ? said('maimed', { count: boon.maimed }) : '',
      boon.berries ? said('berries', { count: boon.berries }) : '',
      boon.carriesTwice ? said('carriesTwice') : '',
      boon.heartens === undefined
        ? ''
        : boon.heartens > 0
          ? said('heartens', { by: boon.heartens })
          : said('heartensByCaster'),
      boon.wardsDeath ? said('wardsDeath') : '',
      boon.wholeHp ? said('wholeHp') : '',
      boon.revives ? said('revives', { hp: boon.revives }) : '',
      boon.turnsInto
        ? said('turnsInto', { into: this.creatureOf(boon.turnsInto.creature), hp: boon.turnsInto.hp })
        : '',
      boon.addled ? said(ADDLED[String(boon.addled)] ?? 'addled') : '',
      boon.savesBadly?.length
        ? said(boon.once ? 'savesBadlyOnce' : 'savesBadly', { abilities: this.abilities(boon.savesBadly) })
        : '',
      boon.holdsBadly ? said('holdsBadly') : '',
      boon.savesWell === true ? said('savesWell') : '',
      Array.isArray(boon.savesWell) ? said('savesWellWith', { abilities: this.abilities(boon.savesWell) }) : '',
      boon.checksWell ? this.checksWell(boon.checksWell) : '',
      boon.unsurprised ? said('unsurprised') : '',
      boon.checksWellAt
        ? said('checksWellAt', {
            skills: boon.checksWellAt.map((one) => this.skill(one)).join(this.t(`${GROUP}.comma`)),
          })
        : '',
      ...this.checksTo(boon),
      boon.savesWellAgainst?.length
        ? said('savesWellAgainst', {
            conditions: boon.savesWellAgainst.map((one) => this.topic(one)).join(this.t(`${GROUP}.comma`)),
          })
        : '',
      boon.vulnerable ? said('vulnerable') : '',
      boon.reels ? said('reels', { condition: this.condition('stunned') }) : '',
      boon.saves ? this.saveShifts(boon.saves) : '',
      boon.noReactions ? said('noReactions') : '',
      boon.noOpportunity ? said('noOpportunity') : '',
      boon.harmless ? said('harmless') : '',
      boon.trembles ? said('trembles') : '',
      boon.carried ? said('carried') : '',
      boon.tracked ? said('tracked') : '',
      boon.oneOf ? this.t(`${GROUP}.oneOf.${boon.oneOf}`) : '',
      boon.oneAttack ? said(`oneAttack.${boon.oneAttack}`) : '',
      boon.castsSlowly ? said(`castsSlowly.${boon.castsSlowly}`) : '',
      boon.actionEnds ? said('actionEnds') : '',
      boon.sheds ? this.shed(boon.sheds) : '',
      boon.sealed ? said('sealed', { hp: boon.sealed }) : '',
      boon.gleams ? (boon.gleams.bright > 0 ? this.shed(boon.gleams) : this.t(`${GROUP}.casting.unseenLight`)) : '',
      boon.outlined ? said('outlined') : '',
      boon.mirrors ? said('mirrors') : '',
      ...this.armed(boon),
      ...this.changed(boon),
      ...this.sensing(boon),
      ...this.ethereal(boon),
      boon.obeys ? said(`obeys.${boon.obeys}`) : '',
      boon.gripped ? said('gripped') : '',
      boon.worded ? said('worded') : '',
      boon.dear ? said('dear', { feet: boon.dear }) : '',
      boon.stillsMad ? said('stillsMad') : '',
      boon.wavers ? said(`wavers.${boon.wavers}`) : '',
      boon.harmedMore ? said('harmedMore', { harm: this.more(boon.harmedMore) }) : '',
      boon.noTongue ? said('noTongue') : '',
      ...linkWords(this.t, boon, this.placeNames),
      boon.chained ? said(boon.chained === 'steps' ? 'chainedToSteps' : 'chained') : '',
      ...this.tended(boon),
      boon.proofToSpells
        ? said('proofToSpells', { spells: boon.proofToSpells.map((one) => this.doing(one)).join(this.or) })
        : '',
      boon.onHit ? said('onHit', { what: this.boon(boon.onHit) }) : '',
      ...(boon.rage ? this.raging(boon.rage) : []),
      ...this.mended(boon),
      ...this.lent(boon),
      ...this.seenInto(boon),
      this.boonTill(boon),
      boon.curedBy?.length ? said('curedBy', { spells: boon.curedBy.map((one) => this.doing(one)).join(this.or) }) : '',
    ]);
  }

  /** What has got onto one or its weapon, how it gets loose of what holds it, and whether mending it ends that. */
  private tended({ oiled, venomed, escapes, tillMended, anchored }: BoonGiven): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.boon.${key}`, params);
    const { ammo, left: count, weapon = '', laid } = venomed ?? {};
    const on = ammo
      ? this.t(`${GROUP}.ammo.count`, { name: this.ammo(ammo), count })
      : laid
        ? this.good(laid)
        : this.action(weapon);
    return [
      oiled ? said('oiled') : '',
      venomed ? said('venomed', { on, poison: this.good(venomed.of) }) : '',
      ...(escapes ? this.loosened(escapes, escapes.dc) : []),
      tillMended ? said('tillMended') : '',
      anchored ? said('anchored') : '',
    ];
  }

  /** The cover a boon gives, whom it gives as much besides, and what ends it on the one who has it. */
  private lent({ cover, lends, trackless, whileUp, whileAwake, voiced }: BoonGiven): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.boon.${key}`, params);
    return [
      cover ? said(cover === 5 ? 'coverMost' : 'coverHalf') : '',
      trackless ? said(trackless === 'magic' ? 'untracked' : 'trackless') : '',
      lends ? said(lends.hears ? 'lendsHeard' : lends.chosen ? 'lendsChosen' : 'lends', { feet: lends.feet }) : '',
      whileUp ? said('whileUp') : '',
      whileAwake ? said('whileAwake') : '',
      voiced ? said('voiced') : '',
    ];
  }

  /** What fills a weapon somebody holds, or one of those it holds where no weapon is told. */
  private armed({ arms }: Pick<BoonGiven, 'arms'>, weapon?: string): string[] {
    if (!arms) return [];
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.boon.${key}`, params);
    const held = weapon ?? this.action(arms.weapon);
    return [
      arms.toHit ? said(arms.toHarm ? 'armsSharper' : 'arms', { weapon: held, by: signed(arms.toHit) }) : '',
      arms.dice ? said('armsDice', { weapon: held, dice: arms.dice }) : '',
      arms.plus === undefined ? '' : said('armsCast'),
      arms.or ? said('armsRadiant', { type: this.damage(arms.or) }) : '',
      arms.magical ? said('armsMagical') : '',
      arms.adds?.length ? said('armsAdds', { weapon: held, harm: this.more(arms.adds) }) : '',
      arms.asks ? said('armsAsks', { weapon: held, what: this.joined(this.save(arms.asks)) }) : '',
      arms.form ? said('armsForm', { form: this.way(arms.form === 'own' ? 'staff' : arms.form) }) : '',
    ];
  }

  /**
   * What another body a boon gives its bearer does: how it gets about, what it does without, and what it strikes with.
   */
  private changed(boon: BoonGiven): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.boon.${key}`, params);
    const { drifts, hovers, bodiless, resistsPlain, resistsSteel, immunePlain, unarmed, swims } = boon;
    const { closedMind, lets, bond, tillDown, shed, cloud } = boon;
    return [
      drifts ? said('drifts', { feet: drifts }) : '',
      hovers ? said('hovers') : '',
      bodiless ? said('bodiless') : '',
      cloud ? said('cloud') : '',
      resistsPlain ? said('resistsPlain') : '',
      immunePlain ? said('immunePlain') : '',
      resistsSteel ? said('resistsSteel') : '',
      closedMind ? said(this.edition === '5.1' ? 'closedToDivination' : 'closedMind') : '',
      unarmed ? said('unarmed', { dice: unarmed.dice, type: this.damage(unarmed.type ?? 'bludgeoning') }) : '',
      unarmed?.toHit ? said('unarmedBetter', { by: signed(unarmed.toHit) }) : '',
      unarmed?.casts ? said('armsCast') : '',
      unarmed?.magical ? said('unarmedMagical') : '',
      swims ? said(swims === 'easily' ? 'swimsEasily' : 'swims') : '',
      lets?.kind === 'save' ? said('lets', { what: this.joined(this.save(lets)) }) : '',
      lets?.kind === 'step' && lets.byTrees ? said('byTrees', { feet: lets.byTrees, costs: lets.costs ?? 0 }) : '',
      bond ? said('bond', { feet: bond }) : '',
      tillDown ? said('tillDown') : '',
      shed ? said('shed') : '',
    ];
  }

  /** What a spell cast at a level fills a weapon with that its caster holds, or whoever it touches, by which it is. */
  private filling({ imbues, slot }: Spell, level: number): string[] {
    if (!imbues) return [];
    const { of = [], grows, casts, ...arms } = imbues;
    const kinds = of.map((one) => this.action(one)).join(this.or);
    const weapon = this.t(`${GROUP}.small.${kinds ? 'imbuesOne' : 'imbuesPlain'}`, { weapons: kinds });
    const filled = { ...arms, ...sharperAt({ slot }, level), weapon, ...(casts ? { plus: 0 } : {}) };
    const told = this.armed({ arms: filled }, weapon);
    return grows ? [...told, this.t(`${GROUP}.boon.armsGrow`, { dice: grows.slice(1).join(' / ') })] : told;
  }

  /** What a boon has somebody be on the ethereal plane for, and be seen from there by. */
  private ethereal({ ethereal, flickers, seenOffEthereal }: BoonGiven): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.boon.${key}`, params);
    return [
      ethereal ? said('ethereal') : '',
      flickers ? said('flickers', { die: flickers.die, least: flickers.least }) : '',
      seenOffEthereal ? said('seenOffEthereal') : '',
    ];
  }

  /** What a spell does that is a matter of the place its caster is in. */
  private readonly placeNames: PlaceNames = {
    kinds: (of) => this.kindsNamed(of as CreatureType[]),
    harm: (of) => this.damage(of as DamageKind),
    thing: (of) => this.doing(of),
  };

  private working(works: Working): string[] {
    if (works.does !== 'tells') return workingWords(this.t, works);
    const names = {
      sought: (one: Quarry) => this.sought(one),
      question: (one: Question | Quarry) => this.question(one),
      list: (ones: string[]) => ones.join(this.t(`${GROUP}.comma`)),
    };
    return tellingWords(this.t, names, works.telling);
  }

  /** What a boon lets somebody sense, and whom it lets them know the place of. */
  private sensing({ senses = {}, knows, finds = [], seesInvisible, seesEthereal, through }: BoonGiven): string[] {
    return [
      ...findsWords(this.t, (one) => this.sought(one), finds),
      through ? this.t(`${GROUP}.boon.${through.casts ? 'throughCasts' : 'through'}`) : '',
      ...Object.entries(senses).map(([sense, feet]) => this.t(`feature.dungeonRun.sheet.sense.${sense}`, { feet })),
      seesInvisible ? this.t(`${GROUP}.boon.seesInvisible`) : '',
      seesEthereal === true ? this.t(`${GROUP}.boon.seesEthereal`) : '',
      typeof seesEthereal === 'number' ? this.t(`${GROUP}.boon.seesEtherealWithin`, { feet: seesEthereal }) : '',
      knows?.kinds
        ? this.t(
            `${GROUP}.boon.${knows.through === true ? 'knowsThrough' : knows.through ? 'knowsPastDoors' : 'knows'}`,
            {
              feet: knows.feet,
              kinds: this.kindsNamed(knows.kinds),
            }
          )
        : '',
    ];
  }

  /** What others have by one with a boon that leads them, reads its thoughts, or sees it as somebody else. */
  private seenInto({ leads, bared, disguised, probed }: BoonGiven): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.boon.${key}`, params);
    const skills = READING_HELPS.map((one) => this.skill(one)).join(this.t(`${GROUP}.comma`));
    return [
      leads ? said('leads', { ...leads }) : '',
      probed ? said('probed') : '',
      bared === undefined ? '' : said('bared', { feet: bared, skills }),
      disguised ? this.disguise(disguised) : '',
    ];
  }

  /** How one looks like another by a boon: how hard to see through, by its number or that of its spell, or truly so. */
  private disguise(looks: NonNullable<BoonGiven['disguised']>): string {
    const { dc } = 'dc' in looks ? looks : {};
    const said = (key: string) => this.t(`${GROUP}.boon.${key}`, { dc, skill: this.skill('investigation') });
    return said(dc === undefined ? 'disguisedTruly' : dc === 'spell' ? 'disguisedBySpell' : 'disguised');
  }

  /** The dice a boon adds or takes away, and the tests it does that to where they are not the usual ones. */
  private boonDice({ rolls: by = '', rollsFor: tests, rollsAt }: BoonGiven): string {
    if (rollsAt) return this.t(`${GROUP}.boon.rollsAt`, { by, skill: this.skill(rollsAt) });
    if (!tests) return this.t(`${GROUP}.boon.rolls`, { by });
    const named = tests.map((one) => this.t(`${GROUP}.test.${one}`)).join(this.t(`${GROUP}.comma`));
    return this.t(`${GROUP}.boon.rollsFor`, { by, tests: named });
  }

  /**
   * The dice a boon lets one add to a test once it has come up, what it adds to the checks of some skills, how badly
   * one it takes up makes others out, and what it sets on one.
   */
  private aided({ aid, aidFor = [], checks = {}, engrossed, haunted }: BoonGiven): string[] {
    const by = `+${aid}`;
    const tests = aidFor.map((one) => this.t(`${GROUP}.test.${one}`)).join(this.t(`${GROUP}.comma`));
    return [
      aid ? this.t(`${GROUP}.boon.${tests ? 'aidFor' : 'aid'}`, { by, tests }) : '',
      ...Object.entries(checks).map(([skill, more]) =>
        this.t(`${GROUP}.boon.checks`, { skill: this.skill(skill), by: signed(more) })
      ),
      engrossed ? this.t(`${GROUP}.gives.engrossed`) : '',
      haunted ? this.t(`${GROUP}.gives.haunted`) : '',
    ];
  }

  /** What a boon does that something worn or held gives and no spell does. */
  private geared(boon: BoonGiven): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.boon.${key}`, params);
    const { shieldAloft, everySave, spellsHit, spellsPastCover, walkTimes, overIce, warmed, turnsSpells } = boon;
    return [
      shieldAloft ? said('shieldAloft') : '',
      everySave ? said('everySave', { by: signed(everySave) }) : '',
      spellsHit ? said('spellsHit', { by: signed(spellsHit) }) : '',
      spellsPastCover ? said('spellsPastCover') : '',
      walkTimes ? said('walkTimes', { times: walkTimes }) : '',
      overIce ? said('overIce') : '',
      warmed ? said('warmed') : '',
      turnsSpells ? said(`turnsSpells.${turnsSpells}`) : '',
    ];
  }

  /** What a boon does for one who is hurt, healed or dying, or falls. */
  private mended({ healsMost, deathWell, dulls, fallsWell, sinks, tempHpLent, ordeal, reposes }: BoonGiven): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.boon.${key}`, params);
    return [
      healsMost ? said('healsMost') : '',
      deathWell ? said('deathWell') : '',
      dulls ? said(dulls.each ? 'dullsEach' : 'dulls', { kind: this.damage(dulls.kind), dice: dulls.dice }) : '',
      fallsWell ? said('fallsWell', { feet: fallsWell }) : '',
      sinks ? said('sinks', { feet: sinks }) : '',
      tempHpLent ? said('tempHpLent') : '',
      ordeal ? said('ordeal', { by: ordeal }) : '',
      reposes ? said('reposes') : '',
    ];
  }

  /** What a frenzy adds to a rage, and what a rage goes on by. */
  private raging({ kept, frenzied }: Raging): string[] {
    const said = (key: string) => this.t(`${GROUP}.raging.${key}`);
    return [...(frenzied ? [said('frenzied')] : []), ...(kept ? [said(kept)] : [])];
  }

  /** The names of some abilities, one after another. */
  private abilities(some: readonly Ability[]): string {
    return some.map((one) => this.ability(one)).join(this.t(`${GROUP}.comma`));
  }

  /** Whether something laid is a curse or a disease, what it does from day to day and to a rest, and what cures it. */
  private ailing({ ails, wastes, parches, keepsMost, noRest, curedFrom }: Ailing): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.ailing.${key}`, params);
    return [
      ...(ails ? [said(`laid.${ails}`)] : []),
      ...(wastes ? [this.wasting(wastes)] : []),
      ...(parches ? [said('parches', { harm: this.harm(parches), minutes: parches.minutes })] : []),
      ...(keepsMost ? [said('keepsMost')] : []),
      ...(noRest ? [said(`noRest.${noRest}`)] : []),
      ...(curedFrom === undefined ? [] : [said('curedFrom', { level: curedFrom })]),
    ];
  }

  /** How something wastes one away: how often, against what save, and how many of its most hit points it takes. */
  private wasting({ at, dice, against, ends, tillOver, dusts, anew, harms }: Wasting): string {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.ailing.wastes.${key}`, params);
    const save = against && this.t(`${GROUP}.save`, { ability: this.ability(against.ability), dc: against.dc });
    return this.joined([
      said(save ? 'saved' : 'plain', { when: said(at), dice, save }),
      harms ? said('harms', { kind: this.damage(harms) }) : '',
      typeof ends === 'number' ? said('endsAfter', { times: ends }) : ends ? said('ends') : '',
      tillOver ? said('tillOver') : '',
      dusts ? said('dusts') : '',
      anew ? said('anew', { dice }) : '',
    ]);
  }

  /** How long a boon or a bane lasts, told to the one it is on; nothing where the spells that end it are told. */
  private boonTill(boon: BoonGiven): string {
    if (boon.until === 'targetEnd') return this.t(`${GROUP}.boon.untilTargetEnd`);
    if (boon.until === 'targetStart') return this.t(`${GROUP}.boon.untilTargetStart`);
    if (boon.until === 'turnEnd') return this.t(`${GROUP}.boon.untilTurnEnd`);
    return boon.curedBy?.length ? '' : this.till(boon);
  }

  /** How long something laid lasts, and whose death ends it before. */
  private till(given: Pick<ConditionGiven, 'until' | 'minutes' | 'hours' | 'whileAlive'>): string {
    return this.joined([
      this.lasts(given),
      given.whileAlive ? this.t(`${GROUP}.until.${given.whileAlive === 'here' ? 'whileHere' : 'whileAlive'}`) : '',
    ]);
  }

  /** How long something laid lasts, or nothing where that is told by what ends it. */
  private lasts({ until, minutes, hours }: Pick<ConditionGiven, 'until' | 'minutes' | 'hours'>): string {
    if (hours !== undefined) return this.t(`${GROUP}.until.hours`, { hours });
    if (minutes === 1) return this.t(`${GROUP}.until.minute`);
    if (minutes === 60) return this.t(`${GROUP}.until.hour`);
    if (typeof minutes === 'number' && minutes % 60 === 0)
      return this.t(`${GROUP}.until.hours`, { hours: minutes / 60 });
    if (minutes !== undefined) return this.t(`${GROUP}.until.minutes`, { minutes });
    return until && TOLD_ENDS.includes(until) ? this.t(`${GROUP}.until.${until}`) : '';
  }

  /** The ability checks rolled with disadvantage: all of them, or those of the abilities named. */
  private checksBadly(badly: true | readonly Ability[]): string {
    if (badly === true) return this.t(`${GROUP}.boon.checksBadly`);
    return badly.length > 0 ? this.t(`${GROUP}.boon.checksBadlyWith`, { abilities: this.abilities(badly) }) : '';
  }

  /** Which ability checks go better for one: all of them, or those of some abilities. */
  private checksWell(which: readonly Ability[]): string {
    if (ABILITIES.every((one) => which.includes(one))) return this.t(`${GROUP}.boon.checksAll`);
    return this.t(`${GROUP}.boon.checksWell`, { abilities: this.abilities(which) });
  }

  /** What something adds to the saves of each ability, as `Dexterity saves -2`. */
  private saveShifts(saves: Partial<Record<Ability, number>>): string {
    const all = saves.str;
    if (all !== undefined && ABILITIES.every((one) => saves[one] === all)) {
      return this.t(`${GROUP}.boon.savesAll`, { by: signed(all) });
    }
    return ABILITIES.filter((one) => saves[one] !== undefined)
      .map((one) => this.t(`${GROUP}.boon.save`, { ability: this.ability(one), by: signed(saves[one] ?? 0) }))
      .join(this.t(`${GROUP}.comma`));
  }

  /** The scores something has one have instead of its own, as `Intelligence 1, Charisma 1`. */
  private scores(scores: Partial<Record<Ability, number>>): string {
    return ABILITIES.filter((one) => scores[one] !== undefined)
      .map((one) => this.t(`${GROUP}.boon.score`, { ability: this.ability(one), score: scores[one] }))
      .join(this.t(`${GROUP}.comma`));
  }

  /**
   * The light something sheds: so far bright and so much further dim, either alone, or over all of where it lies,
   * and that it is sunlight where it is.
   */
  private shed(shed: Shed): string {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.${key}`, params);
    const sun = shed.sun ? said('sunlight') : '';
    if ('fills' in shed) return this.joined([said(shed.fills === 'bright' ? 'fillsBright' : 'fillsDim'), sun]);
    const key = shed.dim <= 0 ? 'brightLight' : shed.bright <= 0 ? 'dimLight' : 'light';
    return this.joined([said(key, { bright: shed.bright, dim: shed.dim }), sun]);
  }

  /** What is dealt more on a blow, but for what is only dealt to some kinds of creature. */
  private more(rolls: readonly DamageRoll[]): string {
    return rolls
      .filter(({ vs }) => !vs)
      .map((one) => this.harm(one))
      .join(this.t(`${GROUP}.comma`));
  }

  /**
   * A roll of harm, as `1d6+2 piercing`: one whose kind is a choice names each it may be, and one that bursts, or that
   * water is no use against, tells so.
   */
  harm({ dice, type, burst, scalds }: DamageRoll): string {
    if (type === 'same') return dice;
    const kind = (Array.isArray(type) ? type : [type]).map((one) => this.damage(one)).join(this.or);
    return this.t(`${GROUP}.${burst ? 'harmBursting' : scalds ? 'harmScalding' : 'harm'}`, { dice, kind });
  }

  /** How often something may be done, or nothing for what may be done every turn. */
  limit({
    recharge,
    perDay,
    shortRest,
    cost,
    pool,
    nth,
    takes,
    atStart,
    forms,
    store,
  }: Pick<
    CreatureAction,
    'recharge' | 'perDay' | 'shortRest' | 'cost' | 'pool' | 'nth' | 'takes' | 'atStart' | 'forms' | 'store'
  >): string {
    const said = (key: string, params: Record<string, unknown>) => this.t(`${GROUP}.limit.${key}`, params);
    return this.joined([
      pool === undefined ? '' : said('pool', { pool: this.action(pool) }),
      recharge === undefined ? '' : said('recharge', { least: recharge }),
      store ? storeLine(this.t, store, (id) => this.item(id)) : '',
      perDay === undefined || store ? '' : said(PER[shortRest ?? 'none'], { times: perDay }),
      nth === undefined ? '' : said('nth', { nth }),
      cost === undefined || cost < 2 ? '' : said('cost', { cost }),
      takes === undefined ? '' : said('takes', { count: takes }),
      atStart ? said('atStart', {}) : '',
      forms === undefined ? '' : said('forms', { forms: forms.map((one) => this.way(one)).join(this.or) }),
    ]);
  }

  /**
   * What an action does in one line, or nothing for one the rules tell only in words. A list of spells has
   * a line more for those that are cast at will, for those cast so many times a day, and for each level of slot.
   */
  line(action: CreatureAction): string {
    const gear = gearBehind(action.name);
    if (gear && (action.kind === 'gear' || action.kind === 'gives')) return this.goodDoes(gear.id);
    switch (action.kind) {
      case 'attack':
        if (action.bolts?.forgoes) return this.bolt(action, action.bolts);
        return this.joined([
          ...this.reach(action),
          ...this.fitting(action),
          ...this.effect(action.hit),
          ...(action.critTimes ? [this.t(`${GROUP}.critTimes`, { times: action.critTimes })] : []),
          ...(action.maxSize ? [this.t(`${GROUP}.maxSize`, { size: this.size(action.maxSize) })] : []),
          ...this.save(action.then, true),
          ...(action.asks ?? []).flatMap((asked) => this.save(asked, true)),
        ]);
      case 'save':
        return this.joined([
          ...this.fitting(action),
          ...(action.throws ? [this.t(`${GROUP}.throws`, { feet: action.throws.feet })] : []),
          ...(action.onto ? [this.landing(action.onto)] : []),
          this.whom(action),
          ...this.save(action),
          action.objects ? this.t(`${GROUP}.andObjects`) : '',
          action.underwater ? this.t(`${GROUP}.casting.stays.underwater`) : '',
          action.holds ? this.t(`${GROUP}.casting.holds`) : '',
          action.onward ? this.t(`${GROUP}.onward`, { what: this.going(action.onward) }) : '',
        ]);
      case 'multi':
        return this.several(action);
      case 'spells':
        if (action.asked) {
          return this.joined([
            action.behalf ? this.t(`${GROUP}.behalf`) : '',
            this.t(`${GROUP}.casting.asked`, { count: action.spells.length }),
            action.daysFor === undefined
              ? ''
              : this.t(`${GROUP}.daysFor`, { count: action.perDay ?? 1, days: action.daysFor }),
          ]);
        }
        return this.joined([
          action.amid ? this.t(`${GROUP}.amid.${action.amid.of}`, { ...action.amid }) : '',
          this.deed(action) || this.casts(action),
          action.onward ? this.t(`${GROUP}.onward`, { what: this.going(action.onward) }) : '',
        ]);
      default:
        return this.small(action);
    }
  }

  /** What a weapon does that is hurled as a bolt in place of being struck with (see `AttackAction.bolts`). */
  private bolt({ range: [feet] = [0, 0] }: AttackAction, bolts: SaveAsked): string {
    return this.joined([this.t(`${GROUP}.rangeOne`, { feet }), this.t(`${GROUP}.boltTo`), ...this.save(bolts)]);
  }

  /** How something is done by leaping onto others, and that it is done to all of them there. */
  private landing({ least = 0, most, costs, noLarger }: LeapOnto): string {
    const who = noLarger
      ? this.t(`${GROUP}.ontoNoLarger`, { size: this.size(noLarger) })
      : this.t(`${GROUP}.ontoAnyone`);
    return costs === undefined
      ? this.t(`${GROUP}.leapsOnto`, { least, most, who })
      : this.t(`${GROUP}.leapsOntoFor`, { costs, most, who });
  }

  /**
   * Whom a save of a creature is asked of where it is of no area: so many of those near, or one starting its turn
   * there.
   */
  private whom({ range = FAR_OFF, targets, asReaction, sharing }: SaveAction): string {
    if (sharing) return this.t(`${GROUP}.inSpaceAll`);
    if (asReaction) return this.t(`${GROUP}.turnNear`, { feet: range });
    if (targets === undefined) return '';
    return this.near(range, targets);
  }

  /** So many of those within so many feet, or of those however far off. */
  private near(feet: number, count: number): string {
    if (feet >= FAR_OFF) return this.t(`${GROUP}.${count > 1 ? 'targets' : 'target'}`, { count });
    if (feet <= 0) return this.t(`${GROUP}.${count > 1 ? 'inSpaceUpTo' : 'inSpace'}`, { count });
    return this.t(`${GROUP}.${count > 1 ? 'withinUpTo' : 'within'}`, { feet, count });
  }

  /**
   * What something made of several does: how it moves first, its steps or those in their place, and what one is given
   * up for.
   */
  private several(action: MultiAction): string {
    const { steps, or, once, swap, follows, move, slips, teleport, after, apart, heals, alone } = action;
    return this.joined([
      alone ? this.t(`${GROUP}.anyOrder`) : '',
      after ? this.t(`${GROUP}.first.${after}`) : '',
      slips ? this.t(`${GROUP}.first.slips`) : '',
      move === undefined ? '' : this.t(`${GROUP}.first.${move < 1 ? 'half' : 'whole'}`),
      teleport === undefined ? '' : this.t(`${GROUP}.first.teleport`, { feet: teleport }),
      this.stepsOf(steps),
      ...(or ?? []).map((way) => this.t(`${GROUP}.orSteps`, { steps: this.stepsOf(way) })),
      once ? this.t(`${GROUP}.once`, { did: this.action(once.did), steps: this.stepsOf(once.steps) }) : '',
      swap ? this.swapped(swap) : '',
      follows ? this.followed(follows) : '',
      apart ? this.t(`${GROUP}.apart`) : '',
      heals ? this.t(`${GROUP}.heals`, { dice: heals }) : '',
    ]);
  }

  /** The steps something is made of, one after another. */
  private stepsOf(steps: readonly ActionStep[]): string {
    return this.joined(steps.map((step) => this.step(step)));
  }

  private step({ times, of, perHead, dice, first, to, differs, spells, twoHanded }: ActionStep): string {
    const told = this.t(`${GROUP}.${perHead ? 'perHead' : 'times'}`, {
      times: dice ?? times,
      of: this.anyOf(of.length > 0 ? of : [UNARMED], spells),
    });
    const held = twoHanded ? 'twoHanded' : '';
    const how = [first ? 'ahead' : '', to ?? '', differs ? 'differs' : '', held].filter((one) => one !== '');
    return how.reduce((words, one) => this.t(`${GROUP}.step.${one}`, { what: words }), told);
  }

  /** Any one of some actions, with the spells alone it is to cast where it is a use of what casts more. */
  private anyOf(names: readonly string[], spells: readonly string[] | undefined): string {
    const cast = spells?.map((one) => this.doing(one)).join(this.or);
    return names
      .map((one) =>
        cast && /spellcasting/i.test(one)
          ? this.t(`${GROUP}.toCast`, { by: this.action(one), spells: cast })
          : this.action(one)
      )
      .join(this.or);
  }

  /** What some of the steps may be given up for, and how many of them. */
  private swapped({ of, from, takes = 1, often, spells, aloft }: StepSwap): string {
    const given = this.t(`${GROUP}.swapped.${from ? 'of' : 'any'}`, {
      from: from?.map((one) => this.action(one)).join(this.or),
    });
    const said = this.t(`${GROUP}.swapped.${often ? 'often' : 'once'}`, { given, takes, of: this.anyOf(of, spells) });
    return aloft ? this.t(`${GROUP}.swapped.aloft`, { what: said }) : said;
  }

  /** What follows as so many of the blows of something made of several hit the same one. */
  private followed({ of, hits = 1, maxSize, lays, step }: StepsFollowed): string {
    const blows = of.map((one) => this.action(one)).join(this.or);
    const laid = lays ? this.joined(this.effect(lays)) : '';
    return this.t(`${GROUP}.follows.${hits > 1 ? 'both' : 'one'}`, {
      of: blows,
      hits,
      size: maxSize ? this.t(`${GROUP}.follows.size`, { size: this.size(maxSize) }) : '',
      then: this.joined([laid, this.stepsOf([step])]),
    });
  }

  /** What has a creature split in two, and into what. */
  private splitting({ by, bloodied, least, sizes }: Splitting): string {
    const kinds = by.map((kind) => this.damage(kind)).join(this.or);
    const asked = { kinds, least, sizes: sizes.map((size) => this.size(size)).join(this.or) };
    return this.t(`${GROUP}.small.${bloodied ? 'splitsBloodied' : 'splits'}`, asked);
  }

  /** What one of the small things a creature does comes to, or nothing for one the rules tell only in words. */
  private small(action: SmallAction): string {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.small.${key}`, params);
    const { costs, distance, feet, move = 1, range } = action;
    switch (action.kind) {
      case 'heal':
        return action.pooled ? this.pooled(action, action.pooled) : this.mends(action);
      case 'gives': {
        const { melee, ...fill } = action.imbues ?? {};
        const arms = action.imbues ? { ...fill, weapon: '' } : undefined;
        const filled = this.armed({ arms }, said(melee ? 'imbuesMelee' : 'imbues'));
        const what = this.joined([...filled, this.gives(action.gives ?? {}, 0)]);
        if (what === '') return '';
        const whom = [range === undefined ? said('self') : this.near(range, 1), ...this.takenIn(action)];
        const ends = (action.ends ?? []).map((one) => this.action(one)).join(this.or);
        return this.joined([
          ...whom,
          what,
          action.holds ? this.t(`${GROUP}.casting.holds`) : '',
          ends === '' ? '' : said('ends', { what: ends }),
          action.unlit ? said('unlit') : '',
          action.besideWall ? said('besideWall') : '',
          action.quits ? said(`quits.${action.quits.landed ? 'landed' : action.quits.takes}`) : '',
          action.thenHides ? said('thenHides') : '',
        ]);
      }
      case 'leap':
        return said('leap', { feet, costs });
      case 'move':
        return this.joined([
          feet === undefined ? said(move < 1 ? 'moveHalf' : 'move') : said('moveFeet', { feet }),
          action.slips ? said('slip') : '',
          this.gives(action.gives ?? {}, 0),
        ]);
      case 'step': {
        const { on, only = [], wake, byTrees, anywhere, brings, withRiders, near, noLarger = 'gargantuan' } = action;
        if (on === 'others' && near) return said('sendsNear', { range, near, size: this.size(noLarger) });
        if (on === 'others') return said('sends', { range, feet: distance, kinds: this.kindsNamed(only) });
        const harm = wake?.damage.map((one) => this.harm(one)).join('+');
        return this.joined([
          byTrees !== undefined
            ? said('steps.byTrees', { feet: byTrees })
            : anywhere
              ? said('steps.anywhere')
              : this.t(`${GROUP}.casting.step`, { feet: distance }),
          brings ? said('steps.brings', { count: brings }) : '',
          withRiders ? said('steps.withRiders') : '',
          wake ? said('wake', { size: wake.size, harm }) : '',
        ]);
      }
      case 'fetches':
        return said('fetches', { range, near: action.near });
      case 'crosses':
        return this.joined([
          said('crosses'),
          action.brings ? said('crossesWith', { count: action.brings, feet: range }) : '',
        ]);
      case 'flits':
        return said({ body: 'flitsHome', jar: 'flitsJar', doffs: 'flitsDoffs' }[action.flits ?? 'body'], {
          feet: SOUL_FEET,
        });
      case 'changes':
        return action.becomes
          ? said('becomes', { kinds: this.kindsNamed(action.becomes.kinds ?? []) })
          : said('changes');
      case 'splits':
        return action.splits ? this.splitting(action.splits) : '';
      case 'goes':
        return this.going(action.goes ?? {});
      case 'parry':
        return this.parried(action);
      case 'reacts':
        return this.joined([
          action.reacts ? this.reacting(action.reacts) : '',
          ...(action.mends ?? []).map((one) => this.addedTo(one)),
          action.lessens ? this.lessening(action.lessens) : '',
        ]);
      case 'ends':
        if (action.bursts) return said('bursts');
        if (action.uproots) return said('uproots');
        if (action.sendsAway) {
          const { call, one } = action.sendsAway;
          return said(one ? 'endsOneOf' : 'endsCall', { what: this.doing(call) });
        }
        if (action.leavesShape) return said('leavesShape');
        if (action.seconds) return said('turnsCloud');
        if (action.letsGo !== undefined) {
          return said(action.letsGoOne ? 'letsGoOne' : 'ends', { what: this.action(action.letsGo) });
        }
        return said('ends', { what: (action.ends ?? []).map((one) => this.action(one)).join(this.or) });
      case 'evokes':
      case 'unreads':
        return said(action.kind);
      case 'slip':
        return this.joined([said('slip'), this.gives(action.gives ?? {}, 0)]);
      case 'dodge':
        return this.joined([
          said('dodge'),
          action.slips ? said('slip') : '',
          this.gives({ ...action.gives, until: undefined }, 0),
        ]);
      case 'takes': {
        const { quickly } = action;
        return quickly ? this.joined([this.quick(quickly), quickly.inDim ? said('inDim') : '']) : '';
      }
      case 'calls': {
        const { chance, days = 0 } = action.calls ?? {};
        return chance === undefined ? said('callsSure', { days }) : said('calls', { chance, days });
      }
      case 'trade':
        return (action.trades ?? []).map((one) => this.traded(one)).join(this.or);
      case 'regains':
        return said((action.slotsBack ?? 1) < 1 ? 'regainsHalf' : 'regains');
      case 'keeps':
        return action.of === undefined ? said('keeps') : said('keepsOn', { what: this.doing(action.of) });
      case 'gnaws':
        return said(action.made === 'metal' ? 'gnawsMetal' : 'gnaws');
      case 'ruins':
        return said('ruins', { range, what: this.madeOf({ things: ['weapon'], made: action.made }) });
      case 'hide':
      case 'surge':
      case 'search':
        return said(action.kind);
      case 'handles':
        return said(action.handles === 'lock' ? 'picksLock' : 'disarms', { dc: LOCK_DC });
      case 'charge':
        return handlingWords(this.t, action);
      case 'covers':
        if (action.lamp) return this.ofLamp(action.lamp);
        return said(`litThing.${action.lit?.does ?? 'covers'}`);
      case 'berries':
        return said(`berries.${action.berries ?? 'gives'}`, { feet: range });
      default:
        return action.haunts ? this.haunting(action.haunts) : '';
    }
  }

  /** What a creature does to somebody asleep (see `Haunting`). */
  private haunting({ saps, save, dc, harms, keepsSoul }: Haunting): string {
    const said = (key: string, params?: Record<string, unknown>) => this.t(`${GROUP}.small.${key}`, params);
    return this.joined([
      saps ? said('haunts', { dice: saps }) : '',
      save ? this.t(`${GROUP}.save`, { ability: this.ability(save), dc }) : '',
      harms ? said('hauntsHarm', { harm: this.harm(harms) }) : '',
      keepsSoul ? said(keepsSoul.evil ? 'keepsEvilSoul' : 'keepsSoul', { what: this.doing(keepsSoul.in) }) : '',
    ]);
  }

  /** What a reaction takes off what an attack deals, and what its doer does with what is left where that is nothing. */
  private lessening({ dice, back }: Lessening): string {
    const said = (key: string, params: Record<string, unknown>) => this.t(`${GROUP}.small.reacts.${key}`, params);
    const taken = said('lessens', { dice });
    if (!back || 'missile' in back) return taken;
    const { save, dc, dice: harm, type, feet } = back;
    const asked = this.t(`${GROUP}.save`, { ability: this.ability(save), dc });
    return this.joined([taken, said('turns', { feet, save: asked, dice: harm, type: type ? this.damage(type) : '' })]);
  }

  /** What a creature does with its reaction about what others do (see `Reacting`). */
  private reacting(does: Reacting): string {
    const said = (key: string, params: Record<string, unknown>) => this.t(`${GROUP}.small.reacts.${key}`, params);
    switch (does.is) {
      case 'ward':
        return said(does.onHit ? 'wardOnHit' : 'ward', { ac: does.ac });
      case 'swap':
        return said('swap', { sizes: does.sizes.map((one) => this.size(one)).join(this.or) });
      case 'catch':
        return said('catch', { dc: does.dc, ability: this.ability(does.save) });
      case 'pursue':
        return said('pursue', { feet: does.feet, within: does.within, what: this.action(does.by) });
      case 'cry':
        return said('cry', { feet: does.feet, heard: does.heard });
      case 'lash':
        return said('lash', { what: this.action(does.by) });
    }
  }

  /** What a creature adds with its reaction to a test of somebody near it, which is all any does by one of its own. */
  private addedTo({ tests, dice, feet }: Mending): string {
    const named = tests.map((one) => this.t(`${GROUP}.test.${one}`)).join(this.or);
    return this.t(`${GROUP}.small.reacts.adds`, { feet, tests: named, by: dice });
  }

  /** Where something has whoever does it go at once, how, and what of that nobody else gets anything by. */
  private going({ move = 1, feet, by, toward, slips, hides, during, tramples, drops }: Going): string {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.small.${key}`, params);
    const share = move < 1 ? 'half' : 'whole';
    const far =
      feet !== undefined
        ? said('moveFeet', { feet })
        : by
          ? said(`goes.${by}.${share}`)
          : said(move < 1 ? 'moveHalf' : 'move');
    return this.joined([
      toward ? said(`goes.${toward}`) : '',
      far,
      tramples
        ? said('goes.tramples', { size: this.size(tramples.noLarger), what: this.joined(this.save(tramples.asks)) })
        : '',
      tramples?.aside ? said('goes.aside') : '',
      tramples?.again ? said('goes.again') : '',
      drops ? said('goes.drops') : '',
      slips ? said('goes.slips') : '',
      hides ? said('goes.hides') : '',
      during ? said('goes.during', { what: this.gives(during, 0) }) : '',
    ]);
  }

  /** How an attack that would hit is turned aside, what that takes, and what whoever does it goes on to do. */
  private parried({ ac = 0, armed, anyBlow, sighted, range, steps, whisks }: SmallAction): string {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.small.${key}`, params);
    const which = anyBlow ? 'parryBlow' : range !== undefined ? 'parryAny' : sighted ? 'parry' : 'parryNear';
    return this.joined([
      armed ? said(`armed.${armed}`) : '',
      said(which, { ac }),
      steps ? said('parryBack', { steps: this.stepsOf(steps) }) : '',
      whisks
        ? said('whisks', { feet: whisks.feet, size: whisks.size, what: this.joined(this.effect(whisks.fail)) })
        : '',
    ]);
  }

  /** What a trade takes and what it gives (see `SlotTrade`). */
  private traded({ pay, gain }: SlotTrade): string {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.small.trade.${key}`, params);
    if ('back' in gain) return said(gain.lowered ? 'gainLowered' : 'gainBack', { level: gain.back });
    if (pay === 'nothing') return '';
    const paid = pay === 'slot' ? said('paySlot') : said('payUses', { what: this.doing(pay.pool), count: pay.uses });
    if ('slot' in gain) return said('gainSlot', { paid, level: gain.slot });
    if ('senses' in gain) return said('gainSense', { paid, kinds: this.kindsNamed(gain.senses) });
    const what = this.doing(gain.pool);
    return gain.uses === 'slotLevel'
      ? said('gainLevel', { paid, what })
      : said('gainUses', { paid, what, count: gain.uses ?? 1 });
  }

  /** What somebody may do as a bonus action that others take an action for, any one of it. */
  private quick({ takes }: DoneQuickly): string {
    return takes.map((what) => this.t(`${GROUP}.quick.${what}`)).join(this.or);
  }

  /** What healing by its dice gives back, to whom, and up to where. */
  private mends({ dice = '1', on, range, upToHalf, shared, conditions, lifts, endsOne }: SmallAction): string {
    const said = (key: string) => this.t(`${GROUP}.small.${key}`);
    return this.joined([
      on === 'self' ? said('self') : range === undefined ? '' : this.near(range, 1),
      on === 'others' ? said('others') : '',
      dice === '0' ? '' : this.t(`${GROUP}.heals`, { dice }),
      upToHalf ? said('upToHalf') : '',
      shared ? said('shared') : '',
      ...this.cures({ conditions, lifts, endsOne }),
    ]);
  }

  /** How whoever casts a spell has to perceive those it is cast on or the place it is put at, and whom it goes on to. */
  private aiming({ sighted, spotSeen, branches }: Spell): string[] {
    return [
      ...this.takenIn({ sighted }),
      ...(spotSeen ? [this.t(`${GROUP}.casting.spotSeen`)] : []),
      ...(branches ? [this.t(`${GROUP}.casting.branches`, { feet: branches })] : []),
    ];
  }

  /** How one something is done to has to be seen by whoever does it, or to take that one in. */
  private takenIn({ sighted, heeds }: Pick<SaveAsked, 'sighted' | 'heeds'>): string[] {
    return [
      ...(sighted ? [this.t(`${GROUP}.heeds.${sighted === 'orHeard' ? 'sightedOrHeard' : 'sighted'}`)] : []),
      ...(heeds ? [this.t(`${GROUP}.heeds.${heeds}`)] : []),
    ];
  }

  /**
   * What a spell does as somebody casts it, in one line: at the level it is cast at, and with the attack it
   * makes in the shape of any other.
   */
  casting({ spell, dc, plus, level }: SpellCast, size: SpellScaled, blow: AttackAction): string {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.${key}`, params);
    const { fail, dice = '', rays, darts } = size;
    const does = (): string[] => {
      switch (spell.kind) {
        case 'attack': {
          const line = this.line(blow);
          if (rays > 1) return [this.t(`${GROUP}.times`, { of: line, times: rays })];
          const leaps = spell.leaps ? [said('leaps', { feet: spell.leaps, times: level })] : [];
          const metal = spell.betterOnMetal ? [said('betterOnMetal')] : [];
          const missed = spell.half ? [said('missHalf')] : [];
          const held = size.hold ? [this.hold(size.hold)] : [];
          return [line, ...held, ...missed, ...metal, ...leaps, ...this.save(size.burst && { ...size.burst, dc })];
        }
        case 'save':
          return [
            ...this.save(
              {
                save: spell.save ?? 'dex',
                dc,
                area: spell.area,
                places: spell.places,
                fail,
                half: spell.half,
                made: spell.made,
                both: spell.both,
                heeds: spell.heeds,
                sharesTongue: spell.sharesTongue,
                seen: spell.seen,
                only: spell.only,
                spares: spell.spares,
                choosy: spell.choosy,
                contested: spell.contested,
                saveOr: spell.saveOr,
                hand: spell.hand,
                maxSize: spell.maxSize,
                leastInt: spell.leastInt,
                mostInt: spell.mostInt,
                madeBy: spell.madeBy,
                failedBy: spell.failedBy,
                harderOn: spell.harderOn,
                welcome: spell.welcome,
                sure: spell.sure,
                heededByNoFoe: spell.heededByNoFoe,
                mostOn: spell.mostOn,
                hold: size.hold,
                full: spell.full,
                rayTable: spell.rayTable,
                inures: spell.inures,
              },
              false,
              spell.area && spell.targets ? size.targets : undefined
            ),
            spell.eased ? this.t(`${GROUP}.kinds.eased`) : '',
            spell.designates ? said(`designates.${spell.designates}`) : '',
            spell.ofEvil && fail?.damage?.some(({ type }) => type === spell.ofEvil?.from)
              ? said('ofEvil', { kind: this.damage(spell.ofEvil.to) })
              : '',
          ];
        case 'sleep':
          return [spell.area ? this.area(spell.area) : '', said(spell.dazzles ? 'dazzles' : 'sleeps', { dice })];
        case 'darts':
          return [said('darts', { count: darts, harm: (spell.damage ?? []).map((one) => this.harm(one)).join() })];
        case 'heal': {
          const mended = this.t(`${GROUP}.heals`, { dice: spell.plusAbility ? moreDice(dice, `${plus}`) : dice });
          const heals = dice === ALL_HIT_POINTS ? this.t(`${GROUP}.healsAll`) : mended;
          const ended = (spell.conditions ?? []).map((one) => this.condition(one)).join(this.t(`${GROUP}.comma`));
          return [
            spell.area ? this.area(spell.area) : '',
            spell.area ? this.t(`${GROUP}.chosenUpTo`, { count: size.targets }) : '',
            spell.divided ? said('divided', { hp: dice }) : heals,
            ended ? said('cures', { what: ended }) : '',
            ...(spell.lifts ?? []).map((one) => said(`lifts.${one}`)),
            spell.gives ? this.gives(spell.gives, 0) : '',
            spell.raisesUp ? said('raisesUp') : '',
            spell.rests ? said('restsShort') : '',
          ];
        }
        case 'gives':
        case 'mark': {
          const { lets: lent } = spell.gives ?? {};
          const lets = lent?.kind === 'save' && { lets: { ...lent, dc, fail: size.lets } };
          const grown = { ...giftAt(spell, size), ...lets };
          const dashes = grown.dash ? said('dashes') : '';
          const what = this.joined([dashes, ...this.filling(spell, level), this.gives(grown, 0)]);
          const each = spell.eachWay ? said('eachWay') : '';
          const count = mostAlong({ spell, level });
          const along = count > 0 ? said('along', { count, feet: spell.along?.within }) : '';
          if (!spell.stays?.grants || !spell.area)
            return [...this.cures(spell), what, each, along, ...this.burns(spell)];
          return [said('grants', { area: this.area(spell.area), what })];
        }
        case 'step':
          return [said('step', { feet: spell.distance }), spell.brings ? said(`brings.${spell.brings}`) : ''];
        case 'passage':
          return [said('passage')];
        case 'unmake':
          return [said('unmakes')];
        case 'shell':
          return this.shell(spell, dc);
        case 'guard':
          return [said(spell.guards === 'one' ? 'handGuards' : 'handBars', { strength: spell.hand?.strength })];
        case 'crush': {
          const crushed = fail.damage?.map((one, nth) =>
            nth > 0 ? one : { ...one, dice: moreDice(one.dice, `${plus}`) }
          );
          return [said('handCrushes'), ...this.effect({ ...fail, damage: crushed })];
        }
        case 'haul':
          return [said('handHauls', { feet: (spell.hand?.speed ?? 0) / 2, far: spell.hand?.speed })];
        case 'light':
          return this.light(spell);
        case 'zone':
          return [
            ...this.zone(spell),
            ...(spell.save ? this.save({ save: spell.save, dc, fail, half: spell.half, both: spell.both }) : []),
          ];
        case 'cure':
          return this.cures(spell);
        case 'dispel':
          return spell.dispelsOne ? [this.near(spell.range ?? 0, 1), said('dispelsOne')] : [];
        case 'raise':
          return [...raisingWords(this.t, spell), ...this.cures(spell)];
        case 'works':
          return [spell, ...(spell.works ? [] : (spell.ways ?? []))]
            .flatMap(({ works }) => (works ? this.working(works) : []))
            .concat(
              spell.works?.does === 'inscribes' && spell.save
                ? this.save({ save: spell.save, dc, area: spell.area, fail, half: spell.half })
                : []
            );
        case 'steady':
          return [said('steadies')];
        case 'word':
          if (spell.hpAtMost === undefined) return this.effect(spell.fail);
          return [
            ...(spell.kills
              ? [said('kills', { hp: spell.hpAtMost })]
              : [
                  said('word', { hp: spell.hpAtMost, what: this.joined(this.laidBy(spell.fail)) }),
                  ...this.savedFrom(spell.fail),
                ]),
            ...(spell.above ? [said('above', { what: this.joined(this.effect(spell.above)) })] : []),
          ];
        case 'summon':
          return spell.outlasts && spell.summon
            ? outOfThingWords(this.t, spell.summon, this.shapeNames)
            : this.calling(spell);
        case 'shape':
          return shapeWords(this.t, spell, this.shapeNames);
        case 'wall':
          return [
            ...this.wall(spell.wall),
            ...(spell.wind ? [said('wall.wind')] : []),
            ...(spell.save ? this.save({ save: spell.save, dc, fail, half: spell.half }) : []),
          ];
        default:
          return [];
      }
    };
    const shed = spell.kind !== 'light' && spell.sheds ? this.shed(spell.sheds) : '';
    const spends = spell.stays?.spends ? said(spell.kind === 'attack' ? 'spends' : 'spendsUsed') : '';
    const byBonus = spell.stays?.inRange ? 'againNear' : 'againBonus';
    const marks = spell.stays?.later ? 'marksOnLater' : 'marksOn';
    const later = spell.stays?.with === 'bonus' ? (spell.stays.fallen ? marks : byBonus) : 'again';
    const comes = spell.kind === 'gives' ? 'turnsTo' : later;
    const again =
      spell.hand || spell.stays?.as !== 'again'
        ? ''
        : armsOnly(spell)
          ? said('armed')
          : spends
            ? ''
            : said(comes, { feet: spell.range });
    const shuns = spell.stays?.shuns ? said('shuns') : '';
    const one = spell.holdsOne ? said('holdsOne') : '';
    const lasting = spell.dispelledFrom ? said('dispelledFrom', { level: spell.dispelledFrom }) : '';
    const ending = [
      spell.endsWhen ? said(`endsWhen.${spell.endsWhen}`) : '',
      spell.prisonElsewhere ? said('prisonElsewhere') : '',
      spell.freesTheLast ? said('freesTheLast') : '',
    ];
    const free = spell.releases ? said('releases') : '';
    const upheld = spell.whileUp ? this.t(`${GROUP}.boon.whileUp`) : '';
    const check = this.t(`${GROUP}.skilled`, { ability: this.ability('str'), skill: this.skill('athletics') });
    const goesOn = spell.wave ? said('wave', { ...spell.wave, dc, check }) : '';
    const stages = this.stages(spell, dc);
    const kinds = spell.kind === 'save' ? [] : this.kinds(spell);
    return this.joined([
      ...kinds,
      ...this.hand(spell),
      ...does(),
      ...this.aiming(spell),
      ...(spell.hand ? this.crushing(spell, plus, level) : this.after(spell, dc)),
      ...this.stays(spell),
      ...this.toCaster(spell),
      ...this.orHealing(spell, plus, level),
      ...this.lies(spell),
      ...chargeWords(this.t, spell, this.ability('dex')),
      ...skyWords(this.t, spell),
      ...(spell.freezes ? freezingWords(this.t, spell, dc, this.escapeBy(spell.freezes.traps.escapes)) : []),
      goesOn,
      shed,
      again,
      shuns,
      one,
      lasting,
      ...ending,
      free,
      upheld,
      spends,
      ...stages,
      spell.concentration ? said('holds') : '',
    ]);
  }

  /** The hand a spell makes, as it goes to do something: nothing where it does that to whom it holds, without going. */
  private hand({ hand, kind }: Spell): string[] {
    if (!hand || kind === 'crush' || kind === 'haul') return [];
    return [this.t(`${GROUP}.casting.handGoes`, { ac: hand.ac, feet: hand.speed })];
  }

  /**
   * What a hand a spell makes may do to whoever it takes hold of, where it is had do that, at the level it is cast at.
   */
  private crushing(spell: Spell, plus: number, level: number): string[] {
    const { kind, fail, slot } = spellInWay(spell, 'crush');
    const holds = spell.fail?.conditions?.some((one) => one.byHand);
    const [first] = fail?.damage ?? [];
    if (kind !== 'crush' || !holds || !first) return [];
    const grown = slot?.dice ? moreDice(first.dice, slot.dice, level - spell.level) : first.dice;
    const harm = this.harm({ ...first, dice: moreDice(grown, `${plus}`) });
    return [this.t(`${GROUP}.casting.handMayCrush`, { harm })];
  }

  /**
   * What the caster of a spell may do by it with its action on a later turn (see `Spell.after`), each told of in turn.
   */
  private after(spell: Spell, dc: number): string[] {
    return (spell.after ?? []).map(({ id }) => {
      const later = spellInWay(spell, id);
      const { kind, save, fail, range } = later;
      const does = save ? this.save({ save, dc, fail, only: later.only }) : this.cures(later);
      const whom = kind === 'attack' ? this.t(`${GROUP}.casting.after.hit`) : this.near(range ?? 0, 1);
      return this.t(`${GROUP}.casting.after.does`, { what: this.joined([whom, ...does]) });
    });
  }

  /**
   * What it is like where a spell lies, but for one it becomes so from a later turn on (see `stages`): how hard going
   * it is, for how long where that is not as long as the spell, how hard to see in, and what it deals those it holds.
   */
  private lies({ slows, obscures, stages, wall, area, stays }: Spell): string[] {
    if (stages) return [];
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.lies.${key}`, params);
    const about = area?.shape === 'emanation' && slows === 'ground' ? said('about', { feet: area.size }) : '';
    const till = slows === 'ground' && stays?.turns ? said('groundAWhile') : '';
    const hard = slows === 'ground' ? said('ground') : slows === true ? said(wall ? 'wall' : 'all') : '';
    return [
      about || till || hard,
      slows === 'half' ? said('half') : '',
      typeof slows === 'number' ? said('costs', { feet: slows }) : '',
      obscures ? said(obscures) : '',
      stays?.holds ? said('holds', { harm: this.joined((stays.holds.damage ?? []).map((one) => this.harm(one))) }) : '',
    ];
  }

  /**
   * How what a spell sends out goes and strikes (see `isSent`): where it appears, how it goes on on each later turn, and
   * that whoever it makes afraid is afraid of it as well as of its caster.
   */
  private sentOut(spell: Spell): string[] {
    if (!isSent(spell)) return [];
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.stays.${key}`, params);
    const frightens = spell.hit?.conditions?.some(({ is }) => is === 'frightened');
    return [
      said('sent'),
      said(`sentOn.${spell.stays?.to ?? 'any'}`, { feet: spell.stays?.speed }),
      frightens ? said('sentFear') : '',
    ];
  }

  /**
   * How what a spell leaves lies there: whether it is let out under water alone, when it asks its save where it asks
   * nothing as it comes, how it is moved and whether it takes those it holds along, and what ends it.
   */
  private stays(spell: Spell): string[] {
    const { stays, clearToCaster, underwater, blown, washes, quakes, tide, barks, illusory, double, orHeals } = spell;
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.stays.${key}`, params);
    const times =
      tide || (stays?.quiet && stays.as === 'zone') ? (stays?.on ?? []).map((time) => said(`on.${time}`)) : [];
    const shakes = quakes && [
      quakes.loosens ? said('loosens', { ability: this.ability('con') }) : '',
      said(`fissures.${quakes.when}`, quakes.fissures),
      quakes.when === 'once' ? said('structuresOnce') : said('structures', { dice: quakes.rubble }),
    ];
    const { moves } = stays ?? {};
    const isAnywhere = moves?.within !== undefined && moves.feet >= 2 * moves.within;
    const goes =
      moves &&
      (isAnywhere ? said('anywhere', { feet: moves.within }) : said(`moves.${moves.as}`, { feet: moves.feet }));
    return [
      underwater ? said('underwater') : '',
      times.length > 0 ? said('later', { when: times.join(this.or) }) : '',
      stays?.on?.includes('sourceEnd') ? said('sourceEnd') : '',
      stays?.grounded && quakes ? said('grounded') : '',
      ...(shakes ?? []),
      stays?.put ? said('put') : '',
      ...this.sentOut(spell),
      clearToCaster ? said('clearToCaster') : '',
      illusory && !double ? said(`illusory.${illusory}`) : '',
      ...(double ? [said('double.made'), said(`double.${double}`)] : []),
      moves && moves.feet > 0 ? (goes ?? '') : '',
      moves?.strides ? said('strides', { times: moves.strides }) : '',
      moves?.near ? said('near') : '',
      moves?.seen ? said('toSeen') : '',
      stays?.carries ? said('carries') : '',
      stays?.inSight ? said('inSight') : '',
      stays?.holdsOne ? said('holdsOne') : '',
      stays?.intoSpace ? said('intoSpace') : '',
      stays?.atWill && !orHeals ? said('atWill') : '',
      barks === undefined ? '' : said('barks', { feet: barks }),
      stays?.tether === undefined ? '' : said('tether', { feet: stays.tether }),
      blown === undefined ? '' : said('blown'),
      washes ? said('washes') : '',
      ...placeWords(this.t, spell),
    ];
  }

  /** What what a spell leaves gives its caster alone, and how near it they are to be for that. */
  private toCaster({ stays, gives }: Spell): string[] {
    if (stays?.grants !== 'caster' || !gives) return [];
    const feet = stays.grantsWithin;
    const key = feet === undefined ? 'grantsCaster' : 'grantsNear';
    return [this.t(`${GROUP}.casting.stays.${key}`, { feet, what: this.gives(gives, 0) })];
  }

  /** What a spell gives back to those its caster would heal in place of having them save (see `Spell.orHeals`). */
  private orHealing({ orHeals, slot, level: least }: Spell, plus: number, level: number): string[] {
    if (!orHeals) return [];
    const dice = moreDice(slot?.dice ? moreDice(orHeals, slot.dice, level - least) : orHeals, `${plus}`);
    return [this.t(`${GROUP}.casting.stays.orHeals`, { dice })];
  }

  /**
   * What a spell does on its caster's later turns, turn by turn: to whom, with the save it asks, and what its area is
   * from one of them on, and how it shakes those holding spells in it.
   */
  private stages({ stages, slows, obscures, wind, noShooting, lasts }: Spell, dc: number): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.${key}`, params);
    return (stages ?? []).map((stage) => {
      const { turn, last, fail, objects, picks, save, half, settles, distracts, maxSize, strikes } = stage;
      const does = this.joined(save ? this.save({ save, dc, fail, half }) : this.effect(fail));
      const what = strikes ? said('stageStrikes', { what: does }) : does;
      const all = objects ? 'stageAllThings' : maxSize ? 'stageAllSized' : 'stageAll';
      const whom = picks
        ? said(objects ? 'stagePicksThings' : 'stagePicks', { count: picks, what })
        : said(all, { what, ...(maxSize ? { size: this.size(maxSize) } : {}) });
      const becomes = Object.entries({ slows, obscures, wind, noShooting })
        .filter(([, is]) => is)
        .map(([key]) => said(`settled.${key}`));
      const settled = settles && becomes.length > 0 ? said('settles', { what: this.joined(becomes) }) : '';
      const shaken = distracts === undefined ? '' : said('distracts', { dc: distracts, ability: this.ability('con') });
      const told = this.joined([whom, settled, shaken]);
      if (turn === 2 && last !== undefined && last >= (lasts ?? 0)) return said('stageEach', { what: told });
      return last === undefined ? said('stageOn', { turn, what: told }) : said('stageFrom', { turn, last, what: told });
    });
  }

  /** What a spell that cures ends: any of some conditions, and what else, and that it ends but one thing. */
  private cures({
    conditions,
    lifts,
    endsOne,
    laidBy,
    expels,
  }: Pick<Spell, 'conditions' | 'lifts' | 'endsOne' | 'laidBy' | 'expels'>): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.${key}`, params);
    const named = (conditions ?? []).map((one) => this.condition(one)).join(this.or);
    return [
      ...(named === ''
        ? []
        : [said(laidBy ? 'curesOf' : 'cures', { what: named, kinds: this.kindsNamed(laidBy ?? []) })]),
      ...(lifts ?? []).map((one) => said(`lifts.${one}`)),
      ...(expels ? [said('expels')] : []),
      ...(endsOne === true ? [said('endsOne')] : []),
    ];
  }

  /** What an area a spell keeps about its caster deals with no save to the foes that start their turns in it. */
  private burns({ stays, area }: Spell): string[] {
    if (stays?.save !== 'none' || !stays.fail?.damage || !area) return [];
    const harm = stays.fail.damage.map((one) => this.harm(one)).join(this.t(`${GROUP}.comma`));
    return [this.t(`${GROUP}.casting.burnsAtStart`, { area: this.area(area), harm })];
  }

  /** What a spell of light or darkness puts up, sheds or darkens, and the spells it ends where it overlaps them. */
  private light({ sheds, dark, unlit, area, quenches, places }: Spell): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.${key}`, params);
    return [
      ...(places && area ? [this.areaAt(area, places)] : []),
      ...(sheds ? [this.shed(sheds)] : []),
      ...(dark && area ? [said('dark', { feet: area.size })] : []),
      ...(unlit ? [said('unlit')] : []),
      ...(quenches?.light !== undefined ? [said('quenchesLight', { level: quenches.light })] : []),
      ...(quenches?.dark !== undefined ? [said('quenchesDark', { level: quenches.dark })] : []),
    ];
  }

  /**
   * What an area is that a spell leaves with nothing asked of anybody as it is cast: how large, and what it does to
   * those in it by being there, besides what it is like there (see `lies`).
   */
  private zone({
    area,
    on,
    hushes,
    stays,
    gives,
    camouflaged,
    shutsOut,
    dome,
    stills,
    hedges,
    circle,
    upends,
    tide,
    ways,
    level,
    eye,
    forbids,
    only,
  }: Spell): string[] {
    if (eye) return eyeWords(this.t, eye);
    const at = stays?.on?.includes('end') ? 'end' : 'start';
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.zone.${key}`, params);
    const harm = (stays?.fail?.damage ?? []).map((one) => this.harm(one)).join(this.t(`${GROUP}.comma`));
    const save = this.ability('cha');
    const ruled = ({ does, rise = 0, spills }: Tide): string =>
      said(`tide.${spills ? 'spills' : does}`, { feet: rise });
    const tides = tide ? [] : (ways ?? []).flatMap((way) => way.tide ?? []);
    return [
      area ? this.area(area) : '',
      hushes ? said('hushes') : '',
      dome ? said('dome', { level: shutsOut?.upTo ?? 0 }) : '',
      shutsOut && !dome
        ? said(shutsOut.byItsOwn ? 'shutsOutOwn' : 'shutsOut', { level: shutsOut.upTo, own: level })
        : '',
      stills ? said('stills') : '',
      hedges ? said('hedges', { kinds: this.kindsNamed(hedges) }) : '',
      circle && !circle.hallowed
        ? said(circle.holds ? 'circleIn' : 'circleOut', { kinds: this.kindsNamed(circle.of), save })
        : '',
      forbids && only ? said('forbids', { kinds: this.kindsNamed(only), harm, when: said(`forbidsAt.${at}`) }) : '',
      tide ? ruled(tide) : '',
      tides.length > 0 ? said('tides', { what: tides.map(ruled).join(' / ') }) : '',
      tide || tides.length > 0 ? said(tide?.least ? 'sizedTo' : 'sized', { feet: tide?.least ?? 0 }) : '',
      upends ? said('upends', { feet: area?.high ?? 0, ability: this.ability('dex') }) : '',
      stays?.grants === 'all' && gives ? said(stays.whole ? 'whole' : 'inside', { what: this.gives(gives, 0) }) : '',
      stays?.treads ? said('treads', { harm }) : '',
      camouflaged ? said('camouflaged') : '',
      on === 'self' && gives ? said('caster', { what: this.gives(gives, 0) }) : '',
    ];
  }

  /** What a wall a spell raises is: how it runs and how large it is, and what it lets through. */
  private wall(wall: WallAsked | undefined): string[] {
    if (!wall) return [];
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.wall.${key}`, params);
    const { feet, high, panels, panel, radius = 0 } = wall;
    return [
      said(wall.form, { feet, high, panels, panel, radius, across: radius * 2 }),
      wall.blocks ? said('blocks') : '',
      wall.opaque ? said('opaque') : '',
      wall.cover ? said('cover') : '',
      wall.pushes ? said('pushes') : '',
      wall.gate ? said('gate') : '',
      wall.lies ? said('lies') : '',
      wall.floats ? said('floats') : '',
      wall.stone ? said('stone') : '',
    ];
  }

  /** What size a boon has whoever has it be, where it has it be of another at all. */
  private grown({ grows }: BoonGiven): string {
    return grows ? this.t(`${GROUP}.gives.${GROWN[`${grows}`]}`) : '';
  }

  /** Everything a boon does, with what a badge has no room for. */
  private gives(boon: BoonGiven, more: number): string {
    const said = (key: string, by: unknown = '') => this.t(`${GROUP}.gives.${key}`, { by });
    const kinds = (boon.resistsOneOf ?? []).map((kind) => this.damage(kind)).join(this.t(`${GROUP}.comma`));
    return this.joined([
      boon.hp || boon.hpRolled ? said('hp', boon.hp ?? boon.hpRolled) : '',
      boon.tempHp ? said('tempHp', more > 0 ? moreDice(boon.tempHp, `${more}`) : boon.tempHp) : '',
      boon.acBase ? said('acBase', boon.acBase) : '',
      boon.acLeast ? said('acLeast', boon.acLeast) : '',
      boon.tempHpLent ? said('tempHpLent') : '',
      this.boon(boon),
      boon.fly ? said('fly') : '',
      boon.climbs ? said('climbs') : '',
      boon.spellsWell ? said('spellsWell', boon.spellsWell.harder) : '',
      boon.leapTimes ? said('leapTimes', boon.leapTimes) : '',
      boon.leap ? this.t(`${GROUP}.gives.leap`, { ...boon.leap }) : '',
      boon.flows ? said('flows') : '',
      boon.wisp ? said(`wisp.${boon.wisp}`) : '',
      boon.enters ? said(`enters.${boon.enters}`) : '',
      boon.entered ? said('entered') : '',
      boon.dash ? said('dash') : '',
      boon.quickly ? this.t(`${GROUP}.gives.quickly`, { what: this.quick(boon.quickly) }) : '',
      boon.quickly?.inDim ? this.t(`${GROUP}.small.inDim`) : '',
      boon.blendsIn ? said(`blendsIn.${boon.blendsIn}`) : '',
      boon.extraAttack ? said('extraAttack') : '',
      boon.leaves ? said(`leaves.${boon.leaves}`) : '',
      boon.quickBlows
        ? this.t(`${GROUP}.gives.quickly`, { what: boon.quickBlows.map((one) => this.action(one)).join(this.or) })
        : '',
      boon.images ? said('images', boon.images) : '',
      boon.phantasms ? said('phantasms', boon.phantasms) : '',
      this.grown(boon),
      boon.sanctuary ? said('sanctuary') : '',
      boon.indifferentTo ? said('indifferent') : '',
      boon.lofted ? said('lofted') : '',
      boon.heated ? this.t(`${GROUP}.gives.heated`, { what: this.gear(boon.heated) }) : '',
      ...(boon.conditions ?? []).map((one) => this.condition(one)),
      this.endedBy(boon),
      boon.burnsToucher ? said('burnsToucher', boon.burnsToucher) : '',
      kinds === '' ? '' : this.t(`${GROUP}.gives.resistsOneOf`, { kinds }),
      boon.wardedFrom ? said('wardedFrom') : '',
      boon.foils ? this.t(`${GROUP}.gives.foils`, { kinds: this.kindsNamed(boon.foils) }) : '',
      boon.savesWellFrom ? this.savesWellFrom(boon.savesWellFrom) : '',
      boon.flashes ? this.flash(boon.flashes) : '',
    ]);
  }

  /**
   * The kinds of creature whose saves whoever has it rolls with advantage: any they force, or those against their
   * spells, against what they breathe, or against that and their presence.
   */
  private savesWellFrom({ kinds, spells, deeds }: NonNullable<BoonGiven['savesWellFrom']>): string {
    const what = spells ? 'Spells' : deeds ? (deeds.includes('presence') ? 'BreathAndPresence' : 'Breath') : '';
    return this.t(`${GROUP}.gives.savesWellFrom${what}`, {
      kinds: kinds.map((kind) => this.creatureType(kind)).join(this.or),
    });
  }

  /** What flashes at those of some kinds that hit whoever has it from near: the save they make, and failing it. */
  private flash({ on, save, fail }: NonNullable<BoonGiven['flashes']>): string {
    return this.t(`${GROUP}.gives.flashes`, {
      kinds: on.map((kind) => this.creatureType(kind)).join(this.or),
      ability: this.ability(save),
      what: this.joined(this.effect(fail)),
    });
  }

  /**
   * What something is told as that does what is no spell by casting it as one (see `Spell.notSpell`); empty for any
   * other.
   */
  private deed({ dc = 0, spells }: SpellsAction): string {
    const [known, ...others] = spells;
    const spell = known && others.length === 0 && !known.slot ? this.spellNamed(known.spell) : undefined;
    if (!spell?.notSpell) return '';
    const { level, fail = {} } = spell;
    const cast = { spell, known: { spell: spell.id }, level, dc, bonus: 0, plus: 0 };
    const blow: AttackAction = { kind: 'attack', name: spell.name, text: '', to: 'ranged', bonus: 0, hit: {} };
    return this.casting(cast, { hit: {}, fail, targets: 1, rays: 1, darts: 1, tempHp: 0, hp: 0 }, blow);
  }

  private casts({ dc = 0, bonus = 0, spells, slots = {} }: SpellsAction): string {
    const kindOf = ({ perDay, slot }: SpellKnown): string => `${perDay ?? ''}/${slot ?? ''}`;
    const lines = [...new Set(spells.map(kindOf))].map((kind) => {
      const of = spells.filter((one) => kindOf(one) === kind);
      const [{ perDay, slot = 0 }] = of;
      const names = of.map((one) => this.known(one)).join(this.t(`${GROUP}.comma`));
      if (perDay) return this.t(`${GROUP}.castsPerDay`, { times: perDay, spells: names });
      if (slot) return this.t(`${GROUP}.castsOfSlot`, { level: slot, slots: slots[slot] ?? 0, spells: names });
      return this.t(`${GROUP}.castsAtWill`, { spells: names });
    });
    return [this.t(`${GROUP}.casts`, { dc, bonus: signed(bonus) }), ...lines].join('\n');
  }

  /**
   * Whom something may be done to as things stand: what one has to be, how large at most, and whom while it holds
   * somebody; and whom an attack of it is the likelier to hit, or sure to.
   */
  private fitting({
    needs,
    whileHolding,
    betterOn,
    noLarger,
    sureOn,
    emptyHanded,
    hit,
  }: Fitting & Pick<Partial<AttackAction>, 'betterOn' | 'noLarger' | 'sureOn' | 'emptyHanded' | 'hit'>): string[] {
    const isClung = hit?.festers?.clings || hit?.sizedMore?.effect.festers?.clings;
    const held = (key: string): string => (isClung && key !== 'hurt' && key !== 'firstRound' ? `${key}Clung` : key);
    const named = (need: Need): string =>
      isToldAsNeeded(need)
        ? this.t(`${GROUP}.needs.${need}`)
        : this.t(`${GROUP}.needs.under`, { condition: this.condition(need) });
    return [
      ...(needs ? [this.t(`${GROUP}.needs.only`, { who: needs.map(named).join(this.or) })] : []),
      ...(noLarger ? [this.t(`${GROUP}.noLarger`, { size: this.size(noLarger) })] : []),
      ...(whileHolding ? [this.t(`${GROUP}.whileHolding.${held(whileHolding)}`)] : []),
      ...(emptyHanded ? [this.t(`${GROUP}.emptyHanded`)] : []),
      ...(betterOn ? [this.t(`${GROUP}.betterOn.${held(betterOn)}`)] : []),
      ...(sureOn ? [this.t(`${GROUP}.sureOn`)] : []),
    ];
  }

  size(size: CreatureSize): string {
    return this.t(`${GROUP}.size.${size}`);
  }

  /** A spell one casts, by its name, told with how it is otherwise than its book has it where it is. */
  private known({ spell, as }: SpellKnown): string {
    const name = this.spell(spell);
    if (!as) return name;
    const unless = as.fail?.conditions?.flatMap((one) => one.unless ?? []) ?? [];
    const how = this.joined([
      as.on === 'self' ? this.t(`${GROUP}.small.self`) : '',
      as.lasts == null ? '' : this.lasts({ minutes: as.lasts / 10 }),
      as.single ? this.t(`${GROUP}.recast`) : '',
      as.gives?.endsLit ? this.t(`${GROUP}.endsLit`) : '',
      unless.length > 0 ? this.t(`${GROUP}.endsNotBy`, { what: this.doings(unless) }) : '',
    ]);
    return this.t(`${GROUP}.laid`, { what: name, how });
  }

  /** Several things a creature does, by their names. */
  private doings(names: readonly string[]): string {
    return names.map((name) => this.doing(name)).join(this.t(`${GROUP}.comma`));
  }

  private reach({ to, bonus, reach, range }: AttackAction): string[] {
    const parts = [this.t(`${GROUP}.toHit`, { to: this.t(`${GROUP}.to.${to}`), bonus: signed(bonus) })];
    if (reach) parts.push(this.t(`${GROUP}.reach`, { feet: reach }));
    if (range) {
      const [near, far] = range;
      const isOne = near === far;
      parts.push(isOne ? this.t(`${GROUP}.rangeOne`, { feet: near }) : this.t(`${GROUP}.range`, { near, far }));
    }
    return parts;
  }

  /**
   * What a save asks and what comes of it. The kinds of creature it leaves be are told ahead of it as those it does
   * nothing to, or, of a save a blow asks besides what it deals (`rider`), as those the save is not asked of; and those
   * it takes hold of alone, of such a save, as those it is asked of.
   */
  private save(
    asked: (SaveAsked & Pick<Spell, 'hand' | 'places'>) | undefined,
    rider = false,
    upTo?: number
  ): string[] {
    if (!asked) return [];
    const parts: string[] = [];
    if (asked.area) parts.push(this.areaAt(asked.area, asked.places));
    if (upTo) parts.push(this.t(`${GROUP}.chosenUpTo`, { count: upTo }));
    else if (asked.choosy) parts.push(this.t(`${GROUP}.chosen`));
    if (!rider) parts.push(...this.kinds(asked));
    parts.push(...this.takenIn(asked));
    if (asked.may) parts.push(this.t(`${GROUP}.may`));
    if (asked.pierces) parts.push(this.t(`${GROUP}.pierces`));
    if (asked.sharesTongue) parts.push(this.t(`${GROUP}.heeds.tongue`));
    if (asked.seen) parts.push(this.t(`${GROUP}.heeds.seen`));
    if (asked.maxSize) parts.push(this.t(`${GROUP}.noLarger`, { size: this.size(asked.maxSize) }));
    if (asked.atMostHp !== undefined) parts.push(this.t(`${GROUP}.atMostHp`, { hp: asked.atMostHp }));
    if (asked.notTwice) parts.push(this.t(`${GROUP}.notTwice`));
    parts.push(...this.effect(asked.both && { ...asked.both, maxHpDown: undefined }));
    if (asked.endsLaid) parts.push(this.t(`${GROUP}.endsLaid`, { what: this.spell(asked.endsLaid) }));
    if (asked.strikesWith) return [...parts, this.t(`${GROUP}.strikesEach.${asked.strikesWith}`)];
    if (asked.sure) return [...parts, this.t(`${GROUP}.sure`), ...this.effect(asked.fail)];
    const { hand } = asked;
    const against = [asked.save, asked.saveOr].flatMap((one) => (one ? [this.ability(one)] : [])).join(this.or);
    const save = asked.contested
      ? hand?.strength !== undefined
        ? this.t(`${GROUP}.contestHand`, {
            plus: signed(modifierOf(hand.strength)),
            ability: against,
            size: this.size(hand.eased ?? 'medium'),
          })
        : this.t(`${GROUP}.${rider ? 'contestOwn' : 'contest'}`, { ability: this.ability(asked.save) })
      : asked.dc === undefined
        ? this.t(`${GROUP}.saveOf`, { ability: this.ability(asked.save) })
        : this.t(`${GROUP}.save`, { ability: this.ability(asked.save), dc: asked.dc });
    const spared = rider && asked.spares?.length;
    const askedOf = rider && asked.only?.length;
    parts.push(
      spared
        ? this.t(`${GROUP}.kinds.but`, { kinds: this.kindsNamed(asked.spares ?? []), save })
        : askedOf
          ? this.t(`${GROUP}.kinds.of`, { kinds: this.kindsNamed(asked.only ?? []), save })
          : save
    );
    parts.push(...this.kindsSaving(asked));
    parts.push(...this.outcomes(asked));
    if (asked.mostOn?.length) parts.push(this.t(`${GROUP}.kinds.mostOn`, { kinds: this.kindsNamed(asked.mostOn) }));
    if (asked.rayTable) parts.push(this.rays(asked.rayTable));
    if (asked.inures) parts.push(rider ? this.t(`${GROUP}.inures.rider`) : this.inures(asked.inures));
    return parts;
  }

  /** Whom something is not done to again for the day, once a save against it is made, or what it laid is over. */
  private inures({ after, kin, forGood }: NonNullable<SaveAsked['inures']>): string {
    const isOfKin = kin !== undefined && !kin.includes(WHOEVER);
    return this.t(`${GROUP}.inures.${after}${isOfKin ? 'Kin' : ''}${forGood ? 'ForGood' : ''}`);
  }

  /** The force a spell shuts a space or a creature in with, and what it takes to be spared that or to get out of it. */
  private shell({ shell = {}, save, maxSize }: Spell, dc: number): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.${key}`, params);
    const saveOf = (ability: Ability): string => this.t(`${GROUP}.save`, { ability: this.ability(ability), dc });
    return [
      shell.feet === undefined
        ? said('shellSphere')
        : said(shell.bars ? 'shellCage' : 'shellBox', { feet: shell.feet }),
      maxSize ? this.t(`${GROUP}.noLarger`, { size: this.size(maxSize) }) : '',
      save ? said('shellSpared', { save: saveOf(save) }) : '',
      shell.holds ? said('shellHolds', { save: saveOf(shell.holds) }) : '',
      shell.beyond ? said('shellBeyond') : '',
    ];
  }

  /** What a spell that calls others up has come, when, and how long they stay with who called them. */
  private calling(spell: Spell): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.${key}`, params);
    const { mostAtOnce, comesIn, notInSun, tied, fades } = spell.summon ?? {};
    return [
      risingWords(this.t, spell) ?? said(comesAs(spell.summon)),
      ...ledWords(this.t, spell),
      mostAtOnce === undefined ? '' : said('mostAtOnce', { count: mostAtOnce }),
      comesIn === undefined ? '' : said('comesIn', { rounds: comesIn }),
      notInSun ? said('notInSun') : '',
      tied?.within === undefined ? '' : said('tiedWithin', { feet: tied.within }),
      tied?.up ? this.t(`${GROUP}.boon.whileUp`) : tied?.alive ? said('tiedAlive') : '',
      tied?.unhurt ? said('tiedUnhurt') : '',
      fades === undefined ? '' : said('fades', { turns: fades }),
    ];
  }

  /**
   * What healing out of a store of points does: whom it leaves be, as much as is wanted of it, and what else it ends.
   */
  private pooled({ perDay = 0, spares }: SmallAction, { cures, cost }: PooledHealing): string {
    const ended = cures.map((one) => this.curable(one)).join(this.t(`${GROUP}.comma`));
    return this.joined([
      ...this.kinds({ spares }),
      this.t(`${GROUP}.pooled`, { store: perDay }),
      this.t(`${GROUP}.pooledCures`, { cost, what: ended }),
    ]);
  }

  /** The kinds of creature something is for alone, and those it leaves be. */
  private kinds({
    only,
    spares,
    leastInt,
    mostInt,
  }: Pick<SaveAsked, 'only' | 'spares' | 'leastInt' | 'mostInt'>): string[] {
    return [
      ...(only?.length ? [this.t(`${GROUP}.kinds.only`, { kinds: this.kindsNamed(only) })] : []),
      ...(spares?.length ? [this.t(`${GROUP}.kinds.spares`, { kinds: this.kindsNamed(spares) })] : []),
      ...(leastInt !== undefined ? [this.t(`${GROUP}.kinds.dullSpared`, { score: leastInt - 1 })] : []),
      ...(mostInt !== undefined ? [this.t(`${GROUP}.kinds.cleverSpared`, { score: mostInt + 1 })] : []),
    ];
  }

  /** How a save goes for those of some kinds: made or failed unrolled, or rolled at a disadvantage. */
  private kindsSaving({ madeBy, failedBy, harderOn, welcome, heededByNoFoe }: SaveAsked): string[] {
    const said = (key: string, kinds: readonly string[] | undefined): string[] =>
      kinds?.length ? [this.t(`${GROUP}.kinds.${key}`, { kinds: this.kindsNamed(kinds) })] : [];
    return [
      ...said('madeBy', madeBy),
      ...said('failedBy', failedBy),
      ...said('harderOn', harderOn),
      ...(heededByNoFoe ? [this.t(`${GROUP}.kinds.heededByNoFoe`)] : []),
      ...(welcome ? [this.t(`${GROUP}.kinds.welcome`)] : []),
    ];
  }

  /** The names of kinds of creature, or of those a tag or what they cannot suffer tells. */
  private kindsNamed(kinds: readonly string[]): string {
    const named = (kind: string): string =>
      (CREATURE_TYPES as readonly string[]).includes(kind)
        ? this.creatureType(kind as CreatureType)
        : this.t(`${GROUP}.kinds.named.${kind}`);
    return kinds.map(named).join(this.or);
  }

  /** What becomes of one a save is asked of: on a failure, on a success, and later, where it is made again. */
  private outcomes(
    asked: Pick<
      SaveAsked,
      'fail' | 'worse' | 'worseBy' | 'skipsBy' | 'half' | 'both' | 'made' | 'hold' | 'full' | 'mirrored'
    >
  ): string[] {
    const parts: string[] = [];
    const isAskedAgain = asked.worse !== undefined && asked.worseBy === undefined;
    const fails = isAskedAgain ? this.laidBy(asked.fail) : this.effect(asked.fail);
    if (fails.length > 0) parts.push(this.t(`${GROUP}.fails`, { what: this.joined(fails) }));
    if (asked.worse) {
      const what = this.joined(this.effect(asked.worse));
      const key = !isAskedAgain ? 'failsBy' : asked.skipsBy === undefined ? 'failsAgain' : 'failsAgainOrBy';
      parts.push(this.t(`${GROUP}.${key}`, { by: asked.worseBy ?? asked.skipsBy, what }));
    }
    if (asked.half) parts.push(this.t(`${GROUP}.half`));
    if (asked.mirrored) parts.push(this.t(`${GROUP}.mirrored`));
    const made = this.effect(asked.made);
    if (made.length > 0) parts.push(this.t(`${GROUP}.made`, { what: this.joined(made) }));
    const passes = this.effect(asked.both?.maxHpDown && { maxHpDown: asked.both.maxHpDown });
    if (passes.length > 0) parts.push(this.t(`${GROUP}.passes`, { what: this.joined(passes) }));
    if (asked.hold) parts.push(this.hold(asked.hold));
    const full = this.effect(asked.full);
    const runsOut = asked.fail?.gives?.minutes !== undefined;
    if (full.length > 0) parts.push(this.t(`${GROUP}.${runsOut ? 'runsOut' : 'full'}`, { what: this.joined(full) }));
    return parts;
  }

  /**
   * How what failing a save laid is made again: at the end of each of its turns, the successes and failures kept
   * count of or what each failure lays, or once, as the caster's next turn starts.
   */
  private hold({ save, at, tally, ends, again, fails }: SaveHold): string {
    const params = { ability: this.ability(save), tally, fails: this.joined(this.effect(fails)) };
    if (at === 'sourceStart') return this.t(`${GROUP}.holdOnce`, params);
    if (at === 'start') return this.t(`${GROUP}.holdAtStart`, params);
    if (again) return this.t(`${GROUP}.${ends ? 'holdAgainEnds' : 'holdAgain'}`, params);
    if (!fails) return this.t(`${GROUP}.holdTallyStays`, params);
    return this.t(`${GROUP}.${ends ? 'holdTallyEnds' : 'holdTally'}`, params);
  }

  /** The rays a die rolled for each target picks among, face by face, the last striking it with two of them. */
  private rays(rays: readonly SpellRay[]): string {
    const each = rays.map((ray, at) =>
      this.t(`${GROUP}.ray`, {
        face: at + 1,
        colour: this.t(`feature.dungeonRun.tale.layer.${ray.colour}`),
        what: this.joined(this.outcomes(ray)),
      })
    );
    const last = rays.length + 1;
    const twice = this.t(`${GROUP}.rayTwice`, { face: last });
    return this.t(`${GROUP}.rays`, { die: last, rays: this.joined([...each, twice]) });
  }

  /** The area something covers, or the several places it is put at and how those lie, where it comes in several. */
  private areaAt(area: EffectArea, places?: PlacesAsked): string {
    if (!places) return this.area(area);
    const { most, apart, joined } = places;
    const how = joined ?? (apart === undefined ? 'points' : 'apart');
    return this.t(`${GROUP}.places.${how}`, { area: this.area(area), most, ...(apart ? { feet: apart } : {}) });
  }

  private area({ shape, size, width, high }: EffectArea): string {
    const key = shape === 'sphere' && high !== undefined ? 'cylinder' : shape;
    return this.t(`${GROUP}.area.${key}`, { size, width: width ?? 5, high });
  }

  private wayOut({ ability, dc, skill, knows }: WayOut): string {
    const check = skill
      ? this.t(`${GROUP}.skilled`, { ability: this.ability(ability), skill: this.skill(skill) })
      : this.ability(ability);
    const sure = (knows ?? []).map((id) => this.creatureOf(id));
    const told = this.t(`${GROUP}.wayOut`, { check, dc });
    return sure.length > 0 ? told + this.t(`${GROUP}.wayOutSure`, { who: this.joined(sure) }) : told;
  }

  /** What an effect does, and how what it lays is shaken off by a save made again. */
  private effect(hit: HitEffect | undefined): string[] {
    return [...this.laidBy(hit), ...this.savedFrom(hit)];
  }

  /** What an effect does: the harm it deals, what it lays, and where it sends whoever it is dealt to. */
  private laidBy(hit: HitEffect | undefined): string[] {
    const given = (hit?.conditions ?? []).filter((one) => !one.while).map((one) => this.laid(one));
    const festers = hit?.festers ? [this.festers(hit.festers)] : [];
    const isClung = hit?.festers?.clings === true;
    const out = [
      ...this.pushed(hit?.push),
      ...(hit?.pushes ? [this.pushedUpTo(hit.pushes)] : []),
      ...(hit?.pulledIn ? [this.t(`${GROUP}.pulledIn`)] : []),
      ...(hit?.ousted ? [this.t(`${GROUP}.ousted`)] : []),
      ...(hit?.reads ? [this.t(`${GROUP}.reads.${hit.reads}`)] : []),
      ...(hit?.hurled ? [this.t(`${GROUP}.hurled`, hit.hurled)] : []),
      ...(hit?.flung ? [this.t(`${GROUP}.flung`, { feet: hit.flung.feet })] : []),
      ...(hit?.thrust ? [this.t(`${GROUP}.${hit.thrust.up ? 'thrustUp' : 'thrust'}`, { feet: hit.thrust.feet })] : []),
      ...(hit?.disarms ? [this.t(`${GROUP}.disarms`, { feet: hit.disarms.feet })] : []),
      ...(hit?.dropsHeld ? [this.t(`${GROUP}.dropsHeld`)] : []),
      ...(hit?.lofts ? [this.t(`${GROUP}.lofts`, { feet: hit.lofts })] : []),
      ...(hit?.calms ? [this.t(`${GROUP}.calms.${hit.calms}`)] : []),
      ...(hit?.pins ? [this.t(`${GROUP}.pins`)] : []),
      ...(hit?.heats ? [this.t(`${GROUP}.heats`)] : []),
      ...(hit?.corrodes ? [this.t(`${GROUP}.corrodes`, { what: this.madeOf(hit.corrodes) })] : []),
      ...(hit?.gone ? [this.takenOut(hit.gone)] : []),
      ...(hit?.backWithin ? [this.t(`${GROUP}.backWithin`, { feet: hit.backWithin })] : []),
      ...(hit?.swallows ? [this.swallowed(hit.swallows)] : []),
      ...(hit?.away ? [this.t(`${GROUP}.${hit.away === 'shut' ? 'shutAway' : 'sentAway'}`)] : []),
      ...(hit?.possesses ? [this.t(`${GROUP}.possesses`)] : []),
      ...(hit?.jars ? [this.t(`${GROUP}.jars`)] : []),
      ...(hit?.stakes ? [this.t(`${GROUP}.stakes`)] : []),
      ...(hit?.wayOut ? [this.wayOut(hit.wayOut)] : []),
      ...(hit?.conditions ?? []).flatMap((one) => this.led(one)),
      ...(hit?.loses ? [this.t(`${GROUP}.loses.${hit.loses}`)] : []),
      ...(hit?.unholds ? [this.t(`${GROUP}.unholds`)] : []),
      ...(hit?.drives ? [this.t(`${GROUP}.drives`)] : []),
      ...(hit?.drain ? [this.drains(hit.drain)] : []),
      ...(hit?.maxHpDown ? [this.saps(hit)] : []),
      ...(hit?.sparing ? [this.t(`${GROUP}.sparing.${hit.sparing}`)] : []),
      ...(hit?.stops ? [this.t(`${GROUP}.stops`)] : []),
      ...(hit?.washes ? [this.t(`${GROUP}.washes`)] : []),
      ...(hit?.midnight
        ? [
            this.t(`${GROUP}.midnight`, {
              what: this.joined(this.save(hit.midnight)),
            }),
          ]
        : []),
      ...(hit?.later ? [this.t(`${GROUP}.later`, { harm: this.more(hit.later.damage) })] : []),
      ...this.ends(hit),
      ...(hit?.self ? [this.t(`${GROUP}.gains`, { what: this.boon(hit.self) })] : []),
      ...(isClung ? [] : festers),
    ];
    const told = hit?.gives
      ? this.joined([
          this.grown(hit.gives),
          this.boon(hit.gives),
          ...(hit.gives.conditions ?? []).map((one) => this.condition(one)),
        ])
      : '';
    const laid = told === '' ? '' : this.t(`${GROUP}.lays`, { what: told });
    const lays = laid !== '' && hit?.ifHarmed ? this.t(`${GROUP}.ifHarmed`, { what: laid }) : laid;
    const flight = hit?.conditions?.find((one) => one.flees)?.flees ?? hit?.gives?.flees;
    const flees = flight ? [this.t(`${GROUP}.${FLIGHT_WORDS[flight === true ? 'safe' : flight]}`)] : [];
    const tied = hit?.conditions?.some((one) => one.whileUp) ? [this.t(`${GROUP}.whileUp`)] : [];
    const only = hit?.conditions?.find((one) => one.oneOf)?.oneOf;
    const held = only ? [this.t(`${GROUP}.oneOf.${only}`)] : [];
    const grip = hit?.conditions?.find((one) => one.most !== undefined);
    const most = grip ? [this.t(`${GROUP}.${grip.bulky ? 'mostBulky' : 'most'}`, { most: grip.most })] : [];
    const goes = hit?.conditions?.some((one) => one.carried) ? [this.t(`${GROUP}.carried`)] : [];
    const shared = hit?.conditions?.some((one) => one.shares) ? [this.t(`${GROUP}.shares`)] : [];
    const pulled = hit?.conditions?.some((one) => one.escapes?.others === 'pull') ? [this.t(`${GROUP}.pulled`)] : [];
    const said = [
      ...this.harmed(hit?.damage),
      ...(isClung ? festers : []),
      ...given,
      ...most,
      ...goes,
      ...shared,
      ...pulled,
      ...this.tied(hit, lays),
      ...flees,
      ...held,
      ...tied,
      ...out,
    ].filter((one) => one !== '');
    return [
      ...said,
      ...(hit?.kindsMore ? [this.kindsMore(hit.kindsMore, said.length === 0)] : []),
      ...(hit?.sizedMore ? [this.sizedMore(hit.sizedMore, said.length === 0)] : []),
      ...(hit?.keenMore ? [this.keenMore(hit.keenMore)] : []),
      ...(hit?.charged ? [this.charged(hit.charged)] : []),
    ];
  }

  /** Things of a creature's that something has corrode, by what they are made of where not any will do. */
  private madeOf({ things, made }: Corroding): string {
    const what = things.map((one) => this.t(`${GROUP}.thing.${one}`)).join(this.or);
    return made ? this.t(`${GROUP}.madeOf.${made}`, { what }) : what;
  }

  /** How an effect takes one out of the fight: for as long as its spell lasts, or till a time told. */
  private takenOut(gone: NonNullable<HitEffect['gone']>): string {
    const what = this.t(`${GROUP}.takesOut`);
    return gone === true ? what : this.t(`${GROUP}.laid`, { what, how: this.till({ until: gone }) });
  }

  /** How something takes one inside of a creature, and all it is to be in there (see `Swallowing`). */
  private swallowed(asked: Swallowing): string {
    const { ifHeld, noLarger, most, large, conditions = [], gives, damage, at = 'start', once, upset } = asked;
    const { exit, bars, rooted, clear, escape, escapes } = asked;
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.swallowed.${key}`, params);
    const what = this.joined([...conditions.map((one) => this.condition(one)), gives ? this.boon(gives) : '']);
    const parts = [
      ...(ifHeld ? [said('ifHeld')] : []),
      ...(noLarger ? [this.t(`${GROUP}.noLarger`, { size: this.size(noLarger) })] : []),
      ...(what === '' ? [] : [said('under', { what })]),
      said('apart'),
      ...(rooted ? [said('rooted')] : []),
      ...(damage ? [said(once ? 'harmOnce' : `harm.${at}`, { harm: this.more(damage) })] : []),
      ...(upset ? [said('upset', upset)] : []),
      ...(exit === undefined ? [] : [said('exit', { feet: exit })]),
      ...(escape === undefined ? [] : [said('escape', { dc: escape })]),
      ...(escapes?.others === 'pull' ? [this.t(`${GROUP}.pulled`)] : []),
      ...(escapes?.others === 'reach' ? [said('pulls')] : []),
      ...(escapes?.stings
        ? [said(escapes.stings.ifFreed ? 'stingsFreed' : 'stings', { harm: this.more(escapes.stings.damage) })]
        : []),
      ...(most === undefined ? [] : [said(large === undefined ? 'most' : 'mostLarge', { most })]),
      ...(bars ? [said('bars', { what: this.joined(bars.map((one) => this.action(one))) })] : []),
    ];
    return said(clear ? 'engulfs' : 'swallows', { how: this.joined(parts) });
  }

  /** The harm an effect deals: what it deals to all, and then each roll made or changed only where something holds. */
  private harmed(rolls: readonly DamageRoll[] = []): string[] {
    const isPlain = ({ when, instead, vs, not }: DamageRoll): boolean => !when && !instead && !vs && !not;
    const plain = rolls.filter(isPlain).map((one) => this.harm(one));
    return [
      ...(plain.length > 0 ? [plain.join(this.t(`${GROUP}.plus`))] : []),
      ...rolls
        .filter((one) => !isPlain(one))
        .map((one) =>
          this.t(`${GROUP}.${one.instead ? 'instead' : 'besides'}`, { when: this.whenOf(one), harm: this.harm(one) })
        ),
    ];
  }

  /** What has to hold for a roll of harm to be made. */
  private whenOf({ when, instead, vs, not }: DamageRoll): string {
    const said = (key: string, kinds: readonly CreatureType[] = []) =>
      this.t(`${GROUP}.when.${key}`, { kinds: kinds.map((kind) => this.creatureType(kind)).join(this.or) });
    const key = when ?? instead;
    if (key) return said(key);
    return vs ? said('kinds', vs) : said('notKinds', not);
  }

  /** How far an effect sends one off, or pulls it nearer. */
  private pushed(push = 0): string[] {
    return push === 0 ? [] : [this.t(`${GROUP}.${push > 0 ? 'pushes' : 'pulls'}`, { feet: Math.abs(push) })];
  }

  /** How far at the most an effect sends one off, or pulls it nearer, as whoever does it likes. */
  private pushedUpTo({ feet, noLarger }: NonNullable<HitEffect['pushes']>): string {
    const told = this.t(`${GROUP}.${feet > 0 ? 'pushesUpTo' : 'pullsUpTo'}`, { feet: Math.abs(feet) });
    return noLarger ? this.joined([this.t(`${GROUP}.noLarger`, { size: this.size(noLarger) }), told]) : told;
  }

  /** A condition as it is laid: with how one breaks loose of it, or how long it lasts, where that is told. */
  private laid(given: ConditionGiven): string {
    const what = this.condition(given.is);
    const lingers = given.lingers ? [this.t(`${GROUP}.lingers`)] : [];
    const forms = given.forms?.map((one) => this.way(one)).join(this.or);
    const how = this.joined([
      forms ? this.t(`${GROUP}.inForms`, { forms }) : '',
      ...this.escape(given),
      given.rooted ? this.t(`${GROUP}.rooted`) : '',
      ...this.ailing(given),
      this.till(given),
      ...lingers,
      ...this.breaking(given),
    ]);
    return how === '' ? what : this.t(`${GROUP}.laid`, { what, how });
  }

  /** What one under a condition does for whoever brought it: fighting for that one's side, or coming to that one. */
  private led({ sways, commanded, draws, sung, oneAtATime, mostOf = {} }: ConditionGiven): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.${key}`, params);
    const most = CREATURE_TYPES.filter((type) => mostOf[type] !== undefined).map((type) =>
      said('mostOfKind', { kind: this.creatureType(type), count: mostOf[type] })
    );
    return [
      ...(sways === true ? [said('sways')] : sways ? [said('swaysWithin', { feet: sways.within })] : []),
      ...(commanded ? [said(`commanded.${commanded}`)] : []),
      ...(draws ? [said('draws')] : []),
      ...(sung ? [said('sung')] : []),
      ...(oneAtATime ? [said('oneAtATime')] : []),
      ...(most.length > 0 ? [said('mostOf', { kinds: this.joined(most) })] : []),
    ];
  }

  /** What holds one under a condition and frees it once it is broken: how hard that is to break, or its name. */
  private breaking({ thing }: ConditionGiven): string[] {
    if (!thing) return [];
    const said = (key: string, params: Record<string, unknown>) => this.t(`${GROUP}.breaking.${key}`, params);
    if (typeof thing === 'string') return [said('named', { what: this.doing(thing) })];
    const { ac, hp, vulnerable = [], immune = [] } = thing;
    const named = (kinds: readonly DamageKind[]) => kinds.map((one) => this.damage(one)).join(said('plus', {}));
    return [
      [
        said('own', { ac, hp }),
        ...(vulnerable.length > 0 ? [said('vulnerable', { kinds: named(vulnerable) })] : []),
        ...(immune.length > 0 ? [said('immune', { kinds: named(immune) })] : []),
      ].join(said('and', {})),
    ];
  }

  /** How one breaks loose of a condition: a grip against how hard it is, anything else by the check it asks. */
  private escape({ is, escape, escapes, sticks, wrestled }: ConditionGiven): string[] {
    const stuck = sticks ? [this.t(`${GROUP}.sticks`)] : [];
    if (is === 'grappled' && wrestled) return [this.t(`${GROUP}.escapeContest`), ...stuck];
    if (is === 'grappled') return escape === undefined ? stuck : [this.t(`${GROUP}.escape`, { dc: escape }), ...stuck];
    return escapes ? this.loosened(escapes, escape) : [];
  }

  /** The checks that get one loose of what holds it, who else may make them, and what each that fails takes. */
  private loosened(escapes: Escapes, dc: number | undefined): string[] {
    const { ways, others, bites } = escapes;
    const each = ways?.map(({ ability, skill, dc: hard, bursts }) => {
      const by = skill
        ? this.t(`${GROUP}.skilled`, {
            ability: this.ability(ability),
            skill: this.skill(skill),
          })
        : this.ability(ability);
      return this.t(`${GROUP}.${bursts ? 'escapeBurst' : 'escapeWay'}`, {
        by,
        dc: hard,
      });
    });
    const bitten = bites === undefined ? '' : this.harm({ dice: `${bites}`, type: 'piercing' });
    return [
      each
        ? this.t(`${GROUP}.escapeWays`, { ways: each.join(this.or) })
        : this.t(`${GROUP}.${dc === undefined ? 'escapeOf' : 'escapeBy'}`, {
            by: this.escapeBy(escapes),
            dc,
          }),
      ...(others === 'reach' ? [this.t(`${GROUP}.escapeOthers`)] : []),
      ...(bitten ? [this.t(`${GROUP}.escapeBites`, { harm: bitten })] : []),
    ];
  }

  /** The check one breaks loose by, as `Strength (Athletics) or Dexterity`. */
  private escapeBy({ by, skilled }: Escapes): string {
    const strength = this.ability('str');
    const strong = skilled
      ? this.t(`${GROUP}.skilled`, { ability: strength, skill: this.skill('athletics') })
      : strength;
    return by === 'either' ? [strong, this.ability('dex')].join(this.or) : strong;
  }

  /** What the one who deals it regains of the damage: as much as all of it, or as the damage of one kind. */
  private drains(kind: true | 'half' | DamageKind): string {
    if (kind === 'half') return this.t(`${GROUP}.drainsHalf`);
    return kind === true ? this.t(`${GROUP}.drains`) : this.t(`${GROUP}.drainsBy`, { kind: this.damage(kind) });
  }

  /** What a blow does besides, struck after a run straight at whom it hits. */
  private charged({ moved, damage, conditions, push, then }: NonNullable<HitEffect['charged']>): string {
    const more = then ? [this.t(`${GROUP}.chargedThen`, { steps: this.stepsOf([then]) })] : [];
    return this.t(`${GROUP}.charged`, {
      feet: moved,
      what: this.joined([...this.laidBy({ damage, conditions, push }), ...more]),
    });
  }

  /**
   * What an effect makes an end of one by: killing it, dropping it to 0 hit points, at once or by the damage it deals,
   * or wearing a score of it down; and what it does in place of all the rest to one with few hit points left.
   */
  private ends(hit: HitEffect | undefined): string[] {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.${key}`, params);
    const {
      atMost,
      dies,
      drops,
      feeds,
      slays,
      dusts,
      freezes,
      absorbs,
      fells,
      lowers,
      ages,
      killsOfChallenge: cr,
    } = hit ?? {};
    const { slainRise } = hit ?? {};
    const till = lowers?.until === 'longRest' ? 'longRest' : 'shortRest';
    return [
      ...(dies ? [said('dies')] : []),
      ...(cr === undefined ? [] : [said('killsOfChallenge', { cr })]),
      ...(drops ? [said('drops')] : []),
      ...(feeds ? [said('feeds', { dice: feeds })] : []),
      ...(slays ? [said('slays')] : []),
      ...(dusts ? [said('dusts')] : []),
      ...(freezes ? [said('freezes')] : []),
      ...(absorbs ? [said('absorbs')] : []),
      ...(fells ? [said('fells', { what: this.joined(this.laidBy({ conditions: fells })) })] : []),
      ...(lowers
        ? [said('lowers', { ability: this.ability(lowers.ability), dice: lowers.dice, till: said(`lowered.${till}`) })]
        : []),
      ...(slainRise ? [this.risesSlain(slainRise)] : []),
      ...(ages ? [said('ages', ages)] : []),
      ...(atMost
        ? [said('atMost', { hp: atMost.hp, what: this.joined(this.effect(ofItsOwn(atMost.effect, hit?.kindsMore))) })]
        : []),
    ];
  }

  /** What one killed by an effect rises as, when, and under whom. */
  private risesSlain({ as, hours, led, most, notEvil, buried }: SlainRise): string {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.slainRise.${key}`, params);
    const what = this.creature({ id: as, name: as });
    return this.joined([
      buried
        ? said('buried', { what })
        : hours === undefined
          ? said('nextTurn', { what })
          : said('hours', { what, hours }),
      led ? said(most === undefined ? 'led' : 'ledMost', { count: most }) : '',
      notEvil ? said('notEvil') : '',
    ]);
  }

  /**
   * What an effect lays on one, told of a boon or a bane in `lays`: what of all it lays lies on one under a condition
   * alone, or while it has a creature fastened on it, is told of each such at once.
   */
  private tied({ conditions = [], gives, festers }: HitEffect = {}, lays: string): string[] {
    const unders = new Set(
      [...conditions, ...(gives ? [gives] : []), ...(festers ? [festers] : [])].flatMap((one) => one.while ?? [])
    );
    return [
      ...[...unders].map((tie) =>
        this.t(`${GROUP}.whileUnder`, {
          under: this.under(tie, gives),
          what: this.joined([
            ...conditions.filter((one) => one.while === tie).map((one) => this.condition(one.is)),
            gives?.while === tie ? lays : '',
            festers?.while === tie ? this.festering(festers) : '',
          ]),
        })
      ),
      gives?.while ? '' : lays,
    ];
  }

  /** What something lies on one under alone, by its name: a condition, being clung to, or the ailment it comes with. */
  private under(tie: Under, gives: BoonGiven | undefined): string {
    if (tie === 'clung') return this.t(`${GROUP}.clung`);
    return tie === 'ailing' ? this.t(`${GROUP}.ailing.${gives?.ails ?? 'disease'}`) : this.condition(tie);
  }

  /**
   * What takes of the most hit points one has: as much as the damage it took, or as the damage of one kind of that,
   * till a long rest gives them back, or a spell alone does, or as long as a disease would have them gone.
   */
  private saps({ maxHpDown: kind, maxHpKept, maxHpAs }: HitEffect): string {
    const till = this.t(`${GROUP}.sapped.${maxHpAs ?? (maxHpKept === 'over' ? 'over' : maxHpKept ? 'spell' : 'rest')}`);
    return kind === true || kind === undefined
      ? this.t(`${GROUP}.saps`, { till })
      : this.t(`${GROUP}.sapsBy`, { till, kind: this.damage(kind) });
  }

  /** What goes on harming one: when and how much, but for what does so under a condition alone, and how it ends. */
  private festers(given: Festering): string {
    const { damage, grows, kind, most, tended, healed, clings, shares, stands } = given;
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.festers.${key}`, params);
    const check = tended?.check;
    const by = check?.skill
      ? this.t(`${GROUP}.skilled`, { ability: this.ability(check.ability), skill: this.skill(check.skill) })
      : check && this.ability(check.ability);
    return this.joined([
      clings ? said('clings') : '',
      damage.length > 0 && !given.while ? this.festering(given) : '',
      shares ? this.t(`${GROUP}.shares`) : '',
      grows ? said('grows', { harm: this.festeringHarm(given) }) : '',
      most === undefined ? '' : said('most', { most }),
      tended
        ? said(`${tended.how}${tended.others ? '' : 'Self'}`) +
          (check ? said(check.dc === undefined ? 'checkAsSaved' : 'check', { by, dc: check.dc }) : '')
        : '',
      stands ? said('stands', stands) : '',
      healed ? said(healed === 'spell' ? 'healedBySpell' : 'healed') : '',
      given.asks?.made ? said('tally', { times: given.asks.made }) : '',
      this.till(given) === '' ? '' : said('lasts', { how: this.till(given) }),
      kind ? said('single') : '',
    ]);
  }

  /** What goes on harming one deals each time: when, and how much of it, or unless it saves. */
  private festering(given: Festering): string {
    const { at, loss, asks } = given;
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.festers.${key}`, params);
    const asked = asks ? { ability: this.ability(asks.save), dc: asks.dc } : {};
    return said(loss ? 'loss' : asks ? 'saved' : 'harm', {
      when: said(`at.${at ?? 'start'}`),
      harm: this.festeringHarm(given),
      ...asked,
    });
  }

  /**
   * How much something that goes on harming one takes each time: of the harm of one kind or another, or of hit points.
   */
  private festeringHarm({ damage, loss }: Festering): string {
    return loss ? damage.map(({ dice }) => dice).join('+') : damage.map((one) => this.harm(one)).join(this.or);
  }

  /** What an effect lays on a creature of some kinds: besides what it lays on all, or `alone` where that is nothing. */
  private kindsMore({ kinds, effect }: NonNullable<HitEffect['kindsMore']>, alone: boolean): string {
    return this.t(`${GROUP}.${alone ? 'kindsOnly' : 'kindsMore'}`, {
      kinds: kinds.map((kind) => this.creatureType(kind)).join(this.or),
      what: this.joined(this.effect(effect)),
    });
  }

  /**
   * What an effect does to one no larger than a size: besides what it does to all, or `alone` where that is nothing.
   */
  private sizedMore({ noLarger, effect }: NonNullable<HitEffect['sizedMore']>, alone: boolean): string {
    return this.t(`${GROUP}.${alone ? 'sizedOnly' : 'sizedMore'}`, {
      size: this.size(noLarger),
      what: this.joined(this.effect(effect)),
    });
  }

  /** What an effect does besides where its blow was struck at an advantage. */
  private keenMore({ noLarger, effect }: NonNullable<HitEffect['keenMore']>): string {
    const what = this.joined(this.effect(effect));
    return noLarger
      ? this.t(`${GROUP}.keenSized`, { size: this.size(noLarger), what })
      : this.t(`${GROUP}.keenMore`, { what });
  }

  /**
   * How what an effect lays ends before its time: by the save rolled again at the end of a turn, of each turn or of
   * each ended out of the caster's line of sight, or as one is hurt; at once as one is hurt, or another shakes it out
   * of it; or as one gets away from the caster. Nothing where none of it is.
   */
  private savedFrom(hit: HitEffect | undefined): string[] {
    const laid = [...(hit?.conditions ?? []), ...(hit?.gives ? [hit.gives] : [])];
    const given = hit?.conditions ?? [];
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.${key}`, params);
    const off = given.find((one) => one.endsOff !== undefined)?.endsOff;
    return [
      ...(laid.some((one) => one.saveEnds === 'unseen')
        ? [said('savesUnseen')]
        : laid.some((one) => one.saveEnds)
          ? [said(SAVES_AGAIN[`${laid.find((one) => one.saveEnds)?.saveEnds}`] ?? 'savesAtEnd')]
          : []),
      ...[...new Set(given.flatMap(({ onHurt }) => (onHurt ? [HURT_SAVES[`${onHurt}`]] : [])))].map((key) => said(key)),
      ...given.flatMap(({ onAfar }) => (onAfar ? [said(FAR_SAVES[onAfar])] : [])),
      ...(given.some((one) => one.onWronged) ? [said('savesOnWronged')] : []),
      ...(laid.some((one) => one.until === 'hurt') ? [said('endsHurt')] : []),
      ...(laid.some((one) => one.until === 'harmed') ? [said('endsHarmed')] : []),
      ...(laid.some((one) => one.until === 'wronged') ? [said('endsWronged')] : []),
      ...(laid.some((one) => one.shaken) ? [said('shaken')] : []),
      ...(off === undefined ? [] : [said('endsOff', { feet: off })]),
      ...(given.some((one) => one.endsUnseen) ? [said('endsUnseen')] : []),
      ...given.flatMap(({ endsBeyond }) =>
        endsBeyond === undefined ? [] : [said('endsBeyond', { feet: endsBeyond })]
      ),
    ];
  }

  /** What the one a boon is on does that ends it. */
  private endedBy({ endsOnAct }: BoonGiven): string {
    const said = (key: string, what: unknown = '') => this.t(`${GROUP}.gives.${key}`, { what });
    if (endsOnAct === undefined) return '';
    if (endsOnAct === 'any') return said('endsOnAnything');
    if (endsOnAct === 'stirs') return said('endsOnStirring');
    const deeds = endsOnAct.map((deed) =>
      deed.startsWith(USING) ? said('deed.uses', this.action(deed.slice(USING.length))) : said(`deed.${deed}`)
    );
    return said('endsOnAct', deeds.join(this.or));
  }

  private get or(): string {
    return this.t(`${GROUP}.or`);
  }

  private joined(parts: readonly string[]): string {
    const comma = this.t(`${GROUP}.comma`);
    const said = parts.filter((part) => part !== '');
    return said.length > 1 && isI18nMessage(comma) ? encodeI18nList(said, comma) : said.join(comma);
  }
}

/**
 * An effect in place of another on one with few hit points left without what it lays on some kinds of creature, where
 * that is what the other lays on them too: told of once, it goes for them all.
 */
function ofItsOwn(effect: HitEffect, told: HitEffect['kindsMore']): HitEffect {
  if (!told) return effect;
  const { kindsMore, atMost, ...rest } = effect;
  return {
    ...rest,
    ...(JSON.stringify(kindsMore) === JSON.stringify(told) ? {} : { kindsMore }),
    ...(atMost ? { atMost: { ...atMost, effect: ofItsOwn(atMost.effect, told) } } : {}),
  };
}

/** A number with its sign, nought with a plus, as the books print a modifier. */
export function signed(value: number): string {
  return value < 0 ? `${value}` : `+${value}`;
}
