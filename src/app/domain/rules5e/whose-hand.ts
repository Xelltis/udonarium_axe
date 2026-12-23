import type { EffectOn } from '@axe/domain/rules5e/battle';

/**
 * By whose hand somebody is played that something on it has played by a hand, by its mark: that of whoever has total
 * control of it, or, where it does what it was told in words, its own; nothing for anybody else.
 */
export function handOver(id: string, effects: readonly EffectOn[] = []): string | undefined {
  return effects.find(({ boon }) => boon?.gripped)?.from ?? (effects.some(({ boon }) => boon?.worded) ? id : undefined);
}

/**
 * Whether somebody goes by the commands it was given, or by none, and no hand plays it: one that does as whoever made it
 * commands it (see `SummonAsked.commands`), but for a turn that one decides all of.
 */
export function goesByOrders(effects: readonly EffectOn[] = []): boolean {
  return effects.some(({ heeds, order }) => heeds !== undefined && order?.does !== 'heed');
}
