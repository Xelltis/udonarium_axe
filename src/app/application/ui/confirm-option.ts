import type { GameObject } from '@axe/core/sync/game-object';

export interface ConfirmDialogOption {
  title?: string;
  message: string;
  okLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  /**
   * The thing in the room the question is about, as a piece asked to be reset is. A question about
   * a thing is taken away unanswered, answering no, once this seat may no longer know of it, as a
   * window about it is, and one asked about a thing it may not know of already is answered no at once.
   */
  about?: GameObject;
}
