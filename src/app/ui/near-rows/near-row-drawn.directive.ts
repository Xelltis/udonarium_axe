import { Directive, effect, inject, input, TemplateRef, untracked, ViewContainerRef } from '@angular/core';
import { NearRows } from '@axe/ui/near-rows/near-rows';

/**
 * Draws a row of a long list in full once its {@link NearRows} has it near, and the gap standing in
 * for it till then: `*uiNearRowDrawn="rows; key: key; else gap"`. It follows the list's nearness on
 * its own, so a row drawn in full or put back as a gap is the only part of the page checked for it;
 * the component holding the list is not checked again, nor are the rows drawn before.
 */
@Directive({ selector: '[uiNearRowDrawn]' })
export class NearRowDrawnDirective {
  /** The list the row is on. */
  readonly uiNearRowDrawn = input.required<NearRows>();
  /** The row's key on the list. */
  readonly uiNearRowDrawnKey = input.required<string>();
  /** The gap standing in for the row until it is drawn. */
  readonly uiNearRowDrawnElse = input.required<TemplateRef<unknown>>();

  constructor() {
    const place = inject(ViewContainerRef);
    const row = inject<TemplateRef<unknown>>(TemplateRef);
    let shown: TemplateRef<unknown> | null = null;
    effect(() => {
      const wanted = this.uiNearRowDrawn().near(this.uiNearRowDrawnKey()) ? row : this.uiNearRowDrawnElse();
      if (wanted === shown) return;
      shown = wanted;
      untracked(() => {
        place.clear();
        place.createEmbeddedView(wanted);
      });
    });
  }
}
