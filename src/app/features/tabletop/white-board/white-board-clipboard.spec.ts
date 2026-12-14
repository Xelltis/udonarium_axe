import {
  BOARD_MARKS_TYPE,
  boardPasteOf,
  leaveCopyMark,
  picturesOn,
} from '@axe/features/tabletop/white-board/white-board-clipboard';

function clipboard(
  held: Record<string, string> = {},
  files: File[] = []
): Pick<DataTransfer, 'setData' | 'getData' | 'files'> {
  const data = new Map(Object.entries(held));
  return {
    setData: (format: string, value: string) => void data.set(format, value),
    getData: (format: string) => data.get(format) ?? '',
    files: files as unknown as FileList,
  };
}

function picture(name = 'shot.png'): File {
  return new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });
}

describe('the white board’s word on the clipboard', () => {
  it('pastes the marks an editor copied, back into that editor', () => {
    const data = clipboard();

    expect(leaveCopyMark(data, 'editor-a')).toBe(true);

    expect(boardPasteOf(data, 'editor-a')).toBe('marks');
  });

  it('pastes a picture copied anywhere since the marks, rather than the marks', () => {
    expect(boardPasteOf(clipboard({}, [picture()]), 'editor-a')).toBe('pictures');
  });

  it('pastes the marks copied here when what was copied since is nothing a board can paste', () => {
    const notes = new File(['a'], 'notes.txt', { type: 'text/plain' });

    expect(boardPasteOf(clipboard({ 'text/plain': 'words' }), 'editor-a')).toBe('marks');
    expect(boardPasteOf(clipboard({}, [notes]), 'editor-a')).toBe('marks');
    expect(boardPasteOf(clipboard(), 'editor-a')).toBe('marks');
    expect(boardPasteOf(null, 'editor-a')).toBe('marks');
  });

  it('takes no word from another editor for its own: a picture beside it is still pasted', () => {
    expect(boardPasteOf(clipboard({ [BOARD_MARKS_TYPE]: 'editor-a' }, [picture()]), 'editor-b')).toBe('pictures');
    expect(boardPasteOf(clipboard({ [BOARD_MARKS_TYPE]: 'editor-a' }, [picture()]), 'editor-a')).toBe('marks');
  });

  it('says so when there is no clipboard to leave word on', () => {
    expect(leaveCopyMark(null, 'editor-a')).toBe(false);
  });

  it('leaves its word under a kind of its own', () => {
    const data = clipboard();
    leaveCopyMark(data, 'editor-a');

    expect(data.getData(BOARD_MARKS_TYPE)).toBe('editor-a');
    expect(data.getData('text/plain')).toBe('');
  });

  it('takes only the pictures off the clipboard, in the order they were copied', () => {
    const first = picture('first.png');
    const second = picture('second.png');
    const notes = new File(['a'], 'notes.txt', { type: 'text/plain' });

    expect(picturesOn(clipboard({}, [first, notes, second]))).toEqual([first, second]);
    expect(picturesOn(null)).toEqual([]);
  });
});
