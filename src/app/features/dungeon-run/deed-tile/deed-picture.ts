import type { HandUse } from '@axe/domain/rules5e/hand';
import { CALLING_THINGS } from '@axe/domain/rules5e/magic-called';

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

/** What anybody may do and what the adventurers know, by the name it goes by written as a file is named. */
const DEEDS: readonly string[] = [
  'abjure-foes',
  'action-surge',
  'adrenaline-rush',
  'bardic-inspiration',
  'breath-weapon',
  'dash',
  'disengage',
  'divine-spark-harm',
  'divine-spark-healing',
  'dodge',
  'draconic-flight',
  'dragon-wings',
  'escape',
  'help',
  'hide',
  'lands-aid',
  'lay-on-hands',
  'light-keg',
  'natures-veil',
  'patient-defense',
  'preserve-life',
  'rage',
  'sacred-weapon',
  'second-wind',
  'steady-aim',
  'step-of-the-wind',
  'tireless',
  'turn-the-unholy',
  'turn-undead',
  'vanish',
  'wholeness-of-body',
];

/** The one picture of a druid turning into a beast, whatever the beasts it may turn into by its level. */
const WILD_SHAPE = 'wild-shape';

/** What a rogue does with its cunning is what anybody does, done faster. */
const CUNNING = /^cunning-action-/;

/** Everything there is a picture of, but for the spells, of which every one the fight does has one. */
export const PICTURED = {
  weapons: Object.keys(WEAPONS),
  deeds: [...DEEDS, 'blow-far', 'blow-near', 'deed', 'end', 'items', 'scroll', 'spells', 'stand', WILD_SHAPE],
} as const;

/** The picture of what a button of the turn does, by the name of its file. */
export function deedPicture(name: string): string {
  return `${HOME}/${name}.webp`;
}

/** The picture of something there is to do between fights, and of doing it to a kind of thing or trap, or of resting so long, as that is written. */
export function exploringPicture(what: 'ambush' | 'descend' | 'open' | 'disarm' | 'rest', kind = ''): string {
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

/** Whether a deed is one there is a picture of, and words for what it does. */
export function isPicturedDeed(slug: string): boolean {
  return DEEDS.includes(slug);
}

/** The picture of something a turn offers: of the spell, the weapon or the deed, or failing that of its kind. */
export function pictureOfUse({ sort, name, scroll, isFar }: HandUse): string {
  switch (sort) {
    case 'spell':
      if (name.startsWith(`${WILD_SHAPE}-`)) return deedPicture(WILD_SHAPE);
      return deedPicture(CALLING_THINGS.includes(name) ? `items/${name}` : `spells/${name}`);
    case 'item':
      return deedPicture(scroll ? `spells/${scroll}` : `potions/${name.split('/')[0]}`);
    case 'blow':
      return deedPicture(weaponOf(name) ?? (isFar ? 'blow-far' : 'blow-near'));
    default: {
      const slug = deedSlugOf(name);
      return deedPicture(isPicturedDeed(slug) ? slug : 'deed');
    }
  }
}

function weaponOf(name: string): string | null {
  const written = name.toLowerCase();
  const found = WORDS.find(([word]) => written.includes(word));
  return found ? `weapons/${found[1]}` : null;
}
