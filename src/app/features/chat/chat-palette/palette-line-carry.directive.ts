import { DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { HotbarCarryService } from '@axe/application/hotbar/hotbar-carry.service';
import { DRAG_THRESHOLD_PX } from '@axe/core/input/drag-threshold';
import { capturePointer } from '@axe/core/input/pointer-capture';
import type { GameCharacter } from '@axe/domain/character/game-character';
import type { PaletteRow } from '@axe/domain/chat/palette-rows';
import { hotbarSlotLabel } from '@axe/domain/hotbar/hotbar-appearance';
import { PaletteLineMenuService } from '@axe/features/chat/chat-palette/palette-line-menu.service';

/**
 * Lets a line of a chat palette be taken hold of and carried to a slot of the hotbar, where it is put as
 * its menu puts it. A press that goes nowhere is the line's own, and so is a finger's, which scrolls the
 * list; once carried, the click that follows letting go is not. Escape gives it up.
 */
@Directive({ selector: '[paletteLineCarry]' })
export class PaletteLineCarryDirective {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly carry = inject(HotbarCarryService);
  private readonly lines = inject(PaletteLineMenuService);

  readonly row = input.required<PaletteRow>({ alias: 'paletteLineCarry' });
  /** The piece whose palette the line stands in. */
  readonly piece = input<GameCharacter | null>(null, { alias: 'paletteLineCarry.piece' });

  private from: { readonly x: number; readonly y: number } | null = null;
  private carrying = false;
  private swallowsClick = false;

  constructor() {
    const { element } = this;
    const listen = <K extends keyof HTMLElementEventMap>(name: K, heard: (event: HTMLElementEventMap[K]) => void) => {
      element.addEventListener(name, heard, { capture: name === 'click' });
      return () => element.removeEventListener(name, heard, { capture: name === 'click' });
    };
    const stops = [
      listen('pointerdown', (event) => this.press(event)),
      listen('pointermove', (event) => this.move(event)),
      listen('pointerup', (event) => this.release(event)),
      listen('pointercancel', () => this.giveUp()),
      listen('click', (event) => this.click(event)),
    ];
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      this.giveUp();
    });
  }

  private press(event: PointerEvent): void {
    this.swallowsClick = false;
    this.from = null;
    if (event.button !== 0 || event.pointerType === 'touch' || !this.carry.mayCarry()) return;
    this.from = { x: event.clientX, y: event.clientY };
    // Held from the press on: a quick pull is off so low a line before its first move is told of.
    capturePointer(this.element, event.pointerId);
  }

  private move(event: PointerEvent): void {
    if (this.carrying) {
      this.carry.move(event.clientX, event.clientY);
      return;
    }
    if (!this.from) return;
    const travelled = Math.abs(event.clientX - this.from.x) + Math.abs(event.clientY - this.from.y);
    if (travelled < DRAG_THRESHOLD_PX) return;
    this.from = null;
    const piece = this.piece();
    const draft = this.lines.draftOf(this.row(), piece);
    if (!draft) return;
    this.carrying = true;
    this.element.ownerDocument.addEventListener('keydown', this.onKey, { capture: true });
    const carried = { draft, name: hotbarSlotLabel(draft.value), picture: piece?.imageFile?.url ?? '' };
    this.carry.begin(carried, event.clientX, event.clientY);
  }

  private release(event: PointerEvent): void {
    this.from = null;
    if (!this.carrying) return;
    this.rest();
    this.carry.drop(event.clientX, event.clientY);
  }

  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.giveUp();
  };

  private giveUp(): void {
    this.from = null;
    if (!this.carrying) return;
    this.rest();
    this.carry.cancel();
  }

  private rest(): void {
    this.carrying = false;
    this.swallowsClick = true;
    this.element.ownerDocument.removeEventListener('keydown', this.onKey, { capture: true });
  }

  private click(event: MouseEvent): void {
    if (!this.swallowsClick) return;
    this.swallowsClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}
