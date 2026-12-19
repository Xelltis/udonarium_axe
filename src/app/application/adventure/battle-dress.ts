import type { RulesWords } from '@axe/application/adventure/rules-words';
import { CONDITION_LOOKS } from '@axe/domain/adventure/beat-look';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import type { BuffKind } from '@axe/domain/character/buff-kind';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { type DataElement, DataElementAttribute } from '@axe/domain/data/data-element';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { homeOf } from '@axe/domain/rules5e/battle';
import { GONE } from '@axe/domain/rules5e/conditions';
import { FALLEN, LOSES_ACTION, LOSES_TURN } from '@axe/domain/rules5e/harm';

/** What marks a badge of a piece as one the rules laid on it, to take off again by themselves. */
const LAID_BY_RULES = 'effect';

/** The names of what is told of by the condition it brings, or is nothing for a reader to know. */
const UNSAID: ReadonlySet<string> = new Set([FALLEN, GONE, LOSES_ACTION, LOSES_TURN, 'prone']);

/** One badge the rules have a piece wear. */
interface FightBadge {
  readonly info: string;
  readonly icon: string;
  readonly color: string;
  readonly kind: BuffKind;
}

/**
 * Has a piece show how it stands in a fight: its hit points on its sheet, whether it lies on the ground,
 * and a badge for each condition and each spell it is under, and for one of the party who goes unseen.
 * Badges somebody else gave it are left alone, and stand for one of the rules' that goes by the same name.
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
  const isOver = (row: DataElement): boolean => isLaidByRules(row) && !badges.has(row.name);
  const missing = [...badges].filter(([name]) => !worn.some((row) => row.name === name));
  if (missing.length < 1 && !worn.some(isOver)) return;
  piece.addBuffDataElement();
  piece.buffs.alter(() => {
    piece.buffs.removeWhere(isOver);
    for (const [name, { info, ...look }] of missing) {
      piece.buffs.addRound(name, info, 0, { ...look, timing: 'none' });
      piece.buffs.find(name)?.setAttribute(DataElementAttribute.RULES_FIELD, LAID_BY_RULES);
    }
  });
}

/** Takes every badge the rules gave a piece off it again. */
export function undressFighter(piece: GameCharacter): void {
  if (piece.buffs.list().some(isLaidByRules)) piece.buffs.removeWhere(isLaidByRules);
}

/** Has a piece lie down or stand up as its fighter does. */
export function layDown(piece: GameCharacter, fighter: Fighter): void {
  const downed = homeOf(fighter) === 'party' && fighter.hp <= 0 ? '1' : '';
  const prone = fighter.effects.some(({ condition }) => condition === 'prone') ? '1' : '';
  if (piece.downed !== downed) piece.downed = downed;
  if ((piece.prone || '') !== prone) piece.prone = prone;
}

function isLaidByRules(row: DataElement): boolean {
  return row.getAttribute(DataElementAttribute.RULES_FIELD) === LAID_BY_RULES;
}

/** The badges a fighter is to wear, by their names. */
function badgesOf(
  { effects, holding, hidden, id, side }: Fighter,
  isFriend: (id: string) => boolean,
  words: RulesWords
): Map<string, FightBadge> {
  const badges = new Map<string, FightBadge>();
  const add = (name: string, badge: FightBadge): void => {
    if (!badges.has(name)) badges.set(name, badge);
  };
  for (const { name, condition, boon, from } of effects) {
    for (const one of condition ? [condition] : (boon?.conditions ?? [])) {
      const look = CONDITION_LOOKS[one];
      const kind = one === 'invisible' ? 'buff' : 'debuff';
      if (look) add(words.condition(one), { info: '', icon: look.icon, color: look.color, kind });
    }
    if (condition || !boon || UNSAID.has(name)) continue;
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
  if (holding) add(words.holding(holding), { info: '', icon: '🕯️', color: 'gray', kind: 'buff' });
  return badges;
}
