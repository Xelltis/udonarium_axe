import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { resourceElementsOf } from '@axe/domain/character/resource-catalog';
import type { DataElement } from '@axe/domain/data/data-element';
import { HandheldJoinService } from '@axe/features/handheld/handheld-join.service';
import { HandheldPiecesService } from '@axe/features/handheld/handheld-pieces.service';
import { HeldChangesService } from '@axe/features/handheld/held-changes.service';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** By how much one press changes a number. */
const STEPS = [1, 5, 10] as const;

/** The reader's own piece on a phone: its numbers and those of its parts, to be put up and down with a thumb, and its states. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'handheld-pieces',
  templateUrl: './handheld-pieces.component.html',
  imports: [SafePipe, TranslocoModule],
})
export class HandheldPiecesComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly changes = inject(HeldChangesService);
  private readonly join = inject(HandheldJoinService);
  private readonly links = inject(PieceLinksService);
  protected readonly pieces = inject(HandheldPiecesService);

  protected readonly steps = STEPS;
  protected readonly step = signal<(typeof STEPS)[number]>(1);
  protected readonly numbers = computed(() => {
    const piece = this.pieces.current();
    if (!piece) return [];
    return [
      ...resourceElementsOf(piece).map((element) => this.numberOf(element, '')),
      ...this.links
        .followedPartsOf(piece)
        .flatMap((part) => resourceElementsOf(part).map((element) => this.numberOf(element, part.name))),
    ];
  });
  protected readonly states = computed(() =>
    (this.pieces.current()?.buffs.list() ?? []).map((buff) => {
      this.objectChange.versionOf(buff.identifier)();
      return {
        id: buff.identifier,
        name: buff.name,
        rounds: Number(buff.value) || 0,
        what: `${buff.currentValue ?? ''}`,
      };
    })
  );

  /** A number as it reads here, with what waits to be added to it, and the part of the body it is of, if of any. */
  private numberOf(element: DataElement, part: string) {
    this.objectChange.versionOf(element.identifier)();
    const waiting = this.changes.waitingOf(element);
    const now = (Number(element.currentValue) || 0) + waiting;
    const most = Number(element.value) || 0;
    const share = most > 0 ? Math.min(1, Math.max(0, now / most)) : 0;
    return { element, part, name: `${part} ${element.name}`.trim(), now, most, share, isWaiting: waiting !== 0 };
  }

  protected urlOf(piece: GameCharacter): string {
    this.objectChange.fileVersion();
    return piece.imageFile?.url ?? '';
  }

  protected change(element: DataElement, way: 1 | -1): void {
    this.changes.change(element, way * this.step(), this.join.isInTouch());
  }
}
