import { afterNextRender, Directive, ElementRef, inject } from '@angular/core';
import { isHtmlTag } from '@axe/core/util/dom-node';

@Directive({ selector: '[appAutoFocus]' })
export class AutoFocusDirective {
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    afterNextRender(() => {
      const element = this.elementRef.nativeElement;
      element.focus();
      if (isHtmlTag(element, 'input') || isHtmlTag(element, 'textarea')) element.select();
    });
  }
}
