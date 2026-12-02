import { type BuffKind, parseBuffKindWord } from '@axe/domain/character/buff-kind';
import {
  BuffEffectTiming,
  BuffTiming,
  isBuffEffectTimingField,
  isBuffTimingToken,
  resolveBuffEffectTiming,
  resolveBuffTiming,
} from '@axe/domain/character/buff-timing';
import { isBuffColorToken, resolveBuffColor } from '@axe/domain/character/piece-colours';

export { BUFF_COLORS, type BuffColor, isBuffColorToken, resolveBuffColor } from '@axe/domain/character/piece-colours';

export interface BuffAppearance {
  color?: string;
  icon?: string;
  timing?: BuffTiming;
  trigger?: string;
  /**
   * The moment the buff's effect moves at, where it has one of its own; empty to take it away, so the
   * effect moves as the buff is counted down again.
   */
  effectTiming?: BuffEffectTiming | '';
  /**
   * The buff a row is one of, by the name of its first row, where one buff moves several statuses a
   * row apiece; empty to take a row out of one.
   */
  group?: string;
  /**
   * Whether the buff is marked a buff or a debuff; empty to take the mark away, which leaves the
   * room's list of states to say which it is.
   */
  kind?: BuffKind | '';
}

export const DEFAULT_BUFF_COLOR = 'rgba(0,0,0,0.7)';

/**
 * Sorts tokens such as a colour name and an icon, in whichever order they come. A field written as
 * the moment the effect moves at, `発生:手番終了`, is never taken for an icon, even where its moment
 * cannot be read, and neither is a word that marks the buff a buff or a debuff, `デバフ`.
 */
export function parseBuffAppearance(tokens: readonly string[]): BuffAppearance {
  const appearance: BuffAppearance = {};
  for (const token of tokens) {
    const value = (token ?? '').trim();
    if (value.length < 1) continue;
    if (isBuffEffectTimingField(value)) {
      const effectTiming = resolveBuffEffectTiming(value);
      if (effectTiming) appearance.effectTiming = effectTiming;
      continue;
    }
    const kind = parseBuffKindWord(value);
    if (kind) {
      appearance.kind = kind;
      continue;
    }
    if (isBuffColorToken(value)) {
      appearance.color = resolveBuffColor(value);
      continue;
    }
    if (isBuffTimingToken(value)) {
      appearance.timing = resolveBuffTiming(value)!;
      continue;
    }
    if (value.startsWith('@') && value.length > 1) {
      appearance.trigger = value.slice(1);
      continue;
    }
    appearance.icon = value;
  }
  return appearance;
}
