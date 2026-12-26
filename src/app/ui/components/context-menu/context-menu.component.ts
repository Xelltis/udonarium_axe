import { NgClass, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ActionPresentation, actionPresentationOf } from '@axe/application/ui/action-presentation';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { WordSizeService } from '@axe/application/ui/word-size.service';
import { screenDeltaToElementDelta } from '@axe/core/transform/screen-delta';
import { debounce } from '@axe/core/util/debounce';
import { documentOf } from '@axe/core/util/dom-node';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

const SUBMENU_OVERLAP_PX = 4;
const SUBMENU_RISE_PX = 16;

/** Whether a menu is opened with the keyboard: from a button the browser shows the keyboard to be on. */
function openedByKey(from: HTMLElement | null): boolean {
  try {
    return from?.matches('button:focus-visible') ?? false;
  } catch {
    return false;
  }
}

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'context-menu',
  templateUrl: './context-menu.component.html',
  imports: [TextTooltipDirective, NgClass, NgTemplateOutlet, TranslocoModule],
  host: { class: 'block', '(contextmenu)': 'onContextMenu($event)' },
})
export class ContextMenuComponent {
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  contextMenuService = inject(ContextMenuService);
  private readonly wordSize = inject(WordSizeService);
  private readonly panelService = inject(PanelService);
  private readonly modalService = inject(ModalService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * The translated title of the index menu.
   *
   * A menu carrying this title lists jump targets rather than actions and opens to the left.
   */
  get indexTitle(): string {
    return this.t('ui.contextMenu.index');
  }

  readonly rootElementRef = viewChild.required<ElementRef<HTMLElement>>('root');

  readonly isSubmenu = input(false);
  /**
   * How far down the menu the row this submenu belongs to sits, in pixels.
   *
   * A submenu is laid outside the list rather than inside the row it opens from: a list that
   * scrolls clips whatever leans out of it, so a submenu nested in a row could only be shown
   * by taking the scrolling away, which sent a long menu back to its first item and put the
   * rest of it out of reach.
   */
  readonly anchorTop = input<number | null>(null);
  readonly detachedItems = input(false);

  /** Where this menu sits, for one opened by something that lives above where menus usually go. */
  protected layer(): number {
    return this.contextMenuService.layer;
  }

  /** How much larger than usual this menu draws its text: {@link ContextMenuService.fontScale} at the size of the screen's words. */
  protected fontScale(): number {
    return this.contextMenuService.fontScale * this.wordSize.scale();
  }
  protected readonly titleInput = input('', { alias: 'title' });
  readonly titleColor = input('');
  readonly titleBold = input(false);
  protected readonly actionsInput = input<ContextMenuAction[]>([], { alias: 'actions' });

  /** The menu's heading: a submenu's own, or whatever the context menu service was opened with. */
  get title(): string {
    return this.isSubmenu() ? this.titleInput() : this.contextMenuService.title;
  }
  /** The rows of the menu: a submenu's own, or whatever the context menu service was opened with. */
  get actions(): ContextMenuAction[] {
    return this.isSubmenu() ? this.actionsInput() : this.contextMenuService.actions;
  }

  /**
   * The row whose submenu is open, and that submenu's rows.
   *
   * A submenu handed other rows closes its own, which belonged to a row no longer there.
   */
  readonly parentMenu = linkedSignal<ContextMenuAction[], ContextMenuAction | undefined>({
    source: this.actionsInput,
    computation: () => undefined,
  });
  readonly subMenu = linkedSignal<ContextMenuAction[], ContextMenuAction[] | undefined>({
    source: this.actionsInput,
    computation: () => undefined,
  });
  /** Where the row a submenu belongs to sits, read as it opens rather than while it is up. */
  readonly subMenuAnchorTop = signal<number | null>(null);

  private showSubMenuTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly hideSubMenuLater = debounce(() => this.subMenu.set(undefined), 1200);

  private callbackOnOutsideClick = (e: Event) => this.onOutsideClick(e);
  /** The page a press outside the menu is listened for in, the one the menu stands in; null until it is drawn. */
  private pressesHeardIn: Document | null = null;
  private readonly callbackOnPageKey = (event: KeyboardEvent) => this.onPageKeydown(event);
  /** What had the keyboard as the menu opened, which gets it back as the menu closes with it. */
  private cameFrom: HTMLElement | null = null;
  /** The row whose submenu is open, or was opened last. */
  private openRow: HTMLElement | null = null;

  constructor() {
    afterNextRender(() => {
      if (!this.isSubmenu()) {
        const page = documentOf(this.elementRef.nativeElement);
        this.cameFrom = page.activeElement as HTMLElement | null;
        this.adjustPositionRoot();
        page.addEventListener('touchstart', this.callbackOnOutsideClick, true);
        page.addEventListener('mousedown', this.callbackOnOutsideClick, true);
        page.addEventListener('keydown', this.callbackOnPageKey, true);
        this.pressesHeardIn = page;
        if (openedByKey(this.cameFrom)) this.focusRow(0);
      }
      this.placeIndexMenu();
    });
    afterRenderEffect({
      mixedReadWrite: () => {
        if (!this.isSubmenu()) return;
        this.actionsInput();
        this.adjustPositionSub();
      },
    });
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.showSubMenuTimer);
      this.hideSubMenuLater.cancel();
      this.pressesHeardIn?.removeEventListener('touchstart', this.callbackOnOutsideClick, true);
      this.pressesHeardIn?.removeEventListener('mousedown', this.callbackOnOutsideClick, true);
      this.pressesHeardIn?.removeEventListener('keydown', this.callbackOnPageKey, true);
    });
  }

  /** The window the menu stands in: one a panel was taken out into, for a menu opened there. */
  private get shownIn(): Window {
    return documentOf(this.elementRef.nativeElement).defaultView ?? window;
  }

  /** How a row is drawn from the mark at the head of its name; see {@link actionPresentationOf}. */
  protected actionPresentation(action: ContextMenuAction): ActionPresentation {
    return actionPresentationOf(action.name);
  }

  /** What a row is to a reader it is read out to: a switch, a choice among others, or something to be done. */
  protected menuRoleOf(action: ContextMenuAction): string {
    const { kind } = actionPresentationOf(action.name);
    return kind === 'none' ? 'menuitem' : kind === 'checkbox' ? 'menuitemcheckbox' : 'menuitemradio';
  }

  /** Whether something is being dragged, during which the menu lets the pointer through. */
  get isPointerDragging(): boolean {
    return this.pointerDeviceService.isDragging;
  }

  /**
   * The piece whose altitude this menu offers a slider for, taken from the first action that
   * carries one; null shows no slider.
   */
  get altitudeHandle(): TabletopObject | null {
    for (const action of this.actions) {
      if (action && action.altitudeHandle) return action.altitudeHandle;
    }
    return null;
  }

  /**
   * Sets the piece's altitude from the slider or the number typed beside it, and syncs it. Nothing
   * without a piece, nor for a number half typed or cleared to type another, which leaves the
   * altitude as it was and the field as the reader has it.
   */
  onAltitudeChange(value: number | string): void {
    const target = this.altitudeHandle;
    if (!target || value === '') return;
    const altitude = Number(value);
    if (Number.isNaN(altitude)) return;
    target.altitude = altitude;
    target.update();
  }

  /** Closes the menu when a press lands anywhere outside it. */
  onOutsideClick(event: Event) {
    if (!this.rootElementRef().nativeElement.contains(event.target as Node)) {
      this.close();
    }
  }

  /**
   * Takes the keys that enter or close the menu while the keyboard is elsewhere on the page, as it is
   * after the menu was opened with the mouse. The rest go where they were going.
   */
  private onPageKeydown(event: KeyboardEvent): void {
    if (event.isComposing || this.rootElementRef().nativeElement.contains(event.target as Node)) return;
    if (event.key === 'Escape') this.close();
    else if (event.key === 'ArrowDown') this.focusRow(0);
    else if (event.key === 'ArrowUp') this.focusRow(-1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  /**
   * Works the menu with the keys while the keyboard is in it: up and down go along the rows and round
   * from the last to the first, right and left into the submenu of a row and back out, Enter or Space
   * presses a row, and Escape closes the whole menu. A field in the menu keeps every key but that.
   */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.isComposing) return;
    const target = event.target as HTMLElement;
    const at = this.rows().indexOf(target);
    if (event.key === 'Escape') this.close();
    else if (event.key === 'ArrowLeft' && at < 0 && this.subMenu() && target.closest('[data-context-menu-item]')) {
      this.subMenu.set(undefined);
      this.openRow?.focus();
    } else if (at < 0) return;
    else if (event.key === 'ArrowDown') this.focusRow(at + 1);
    else if (event.key === 'ArrowUp') this.focusRow(at - 1);
    else if (event.key === 'Home') this.focusRow(0);
    else if (event.key === 'End') this.focusRow(-1);
    else if (event.key === 'Enter' || event.key === ' ') {
      target.click();
      if (this.subMenu()) this.focusSubMenu();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  }

  /** Opens a row's submenu and goes into it, as the right arrow on the row does. */
  protected enterSubMenu(action: ContextMenuAction, row: HTMLElement, event: Event): void {
    if (action.enabled === false || !action.subActions?.length) return;
    event.preventDefault();
    event.stopPropagation();
    this.showSubMenu(action, true, row);
    this.focusSubMenu();
  }

  /** The rows of this menu that can be pressed, those of its submenu left out. */
  private rows(): HTMLElement[] {
    const list = this.rootElementRef().nativeElement.querySelector('[data-context-menu-rows]');
    return Array.from(list?.children ?? []).filter((row): row is HTMLElement =>
      row.matches('[data-context-menu-item]:not([aria-disabled])')
    );
  }

  /** Gives the keyboard to a row, counted round from either end. */
  private focusRow(at: number): void {
    const rows = this.rows();
    if (rows.length > 0) rows[(at + rows.length) % rows.length].focus();
  }

  /** Gives the keyboard to the first row of the submenu just opened, once it is drawn. */
  private focusSubMenu(): void {
    afterNextRender(
      () =>
        this.rootElementRef()
          .nativeElement.querySelector<HTMLElement>('context-menu [data-context-menu-item]:not([aria-disabled])')
          ?.focus(),
      { injector: this.injector }
    );
  }

  /** Keeps a right-click on the menu from opening the browser's menu or another context menu. */
  onContextMenu(e: Event) {
    e.stopPropagation();
    e.preventDefault();
  }

  /** Moves the index menu one menu-width to the left of where it opened; other menus are left alone. */
  placeIndexMenu() {
    if (this.title !== this.indexTitle) return;

    const panel: HTMLElement = this.rootElementRef().nativeElement;
    const panelBox = panel.getBoundingClientRect();

    const w = panelBox.right - panelBox.left;
    const newLeft = panelBox.left - w;

    panel.style.left = newLeft + 'px';
  }

  /**
   * Lays the menu where it was asked for, pulled on screen. One opened with the keyboard hangs from the
   * button it was opened by, for what asks for it goes by where the pointer was last.
   */
  private adjustPositionRoot() {
    const panel: HTMLElement = this.rootElementRef().nativeElement;
    const button = openedByKey(this.cameFrom) ? this.cameFrom!.getBoundingClientRect() : null;

    panel.style.left = (button?.left ?? this.contextMenuService.position.x) + 'px';
    panel.style.top = (button?.bottom ?? this.contextMenuService.position.y) + 'px';

    const panelBox = panel.getBoundingClientRect();

    let diffLeft = 0;
    let diffTop = 0;

    if (this.shownIn.innerWidth < panelBox.right + diffLeft) {
      diffLeft += this.shownIn.innerWidth - (panelBox.right + diffLeft);
    }
    if (panelBox.left + diffLeft < 0) {
      diffLeft += 0 - (panelBox.left + diffLeft);
    }

    if (this.shownIn.innerHeight < panelBox.bottom + diffTop) {
      diffTop += this.shownIn.innerHeight - (panelBox.bottom + diffTop);
    }
    if (panelBox.top + diffTop < 0) {
      diffTop += 0 - (panelBox.top + diffTop);
    }

    panel.style.left = panel.offsetLeft + diffLeft + 'px';
    panel.style.top = panel.offsetTop + diffTop + 'px';
  }

  /**
   * Lays a submenu beside the row it opens from: to the right of its menu, or to the left where
   * the right has no room for it, and then pulls it on screen.
   *
   * A submenu only pulled on screen from the right would lie over its own menu, so the pointer on
   * its way to a row there would open the submenu of whatever row it happened to cross.
   *
   * It is laid out again each time it is handed another row's place or rows: it stays up while the
   * pointer goes from one row to the next, and is handed the next row's rather than made afresh.
   */
  private adjustPositionSub() {
    const parent: HTMLElement = this.elementRef.nativeElement.parentElement!;
    const submenu: HTMLElement = this.rootElementRef().nativeElement;
    const margin = 8;

    let top = (this.anchorTop() ?? 0) - SUBMENU_RISE_PX;
    const besideAt = parent.offsetWidth - SUBMENU_OVERLAP_PX;
    const besideOverflow = this.overflowAcross(submenu, besideAt, top, margin);
    const beforeAt = SUBMENU_OVERLAP_PX - submenu.offsetWidth;
    let left =
      besideOverflow > 0 && this.overflowAcross(submenu, beforeAt, top, margin) < besideOverflow ? beforeAt : besideAt;
    submenu.style.left = `${left}px`;
    submenu.style.top = `${top}px`;

    const placed = submenu.getBoundingClientRect();
    const screenX =
      placed.left < margin
        ? margin - placed.left
        : placed.right > this.shownIn.innerWidth - margin
          ? this.shownIn.innerWidth - margin - placed.right
          : 0;
    const screenY =
      placed.top < margin
        ? margin - placed.top
        : placed.bottom > this.shownIn.innerHeight - margin
          ? this.shownIn.innerHeight - margin - placed.bottom
          : 0;
    const localCorrection = screenDeltaToElementDelta(screenX, screenY, this.contextMenuService.rotationDegrees);
    left += localCorrection.x;
    top += localCorrection.y;
    submenu.style.left = `${left}px`;
    submenu.style.top = `${top}px`;
  }

  /** How far a submenu laid at `left` runs off the sides of the screen, in pixels. */
  private overflowAcross(submenu: HTMLElement, left: number, top: number, margin: number): number {
    submenu.style.left = `${left}px`;
    submenu.style.top = `${top}px`;
    const placed = submenu.getBoundingClientRect();
    return Math.max(0, margin - placed.left) + Math.max(0, placed.right - (this.shownIn.innerWidth - margin));
  }

  /** How far the list this row sits in has been scrolled, which its own offset knows nothing of. */
  private listScrollTop(row: HTMLElement): number | null {
    for (let held = row.parentElement; held; held = held.parentElement) {
      if (held.scrollHeight > held.clientHeight && held.scrollTop > 0) return held.scrollTop;
      if (held.hasAttribute('data-context-menu-root')) return null;
    }
    return null;
  }

  /** Closes an open submenu when the list scrolls, since it would no longer line up with its row. */
  onListScroll(): void {
    if (this.subMenu()) this.subMenu.set(undefined);
  }

  /** Called when an index row is clicked: goes to the line it names, the menu staying as it is. */
  indexAction(action: ContextMenuAction) {
    action.action?.();
  }

  /**
   * Called when a row is clicked.
   *
   * Its submenu, if any, opens at once. A row with an action runs it, so that any panel or modal
   * it opens is turned the way the menu is, and then closes the menu.
   */
  doAction(action: ContextMenuAction, row?: HTMLElement) {
    if (action.enabled === false) return;
    this.showSubMenu(action, true, row);
    if (action.action != null) {
      this.giveKeyboardBack();
      const rotationDegrees = this.contextMenuService.rotationDegrees;
      this.panelService.runWithInitialRotation(rotationDegrees, () =>
        this.modalService.runWithInitialRotation(rotationDegrees, action.action!)
      );
      this.close();
    }
  }

  /**
   * Opens a row's submenu beside it, after a short hover delay unless `immediately` is set.
   *
   * Any submenu already open is scheduled to close, and a row without sub-actions opens nothing.
   */
  showSubMenu(action: ContextMenuAction, immediately = false, row?: HTMLElement) {
    this.hideSubMenu();
    clearTimeout(this.showSubMenuTimer);
    if (action.subActions == null || action.subActions.length === 0) return;
    const open = () => {
      this.parentMenu.set(action);
      this.openRow = row ?? null;
      this.subMenuAnchorTop.set(row ? row.offsetTop - (this.listScrollTop(row) ?? 0) : null);
      this.subMenu.set(action.subActions ?? []);
      this.hideSubMenuLater.cancel();
    };
    if (immediately) {
      open();
    } else {
      this.showSubMenuTimer = setTimeout(open, 250);
    }
  }

  /** Closes the open submenu after a grace period, so the pointer can cross over to it. */
  hideSubMenu() {
    this.hideSubMenuLater();
  }

  /** Gives the keyboard, where the menu has it, back to what had it as the menu opened. */
  private giveKeyboardBack(): void {
    if (this.rootElementRef().nativeElement.contains(this.pressesHeardIn?.activeElement ?? null)) {
      this.cameFrom?.focus({ preventScroll: true });
    }
  }

  /** Closes the whole context menu, submenus and all, giving the keyboard back to what had it before. */
  close() {
    this.giveKeyboardBack();
    this.contextMenuService.close();
  }
}
