import { DEVICE, gearBehind } from '@axe/domain/rules5e/gear-names';
import type { HandUse } from '@axe/domain/rules5e/hand';
import { trueName } from '@axe/domain/rules5e/item-names';
import { wholeOfPart } from '@axe/domain/rules5e/item-stores';
import { CALLING_THINGS } from '@axe/domain/rules5e/magic-called';
import { GEAR } from '@axe/domain/rules5e/magic-gear';
import { isMagicArm, itemBehind } from '@axe/domain/rules5e/magic-items';
import { VIALS } from '@axe/domain/rules5e/poison-vials';
import { itemOfBlow, UNARMED } from '@axe/domain/rules5e/weapons';

const HOME = './assets/images/deeds';

/**
 * The weapons there are pictures of, by the words one may be written with. The name of a blow is whatever
 * whoever made the adventurer called it, so the longest of these found in it is what it is taken for.
 */
const WEAPONS: Readonly<Record<string, string>> = {
  battleaxe: 'battleaxe|バトルアックス|戦斧|axe|斧',
  bite: 'bite|fang|噛みつき|かみつき|牙',
  blowgun: 'blowgun|吹き矢',
  claws: 'claw|talon|爪',
  club: 'club|クラブ|こん棒|棍棒',
  dagger: 'dagger|knife|ダガー|ナイフ|短剣|短刀',
  dart: 'dart|ダート|投げ矢|手裏剣',
  flail: 'flail|フレイル',
  glaive: 'glaive|グレイブ|薙刀|なぎなた',
  greataxe: 'greataxe|グレートアックス|大斧',
  greatclub: 'greatclub|グレートクラブ|大棍棒',
  greatsword: 'greatsword|グレートソード|大剣|両手剣',
  halberd: 'halberd|ハルバード|斧槍',
  'hand-crossbow': 'hand crossbow|ハンドクロスボウ|小型クロスボウ',
  handaxe: 'handaxe|hand axe|ハンドアックス|手斧',
  'heavy-crossbow': 'heavy crossbow|ヘビークロスボウ|ヘヴィクロスボウ|大型クロスボウ',
  javelin: 'javelin|ジャベリン|投げ槍|投槍',
  lance: 'lance|ランス|騎槍|騎兵槍',
  'light-crossbow': 'crossbow|クロスボウ|石弓|弩',
  'light-hammer': 'light hammer|ライトハンマー|小槌',
  longbow: 'longbow|ロングボウ|長弓|大弓|弓|bow',
  longsword: 'longsword|ロングソード|長剣|sword|blade|ソード|剣|刀',
  mace: 'mace|メイス|槌矛',
  maul: 'maul|モール|大槌',
  morningstar: 'morningstar|morning star|モーニングスター|星球',
  musket: 'musket|rifle|マスケット|ライフル|銃',
  net: 'net|ネット|投網|網',
  pike: 'pike|パイク|長槍',
  pistol: 'pistol|gun|ピストル|拳銃',
  quarterstaff: 'quarterstaff|staff|クォータースタッフ|スタッフ|六尺棒|杖',
  rapier: 'rapier|レイピア|細剣',
  scimitar: 'scimitar|シミター|曲刀',
  shortbow: 'shortbow|ショートボウ|短弓|小弓',
  shortsword: 'shortsword|ショートソード|小剣|脇差',
  sickle: 'sickle|シックル|鎌',
  sling: 'sling|スリング|投石',
  spear: 'spear|スピア|槍',
  trident: 'trident|トライデント|三叉槍|三つ又',
  unarmed: 'unarmed|stunning strike|punch|fist|kick|素手|朦朧の一撃|拳|パンチ|キック|蹴り',
  'war-pick': 'war pick|warpick|ウォーピック|つるはし',
  warhammer: 'warhammer|hammer|ウォーハンマー|戦槌|ハンマー|槌',
  whip: 'whip|ウィップ|ムチ|鞭',
};

/** The words above, the longest first, each with what it is of. */
const WORDS: readonly (readonly [word: string, weapon: string])[] = Object.entries(WEAPONS)
  .flatMap(([weapon, words]) => words.split('|').map((word) => [word, weapon] as const))
  .sort(([a], [b]) => b.length - a.length);

/** What anybody may do and what the adventurers know, by the name it goes by written as a file is named: what there is a picture of. */
const DEEDS: readonly string[] = [
  'abjure-foes',
  'action-surge',
  'adrenaline-rush',
  'anoint',
  'assist',
  'bardic-inspiration',
  'bare-light',
  'become-cloud',
  'bind-a-magic-weapon',
  'blink-steps',
  'break-the-bond',
  'breath-weapon',
  'breath-weapon-cone',
  'breath-weapon-line',
  'burrow',
  'burrow-under',
  'burst-open',
  'call-familiar-back',
  'cleansing-touch',
  'climb',
  'climb-down',
  'clouds-jaunt',
  'come-back-through-the-gate',
  'command-servant',
  'countercharm',
  'cover-light',
  'crawl-out',
  'crush-the-sapphire',
  'dash',
  'disarm-a-trap',
  'disengage',
  'dismiss',
  'dismiss-dragon-wings',
  'dismiss-familiar',
  'dismiss-pact-weapon',
  'dismiss-the-effect',
  'dismount',
  'divine-answer',
  'divine-intervention',
  'divine-sense',
  'divine-spark-harm',
  'divine-spark-healing',
  'dodge',
  'doff-armor',
  'doff-shield',
  'don-shield',
  'douse-the-flames',
  'draconic-flight',
  'draconic-presence',
  'drag-along',
  'dragon-wings',
  'dragon-wings-sorcery-points',
  'dress',
  'eat-goodberry',
  'eat-through',
  'eldritch-master',
  'empty-body',
  'end-charm',
  'end-concentration',
  'end-countercharm',
  'end-fey-charm',
  'end-large-form',
  'end-rage',
  'end-sacred-weapon',
  'end-the-vibrations',
  'escape',
  'extend-rage',
  'familiar-attack',
  'familiar-senses',
  'fell-glare',
  'fey-step',
  'finish-what-was-asked',
  'fires-burn',
  'first-aid',
  'fleet-step',
  'fleet-step-focus',
  'flurry-of-blows',
  'font-of-inspiration',
  'font-of-magic-points',
  'font-of-magic-spell-slot',
  'free',
  'frenzy',
  'frosts-chill',
  'gather-ammunition',
  'gaze-of-two-minds',
  'gear-acid',
  'gear-alchemists-fire',
  'gear-antitoxin',
  'gear-ball-bearings',
  'gear-basic-poison',
  'gear-bonds',
  'gear-caltrops',
  'gear-chain',
  'gear-climbers-kit',
  'gear-device',
  'gear-grappling-hook',
  'gear-healers-kit',
  'gear-holy-water',
  'gear-hunting-trap',
  'gear-iron-spikes',
  'gear-manacles',
  'gear-oil',
  'gear-perfume',
  'gear-piton',
  'gear-rope',
  'gear-silk-rope',
  'give-free-rein',
  'give-globe',
  'go-against-it',
  'grapple',
  'hand-over-berries',
  'help',
  'hide',
  'hide-in-plain-sight',
  'hills-tumble',
  'hold-up-a-mirror',
  'illusory-appearance',
  'improvised-weapon',
  'influence',
  'innate-sorcery',
  'instinctive-pounce',
  'intimidating-presence',
  'jump-down',
  'lands-aid',
  'large-form',
  'lay-globe-down',
  'lay-on-hands',
  'leave-behind',
  'leave-simulacrum-unrepaired',
  'leave-the-body',
  'leave-the-stone',
  'leave-wild-shape',
  'let-down-a-rope',
  'let-go',
  'let-saves-fail',
  'lift-sphere',
  'light-keg',
  'look-again',
  'look-away',
  'magical-cunning',
  'make-eye-ointment',
  'merge-with-shadows',
  'mount',
  'natural-recovery',
  'nature-magician',
  'natures-sanctuary',
  'natures-veil',
  'one-with-shadows',
  'order-its-next-turn',
  'order-the-guardian',
  'order-to-attack',
  'order-to-defend-itself',
  'order-to-fight',
  'order-to-guard-a-place',
  'order-to-move',
  'pact-of-the-blade',
  'patient-defense',
  'patient-defense-focus',
  'pick-a-lock',
  'pick-a-pocket',
  'pin',
  'possess-a-humanoid',
  'preserve-life',
  'primeval-awareness',
  'pull-out',
  'put-down-sphere',
  'put-light-down',
  'put-on-equipment',
  'quivering-palm',
  'radiant-burst',
  'rage',
  'ready',
  'regain-form',
  'release',
  'release-familiar',
  'remarkable-athlete',
  'repair-simulacrum',
  'return-from-the-other-plane',
  'return-to-the-container',
  'return-to-your-body',
  'rise-or-sink',
  'roll-saves-again',
  'roll-sphere',
  'rouse',
  'sacred-weapon',
  'say-it-came',
  'search',
  'second-wind',
  'shove-prone',
  'shove-push',
  'sorcery-incarnate',
  'stake-to-the-heart',
  'stand-up',
  'steady-aim',
  'step-of-the-wind',
  'step-of-the-wind-disengage',
  'step-of-the-wind-focus',
  'still-the-vibrations',
  'stillness-of-mind',
  'stonecunning',
  'stones-endurance',
  'storms-thunder',
  'study',
  'superior-defense',
  'swap-initiative',
  'tactical-shift',
  'take-berries',
  'take-globe-up',
  'take-light-up',
  'take-the-reins',
  'take-total-control',
  'tend',
  'throw-globe',
  'tireless',
  'touch-bead',
  'turn-the-unholy',
  'turn-undead',
  'use-its-own-senses',
  'use-the-doubles-senses',
  'vanish',
  'volley',
  'whirlwind-attack',
  'wholeness-of-body',
  'wild-companion',
  'wild-resurgence-spell-slot',
  'wild-resurgence-wild-shape',
];

/** The magic things there is a picture of, but for those that call something up, of which every one has one. */
export const THINGS: readonly string[] = [
  'animated-shield',
  'apparatus-of-the-crab',
  'armour-of-invulnerability',
  'bag-of-beans',
  'bag-of-devouring',
  'boots-of-speed',
  'broom-of-flying',
  'candle-of-invocation',
  'carpet-of-flying-five-by-seven',
  'carpet-of-flying-four-by-six',
  'carpet-of-flying-six-by-nine',
  'carpet-of-flying-three-by-five',
  'cloak-of-invisibility',
  'cube-of-force',
  'dancing-sword',
  'decanter-of-endless-water',
  'deck-of-illusions',
  'deck-of-many-things',
  'dimensional-shackles',
  'dragon-scale-mail',
  'efreeti-bottle',
  'eversmoking-bottle',
  'flame-tongue',
  'folding-boat',
  'gem-of-brightness',
  'gem-of-seeing',
  'hat-of-many-spells',
  'helm-of-brilliance',
  'horn-of-blasting',
  'immovable-rod',
  'instant-fortress',
  'iron-bands',
  'iron-flask',
  'lantern-of-revealing',
  'manual-of-golems',
  'marvelous-pigments',
  'mirror-of-life-trapping',
  'mysterious-deck',
  'periapt-of-health',
  'pipes-of-haunting',
  'pipes-of-the-sewers',
  'plate-armour-of-etherealness',
  'ring-of-air-elemental-command',
  'ring-of-earth-elemental-command',
  'ring-of-fire-elemental-command',
  'ring-of-invisibility',
  'ring-of-shooting-stars',
  'ring-of-the-ram',
  'ring-of-water-elemental-command',
  'ring-of-x-ray-vision',
  'robe-of-scintillating-colors',
  'robe-of-stars',
  'robe-of-useful-items',
  'rod-of-absorption',
  'rod-of-alertness',
  'rod-of-lordly-might',
  'rod-of-resurrection',
  'rod-of-rulership',
  'rod-of-security',
  'rope-of-entanglement',
  'shield-of-the-cavalier',
  'sovereign-glue',
  'sphere-of-annihilation',
  'staff-of-charming',
  'staff-of-fire',
  'staff-of-frost',
  'staff-of-healing',
  'staff-of-power',
  'staff-of-swarming-insects',
  'staff-of-the-magi',
  'staff-of-the-woodlands',
  'staff-of-thunder-and-lightning',
  'staff-of-withering',
  'sun-blade',
  'sword-of-sharpness',
  'talisman-of-pure-good',
  'talisman-of-ultimate-evil',
  'universal-solvent',
  'wand-of-binding',
  'wand-of-enemy-detection',
  'wand-of-fear',
  'wand-of-fireballs',
  'wand-of-lightning-bolts',
  'wand-of-magic-detection',
  'wand-of-magic-missiles',
  'wand-of-paralysis',
  'wand-of-polymorph',
  'wand-of-secrets',
  'wand-of-the-war-mage',
  'wand-of-web',
  'wand-of-wonder',
  'well-of-many-worlds',
  'wind-fan',
  'winged-boots',
  'wings-of-flying',
];

/** Those of them there are words of their own for, besides what is told of them by their numbers (`hand.about`). */
export const TOLD: readonly string[] = [
  'abjure-foes',
  'action-surge',
  'adrenaline-rush',
  'bardic-inspiration',
  'breath-weapon',
  'burst-open',
  'climb',
  'climb-down',
  'crawl-out',
  'dash',
  'disengage',
  'dismount',
  'divine-spark-harm',
  'divine-spark-healing',
  'dodge',
  'doff-shield',
  'don-shield',
  'draconic-flight',
  'drag-along',
  'dragon-wings',
  'end-concentration',
  'escape',
  'free',
  'give-free-rein',
  'grapple',
  'help',
  'hide',
  'jump-down',
  'lands-aid',
  'lay-on-hands',
  'leave-behind',
  'let-down-a-rope',
  'let-go',
  'light-keg',
  'look-again',
  'natures-veil',
  'patient-defense',
  'preserve-life',
  'rage',
  'rise-or-sink',
  'rouse',
  'sacred-weapon',
  'search',
  'second-wind',
  'shove-prone',
  'shove-push',
  'steady-aim',
  'step-of-the-wind',
  'study',
  'take-the-reins',
  'tend',
  'tireless',
  'turn-the-unholy',
  'turn-undead',
  'unarmed-strike',
  'vanish',
  'wholeness-of-body',
];

/** What is done just as something else is, or in place of it, by the picture it is shown with for that. */
export const SAME: Readonly<Record<string, string>> = {
  'divine-intervention-wish': 'spells/wish',
  'empty-body-astral-projection': 'spells/astral-projection',
  'fast-hands-disarm-a-trap': 'disarm-a-trap',
  'fast-hands-pick-a-lock': 'pick-a-lock',
  'gaze-of-two-minds-extend': 'gaze-of-two-minds',
  'intimidating-presence-extend': 'intimidating-presence',
  'intimidating-presence-rage': 'intimidating-presence',
  jump: 'spells/jump',
  'let-the-save-fail': 'let-saves-fail',
  'retract-wings': 'dismiss-dragon-wings',
};

/** The one picture of a druid turning into a beast, whatever the beasts it may turn into by its level. */
const WILD_SHAPE = 'wild-shape';

/** What a rogue does with its cunning is what anybody does, done faster. */
const CUNNING = /^cunning-action-/;

/** Everything there is a picture of, but for the spells, of which every one the fight does has one. */
export const PICTURED = {
  weapons: Object.keys(WEAPONS),
  deeds: [...DEEDS, 'blow-far', 'blow-near', 'deed', 'end', 'items', 'scroll', 'spells', 'stand', WILD_SHAPE],
} as const;

/** The picture of what a button of the turn does, by the name of its file, or of what is done just as it is. */
export function deedPicture(name: string): string {
  return `${HOME}/${SAME[name] ?? name}.webp`;
}

/** The picture of something there is to do between fights, and of doing it to a kind of thing or trap, or of resting so long, as that is written. */
export function exploringPicture(
  what: 'ambush' | 'descend' | 'open' | 'disarm' | 'burst' | 'batter' | 'rest' | 'shop',
  kind = ''
): string {
  const written = kind.replace(/[A-Z]/g, (capital) => `-${capital.toLowerCase()}`);
  return deedPicture(`explore/${kind ? `${what}-${written}` : what}`);
}

/** The name a deed goes by as its picture is named: `Divine Spark (Harm)` as `divine-spark-harm`, `Land's Aid` as `lands-aid`. */
export function deedSlugOf(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug.replace(CUNNING, '');
}

/** Whether a deed is one there is a picture of, its own or that of what is done just as it is. */
export function isPicturedDeed(slug: string): boolean {
  return DEEDS.includes(slug) || Object.hasOwn(SAME, slug);
}

/** Whether a deed is one there are words of their own for (see {@link TOLD}). */
export function isToldDeed(slug: string): boolean {
  return TOLD.includes(slug);
}

/** The picture of something a turn offers: of the spell, the weapon or the deed, or failing that of its kind. */
export function pictureOfUse({ sort, name, scroll, isFar }: HandUse): string {
  switch (sort) {
    case 'dismiss':
    case 'spell':
      if (name.startsWith(`${WILD_SHAPE}-`)) return deedPicture(WILD_SHAPE);
      return thingPicture(name) ?? deedPicture(`spells/${name}`);
    case 'item':
      if (itemBehind(name)?.sort === 'gear') return thingPicture(name) ?? deedPicture('items');
      return gearPicture(name) ?? deedPicture(scroll ? `spells/${scroll}` : `potions/${name.split('/')[0]}`);
    case 'blow':
      return thingStruckWith(name) ?? deedPicture(weaponOf(name) ?? (isFar ? 'blow-far' : 'blow-near'));
    case 'pickUp':
    case 'draw':
    case 'stow':
      return isMagicArm(name) ? weaponPicture(name) : (thingPicture(name) ?? weaponPicture(name));
    case 'release':
    case 'mount':
    case 'anoint':
    case 'dress':
      return deedPicture(sort);
    case 'gather':
      return deedPicture('gather-ammunition');
    case 'poise':
      return deedPicture('ready');
    default: {
      if (name === UNARMED) return weaponPicture(name);
      const slug = deedSlugOf(name);
      return isPicturedDeed(slug) ? deedPicture(slug) : (thingPicture(name) ?? deedPicture('deed'));
    }
  }
}

/**
 * The picture of something magic, by what it goes by or what a part of what it does does: its own, of those there is one
 * of, or one for all of them; nothing for what is no such thing.
 */
function thingPicture(name: string): string | undefined {
  const [written] = wholeOfPart(trueName(name)).id.split('/');
  const base = itemBehind(name)?.base ?? written;
  if (!Object.hasOwn(GEAR, base) && itemBehind(name) === null) return undefined;
  return deedPicture([...CALLING_THINGS, ...THINGS].includes(base) ? `items/${base}` : 'items');
}

/** The picture of something magic one strikes with that is no weapon, or nothing where a blow is with none of those. */
function thingStruckWith(name: string): string | undefined {
  const id = itemOfBlow(name) ?? wholeOfPart(name).id;
  return isMagicArm(id) ? undefined : thingPicture(id);
}

/**
 * The picture of the gear something is done with, by what that goes by (see `gearName`): of the very thing as
 * `gear-` and its id where there is one, of the weapon it is, or of what a party carries; one for all poisons in a vial,
 * and one for all clockwork; nothing for what is no gear.
 */
function gearPicture(name: string): string | undefined {
  const { id } = gearBehind(name) ?? {};
  if (id === undefined) return undefined;
  if (Object.hasOwn(WEAPONS, id)) return deedPicture(`weapons/${id}`);
  const kind = Object.hasOwn(VIALS, id) ? 'basic-poison' : id.startsWith(DEVICE) ? 'device' : id;
  return deedPicture(isPicturedDeed(`gear-${kind}`) ? `gear-${kind}` : 'items');
}

/** The picture of the weapon a blow is struck with, by the name of the blow, or of a blow at hand where there is none. */
export function weaponPicture(name: string): string {
  return deedPicture(weaponOf(name) ?? 'blow-near');
}

function weaponOf(name: string): string | null {
  const written = (itemOfBlow(name)?.split('/')[1] ?? name).toLowerCase();
  const found = WORDS.find(([word]) => written.includes(word));
  return found ? `weapons/${found[1]}` : null;
}
