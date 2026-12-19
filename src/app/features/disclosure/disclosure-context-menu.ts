import { TranslateFn } from '@axe/application/i18n/translate.token';
import type { DisclosureService } from '@axe/application/permission/disclosure.service';
import { ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import { Network } from '@axe/core/network/network';
import { Card } from '@axe/domain/card/card';
import {
  Disclosable,
  DisclosureMode,
  normalizeDisclosureMode,
  toggleDisclosureUserId,
} from '@axe/domain/disclosure/disclosure';
import { mayBeChosen, mayBeOffered } from '@axe/domain/peer/chosen-seat';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { heldToGameMasterByServer } from '@axe/domain/peer/server-held';
import { ownerRuledByServer } from '@axe/domain/tabletop/withheld';

/** Something that carries a disclosure setting and may be owned, written and sent to the room. */
export interface DisclosableObject extends Disclosable {
  owner?: string;
  update(): void;
}

/**
 * Who may change an object's disclosure and who owns it, and whom it may be handed to, as
 * {@link DisclosureService} answers it: the menu offers what these answers allow and decides nothing
 * of its own.
 */
export type DisclosureRules = Pick<DisclosureService, 'canEdit' | 'canSetOwner' | 'canSetOwnerTo'>;

/** A user an owner or audience choice offers, by user id and the name shown for them. */
export interface DisclosureCandidate {
  userId: string;
  name: string;
}

const CHECKED = '☑ ';
const UNCHECKED = '☐ ';

function mark(active: boolean): string {
  return active ? CHECKED : UNCHECKED;
}

function candidateName(cursor: PeerCursor): string {
  return cursor.name || cursor.userId.slice(0, 6);
}

/**
 * What to say when nobody is there to choose: that those not logged in can't be chosen, when a connected seat
 * was left out for that, and otherwise that no other player is there.
 */
export function noCandidatesKey(): string {
  const leftOut = Network.instance.peerContexts.some((context) => {
    const cursor = PeerCursor.findByPeerId(context.peerId);
    return cursor !== null && !cursor.isMine && !mayBeChosen(cursor);
  });
  return leftOut ? 'feature.disclosure.noLoggedInPlayers' : 'feature.disclosure.noPlayers';
}

function audienceCandidates(object: DisclosableObject): DisclosureCandidate[] {
  const result: DisclosureCandidate[] = [];
  for (const context of Network.instance.peerContexts) {
    const cursor = PeerCursor.findByPeerId(context.peerId);
    if (!cursor || cursor.isMine || cursor.isGameMaster || !mayBeOffered(cursor, object.disclosureUserIds)) continue;
    result.push({ userId: cursor.userId, name: candidateName(cursor) });
  }
  return result;
}

/**
 * Who an owner choice offers, the right-click menu's and the sheet's alike: this user first, then
 * every other connected user who may be chosen or owns the object now, each named by their cursor or
 * a short id.
 *
 * A room server lets anyone but the game master take a note or a die nobody owns for themselves
 * alone, and a card only for themselves or nobody, so there it offers only this user for those,
 * besides the owner the object has now. Who owns anything else is left free.
 */
export function ownerCandidates(object: DisclosableObject): DisclosureCandidate[] {
  const result: DisclosureCandidate[] = [];
  const myCursor = PeerCursor.myCursor;
  if (myCursor) result.push({ userId: myCursor.userId, name: candidateName(myCursor) });
  const owner = object.owner ?? '';
  if (heldToGameMasterByServer() && ownerRuledByServer(object) && (!owner || object instanceof Card)) {
    const holder = owner && owner !== myCursor?.userId ? PeerCursor.findByUserId(owner) : null;
    if (holder) result.push({ userId: holder.userId, name: candidateName(holder) });
    return result;
  }
  for (const context of Network.instance.peerContexts) {
    const cursor = PeerCursor.findByPeerId(context.peerId);
    if (!cursor || cursor.isMine || !mayBeOffered(cursor, [owner])) continue;
    result.push({ userId: cursor.userId, name: candidateName(cursor) });
  }
  return result;
}

/**
 * The disclosure and owner entries appended to a piece's right-click menu.
 *
 * Whoever `rules` lets change the piece's disclosure gets a submenu of who can see it: everyone,
 * chosen players (listing the connected players who are not game masters) or the game master only.
 * Whoever `rules` lets change its owner, the game master, its owner or a seat that may claim it, gets
 * a submenu to set its owner, offering only those `rules` lets it be handed to, with the owner it has
 * now shown, and not to be picked, where it may not be handed back to them. Every choice writes the
 * piece and sends it to the room. Gives an empty list when neither applies, and otherwise leads with a
 * separator.
 *
 * `clearOwner`, where given, takes the place of plainly clearing the owner: a die kept to a seat is
 * shown through the dice service, which says the face it shows in the chat.
 */
export function buildDisclosureContextMenu(
  object: DisclosableObject,
  t: TranslateFn,
  rules: DisclosureRules,
  clearOwner?: () => void
): ContextMenuAction[] {
  const ownerUserId = object.owner ?? '';
  const canEdit = rules.canEdit(object);
  const canSetOwner = rules.canSetOwner(object);
  if (!canEdit && !canSetOwner) return [];

  const entries: ContextMenuAction[] = [];

  if (canEdit) {
    const mode = normalizeDisclosureMode(object.disclosureMode);
    const selectedSubActions: ContextMenuAction[] = audienceCandidates(object).map((peer) => ({
      name: mark(object.disclosureUserIds.includes(peer.userId)) + peer.name,
      action: () => {
        object.disclosureUserIds = toggleDisclosureUserId(object.disclosureUserIds, peer.userId);
        object.disclosureMode = DisclosureMode.Selected;
        object.update();
      },
    }));
    if (!selectedSubActions.length) {
      selectedSubActions.push({ name: t(noCandidatesKey()), enabled: false });
    }

    entries.push({
      name: t('feature.disclosure.label'),
      subActions: [
        {
          name: mark(mode === DisclosureMode.All) + t('feature.disclosure.all'),
          action: () => {
            object.disclosureMode = DisclosureMode.All;
            object.update();
          },
        },
        {
          name: mark(mode === DisclosureMode.Selected) + t('feature.disclosure.selected'),
          subActions: selectedSubActions,
        },
        {
          name: mark(mode === DisclosureMode.GameMaster) + t('feature.disclosure.gmOnly'),
          action: () => {
            object.disclosureMode = DisclosureMode.GameMaster;
            object.update();
          },
        },
      ],
    });
  }

  if (canSetOwner) {
    const choice = (userId: string, name: string, give: () => void): ContextMenuAction[] => {
      const held = ownerUserId === userId;
      if (!rules.canSetOwnerTo(object, userId)) return held ? [{ name: mark(true) + name, enabled: false }] : [];
      return [
        {
          name: mark(held) + name,
          action: () => {
            if (rules.canSetOwnerTo(object, userId)) give();
          },
        },
      ];
    };
    entries.push({
      name: t('feature.disclosure.owner'),
      subActions: [
        ...choice('', t('feature.disclosure.ownerNone'), () => {
          if (clearOwner) {
            clearOwner();
            return;
          }
          object.owner = '';
          object.update();
        }),
        ...ownerCandidates(object).flatMap((peer) =>
          choice(peer.userId, peer.name, () => {
            object.owner = peer.userId;
            object.update();
          })
        ),
      ],
    });
  }

  return [ContextMenuSeparator, ...entries];
}

/** A box ticked where something holds for every one of the things given, filled where for some alone, and empty where for none. */
function bulkMark<T>(things: readonly T[], holds: (thing: T) => boolean): string {
  const holding = things.filter((thing) => holds(thing)).length;
  if (holding === 0) return UNCHECKED;
  return holding === things.length ? CHECKED : '■ ';
}

/** Every candidate any of the things offers, each once, in the order they are first offered. */
function candidatesOfAll(
  things: readonly DisclosableObject[],
  candidatesOf: (thing: DisclosableObject) => DisclosureCandidate[]
): DisclosureCandidate[] {
  const seen = new Map<string, DisclosureCandidate>();
  for (const thing of things) {
    for (const candidate of candidatesOf(thing)) {
      if (!seen.has(candidate.userId)) seen.set(candidate.userId, candidate);
    }
  }
  return [...seen.values()];
}

/**
 * The disclosure and owner entries of the menu of a selection, for the things among it that carry a
 * disclosure: what {@link buildDisclosureContextMenu} offers for one, each to be set for all of them
 * at once, passing over every one `rules` does not let this seat change, or hand to the one chosen.
 * A choice is ticked where it holds for every one of them, and filled where it holds for some alone; a
 * press sets it for all of them, and a player chosen to see what every one holds is let go of by all.
 * Empty where neither applies to any of them.
 *
 * `clearOwnerOf` answers, for a thing whose owner is not plainly cleared, what takes the place of that:
 * a die kept to a seat is shown through the dice service, which says the face it shows in the chat.
 */
export function buildBulkDisclosureContextMenu(
  objects: readonly DisclosableObject[],
  t: TranslateFn,
  rules: DisclosureRules,
  clearOwnerOf: (object: DisclosableObject) => (() => void) | undefined = () => undefined
): ContextMenuAction[] {
  const editable = objects.filter((object) => rules.canEdit(object));
  const ownable = objects.filter((object) => rules.canSetOwner(object));
  const entries: ContextMenuAction[] = [];

  if (editable.length > 0) {
    const modeOf = (object: DisclosableObject) => normalizeDisclosureMode(object.disclosureMode);
    const setMode = (mode: DisclosureMode) => () => {
      for (const object of editable) {
        if (modeOf(object) === mode) continue;
        object.disclosureMode = mode;
        object.update();
      }
    };
    const modeEntry = (mode: DisclosureMode, key: string): ContextMenuAction => ({
      name: bulkMark(editable, (object) => modeOf(object) === mode) + t(key),
      action: setMode(mode),
    });
    const selectedSubActions: ContextMenuAction[] = candidatesOfAll(editable, audienceCandidates).map((peer) => {
      const sees = (object: DisclosableObject) =>
        modeOf(object) === DisclosureMode.Selected && object.disclosureUserIds.includes(peer.userId);
      return {
        name: bulkMark(editable, sees) + peer.name,
        action: () => {
          const letGo = editable.every(sees);
          for (const object of editable) {
            if (letGo) {
              object.disclosureUserIds = toggleDisclosureUserId(object.disclosureUserIds, peer.userId);
            } else if (!sees(object)) {
              if (!object.disclosureUserIds.includes(peer.userId)) {
                object.disclosureUserIds = toggleDisclosureUserId(object.disclosureUserIds, peer.userId);
              }
              object.disclosureMode = DisclosureMode.Selected;
            } else continue;
            object.update();
          }
        },
      };
    });
    if (!selectedSubActions.length) {
      selectedSubActions.push({ name: t(noCandidatesKey()), enabled: false });
    }
    entries.push({
      name: t('feature.disclosure.label'),
      subActions: [
        modeEntry(DisclosureMode.All, 'feature.disclosure.all'),
        {
          name:
            bulkMark(editable, (object) => modeOf(object) === DisclosureMode.Selected) +
            t('feature.disclosure.selected'),
          subActions: selectedSubActions,
        },
        modeEntry(DisclosureMode.GameMaster, 'feature.disclosure.gmOnly'),
      ],
    });
  }

  if (ownable.length > 0) {
    const choice = (userId: string, name: string, give: (object: DisclosableObject) => void): ContextMenuAction[] => {
      const holds = (object: DisclosableObject) => (object.owner ?? '') === userId;
      const label = bulkMark(ownable, holds) + name;
      const givable = ownable.filter((object) => rules.canSetOwnerTo(object, userId));
      if (givable.length < 1) return ownable.some(holds) ? [{ name: label, enabled: false }] : [];
      return [
        {
          name: label,
          action: () => {
            for (const object of givable) {
              if (!holds(object) && rules.canSetOwnerTo(object, userId)) give(object);
            }
          },
        },
      ];
    };
    entries.push({
      name: t('feature.disclosure.owner'),
      subActions: [
        ...choice('', t('feature.disclosure.ownerNone'), (object) => {
          const clearOwner = clearOwnerOf(object);
          if (clearOwner) {
            clearOwner();
            return;
          }
          object.owner = '';
          object.update();
        }),
        ...candidatesOfAll(ownable, ownerCandidates).flatMap((peer) =>
          choice(peer.userId, peer.name, (object) => {
            object.owner = peer.userId;
            object.update();
          })
        ),
      ],
    });
  }

  return entries;
}
