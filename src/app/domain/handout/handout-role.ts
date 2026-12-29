import type { Attributes } from '@axe/core/sync/attributes';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectSerializer, type SavedAttributes } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { parseAttributesKeepingIdentifier, toAttributesKeepingIdentifier } from '@axe/core/sync/persisted-identifier';
import { type HandoutKept, isAnythingKept, NOTHING_KEPT, readKept } from '@axe/domain/handout/handout-kept';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** As many letters as each thing of a role may have. */
export const HANDOUT_LENGTHS = { name: 40, words: 8000 } as const;

/** What a save writes what only the game master holds of a role under, one name for each part. */
const KEPT_WORDS = 'keptWords';
const KEPT_IMAGE = 'keptImageIdentifier';
const KEPT_REST = 'keptRest';
const KEPT_NAMES: ReadonlySet<string> = new Set([KEPT_WORDS, KEPT_IMAGE, KEPT_REST]);

/**
 * A role of a scenario with what is handed to whoever plays it: its front, which everybody may read, and its back, for
 * its player and the game master alone.
 *
 * What is synced is what everybody may know: the front, who has the role, and that it has a back. The back itself, what
 * goes with the role and who it is meant for are `kept`, which no sync carries: it is held by the seats that may know it
 * and sent from one to another (see `HandoutService`). A save writes it at the game master's seat alone.
 */
@SyncObject('handout-role')
export class HandoutRole extends GameObject {
  @SyncVar() name: string = '';
  @SyncVar() front: string = '';
  @SyncVar() imageIdentifier: string = '';
  @SyncVar() order: number = 0;
  /** The user who has the role, or empty for nobody, and the name they went by. */
  @SyncVar() seat: string = '';
  @SyncVar() seatName: string = '';
  /** When it was handed over, in milliseconds since the epoch; 0 until it is. */
  @SyncVar() dealtAt: number = 0;
  @SyncVar() hasBack: boolean = false;
  /** Whether the back was told to everybody, and what it said. */
  @SyncVar() isTold: boolean = false;
  @SyncVar() told: string = '';
  @SyncVar() toldImageIdentifier: string = '';
  /** Whether those who play may take the role for themselves. */
  @SyncVar() isOpen: boolean = false;

  /** What only some seats may know of it, held here where this is one of them; null where it is not, or not yet. */
  kept: HandoutKept | null = null;

  get isDealt(): boolean {
    return this.seat !== '' && Number(this.dealtAt) > 0;
  }

  toAttributes(): Attributes {
    const attributes = toAttributesKeepingIdentifier(this);
    const { kept } = this;
    if (!kept || !isAnythingKept(kept) || !PeerCursor.isMyselfGameMaster) return attributes;
    const { back, image, ...rest } = kept;
    return { ...attributes, [KEPT_WORDS]: back, [KEPT_IMAGE]: image, [KEPT_REST]: JSON.stringify(rest) };
  }

  parseAttributes(attributes: SavedAttributes): void {
    parseAttributesKeepingIdentifier(
      this,
      only(attributes, (name) => !KEPT_NAMES.has(name))
    );
    const kept = only(attributes, (name) => KEPT_NAMES.has(name));
    if (kept.getAttributeNames().length > 0) this.kept = keptWrittenIn(kept);
  }

  /** Takes over what is kept of the role, as another seat handed it. */
  hold(kept: unknown): void {
    this.kept = readKept(kept) ?? NOTHING_KEPT;
  }

  /** Every role of the room, in the order of the list. */
  static all(): HandoutRole[] {
    return ObjectStore.instance
      .getObjects(HandoutRole)
      .sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0) || (a.identifier < b.identifier ? -1 : 1));
  }

  static nextOrder(): number {
    return HandoutRole.all().reduce((last, role) => Math.max(last, Number(role.order) || 0), 0) + 1;
  }
}

/** Those attributes of a saved thing whose names are wanted. */
function only(attributes: SavedAttributes, isWanted: (name: string) => boolean): SavedAttributes {
  return {
    getAttributeNames: () => attributes.getAttributeNames().filter(isWanted),
    getAttribute: (name) => attributes.getAttribute(name),
  };
}

/** What a save keeps of a role for the game master alone, read as any attribute of a save is. */
function keptWrittenIn(attributes: SavedAttributes): HandoutKept {
  const written = { [KEPT_WORDS]: '', [KEPT_IMAGE]: '', [KEPT_REST]: '' };
  ObjectSerializer.parseAttributes(written, attributes);
  return (
    readKept({ ...restIn(written[KEPT_REST]), back: written[KEPT_WORDS], image: written[KEPT_IMAGE] }) ?? NOTHING_KEPT
  );
}

function restIn(written: string): object {
  try {
    const rest: unknown = JSON.parse(written);
    return typeof rest === 'object' && rest !== null ? rest : {};
  } catch {
    return {};
  }
}
