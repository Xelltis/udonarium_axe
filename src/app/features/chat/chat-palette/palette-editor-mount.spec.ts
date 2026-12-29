import { TestBed } from '@angular/core/testing';
import type { ChatEditorHost } from '@axe/features/chat/chat-editor/chat-editor';
import { PaletteEditorMount } from '@axe/features/chat/chat-palette/palette-editor-mount';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('the edit area of a palette', () => {
  const TEXT = '2d6 攻撃\n1d100 調べる\n2d6 かわす';
  let area: HTMLTextAreaElement;
  let mount: PaletteEditorMount;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    area = document.createElement('textarea');
    document.body.append(area);
    mount = TestBed.runInInjectionContext(
      () =>
        new PaletteEditorMount({
          isEditing: () => true,
          place: () => null,
          textArea: () => area,
          text: () => TEXT,
          api: {} as ChatEditorHost,
        })
    );
  });

  afterEach(() => {
    area.remove();
  });

  it('starts at the line asked for in a text area its form has given no text yet', () => {
    mount.startAt(1);
    mount.showStart();

    expect(area.value).toBe(TEXT);
    expect([area.selectionStart, area.selectionEnd]).toEqual([7, 7]);
    expect(mount.lineAtCaret()).toBe(1);
  });

  it('takes the keys with the text left where it is scrolled to', () => {
    const focus = vi.spyOn(area, 'focus');

    mount.focus();

    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(document.activeElement).toBe(area);
  });
});
