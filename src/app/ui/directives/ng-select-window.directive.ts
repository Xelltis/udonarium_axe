import { DOCUMENT } from '@angular/common';
import { afterRenderEffect, Directive, ElementRef, inject } from '@angular/core';
import { isElementNode } from '@axe/core/util/dom-node';
import { NgSelectComponent, NgSelectConfig } from '@ng-select/ng-select';

/**
 * A document that is always the one the element stands in at the moment it is asked.
 *
 * An element is made in the document the app started in and can be put into another window's
 * afterwards, and a panel can be carried across and back while it is open. What reads the
 * document once and keeps it would go on answering for the window the element has left.
 */
function standingDocumentOf(element: Element): Document {
  const standing = () => element.ownerDocument;
  return new Proxy({} as Document, {
    get: (_, key) => {
      const document = standing();
      const value: unknown = Reflect.get(document, key, document);
      return typeof value === 'function' ? value.bind(document) : value;
    },
    set: (_, key, value) => Reflect.set(standing(), key, value),
    has: (_, key) => Reflect.has(standing(), key),
    getPrototypeOf: () => Reflect.getPrototypeOf(standing()),
  });
}

/** What puts a list beside something: `_origin` is what it stands by, an element or an `ElementRef` of one. */
interface AnchoredStrategy {
  _origin: unknown;
  setOrigin(origin: ElementRef<Element>): unknown;
}

function isAnchored(strategy: unknown): strategy is AnchoredStrategy {
  return typeof strategy === 'object' && strategy !== null && '_origin' in strategy && 'setOrigin' in strategy;
}

/** The app's settings for every select: the defaults, with the list put on the body of its window. */
function appSelectConfig(): NgSelectConfig {
  return Object.assign(new NgSelectConfig(), inject(NgSelectConfig, { skipSelf: true }), { appendTo: 'body' });
}

/**
 * Opens a select's list on the body of the window the select is standing in.
 *
 * ng-select puts its list on the document it was given when it was made, listens there for a
 * click outside it, and measures there where the list fits. A select inside a panel taken out
 * into a window of its own would be given the main window's, and the list would open back where
 * the panel had been. Given the document it is standing in instead, every one of those follows
 * the select over, into whichever window it was opened in and whichever it was carried to.
 *
 * The list goes on the body rather than inside the select, so that a panel's edge does not cut it
 * off. That is set here for each select, so that nothing loads ng-select before a select is shown.
 *
 * The list is put beside the select by a part that takes a bare element for one only where it is
 * the main window's own `Element`. A select in a panel's own window is made by that window's
 * document and is none, so it was read as a point with no place and the list stood in the corner of
 * the window. Handed over in an `ElementRef` each time the list opens, it is measured in any window.
 */
@Directive({
  selector: 'ng-select',
  providers: [
    { provide: DOCUMENT, useFactory: () => standingDocumentOf(inject(ElementRef).nativeElement) },
    { provide: NgSelectConfig, useFactory: appSelectConfig },
  ],
})
export class NgSelectWindowDirective {
  private readonly select = inject(NgSelectComponent, { self: true });

  constructor() {
    afterRenderEffect({
      write: () => {
        if (this.select.isOpen()) this.standBySelect();
      },
    });
  }

  /** Has the open list measured from the select, whichever window's element it is. */
  private standBySelect(): void {
    const overlay = this.select['dropdownOverlayRef'];
    const strategy = overlay?.getConfig().positionStrategy;
    if (!overlay || !isAnchored(strategy) || !isElementNode(strategy._origin)) return;
    strategy.setOrigin(new ElementRef(strategy._origin));
    overlay.updatePosition();
  }
}
