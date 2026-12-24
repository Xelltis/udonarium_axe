import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { Spell, SummonAsked } from '@axe/domain/rules5e/rules-data';
import { waysAt } from '@axe/domain/rules5e/summons';

const GROUP = 'feature.dungeonRun.rules.casting';
/** The rounds of an hour. */
const HOUR = 600;

/** What of a call is told in words of its own, by how many come at the most as it is cast at its own level. */
function mostCalled({ summon, level }: Spell & { summon: SummonAsked }): number {
  return Math.max(1, ...waysAt(summon, level, level).map(({ count }) => count));
}

/**
 * What a spell has rise out of something, or whom it has its caster take hold of again; nothing for one that calls
 * somebody up out of nowhere.
 */
export function risingWords(t: TranslateFn, spell: Spell): string | undefined {
  const { summon, range } = spell;
  if (!summon) return undefined;
  const count = mostCalled({ ...spell, summon });
  if (summon.renews) return t(`${GROUP}.renews`, { feet: range, count, hours: Math.round((summon.lasts ?? 0) / HOUR) });
  if (summon.objects)
    return `${t(`${GROUP}.animates`, { feet: range })}${t(`${GROUP}.animatesMost.${summon.perPlus ? 'plus' : 'slot'}`, { count })}`;
  return summon.outOf && t(`${GROUP}.risesOut.${summon.outOf}`, { feet: range, count });
}

/**
 * How those a spell calls up are led, and what becomes of them once their time is over or their caller concentrates on
 * them no more; and what else their caller has of them.
 */
export function ledWords(t: TranslateFn, { summon }: Spell): string[] {
  const {
    element,
    atNight,
    commands,
    turnsOn,
    loosens,
    lasts,
    dismissed,
    sharesResistance,
    drawn,
  }: Partial<SummonAsked> = summon ?? {};
  const said = (key: string, params: Record<string, unknown> = {}): string => t(`${GROUP}.${key}`, params);
  return [
    element ? said('besideElement') : '',
    atNight ? said('atNight') : '',
    commands ? said(`commands.${commands.unbidden}`, { feet: commands.within }) : '',
    loosens ? said('loosens', { hours: Math.round((lasts ?? 0) / HOUR) }) : '',
    turnsOn ? said('turnsOn') : '',
    dismissed ? said('dismissed') : '',
    sharesResistance ? said('sharesResistance') : '',
    drawn ? said('drawn') : '',
  ].filter((one) => one !== '');
}
