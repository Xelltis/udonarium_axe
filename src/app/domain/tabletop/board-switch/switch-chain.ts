import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { BoardSwitch, faceSwitchOf } from '@axe/domain/tabletop/board-switch/board-switch';
import { SwitchHostRef } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { readSwitchFace } from '@axe/domain/tabletop/board-switch/switch-face';
import { switchHostNameOf } from '@axe/domain/tabletop/board-switch/switch-host';

/** As many switches as one press may set going one after another, past the one pressed. */
export const MAX_SWITCH_CHAIN = 5;

/**
 * Whether a press that has set these switches going, the one pressed first, may set this one going
 * as well: not past the most a press may set going, and never one it has set going already, so that
 * two switches pressing each other stop rather than going round for ever.
 */
export function chainMayGoOn(chain: readonly string[], next: string): boolean {
  return chain.length <= MAX_SWITCH_CHAIN && !chain.includes(next);
}

/**
 * The switch a switch names, among the switches given: the thing it hangs on, found by where it was
 * chosen and failing that by its name, as the master knows it (`switchHostNameOf`), and the face of
 * it. Null where nothing answers, or two things go by the name.
 */
export function switchNamedBy(switches: readonly BoardSwitch[], ref: SwitchHostRef): BoardSwitch | null {
  const hosts = [...new Set(switches.map((held) => held.parent).filter((host) => host !== null))];
  const named = hosts.map((host) => ({ identifier: host.identifier, name: switchHostNameOf(host), host }));
  const found = findByReference(named, ref.identifier, ref.name)?.thing.host;
  return found ? faceSwitchOf(found, readSwitchFace(ref.face)) : null;
}
