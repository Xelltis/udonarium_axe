import { isHtmlElement, isHtmlTag } from '@axe/core/util/dom-node';

/**
 * Whether a keystroke is going into text, in this window or in one a panel was taken out into.
 *
 * The screen keys — stepping, switching, grabbing with space — stay out of the way while text is being typed.
 * Copying the test around means a new input field leaves some screens still stealing keys.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!isHtmlElement(target)) return false;
  if (target.isContentEditable) return true;
  const tagName = target.tagName.toLowerCase();
  return tagName === 'input' || tagName === 'textarea' || tagName === 'select';
}

/** The kinds of `<input>` that are pressed or dragged and never typed in. */
const POINTED_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/**
 * Whether text is typed where an element is, so that taking the focus away from it would cut the
 * typing short.
 *
 * Narrower than {@link isTypingTarget}, which keeps the screen keys off every field: a slider or a
 * checkbox is a field that is pressed, and gives the focus up like a button once it has been. An
 * `<input>` of a kind not known to be pressed counts as typed in.
 */
export function takesTypedText(target: EventTarget | null): boolean {
  if (!isTypingTarget(target)) return false;
  return !isHtmlTag(target, 'input') || !POINTED_INPUT_TYPES.has(target.type);
}
