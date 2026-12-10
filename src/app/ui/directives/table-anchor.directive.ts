import { Directive, effect, ElementRef, inject, input } from '@angular/core';
import { TableToolSpread } from '@axe/ui/table-tool-spread';

/**
 * Marks a part of the menu standing at a fixed place over the table, such as its sheet pinned out
 * beside its button, as one the tools floating over the table keep out of the way of, a toolbar
 * drawn across past it (see `TableToolSpread`). The part itself is never moved. Given false, as the
 * sheet is while it only passes, it is neither marked nor kept out of the way of. It is marked by
 * `TABLE_ANCHOR_ATTRIBUTE`.
 */
@Directive({ selector: '[appTableAnchor]', host: { '[attr.data-table-anchor]': "fixed() ? '' : null" } })
export class TableAnchorDirective {
  /** Whether the part stands fixed now, for the tools to keep out of its way. */
  readonly fixed = input(true, { alias: 'appTableAnchor', transform: (value: boolean | '') => value !== false });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const spread = inject(TableToolSpread);
    effect((onCleanup) => {
      if (this.fixed()) onCleanup(spread.register(element));
    });
  }
}
