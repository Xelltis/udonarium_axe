import { readdirSync, readFileSync } from 'node:fs';

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { hangPlace, HangToRoomDirective, TOOL_LIST_ATTRIBUTE } from '@axe/ui/directives/hang-to-room.directive';
import { afterEach, describe, expect, it, vi } from 'vitest';

const VIEW = { width: 1280, height: 720 };

/** A button of a toolbar, 40 wide and 32 tall, with its top left corner at a point of the window. */
function buttonAt(left: number, top: number) {
  return { left, top, right: left + 40, bottom: top + 32 };
}

describe('where a list a toolbar opens hangs', () => {
  it('hangs under what it opens from, lined up with its left edge, wherever it fits there', () => {
    expect(hangPlace(buttonAt(100, 0), { width: 208, height: 256 }, VIEW)).toEqual({ up: false, end: false });
    expect(hangPlace(buttonAt(100, 420), { width: 208, height: 256 }, VIEW)).toEqual({ up: false, end: false });
  });

  it('hangs over it where it does not fit under it and there is more room above, as at the foot of the screen', () => {
    expect(hangPlace(buttonAt(100, 688), { width: 208, height: 256 }, VIEW)).toEqual({ up: true, end: false });
    expect(hangPlace(buttonAt(100, 500), { width: 208, height: 256 }, VIEW).up).toBe(true);
  });

  it('stays under it where there is no more room above than below, in a window too low for it either way', () => {
    expect(hangPlace(buttonAt(100, 120), { width: 208, height: 256 }, { width: 1280, height: 300 }).up).toBe(false);
  });

  it('lines up with its right edge where it would run off the right of the window, as down the right of the screen', () => {
    expect(hangPlace(buttonAt(1200, 0), { width: 208, height: 256 }, VIEW)).toEqual({ up: false, end: true });
    expect(hangPlace(buttonAt(1072, 0), { width: 208, height: 256 }, VIEW).end).toBe(false);
  });
});

@Component({
  imports: [HangToRoomDirective],
  template: `<div class="relative" data-from>
    <ul appHangToRoom class="absolute top-[calc(100%+6px)] left-0"></ul>
  </div>`,
})
class ToolbarHost {}

describe('HangToRoomDirective', () => {
  afterEach(() => vi.restoreAllMocks());

  async function drawnFrom(from: { left: number; top: number }): Promise<HTMLElement> {
    const box = { ...buttonAt(from.left, from.top), width: 40, height: 32, x: from.left, y: from.top };
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ ...box, toJSON: () => box });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(208);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(256);
    const fixture = TestBed.createComponent(ToolbarHost);
    fixture.detectChanges();
    await fixture.whenStable();
    return fixture.nativeElement.querySelector('ul');
  }

  it('marks the list as one its tool has out, which stands the tool in front of the panels while docked', async () => {
    const list = await drawnFrom({ left: 100, top: 0 });

    expect(list.hasAttribute(TOOL_LIST_ATTRIBUTE)).toBe(true);
  });

  it('leaves a list that fits under what it opens from as it is laid out', async () => {
    const list = await drawnFrom({ left: 100, top: 0 });

    expect(list.style.top).toBe('');
    expect(list.style.bottom).toBe('');
    expect(list.style.left).toBe('');
  });

  it('turns a list over what it opens from at the foot of the screen, and across from the right edge of it', async () => {
    const list = await drawnFrom({ left: window.innerWidth - 80, top: window.innerHeight - 32 });

    expect(list.style.top).toBe('auto');
    expect(list.style.bottom).toBe('calc(100% + 6px)');
    expect(list.style.left).toBe('auto');
    expect(list.style.right).toBe('0px');
  });
});

/** The templates of the toolbars, which may be put or docked at any edge of the screen, and what they hold. */
const TOOLBAR_FOLDERS = ['src/app/features/gm-tools/', 'src/app/features/pl-tools/'];

describe('the lists the toolbars open', () => {
  it('each hang toward the room the window has, whichever edge the toolbar stands at', () => {
    const templates = TOOLBAR_FOLDERS.flatMap((folder) =>
      (readdirSync(folder, { recursive: true }) as string[])
        .filter((path) => path.endsWith('.html'))
        .map((path) => folder + path)
    );
    const hanging = templates.flatMap((path) =>
      [...readFileSync(path, 'utf8').matchAll(/<(?:ul|div|ol)\b[^>]*>/g)]
        .map((tag) => tag[0])
        .filter((tag) => /\babsolute\b/.test(tag) && /\btop-\[calc\(100%\+\d+px\)\]/.test(tag))
        .map((tag) => ({ path, hangs: /\bappHangToRoom\b/.test(tag) }))
    );

    expect(hanging.length).toBeGreaterThanOrEqual(5);
    expect(hanging.filter((list) => !list.hangs)).toEqual([]);
  });
});
