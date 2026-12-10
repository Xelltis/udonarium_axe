import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { TableToolSpread } from '@axe/ui/table-tool-spread';

/**
 * Takes a thing standing at a place of its own over the table, such as the recording badge at the
 * top right, in among the tools that keep out of one another's way (see `TableToolSpread`): it is
 * drawn down past a wider one standing in its row, as a toolbar is, and those below it past it.
 */
@Directive({ selector: '[appTableSpread]' })
export class TableSpreadDirective {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    inject(DestroyRef).onDestroy(inject(TableToolSpread).register(element));
  }
}
