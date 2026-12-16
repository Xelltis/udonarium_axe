import { booleanAttribute, DestroyRef, Directive, ElementRef, inject, input, OnInit } from '@angular/core';
import { NEAR_ROW, NearRow, NearRows } from '@axe/ui/near-rows/near-rows';

/**
 * Puts a row of a long list, or the gap standing in for it, on the list's {@link NearRows}, which
 * then follows where it stands in its scroller. The row and its gap carry the same key; the gap is
 * marked `nearRowGap`.
 */
@Directive({ selector: '[uiNearRow]', host: { [NEAR_ROW]: '' } })
export class NearRowDirective implements NearRow, OnInit {
  /** The list the row is put on. */
  readonly uiNearRow = input.required<NearRows>();
  /** The row's key, the same for the row and for the gap standing in for it. */
  readonly nearRowKey = input.required<string>();
  /** What sort of row it is, as a folded row or an open one, which are taken to stand alike. */
  readonly nearRowKind = input('');
  /** Whether this is the gap standing in for the row rather than the row. */
  readonly nearRowGap = input(false, { transform: booleanAttribute });

  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  /** Whether this is the row drawn in full. */
  get drawn(): boolean {
    return !this.nearRowGap();
  }

  /** The row's key. */
  key(): string {
    return this.nearRowKey();
  }

  /** The row's kind. */
  kind(): string {
    return this.nearRowKind();
  }

  /** Puts the row on its list once its inputs are set, and takes it off as it goes. */
  ngOnInit(): void {
    const rows = this.uiNearRow();
    rows.enter(this);
    this.destroyRef.onDestroy(() => rows.leave(this));
  }
}
