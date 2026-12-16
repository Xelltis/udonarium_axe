import { DestroyRef, inject, Injectable } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { TransientPlacementService } from '@axe/application/tabletop/transient-placement.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { castGroundMark, gatheredNames } from '@axe/domain/tabletop/cast-place/cast-notice';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/** How long this seat's changes have to have been still before what came of them is said. */
const STILL_MS = 600;

/**
 * Says in the chat who came into the scene and who left it by what this seat moved, one line for all it
 * moved together, where the room sends notices of the kind `cast`.
 *
 * What another seat moved that seat says. Nothing is said where who is in the scene changed with its
 * places or its table rather than with the pieces, of a piece made or taken away, of a part of another
 * piece, or of one in stealth or put out of sight.
 */
@Injectable({ providedIn: 'root' })
export class CastNoticeService {
  private readonly objectStore = inject(ObjectStore);
  private readonly castPlaces = inject(CastPlaceService);
  private readonly transient = inject(TransientPlacementService);
  private readonly names = inject(PieceNameService);
  private readonly chat = inject(ChatMessageService);

  /** Whether each piece was in the scene when this seat last looked, and what the places were like then. */
  private inScene = new Map<string, boolean>();
  private ground = '';
  /** The pieces this seat changed since. */
  private readonly touched = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    inject(ObjectChangeService).objectChanged$.subscribe((event) => {
      switch (event.aliasName) {
        case GameCharacter.aliasName:
          this.heard(event.identifier, event.isSendFromSelf);
          break;
        case WhiteBoard.aliasName:
        case GameTable.aliasName:
        case TableSelecter.aliasName:
          this.wait();
          break;
      }
    }, destroyRef);
    destroyRef.onDestroy(() => {
      if (this.timer !== null) clearTimeout(this.timer);
    });
    this.startAfresh();
  }

  /**
   * Takes who is in the scene as it is now for what it was, so that nothing is said of how it came to be
   * so, as once a scene was put on or put back.
   */
  startAfresh(): void {
    this.touched.clear();
    this.look(new Set());
    this.ground = this.groundNow();
  }

  /**
   * Has nothing said of who comes into the scene or leaves it by `change`, as by the places being put in
   * order; what this seat moved before it is still said.
   */
  quietly(change: () => void): void {
    const moved = new Set(this.touched);
    change();
    this.look(moved);
  }

  /** Takes who is in the scene as it is now for what it was, but for some pieces it was looked at for before. */
  private look(but: ReadonlySet<string>): void {
    const inScene = new Map<string, boolean>();
    for (const piece of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      const before = but.has(piece.identifier) ? this.inScene.get(piece.identifier) : undefined;
      inScene.set(piece.identifier, before ?? this.castPlaces.isInScene(piece));
    }
    this.inScene = inScene;
  }

  private heard(identifier: string, own: boolean): void {
    if (own) {
      this.touched.add(identifier);
      this.wait();
      return;
    }
    const piece = this.objectStore.get(identifier);
    if (this.touched.has(identifier) || !(piece instanceof GameCharacter)) return;
    this.inScene.set(identifier, this.castPlaces.isInScene(piece));
  }

  private wait(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.isCarrying()) this.wait();
      else this.tell();
    }, STILL_MS);
  }

  /** Whether this seat is carrying one of those it changed, or a place, and has yet to put it down. */
  private isCarrying(): boolean {
    for (const identifier of this.transient.placed().keys()) {
      if (this.touched.has(identifier) || this.objectStore.get(identifier) instanceof WhiteBoard) return true;
    }
    return false;
  }

  private tell(): void {
    if (this.ground !== this.groundNow()) return this.startAfresh();
    const came: GameCharacter[] = [];
    const left: GameCharacter[] = [];
    for (const identifier of this.touched) {
      const piece = this.objectStore.get(identifier);
      const before = this.inScene.get(identifier);
      if (!(piece instanceof GameCharacter)) {
        this.inScene.delete(identifier);
        continue;
      }
      const now = this.castPlaces.isInScene(piece);
      this.inScene.set(identifier, now);
      if (before === undefined || before === now || isUntold(piece)) continue;
      (now ? came : left).push(piece);
    }
    this.touched.clear();
    if (!this.castPlaces.keepsCast()) return;
    this.say('entered', came);
    this.say('left', left);
  }

  private say(what: 'entered' | 'left', pieces: readonly GameCharacter[]): void {
    if (pieces.length < 1) return;
    const names = gatheredNames(pieces.map((piece) => this.names.said(piece)));
    this.chat.sendSystemNotice('cast', encodeI18nMessage(`feature.castPlace.chat.${what}`, { names }));
  }

  private groundNow(): string {
    return castGroundMark(TableSelecter.instance.viewTable, this.castPlaces.places());
  }
}

/** Whether nobody is told of a piece coming or going: a part of another, or one in stealth or put out of sight. */
function isUntold(piece: GameCharacter): boolean {
  return piece.isWrittenAsPart || piece.stealth === '1' || piece.location.name === CONCEALED_LOCATION;
}
