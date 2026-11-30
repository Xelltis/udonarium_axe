import { isTypingTarget, takesTypedText } from '@axe/core/input/typing-target';

/** An element of the page made from a line of markup. */
function made(markup: string): HTMLElement {
  const holder = document.createElement('div');
  holder.innerHTML = markup;
  return holder.firstElementChild as HTMLElement;
}

describe('isTypingTarget', () => {
  it.each(['<input type="text" />', '<input type="range" />', '<textarea></textarea>', '<select></select>'])(
    'keeps the screen keys off %s',
    (markup) => {
      expect(isTypingTarget(made(markup))).toBe(true);
    }
  );

  it('leaves them on for a button, and for what is no element at all', () => {
    expect(isTypingTarget(made('<button></button>'))).toBe(false);
    expect(isTypingTarget(document)).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe('takesTypedText', () => {
  it.each([
    '<input />',
    '<input type="text" />',
    '<input type="number" />',
    '<input type="search" />',
    '<input type="a-kind-not-heard-of" />',
    '<textarea></textarea>',
    '<select></select>',
  ])('counts %s as typed in', (markup) => {
    expect(takesTypedText(made(markup))).toBe(true);
  });

  it.each(['range', 'checkbox', 'radio', 'button', 'color', 'file', 'submit', 'reset', 'image'])(
    'counts an input of the kind %s as pressed, not typed in',
    (kind) => {
      expect(takesTypedText(made(`<input type="${kind}" />`))).toBe(false);
    }
  );

  it('counts nothing that the screen keys are not kept off as typed in', () => {
    expect(takesTypedText(made('<button></button>'))).toBe(false);
    expect(takesTypedText(null)).toBe(false);
  });
});
