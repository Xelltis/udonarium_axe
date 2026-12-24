import { shineBy } from '@axe/application/adventure/lamp-light';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import { CONDITION_LOOKS } from '@axe/domain/adventure/beat-look';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import type { BuffKind } from '@axe/domain/character/buff-kind';
import type { GameCharacter } from '@axe/domain/character/game-character';
import {
  pictureEffect,
  readPictureEffects,
  withPictureEffect,
  writePictureEffects,
} from '@axe/domain/character/picture-effect';
import { type DataElement, DataElementAttribute } from '@axe/domain/data/data-element';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { flies, homeOf, isDown } from '@axe/domain/rules5e/battle';
import { isEthereal, isUnderground } from '@axe/domain/rules5e/battle-ground';
import { GONE, LOSES_TURN } from '@axe/domain/rules5e/conditions';
import { DEMONIC_POSSESSION } from '@axe/domain/rules5e/demon-possession';
import { gearName } from '@axe/domain/rules5e/gear-names';
import { FALLEN, LOSES_ACTION } from '@axe/domain/rules5e/harm';
import { corrodedOf } from '@axe/domain/rules5e/wearing';

/** What marks a badge of a piece as one the rules laid on it, to take off again by themselves. */
const LAID_BY_RULES = 'effect';
/** What marks the badge of a light somebody holds, which its piece sheds for as long as it wears that. */
const LAID_BY_LAMP = 'lamp';

/** The colour the picture of one frozen to a statue takes. */
const ICE = 'blue';

/** The names of what is told of by the condition it brings, or is nothing for a reader to know. */
const UNSAID: ReadonlySet<string> = new Set([FALLEN, GONE, LOSES_ACTION, LOSES_TURN, 'prone']);

/** One badge the rules have a piece wear. */
interface FightBadge {
  readonly info: string;
  readonly icon: string;
  readonly color: string;
  readonly kind: BuffKind;
  /** What marks it as one of the rules', where that is not as any other. */
  readonly mark?: string;
}

/**
 * Has a piece show how it stands in a fight: its hit points on its sheet, whether it lies on the ground,
 * and a badge for each condition and each spell it is under, for one of the party who goes unseen, and for
 * one up off the ground, with how high, a bane to one that would fall. Badges somebody else gave it are left
 * alone, and stand for one of the rules' that goes by the same name. It sheds the light it holds, and none any more once
 * that is out of its hand; a light somebody else gave the piece is left as it is.
 */
export function dressFighter(
  piece: GameCharacter,
  fighter: Fighter,
  isFriend: (id: string) => boolean,
  words: RulesWords
): void {
  const hp = rulesFieldOf(piece, 'hp');
  if (hp) {
    if (Number(hp.value) !== fighter.maxHp) hp.value = fighter.maxHp;
    if (Number(hp.currentValue) !== fighter.hp) hp.currentValue = fighter.hp;
  }
  layDown(piece, fighter);
  const badges = badgesOf(fighter, isFriend, words);
  const worn = piece.buffs.list();
  if (fighter.lamp) shineBy(piece, fighter.lamp, piece.rotate);
  else if (piece.lightEnabled && worn.some(isOfLamp)) piece.lightEnabled = false;
  const isOver = (row: DataElement): boolean => isLaidByRules(row) && !badges.has(row.name);
  const missing = [...badges].filter(([name]) => !worn.some((row) => row.name === name));
  if (missing.length < 1 && !worn.some(isOver)) return;
  piece.addBuffDataElement();
  piece.buffs.alter(() => {
    piece.buffs.removeWhere(isOver);
    for (const [name, { info, mark = LAID_BY_RULES, ...look }] of missing) {
      piece.buffs.addRound(name, info, 0, { ...look, timing: 'none' });
      piece.buffs.find(name)?.setAttribute(DataElementAttribute.RULES_FIELD, mark);
    }
  });
}

/** Takes every badge the rules gave a piece off it again. */
export function undressFighter(piece: GameCharacter): void {
  if (piece.buffs.list().some(isLaidByRules)) piece.buffs.removeWhere(isLaidByRules);
}

/** Has a piece lie down or stand up as its fighter does. */
export function layDown(piece: GameCharacter, fighter: Fighter): void {
  const downed = isDown(fighter) || (homeOf(fighter) === 'party' && fighter.hp <= 0) ? '1' : '';
  const prone = fighter.effects.some(({ condition }) => condition === 'prone') ? '1' : '';
  if (piece.downed !== downed) piece.downed = downed;
  if ((piece.prone || '') !== prone) piece.prone = prone;
}

/** Has the picture of a piece be blue with ice, or have that off it again, its other effects staying as they are. */
export function iceOver(piece: GameCharacter, isIce: boolean): void {
  const worn = readPictureEffects(piece.pictureEffects).filter(
    ({ kind, colour }) => isIce || kind !== 'tint' || colour !== ICE
  );
  const code = writePictureEffects(
    isIce ? withPictureEffect(worn, pictureEffect('tint', ICE)) : worn,
    piece.pictureEffects
  );
  if (`${piece.pictureEffects ?? ''}` !== code) piece.pictureEffects = code;
}

function isLaidByRules(row: DataElement): boolean {
  return row.getAttribute(DataElementAttribute.RULES_FIELD) === LAID_BY_RULES || isOfLamp(row);
}

function isOfLamp(row: DataElement): boolean {
  return row.getAttribute(DataElementAttribute.RULES_FIELD) === LAID_BY_LAMP;
}

/** The badges a fighter is to wear, by their names. */
function badgesOf(fighter: Fighter, isFriend: (id: string) => boolean, words: RulesWords): Map<string, FightBadge> {
  const { effects, holding, hidden, id, side, stored, up } = fighter;
  const badges = new Map<string, FightBadge>();
  const add = (name: string, badge: FightBadge): void => {
    if (!badges.has(name)) badges.set(name, badge);
  };
  for (const { name, condition, boon, from, rides, riding, mad, sick, pulled } of effects) {
    if (sick) add(words.doing(name), { info: words.sickness(sick), icon: '🤒', color: 'orange', kind: 'debuff' });
    if (mad) add(words.doing(name), { info: words.madness(mad.of).does, icon: '🌀', color: 'purple', kind: 'debuff' });
    if (pulled) add(words.doing(name), { info: words.lured(), icon: '🗿', color: 'purple', kind: 'debuff' });
    if (name === DEMONIC_POSSESSION)
      add(words.doing(name), { info: words.haunted(), icon: '😈', color: 'purple', kind: 'debuff' });
    if (rides) add(words.doing(name), { info: words.possessed(), icon: '👻', color: 'purple', kind: 'debuff' });
    if (riding) add(words.inBody(), { info: '', icon: '👻', color: 'gray', kind: 'buff' });
    for (const one of condition ? [condition] : (boon?.conditions ?? [])) {
      const look = CONDITION_LOOKS[one];
      const kind = one === 'invisible' ? 'buff' : 'debuff';
      if (look) add(words.condition(one), { info: '', icon: look.icon, color: look.color, kind });
    }
    if (condition || !boon || sick || mad || UNSAID.has(name)) continue;
    const helps = from === id || isFriend(from);
    add(words.doing(name), {
      info: words.boon(boon),
      icon: helps ? '✨' : '🌀',
      color: helps ? 'blue' : 'purple',
      kind: helps ? 'buff' : 'debuff',
    });
  }
  if (hidden !== undefined && side === 'party') {
    const { name, info } = words.hiding(hidden);
    add(name, { info, icon: '🌘', color: 'gray', kind: 'buff' });
  }
  for (const { name, keeps } of side === 'party' ? effects : [])
    if (keeps) add(words.keeping({ name, keeps }), { info: '', icon: '📥', color: 'blue', kind: 'buff' });
  if (stored && side === 'party') add(words.stored(stored), { info: '', icon: '📥', color: 'gray', kind: 'buff' });
  if (fighter.lamp)
    add(words.doing(gearName(fighter.lamp.id)), {
      info: '',
      icon: '🔥',
      color: 'orange',
      kind: 'buff',
      mark: LAID_BY_LAMP,
    });
  if (holding) add(words.holding(holding), { info: '', icon: '🕯️', color: 'gray', kind: 'buff' });
  if (fighter.escaped?.left !== undefined) add(words.asMist(), { info: '', icon: '🌫️', color: 'gray', kind: 'buff' });
  const isBottled = effects.some(({ jarred }) => jarred);
  if (isBottled) add(words.inJar(), { info: '', icon: '🏺', color: 'purple', kind: 'debuff' });
  if (fighter.outside?.host !== undefined) add(words.inBody(), { info: '', icon: '👻', color: 'gray', kind: 'buff' });
  if (fighter.gone && !isBottled && !effects.some(({ riding }) => riding))
    add(words.elsewhere(), { info: '', icon: '🌌', color: 'purple', kind: 'debuff' });
  if (isEthereal(fighter)) add(words.onEthereal(), { info: '', icon: '👻', color: 'gray', kind: 'buff' });
  if (isUnderground(fighter)) add(words.inGround(), { info: '', icon: '🕳️', color: 'gray', kind: 'buff' });
  const corroded = corrodedOf(fighter);
  if (corroded.length > 0) add(words.corroded(corroded), { info: '', icon: '🧪', color: 'orange', kind: 'debuff' });
  if (up) {
    const isHung = !flies(fighter);
    add(words.aloft(up, isHung), { info: '', icon: '🪶', color: 'gray', kind: isHung ? 'debuff' : 'buff' });
  }
  return badges;
}
