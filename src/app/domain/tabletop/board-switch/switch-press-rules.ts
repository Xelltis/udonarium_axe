import { canSpeakInTab, ChatTabPermission } from '@axe/domain/chat/chat-tab-permission';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { answersHand } from '@axe/domain/tabletop/board-switch/switch-approach';
import {
  everySwitchAction,
  listDoesAnything,
  SwitchAction,
  SwitchDefinition,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchRequirementVerdict } from '@axe/domain/tabletop/board-switch/switch-requirement';

/**
 * Why a press came to nothing.
 *
 * `nothing` is a switch with nothing written in it, or one that does nothing but listen pressed by a
 * hand; `watching` is somebody watching the table
 * pressing a switch not left open to watchers, or any switch on a room server; `cannotSpeak` is a switch that would speak into a
 * tab the presser may not speak in; `retired` is a switch taken off the table for good; `disabled`
 * is one stopped from working until it is let work again; `spent` is one with no press left for
 * this presser; `unmet` is one asking for what the room or the presser's piece does not hold;
 * `noPiece` and `tooFar` are a switch that has to be reached, or asks something of the presser's
 * sheet, pressed by somebody with no piece on the table or with one too far from it; `unseen` is
 * one that has to be seen, pressed by somebody who cannot see it.
 */
export type SwitchRefusal =
  'nothing' | 'watching' | 'cannotSpeak' | 'retired' | 'disabled' | 'spent' | 'unmet' | 'noPiece' | 'tooFar' | 'unseen';

/** Every reason a press can be turned away, for whatever has to put each into words. */
export const SWITCH_REFUSALS: readonly SwitchRefusal[] = [
  'nothing',
  'watching',
  'cannotSpeak',
  'retired',
  'disabled',
  'spent',
  'unmet',
  'noPiece',
  'tooFar',
  'unseen',
];

/** Where the presser's piece stands from a switch that has to be reached. */
export type SwitchReach = 'near' | 'tooFar' | 'noPiece';

export interface SwitchPressState {
  definition: SwitchDefinition;
  /**
   * What this going off would do, where a line it heard sets it off, which is asked nothing about
   * hands; left out for a press, which does what the switch does either way it goes.
   */
  heard?: readonly SwitchAction[];
  role: PeerRole;
  /** The user id of whoever sets it off, for a tab only those chosen may speak in. */
  userId?: string;
  /** The tab the switch would speak into, or null where the room has none. */
  tab: ChatTabPermission | null;
  retired: boolean;
  /** Whether it has been stopped from working. */
  disabled?: boolean;
  /** Whether it has a press left for this presser. */
  hasGo?: boolean;
  /**
   * Where the presser's piece stands, for a switch that has to be reached: near enough, too far,
   * or nowhere on the table at all.
   */
  reach?: SwitchReach;
  /** Whether the presser can see the switch. */
  inSight?: boolean;
  /** How what the switch asks of the room and of the presser's piece stands. */
  requirement?: SwitchRequirementVerdict;
  /** Whether the master is trying it out, which leaves its count alone. */
  trial?: boolean;
  /**
   * Whether a room server keeps watchers from changing the table, which takes back all a switch
   * does but its lines, its count among them, so that a switch left open to watchers is not.
   */
  guestsKeptOut?: boolean;
}

/**
 * Whether this press is turned away, and why, or null where the switch may go ahead.
 *
 * The chat's own sending does not ask whether somebody may speak in a tab, since the chat window
 * asks before it sends. A switch speaks without the chat window, so it asks here instead, and a
 * switch that says anything at all is held to the tab it says it into.
 *
 * The master is not held to where a switch has to be reached from or seen from, since the master
 * is the one who set it up and looks at the whole table; whether it works now, the count and what it
 * asks for hold for the master as for anyone, bar a trial, which is not a press.
 */
export function pressRefusal(state: SwitchPressState): SwitchRefusal | null {
  const { definition } = state;
  if (state.retired) return 'retired';
  if (!state.trial && state.disabled) return 'disabled';
  const does = state.heard ?? [...definition.actions, ...definition.offActions];
  if (!listDoesAnything(does)) return 'nothing';
  if (!state.heard && !state.trial && !answersHand(definition.when)) return 'nothing';
  if (state.role === PeerRole.Guest && (state.guestsKeptOut || !definition.guests)) return 'watching';
  const speaks = everySwitchAction(does).some((action) => action.kind === 'say' && action.text.trim().length > 0);
  if (speaks && (!state.tab || !canSpeakInTab(state.tab, { role: state.role, userId: state.userId ?? '' })))
    return 'cannotSpeak';
  if (!state.trial && state.hasGo === false) return 'spent';
  if (!state.trial && state.requirement !== undefined && state.requirement !== 'met') return state.requirement;
  if (state.role === PeerRole.GameMaster) return null;
  if (definition.range > 0 && state.reach !== undefined && state.reach !== 'near') return state.reach;
  if (definition.needsSight && state.inSight === false) return 'unseen';
  return null;
}
