import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { TableToolSpread } from '@axe/ui/table-tool-spread';
import { TABLE_ANCHOR_ATTRIBUTE } from '@axe/ui/tool-spread-marks';

/**
 * Marks a thing standing at a fixed place over the table, such as the recording badge, as one the
 * tools floating over the table keep out of the way of, while panels docked beside it have drawn
 * them in (see `TableToolSpread`). The thing itself is never moved.
 */
@Directive({ selector: '[appTableAnchor]', host: { [TABLE_ANCHOR_ATTRIBUTE]: '' } })
export class TableAnchorDirective {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    inject(DestroyRef).onDestroy(inject(TableToolSpread).register(element));
  }
}
