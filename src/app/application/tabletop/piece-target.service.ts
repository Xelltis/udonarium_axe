import { computed, inject, Injectable } from '@angular/core';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { PartyService } from '@axe/application/party/party.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { EngagementZoneService } from '@axe/application/tabletop/engagement-zone.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import { SolidRangeService } from '@axe/application/tabletop/solid-range.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { BATTLE_SIDE_OUT, type BattleSide } from '@axe/domain/battle/battle-lineup';
import { standingBattleSide } from '@axe/domain/battle/battle-side';
import { GameCharacter } from '@axe/domain/character/game-character';
import {
  type AimBody,
  type AimCandidate,
  aimOrder,
  bodyGap,
  compareGaps,
  nextAim,
} from '@axe/domain/tabletop/aim-order';
import { RangeArea } from '@axe/domain/tabletop/range';
import { rangeCovers } from '@axe/domain/tabletop/range-coverage';
import type { Solid } from '@axe/domain/tabletop/solid/solid';
import { solidTouchesSegment } from '@axe/domain/tabletop/solid/solid-touch';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { benchIdOf } from '@axe/domain/tabletop/table-surface';
import { sideOfPiece } from '@axe/domain/tabletop/zone/zone-sides';

@Injectable({ providedIn: 'root' })
export class PieceTargetService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly uiSignal = inject(UiSignalService);
  private readonly effectTargeting = inject(EffectTargetingService);
  private readonly zones = inject(EngagementZoneService);
  private readonly vision = inject(VisionService);
  private readonly storeys = inject(StoreyViewService);
  private readonly solidRanges = inject(SolidRangeService);
  private readonly links = inject(PieceLinksService);
  private readonly place = inject(PiecePlaceService);
  private readonly parties = inject(PartyService);
  private readonly roomRules = inject(RoomRulesService);

  /**
   * The pieces on the table aimed at, read again as an aim is put on or taken off, as a piece
   * arrives or goes, and as an aimed-at piece changes, which is how it leaves the table.
   */
  readonly onTable = computed<GameCharacter[]>(() => {
    this.uiSignal.targetChange();
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const aimed: GameCharacter[] = [];
    for (const piece of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      if (!piece.targeted) continue;
      this.objectChange.versionOf(piece.identifier)();
      if (piece.isVisibleOnTable) aimed.push(piece);
    }
    return aimed;
  });

  /**
   * The pieces this seat may aim at without pressing them, as from a list of them or by a key: on the
   * table in view, in the fight, and seen by this seat. Read again as a piece arrives, goes or
   * changes, and as what this seat sees does.
   */
  readonly aimable = computed<GameCharacter[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const aimable: GameCharacter[] = [];
    for (const piece of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      this.objectChange.versionOf(piece.identifier)();
      if (this.mayAimAt(piece)) aimable.push(piece);
    }
    return aimable;
  });

  /**
   * Whether this seat may aim at a piece: one on the table in view, neither waiting on a bench nor taken
   * out of the fight, set to take aims (see `GameCharacter.isUntargetable`), and seen by this seat.
   */
  mayAimAt(piece: GameCharacter): boolean {
    return piece.isOutInPlay && piece.offField !== '1' && !piece.isUntargetable && this.vision.isTokenVisible(piece);
  }

  /**
   * Keeps a piece from every aim, or lets it be aimed at again (see `GameCharacter.setUntargetable`).
   * Kept so, it is taken out of what an effect held ready is cast at too.
   */
  setUntargetable(piece: GameCharacter, on: boolean): void {
    if (on && this.effectTargeting.isPicking()) this.effectTargeting.unpick(piece.identifier);
    piece.setUntargetable(on);
    this.uiSignal.notifyTargetChange(piece.identifier, piece.aliasName);
  }

  /**
   * The piece aims are taken from, of these in order: the first on the table in view that this seat
   * sees. A piece kept from its sight, as one in stealth, fog or darkness whose turn it is, is passed
   * over, for an order measured from it would tell where it stands.
   */
  aimedFromOf(candidates: readonly (GameCharacter | null | undefined)[]): GameCharacter | null {
    return (
      candidates.find(
        (piece): piece is GameCharacter => !!piece && piece.isVisibleOnTable && this.vision.isTokenVisible(piece)
      ) ?? null
    );
  }

  /**
   * The pieces this seat may aim at (see {@link aimable}) on the same side as a piece, the piece
   * among them where it is one of those, sides told apart as the table tells them for an engagement
   * zone: by whether a piece is a non-player one, or by party, parties that stand with one another
   * making one side (see `sideOfPiece`). Null for a piece on no side, as one in no party where sides
   * go by party.
   */
  sameSideAs(piece: GameCharacter): GameCharacter[] | null {
    const parties = this.parties
      .parties()
      .map((party) => ({ identifier: party.identifier, alliedWith: party.alliedWith }));
    const sideOf = sideOfPiece(this.roomRules.rulesFor(TableSelecter.instance.viewTable).hostilityBy, parties);
    const side = sideOf(piece);
    if (side === null) return null;
    return this.aimable().filter((other) => sideOf(other) === side);
  }

  /**
   * The side of the fight a piece is aimed at as standing on: its own, or for a part with none of its
   * own, its body's; none for a piece taken out of the lineup, a part as well. A piece with no side of its own stands on its party's, so read where signals are
   * followed, the side is read again as a party is put on another side or goes.
   */
  sideOf(piece: GameCharacter): BattleSide | null {
    this.parties.parties();
    if (piece.battleSide === BATTLE_SIDE_OUT) return null;
    const own = standingBattleSide(piece);
    if (own) return own;
    const body = this.links.bodyOf(piece);
    return body ? standingBattleSide(body) : null;
  }

  /**
   * The pieces this seat may aim at, in the order a key aims at them one at a time from a piece (see
   * `aimOrder`), measured between their bodies where they stand in the room (see `bodyReader`).
   * While an effect is held ready, only those it can be cast at, its caster kept out.
   */
  aimOrderFrom(from: GameCharacter | null): GameCharacter[] {
    const candidateOf = this.aimCandidateReader();
    const picking = this.effectTargeting.isPicking();
    const aimable = this.aimable().filter((piece) => !picking || this.effectTargeting.canPick(piece.identifier));
    const byIdentifier = new Map(aimable.map((piece) => [piece.identifier, piece]));
    return aimOrder(from ? candidateOf(from) : null, aimable.map(candidateOf))
      .map((identifier) => byIdentifier.get(identifier))
      .filter((piece): piece is GameCharacter => piece !== undefined);
  }

  /**
   * Aims at the next piece of {@link aimOrderFrom} a piece, a step on (1) or back (-1) from the one
   * aimed at now, and at it alone, as a key does over and over. With an area held ready, the step is
   * from the piece it is centred on, as every piece it takes in is aimed at. Answers the piece aimed at, or null
   * where there is none.
   */
  aimNext(from: GameCharacter | null, step: 1 | -1): GameCharacter | null {
    const order = this.aimOrderFrom(from);
    const epicenter = this.effectTargeting.isPicking() ? this.effectTargeting.epicenter() : '';
    const aimed = new Set(
      epicenter ? [epicenter] : order.filter((piece) => piece.targeted).map((piece) => piece.identifier)
    );
    const nextIdentifier = nextAim(
      order.map((piece) => piece.identifier),
      aimed,
      step
    );
    const next = order.find((piece) => piece.identifier === nextIdentifier) ?? null;
    if (next) this.setOnly([next]);
    return next;
  }

  private aimCandidateReader(): (piece: GameCharacter) => AimCandidate {
    const bodyOf = this.bodyReader();
    return (piece) => ({
      identifier: piece.identifier,
      ...bodyOf(piece),
      side: this.sideOf(piece),
      whole: this.links.bodyOf(piece)?.identifier ?? piece.identifier,
    });
  }

  /**
   * Reads the body of each piece where it stands in the room now (see `PiecePlaceService.bodyAt`), a
   * piece in an engagement zone at the zone's centre, every way a piece is aimed at or taken in by a
   * range reading the same body.
   */
  private bodyReader(): (piece: GameCharacter) => AimBody {
    const reading = this.zones.reading();
    return (piece) => this.place.bodyAt(piece, reading.pointOf(piece));
  }

  /**
   * Takes the aim off a piece, as from the list of pieces to aim at: off what an effect held ready is
   * cast at too, without centring an area on it.
   */
  letGo(piece: GameCharacter): void {
    if (this.effectTargeting.isPicking()) this.effectTargeting.unpick(piece.identifier);
    this.drop([piece]);
  }

  /**
   * Aims at a piece or takes the aim off it. While an effect is held ready, the aim is what it is cast
   * at, so the piece is taken as a press of it would be (see `EffectTargetingService.press`). One waiting
   * on a bench takes no aim.
   */
  toggle(piece: GameCharacter): void {
    if (benchIdOf(piece) !== '' && !piece.targeted) return;
    if (this.effectTargeting.isPicking()) {
      this.effectTargeting.press(piece.identifier);
      return;
    }
    piece.targeted = !piece.targeted;
    this.uiSignal.notifyTargetChange(piece.identifier, piece.aliasName);
  }

  /**
   * Takes every aim off. An effect's targets being picked are let go of first: the picks are what the
   * effect would be cast at, and marks taken off while they were kept would leave it cast at pieces
   * that no longer look aimed at.
   */
  clear(): void {
    this.effectTargeting.cancel();
    this.drop(this.objectStore.getObjects<GameCharacter>(GameCharacter));
  }

  /**
   * Aims at exactly these pieces, taking the aim off every other. While an effect is held ready, they
   * are what it is cast at instead (see `EffectTargetingService.pickOnly`), for the marks copy its picks.
   */
  setOnly(pieces: readonly GameCharacter[]): void {
    if (this.effectTargeting.isPicking()) {
      this.effectTargeting.pickOnly(pieces.map((piece) => piece.identifier));
      return;
    }
    const wanted = new Set(pieces.map((piece) => piece.identifier));
    for (const piece of this.objectStore.getObjects<GameCharacter>(GameCharacter)) {
      const next = wanted.has(piece.identifier);
      if (piece.targeted === next) continue;
      piece.targeted = next;
      this.uiSignal.notifyTargetChange(piece.identifier, piece.aliasName);
    }
  }

  /**
   * Aims at every piece a range takes in that the reader can see, counted in squares of `squarePx`,
   * and at nothing else, each read by its body (see `bodyReader`). A range laid on the table takes in
   * a piece on the storey it is laid on whose feet stand over what it covers, a piece on a wall or a board where its
   * feet stand out from the face; a piece in an engagement zone where the range takes in the zone's centre; a
   * piece taken out of the fight not at all. A range standing up off the table takes in a piece any
   * part of whose body reaches into it, high or low. The piece a range follows is passed over, as the
   * caster of an attack is, unless the range is set to take it in (see `RangeArea.takesInFollowed`).
   */
  targetInsideRange(range: RangeArea, squarePx: number): void {
    const passedOver = range.takesInFollowed ? '' : range.followingCharacterIdentifier;
    const aimable = (piece: GameCharacter) => piece.identifier !== passedOver;
    const placed = range.isSolid ? this.solidRanges.placedOf(range.identifier) : null;
    if (placed) {
      this.setOnly(this.nearestFirst(this.takenIntoSolid(placed.solid).filter(aimable), placed.origin));
      return;
    }
    const shape = {
      type: range.type,
      length: range.length,
      width: range.width,
      rotate: range.rotate,
      origin: { x: range.location.x, y: range.location.y },
    };
    const bodyOf = this.bodyReader();
    const storey = this.storeys.storeyAt(range.location.x, range.location.y, range.posZ);
    const inside = this.storeys
      .onStorey(this.objectStore.getObjects<GameCharacter>(GameCharacter), storey)
      .filter((piece) => aimable(piece) && this.mayAimAt(piece))
      .filter((piece) => {
        const { feet } = bodyOf(piece);
        return rangeCovers(shape, squarePx, { x: feet.x, y: feet.y }) === true;
      });
    this.setOnly(this.nearestFirst(inside, shape.origin));
  }

  /**
   * Pieces in order of how near each stands to a point, so an effect held ready that takes fewer than
   * a range holds takes the nearest: across the table to where each piece's feet stand for a range
   * laid on it, and through the room to the nearest point of each piece's body (see `bodyGap`) for
   * one standing up with a height of its own.
   */
  private nearestFirst(pieces: readonly GameCharacter[], from: { x: number; y: number; z?: number }): GameCharacter[] {
    const bodyOf = this.bodyReader();
    const distance = (piece: GameCharacter) => {
      const body = bodyOf(piece);
      if (from.z === undefined) return Math.hypot(body.feet.x - from.x, body.feet.y - from.y);
      const point = { x: from.x, y: from.y, z: from.z };
      return bodyGap({ feet: point, head: point }, body);
    };
    return pieces
      .map((piece, index) => ({ piece, index, away: distance(piece) }))
      .sort((a, b) => compareGaps(a.away, b.away) || a.index - b.index)
      .map(({ piece }) => piece);
  }

  /** The pieces the reader can see that any part of the body of reaches into a solid (see `bodyReader`). */
  private takenIntoSolid(solid: Solid): GameCharacter[] {
    const bodyOf = this.bodyReader();
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .filter((piece) => this.mayAimAt(piece))
      .filter((piece) => {
        const { feet, head } = bodyOf(piece);
        return solidTouchesSegment(solid, feet, head);
      });
  }

  /** Takes the aim off these pieces, saying so for each that was aimed at, and leaves every other as it is. */
  drop(pieces: readonly GameCharacter[]): void {
    for (const piece of pieces) {
      if (!piece.targeted) continue;
      piece.targeted = false;
      this.uiSignal.notifyTargetChange(piece.identifier, piece.aliasName);
    }
  }

  /** Whether any piece out on the table is aimed at; one put away keeps its mark, which nobody is shown. */
  anything(): boolean {
    return this.objectStore
      .getObjects<GameCharacter>(GameCharacter)
      .some((piece) => piece.targeted && piece.isVisibleOnTable);
  }
}
