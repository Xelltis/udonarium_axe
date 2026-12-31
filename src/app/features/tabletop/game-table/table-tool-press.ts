import { ADOPT_TOUCH_EVENT, type AdoptedTouch } from '@axe/features/tabletop/game-table/table-touch-gesture';

/** What a tool that takes the presses on the table for its own does with one of them. */
export interface TableToolPressHost {
  /** Begins what a press with the first button or a finger asks for; false leaves the press to the table. */
  begin(event: PointerEvent): boolean;
  goOn(event: PointerEvent): void;
  end(event: PointerEvent): void;
  /** Takes back what was begun, as a second finger comes down for the view. */
  cancel(): void;
}

/**
 * The presses on the table taken for a tool while it is in use, from each press to its letting go, instead of
 * whatever the press would do. A second finger on the table hands both over to the view instead, and any more go to
 * it with them, for the view to be turned, tilted and zoomed with the tool in use.
 */
export class TableToolPress {
  private pressed: number | null = null;
  /** Whether a finger, rather than a mouse or a pen, is at it. */
  private isByTouch = false;
  /** Where the press came down, and where on the page it stands now. */
  private pressedOn: Element | null = null;
  private pressedAt: { x: number; y: number } | null = null;
  /** The fingers handed over to the view, which are no press of the tool's until every one is lifted. */
  private readonly handedOver = new Set<number>();

  constructor(private readonly host: TableToolPressHost) {}

  /** Whether a press is under way. */
  get isDown(): boolean {
    return this.pressed !== null;
  }

  /** Hears the presses on the table from now on, until what it answers is called. */
  listen(): () => void {
    const heard = [
      ['pointerdown', (event: PointerEvent) => this.press(event)],
      ['pointermove', (event: PointerEvent) => this.drag(event)],
      ['pointerup', (event: PointerEvent) => this.letGo(event)],
      ['pointercancel', (event: PointerEvent) => this.letGo(event)],
    ] as const;
    for (const [type, hear] of heard) window.addEventListener(type, hear, true);
    return () => {
      for (const [type, hear] of heard) window.removeEventListener(type, hear, true);
      this.handedOver.clear();
      // One still down is let go of unheard, and would keep the tool from every press after it.
      this.forget();
    };
  }

  /** Whether an event is on the table itself, and not on a tool standing over it. */
  static isOnTable(event: Event): boolean {
    const target = event.target as Element | null;
    return !!target?.closest('#app-table-layer') && !target.closest('[data-table-tool-band]');
  }

  private press(event: PointerEvent): void {
    if (this.handedOver.size > 0) {
      if (event.pointerType === 'touch') this.handedOver.add(event.pointerId);
      return;
    }
    if (this.pressed !== null) {
      if (this.isByTouch && event.pointerType === 'touch') this.handOver(event.pointerId);
      return;
    }
    if (event.button !== 0 || !TableToolPress.isOnTable(event) || !this.host.begin(event)) return;
    this.keep(event);
    this.pressed = event.pointerId;
    this.isByTouch = event.pointerType === 'touch';
    this.pressedOn = event.target as Element;
    this.pressedAt = { x: event.clientX, y: event.clientY };
  }

  /** Keeps an event from the table. */
  private keep(event: PointerEvent): void {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  /**
   * Hands the finger at work over to the view once a second comes down: what it had begun is taken back, and it
   * joins the table's gesture where it stands, the second coming down on the table as it would.
   */
  private handOver(second: number): void {
    const { pressed: first, pressedOn: on, pressedAt: at } = this;
    if (first === null) return;
    this.forget();
    this.host.cancel();
    this.handedOver.add(first);
    this.handedOver.add(second);
    if (!on || !at) return;
    const detail: AdoptedTouch = { pointerId: first, clientX: at.x, clientY: at.y };
    on.dispatchEvent(new CustomEvent(ADOPT_TOUCH_EVENT, { bubbles: true, detail }));
  }

  private drag(event: PointerEvent): void {
    if (this.pressed !== event.pointerId) return;
    this.keep(event);
    this.pressedAt = { x: event.clientX, y: event.clientY };
    this.host.goOn(event);
  }

  private letGo(event: PointerEvent): void {
    if (this.handedOver.delete(event.pointerId)) return;
    if (this.pressed !== event.pointerId) return;
    this.keep(event);
    this.forget();
    this.host.end(event);
  }

  private forget(): void {
    this.pressed = null;
    this.pressedOn = null;
    this.pressedAt = null;
  }
}
