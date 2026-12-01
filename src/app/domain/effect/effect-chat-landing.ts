import { resourceCommandSites } from '@axe/domain/data/resource-command-words';

/**
 * Whether the effect a chat line names lands on the piece that spoke it rather than on what is aimed
 * at: the line lays, moves or takes off a buff of the speaker's own, a `&` command without the `t`
 * that aims one, and aims nothing else at anybody, by neither a `t:` nor a `t&`.
 *
 * A sweep, `&&name-`, takes a buff off every piece on the table and is no buff of the speaker's own,
 * so it says nothing of where the effect lands either.
 *
 * A line that only moves the speaker's own resources, as `:MP-3` beside the effect of the spell it
 * pays for, says nothing of where the effect lands, so that one still goes to what is aimed at.
 */
export function effectLandsOnSpeaker(text: string): boolean {
  const { resources, buffs } = resourceCommandSites(text);
  const aims = (command: string) => /^t/i.test(command);
  if (resources.some((site) => aims(site.command)) || buffs.some((site) => aims(site.command))) return false;
  return buffs.length > 0;
}
