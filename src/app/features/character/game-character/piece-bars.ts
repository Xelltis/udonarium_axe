import { computed } from '@angular/core';
import { PieceGaugeNamesService } from '@axe/application/character/piece-gauge-names.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { sameEntries } from '@axe/core/util/same-fields';
import { BuffBadge, countBuffs, toBuffBadges } from '@axe/domain/character/buff-badge';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PieceGauge, selectPieceGauges, shownGauge } from '@axe/domain/character/piece-gauge';
import { DataElement } from '@axe/domain/data/data-element';
import { findOwnerRootElement } from '@axe/domain/data/data-element-templates';
import { collectDataElements } from '@axe/domain/data/data-element-tree';
import { MAX_MULTI_ANGLE_RESOURCE_GAUGES } from '@axe/ui/tabletop/multi-angle-orbit-decoration';

/** What a piece's bars and buffs are read from. */
export interface PieceBarsSources {
  readonly objectChange: ObjectChangeService;
  readonly overlay: PieceOverlayPreferenceService;
  readonly gaugeNames: PieceGaugeNamesService;
  readonly disclosure: DisclosureService;
  /** The piece, or null while none is bound. */
  readonly character: () => GameCharacter | null;
}

/** The resource bars and the buffs drawn over a piece, read from its data as this reader may see them. */
export class PieceBars {
  constructor(private readonly from: PieceBarsSources) {}

  /** The resource bars drawn over the piece, none while this seat has them switched off. */
  readonly pieceGauges = computed<PieceGauge[]>(
    () => {
      if (!this.from.overlay.resourceBars()) return [];
      const detail = this.from.character()?.detailDataElement ?? null;
      if (this.followedTree(detail) === null || !detail) return [];
      return selectPieceGauges(detail, this.from.gaugeNames.roomNames());
    },
    { equal: sameEntries }
  );

  /**
   * Whether the reader may read the numbers on this piece's bars.
   *
   * The same answer that settles whether they may open its sheet: a piece kept to the master
   * or to a few names has its readings kept with it, wherever those readings are shown.
   */
  readonly gaugeNumbersReadable = computed<boolean>(() => {
    const char = this.from.character();
    if (!char) return true;
    this.from.objectChange.versionOf(char.identifier)();
    this.from.objectChange.trackMyCursor();
    return this.from.disclosure.canView(char);
  });

  /** The bars as the reader is shown them: with their numbers, or kept from them. */
  readonly gaugeRows = computed<{ gauge: PieceGauge; numbers: string; kept: boolean }[]>(() => {
    const readable = this.gaugeNumbersReadable();
    return this.pieceGauges().map((gauge) => shownGauge(gauge, readable));
  });

  /** The buffs on the piece, as the badges over it show them. */
  readonly buffBadges = computed<BuffBadge[]>(
    () => {
      const buffEl = this.from.character()?.buffDataElement ?? null;
      if (this.followedTree(buffEl) === null || !buffEl) return [];
      this.from.objectChange.fileVersion();
      return toBuffBadges(buffEl);
    },
    { equal: sameEntries }
  );

  /** The bars drawn round the piece, as the reader is shown them: those of a piece kept from them full and grey. */
  readonly orbitPieceGauges = computed(() =>
    this.gaugeRows()
      .slice(0, MAX_MULTI_ANGLE_RESOURCE_GAUGES)
      .map((row) => row.gauge)
  );

  /** The bars on the ring round the piece kept from this reader, which are drawn striped. */
  readonly keptGaugeIds = computed(
    () =>
      new Set(
        this.gaugeRows()
          .filter((row) => row.kept)
          .map((row) => row.gauge.identifier)
      )
  );

  /** The rows under the piece's buff element, as its buff list shows them. */
  readonly buffChildren = computed<DataElement[]>(() => {
    const char = this.from.character();
    const buffEl = char?.buffDataElement;
    if (!buffEl) return [];
    this.from.objectChange.versionOf(buffEl.identifier)();
    return buffEl.children.slice() as DataElement[];
  });

  /** How many buffs the piece has. */
  readonly buffNum = computed<number>(() => countBuffs(this.buffChildren()));

  /**
   * Follows one part of the piece's data so that a computation hears it change, and hands back
   * everything under it.
   *
   * A part the piece does not have yet is followed through every data element, since it may be
   * added anywhere under the piece. A part it has is followed through the outermost data element
   * above it, whose version moves with the part and everything under it, and with the part being
   * taken away or another put in its place, rather than through every data element of every piece
   * on the table. The piece itself is not followed: moving it changes it many times a second, and
   * none of that reaches its data.
   */
  followedTree(element: DataElement | null): DataElement[] | null {
    if (!element) {
      this.from.objectChange.collectionOf('data')();
      return null;
    }
    this.from.objectChange.versionOf(findOwnerRootElement(element).identifier)();
    return collectDataElements(element);
  }
}
