import type { ChatTab } from '@axe/domain/chat/chat-tab';

/**
 * The tab beside the current one, a step either way along the tabs as listed, wrapping round at
 * either end, as Ctrl and an arrow move between them. Null where the current tab is not among them.
 */
export function tabBeside(tabs: readonly ChatTab[], current: string, direction: number): ChatTab | null {
  const index = tabs.findIndex((tab) => tab.identifier === current);
  if (index < 0) return null;
  const step = Math.sign(direction) || 1;
  return tabs[(index + step + tabs.length) % tabs.length];
}

/**
 * What a view of the chat keeps in mind of the tabs it was moved off: the tab it lost and is to go
 * back to once that is back, and whether the tab it shows is the system tab it fell back on for want
 * of a tab to talk in, as a view opened before the room's tabs have come does, rather than one the
 * reader chose. Both are forgotten once the reader picks a tab ({@link NOTHING_HELD}).
 */
export interface HeldTab {
  readonly lost: string;
  readonly fellBack: boolean;
}

/** What a view keeps in mind once the reader has picked a tab: nothing. */
export const NOTHING_HELD: HeldTab = { lost: '', fellBack: false };

/**
 * The tab a view of the chat shows as the tabs in view change: the one it was showing when that went
 * away, the one `held` has lost, once it is back, as a tab set aside for a join comes back once the
 * room hands it over; else the one it shows, where it is still in view, unless that is the system tab
 * it fell back on, having lost a tab or found no other, and a tab to talk in has come since; else the
 * first tab to talk in, the system tab being kept for when there is no other; else none.
 */
export function tabToShow(visible: readonly ChatTab[], current: string, held: HeldTab): string {
  const { lost, fellBack } = held;
  if (lost && visible.some((tab) => tab.identifier === lost)) return lost;
  const talk = visible.find((tab) => !tab.isSystemTab);
  const shown = visible.find((tab) => tab.identifier === current);
  if (shown && !((lost || fellBack) && shown.isSystemTab && talk)) return current;
  return (talk ?? visible[0])?.identifier ?? '';
}

/**
 * Where a view of the chat stands once the tabs in view change: the tab it shows, by
 * {@link tabToShow}, and what it keeps in mind after. The tab it was showing is remembered as lost
 * when it goes away or out of view with none remembered already, and forgotten once it is gone back
 * to; the system tab is taken as fallen back on where the view moved onto it, or stays on it having
 * fallen back on it before.
 */
export function keptTabOf(visible: readonly ChatTab[], current: string, held: HeldTab): { tab: string; held: HeldTab } {
  const lost = current && !held.lost && !visible.some((tab) => tab.identifier === current) ? current : held.lost;
  const tab = tabToShow(visible, current, { lost, fellBack: held.fellBack });
  const onSystem = visible.find((one) => one.identifier === tab)?.isSystemTab === true;
  return {
    tab,
    held: {
      lost: tab === lost ? '' : lost,
      fellBack: onSystem && tab !== lost && (held.fellBack || tab !== current),
    },
  };
}
