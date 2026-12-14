/**
 * The kind of data a board editor leaves on the clipboard as it copies marks.
 *
 * The marks themselves stay in the editor; the clipboard only carries word of which editor
 * copied them. Nothing outside the browser reads a kind it does not know, so pasting it into
 * another program pastes nothing rather than a string nobody asked for.
 */
export const BOARD_MARKS_TYPE = 'application/x-axe-board-marks';

/** What a paste into a board editor brings onto the sheet. */
export type BoardPaste = 'marks' | 'pictures';

/** Leaves word on the clipboard that the editor named copied the marks, or says it could not. */
export function leaveCopyMark(data: Pick<DataTransfer, 'setData'> | null, copiedBy: string): boolean {
  if (!data) return false;
  data.setData(BOARD_MARKS_TYPE, copiedBy);
  return true;
}

/** The pictures on the clipboard, in the order they were copied; files of any other kind are left out. */
export function picturesOn(data: Pick<DataTransfer, 'files'> | null): File[] {
  return Array.from(data?.files ?? []).filter((file) => file.type.startsWith('image/'));
}

/**
 * What a paste into the editor named brings in: whatever was copied last, as far as the board
 * can paste it.
 *
 * The clipboard holds whatever was copied last, wherever it was copied. The editor's word is on
 * it only while the marks it copied are that last copy, so they come first. A picture copied in
 * any program since has taken the word off, and then the picture is pasted. Words copied since,
 * or marks copied in another editor, are nothing this board can paste, so the marks copied here
 * are pasted as they always were.
 */
export function boardPasteOf(data: Pick<DataTransfer, 'getData' | 'files'> | null, copiedBy: string): BoardPaste {
  if (data?.getData(BOARD_MARKS_TYPE) === copiedBy) return 'marks';
  return picturesOn(data).length > 0 ? 'pictures' : 'marks';
}
