import { barFitsRow, oneLineWidth } from '@axe/features/chat/chat-input/chat-row-fit';
import { describe, expect, it } from 'vitest';

/**
 * An element as wide as `wide` laid out on one line and `squeezed` otherwise, as a browser would
 * read it: happy-dom lays nothing out, so the widths are read off the inline style the measure puts on.
 */
function part(wide: number, squeezed = wide): HTMLElement {
  const element = document.createElement('div');
  Object.defineProperty(element, 'offsetWidth', {
    get: () => (element.style.width === 'max-content' ? wide : squeezed),
  });
  return element;
}

/** A row as wide inside as `width`, holding the parts given. */
function row(width: number, ...parts: HTMLElement[]): HTMLElement {
  const element = document.createElement('div');
  Object.defineProperty(element, 'clientWidth', { get: () => width });
  element.append(...parts);
  return element;
}

describe('oneLineWidth', () => {
  it('reads the width laid out on one line, and puts back the style it found', () => {
    const element = part(240, 120);
    element.style.cssText = 'flex: 1 1 0%; max-width: 50%;';
    const kept = element.style.cssText;

    expect(oneLineWidth(element)).toBe(240);
    expect(element.style.cssText).toBe(kept);
  });
});

describe('barFitsRow', () => {
  it('fits the bar in the row where the parts and the bar on one line, with the gaps between them, leave room', () => {
    const bar = part(300, 100);
    expect(barFitsRow(row(200 + 8 + 300 + 2, part(200, 80), bar), bar)).toBe(true);
    expect(barFitsRow(row(200 + 8 + 300 + 1, part(200, 80), bar), bar)).toBe(false);
  });

  it('reads the bar where it stands outside the row as well, and passes over a part that holds it', () => {
    const bar = part(300);
    const holder = part(999);
    holder.append(bar);
    const outside = part(300);

    expect(barFitsRow(row(200 + 8 + 300 + 2, part(200), holder), bar)).toBe(true);
    expect(barFitsRow(row(200 + 8 + 300 + 2, part(200)), outside)).toBe(true);
  });

  it('tells nothing of a row laid out nowhere', () => {
    const bar = part(300);
    expect(barFitsRow(row(0, part(200), bar), bar)).toBeNull();
  });

  it('leaves out a part drawn nowhere, gap and all', () => {
    const bar = part(300);
    expect(barFitsRow(row(200 + 8 + 300 + 2, part(200), part(0), bar), bar)).toBe(true);
  });
});
