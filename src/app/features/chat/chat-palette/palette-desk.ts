import { computed, inject, signal } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import type { ChatPaletteState } from '@axe/application/chat/chat-palette-registry.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { PaletteOrderService } from '@axe/application/chat/palette-order.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clamp } from '@axe/core/util/clamp';
import { GameCharacter } from '@axe/domain/character/game-character';
import { isOwnedByUser } from '@axe/domain/character/owned-characters';
import { crowdOf, type PaletteCrowd } from '@axe/domain/chat/palette-crowd';
import { paletteRowsOf } from '@axe/domain/chat/palette-rows';
import { holdsTargetNumber } from '@axe/domain/chat/target-number';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** What stands out on a desk as one: a piece, with the others of its kind where it is one of a crowd. */
export interface PaletteOut {
  /** The piece turned to of a crowd, or the first of it while another palette is turned to. */
  readonly piece: GameCharacter;
  /** What they are called together, and how each is told from the others; null for a piece alone. */
  readonly crowd: PaletteCrowd<GameCharacter> | null;
}

/** Whether a piece is what is out, or one of the crowd that is. */
function holds(out: PaletteOut, piece: GameCharacter | null): boolean {
  return out.piece === piece || !!out.crowd?.members.some((member) => member.piece === piece);
}

/**
 * The pieces whose palettes a window has out, and the one it is turned to: a game master moves many, and
 * turns from one to the next without choosing who speaks. Pieces of one kind, as three goblins with one
 * palette among them, are out as one, and a line is said as any of them or as them all (see `crowdOf`).
 *
 * Whose palettes are out is this window's alone, until it closes and leaves them to the next (see
 * `ChatPaletteRegistryService.leave`). A piece this seat may no longer see into, or speak as, is off the desk for as long as that holds, as one in the graveyard is.
 *
 * Made where services can be injected, as a field of the window it belongs to.
 */
export class PaletteDesk {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly disclosure = inject(DisclosureService);
  private readonly speakers = inject(ChatSpeakerService);
  private readonly concealment = inject(ConcealmentService);
  private readonly names = inject(PieceNameService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly order = inject(PaletteOrderService);

  /** The pieces whose palettes are out, as they were got out. */
  private readonly held = signal<readonly string[]>([]);
  private readonly turnedTo = signal('');

  /**
   * The piece a game master has the window speak as for as long as its palette is the one turned to, by its
   * identifier, to go on as the piece turned to next; empty while they speak as themselves or as whoever they
   * chose from the speakers, whom no palette turned to changes. Kept while the palettes are out of view, when
   * one may be got out from elsewhere.
   */
  readonly spokenAs = signal('');

  /** The crowds a line is said as every one of, rather than as the one turned to, by what they are called. */
  private readonly saidByAll = signal<ReadonlySet<string>>(new Set());

  /** Whether this seat may have the palette of a piece out: one it knows of, may see into and may speak as. */
  mayOpen(piece: GameCharacter): boolean {
    return (
      this.concealment.isKnownHere(piece) &&
      this.disclosure.canView(piece) &&
      this.speakers.maySpeakAs(piece.identifier)
    );
  }

  /** The same pieces in the order the reader has palettes stand in, those never put in order after the rest. */
  private readonly standing = computed<readonly string[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    return this.order.arrange(this.held(), (identifier) => {
      this.objectChange.fieldsVersionOf(identifier)();
      const piece = this.objectStore.get(identifier);
      return piece instanceof GameCharacter ? piece.name : '';
    });
  });

  /** The pieces whose palettes are out, in the order they stand in, each with the others of its kind. */
  readonly pieces = computed<GameCharacter[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    this.objectChange.trackMyCursor();
    return this.standing().flatMap((identifier) => {
      this.objectChange.fieldsVersionOf(identifier)();
      const piece = this.objectStore.get(identifier);
      if (!(piece instanceof GameCharacter) || piece.location.name === 'graveyard') return [];
      return this.mayOpen(piece) ? [piece] : [];
    });
  });

  /** The piece turned to, or null while no palette is out. One gone gives way to the next, or else the one before. */
  readonly current = computed<GameCharacter | null>(() => {
    const pieces = this.pieces();
    const standing = this.standing();
    const at = standing.indexOf(this.turnedTo());
    const order = pieces.map((piece) => standing.indexOf(piece.identifier));
    const next = order.findIndex((place) => place >= at);
    return pieces.at(at < 0 ? 0 : next) ?? null;
  });

  /** What is out, in the order it stands in: each piece, or the crowd it is one of. */
  readonly out = computed<PaletteOut[]>(() => {
    const out: PaletteOut[] = [];
    const current = this.current();
    for (const piece of this.pieces()) {
      if (out.some((one) => holds(one, piece))) continue;
      const crowd = this.crowdAround(piece);
      out.push({ piece: crowd?.members.find((member) => member.piece === current)?.piece ?? piece, crowd });
    }
    return out;
  });

  /** What of it is turned to; null while nothing is out. */
  readonly turned = computed<PaletteOut | null>(() => this.out().find((one) => holds(one, this.current())) ?? null);

  /** Whether a line is said as every one of the crowd turned to. */
  readonly saysAsAll = computed(() => {
    const crowd = this.turned()?.crowd;
    return !!crowd && this.saidByAll().has(crowd.name);
  });

  /**
   * The piece a player speaks as by having its palette turned to, by its identifier: one of theirs, or one
   * nobody owns, as a palette of theirs is got out to play the piece. None for a game master, who turns
   * from the palette of one piece to another's while telling the story, and goes on speaking as they were.
   */
  readonly voice = computed<string | null>(() => {
    const piece = this.current();
    if (!piece || this.rolePermission.isGameMaster()) return null;
    return piece.owner === '' || isOwnedByUser(piece, PeerCursor.myCursor.userId) ? piece.identifier : null;
  });

  /** The pieces a line pressed is said as, by their identifiers: the one turned to, or all of its crowd. */
  readonly sayers = computed<readonly string[]>(() => {
    const turned = this.turned();
    if (!turned) return [];
    if (!turned.crowd || !this.saysAsAll()) return [turned.piece.identifier];
    return turned.crowd.members.map(({ piece }) => piece.identifier);
  });

  /**
   * Whether a line of the palettes out, a variable among them, holds a `{目標値}`: the window's box keeps
   * the room of the bar telling what it comes to for as long as one does, so that a line pressed moves
   * no other under the pointer.
   */
  readonly usesTargetNumber = computed(() =>
    this.out().some(({ piece }) => {
      const palette = piece.chatPalette;
      if (!palette) return false;
      this.objectChange.versionOf(palette.identifier)();
      return paletteRowsOf(palette.getPalette()).some(
        (row) => (row.kind === 'command' || row.kind === 'variable') && holdsTargetNumber(row.text)
      );
    })
  );

  /** Whether a piece whose palette is out has several portraits to be shown by, which a line of it has the box offer. */
  readonly usesPortraits = computed(() =>
    this.out().some(({ piece }) => {
      const portraits = piece.imageDataElement;
      if (!portraits) return false;
      this.objectChange.versionOf(portraits.identifier)();
      return portraits.children.length > 1;
    })
  );

  /** Whether the palette of a piece is out. */
  has(identifier: string): boolean {
    return this.held().includes(identifier);
  }

  /**
   * Gets the palette of a piece out, with the others of its kind on the table, and turns to it, for it to
   * say the lines. False, leaving the desk as it is, where this seat may not.
   */
  open(identifier: string): boolean {
    const piece = this.objectStore.get(identifier);
    if (!(piece instanceof GameCharacter) || !this.mayOpen(piece)) return false;
    const crowd = this.crowdAround(piece);
    const kind = crowd?.members.map((member) => member.piece.identifier) ?? [identifier];
    this.held.update((held) => {
      const beside = held.findIndex((one) => kind.includes(one));
      const at = beside < 0 ? held.length : beside + 1;
      return [...held.slice(0, at), ...kind.filter((one) => !held.includes(one)), ...held.slice(at)];
    });
    this.turnedTo.set(identifier);
    if (crowd) this.sayAsAll(crowd.name, false);
    return true;
  }

  /**
   * Turns to the palette of whoever a box speaks as, getting it out where it is not. Turned to already, it is
   * left as it stands, a crowd said as all of it among them. False where this seat may not have it out.
   */
  turnToSpeaker(identifier: string): boolean {
    return this.current()?.identifier === identifier || this.open(identifier);
  }

  /** Turns to a palette out, whoever of its crowd says its lines left as it was. */
  turnTo({ piece }: PaletteOut): void {
    this.turnedTo.set(piece.identifier);
  }

  /** Has every one of a crowd say the lines pressed, or the one turned to alone. */
  sayAsAll(crowd: string, all: boolean): void {
    this.saidByAll.update((said) => {
      const after = new Set(said);
      if (all) after.add(crowd);
      else after.delete(crowd);
      return after;
    });
  }

  /**
   * Puts the palette of a piece away, with those of the crowd it is one of; one turned to gives way to the
   * one after it, or else before it.
   */
  putAway(identifier: string): void {
    const out = this.out();
    const at = out.findIndex(
      (one) =>
        one.piece.identifier === identifier || one.crowd?.members.some(({ piece }) => piece.identifier === identifier)
    );
    const gone = new Set([identifier, ...(out[at]?.crowd?.members ?? []).map(({ piece }) => piece.identifier)]);
    if (at >= 0 && out[at] === this.turned()) {
      this.turnedTo.set((out[at + 1] ?? out[at - 1])?.piece.identifier ?? '');
    }
    this.held.update((held) => held.filter((one) => !gone.has(one)));
  }

  /**
   * Has what is out stand at a place among the rest, counted with it out of the way, and keeps the order for
   * wherever palettes stand and the next time. A crowd is moved as one.
   */
  moveTo({ piece }: PaletteOut, at: number): void {
    const out = this.out();
    const moved = out.find((one) => holds(one, piece));
    if (!moved) return;
    const rest = out.filter((one) => one !== moved);
    rest.splice(clamp(at, 0, rest.length), 0, moved);
    const pieces = rest.flatMap((one) => one.crowd?.members.map((member) => member.piece) ?? [one.piece]);
    const identifiers = pieces.map(({ identifier }) => identifier);
    // Pieces of one name are told apart by nothing but how they were got out.
    this.held.update((held) => [...identifiers, ...held.filter((one) => !identifiers.includes(one))]);
    this.order.keep(pieces.map(({ name }) => name));
  }

  /** Takes in what stood in another window, at a place among what is out here, and turns to it. False where it may not. */
  takeIn({ piece }: PaletteOut, at: number): boolean {
    if (!this.open(piece.identifier)) return false;
    const taken = this.turned();
    if (taken) this.moveTo(taken, at);
    return true;
  }

  /** Puts away every palette but one, with those of its crowd, and turns to it. */
  putOthersAway({ piece, crowd }: PaletteOut): void {
    const kind = new Set([piece.identifier, ...(crowd?.members ?? []).map((member) => member.piece.identifier)]);
    this.turnedTo.set(piece.identifier);
    this.held.update((held) => held.filter((one) => kind.has(one)));
  }

  /** Puts every palette away. */
  putAllAway(): void {
    this.held.set([]);
    this.turnedTo.set('');
  }

  /** What the desk holds, for a palette let out into a window of its own, or taken back in, to go on with. */
  state(): ChatPaletteState {
    return {
      pieces: this.held(),
      turnedTo: this.turnedTo(),
      saidByAll: [...this.saidByAll()],
      spokenAs: this.spokenAs(),
    };
  }

  /** Goes on with what another desk held. */
  takeOver(state: ChatPaletteState): void {
    this.held.set([...state.pieces]);
    this.turnedTo.set(state.turnedTo);
    this.saidByAll.set(new Set(state.saidByAll));
    this.spokenAs.set(state.spokenAs ?? '');
  }

  /** The crowd a piece is one of, among those on the table and those whose palettes are out already. */
  private crowdAround(piece: GameCharacter): PaletteCrowd<GameCharacter> | null {
    const around = this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter(
        (one) =>
          one === piece ||
          (one.location.name !== 'graveyard' &&
            (one.location.name === 'table' || this.has(one.identifier)) &&
            this.mayOpen(one))
      );
    return crowdOf(piece, around, {
      name: (one) => this.names.shown(one),
      palette: (one) => this.paletteOf(one),
    });
  }

  /** The text of the palette of a piece, read again as it is rewritten. */
  private paletteOf(piece: GameCharacter): string {
    const palette = piece.chatPalette;
    if (!palette) return '';
    this.objectChange.versionOf(palette.identifier)();
    return `${palette.value}`;
  }
}
