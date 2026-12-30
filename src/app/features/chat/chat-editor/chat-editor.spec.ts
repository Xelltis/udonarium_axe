import { computed, signal } from '@angular/core';
import { delay } from '@axe/core/util/delay';
import { CHAT_COLORS, withoutChatDecoration } from '@axe/domain/chat/chat-decoration';
import { scanChatSyntax } from '@axe/domain/chat-syntax/chat-syntax';
import { type ChatEditorField, type ChatEditorHost, mountChatEditor } from '@axe/features/chat/chat-editor/chat-editor';
import { chatBubbleGap } from '@axe/features/chat/chat-editor/chat-editor-bubble';
import type {} from '@tiptap/extensions';
import { closeHistory } from '@tiptap/pm/history';
import { TextSelection } from '@tiptap/pm/state';

describe('the chat editor', () => {
  let parent: HTMLElement;
  let field: ChatEditorField | null = null;
  let says: string;
  let language: 'ja' | 'en';

  const host = (): ChatEditorHost =>
    ({
      mode: 'chat',
      placeholder: () => says,
      changed: () => undefined,
      session: () => null,
      completionWords: () => ({
        statuses: [],
        variables: [],
        portraits: [],
        effects: [],
        buffs: [],
        cutIns: [],
      }),
      language: () => language,
      cutInNames: () => new Set<string>(),
      portraitImage: () => null,
      translate: (key: string) => key,
    }) as unknown as ChatEditorHost;

  /**
   * Ends the word being made with an input method, as the browser does, and waits for the editor to
   * have taken up what waited on it.
   */
  async function endComposition(editor: ChatEditorField): Promise<void> {
    (editor.editor.view as unknown as { input: { composing: boolean } }).input.composing = false;
    editor.editor.view.dom.dispatchEvent(new CompositionEvent('compositionend'));
    await delay();
  }

  function mount(text: string): ChatEditorField {
    field = mountChatEditor(parent, { text, selection: { from: 0, to: 0 }, focused: false }, host());
    return field;
  }

  beforeEach(() => {
    says = '話す';
    language = 'ja';
    parent = document.createElement('div');
    document.body.append(parent);
  });

  afterEach(() => {
    field?.destroy();
    field = null;
    parent.remove();
  });

  it('names the box again as what the empty box says changes, as with the language', () => {
    const editor = mount('');
    const box = parent.querySelector('[contenteditable]')!;
    expect(box.getAttribute('aria-label')).toBe('話す');

    says = 'Say';
    editor.reconfigure();

    expect(box.getAttribute('aria-label')).toBe('Say');
  });

  /** Types letters one at a time, as the browser hands them over, the shortcuts typed as syntax and all. */
  function type(editor: ChatEditorField, letters: string): void {
    const view = editor.editor.view;
    for (const letter of letters) {
      const { from, to } = view.state.selection;
      const taken = view.someProp('handleTextInput', (handle) =>
        handle(view, from, to, letter, () => view.state.tr.insertText(letter, from, to))
      );
      if (!taken) view.dispatch(view.state.tr.insertText(letter, from, to));
    }
  }

  it('makes the name picked after an at mark the chip the line is read back as, a cut-in’s name too', async () => {
    const editor = mountChatEditor(parent, { text: '', selection: { from: 0, to: 0 }, focused: false }, {
      ...host(),
      completionWords: () => ({ ...host().completionWords(), cutIns: ['bgm'] }),
      cutInNames: () => new Set(['bgm']),
    } as ChatEditorHost);
    field = editor;
    const view = editor.editor.view;
    type(editor, 'hi @bg');
    await new Promise((resolve) => setTimeout(resolve));
    view.someProp('handleKeyDown', (handle) => handle(view, new KeyboardEvent('keydown', { key: 'Enter' })));
    const picked = parent.querySelector('[data-chip]')?.getAttribute('data-chip');
    expect(editor.text()).toBe('hi @bgm');

    editor.replaceRange(0, 0, '> ');

    expect(editor.text()).toBe('> hi @bgm');
    expect(parent.querySelector('[data-chip]')?.getAttribute('data-chip')).toBe(picked);
  });

  /** Mounts the editor offering these words, the list of names opened by what is typed. */
  function offering(words: Partial<ReturnType<ChatEditorHost['completionWords']>>, text = '', at = 0) {
    const editor = mountChatEditor(parent, { text, selection: { from: at, to: at }, focused: false }, {
      ...host(),
      completionWords: () => ({ ...host().completionWords(), ...words }),
    } as ChatEditorHost);
    field = editor;
    return editor;
  }

  function press(editor: ChatEditorField, init: KeyboardEventInit): void {
    const view = editor.editor.view;
    view.someProp('handleKeyDown', (handle) => handle(view, new KeyboardEvent('keydown', init)));
  }

  it('takes up the closing bracket standing after the caret as an effect is picked', async () => {
    const editor = offering({ effects: ['battle'] }, '《》', 1);
    type(editor, 'ba');
    await new Promise((resolve) => setTimeout(resolve));

    press(editor, { key: 'Enter' });

    expect(editor.text()).toBe('《battle》');
  });

  it('writes a look picked after 《 as the words of its token, taking up the closing bracket, and makes no chip of it', async () => {
    const editor = offering({ looks: ['見た目:毒'] }, '《》', 1);
    type(editor, '見');
    await new Promise((resolve) => setTimeout(resolve));

    press(editor, { key: 'Enter' });

    expect(editor.text()).toBe('《見た目:毒》');
    expect(parent.querySelector('[data-chip="effect"]')).toBeNull();
  });

  /** Has the editor told that a word was just made with an input method, as the browser tells it. */
  function wordMade(editor: ChatEditorField, word: string): void {
    editor.editor.view.dom.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: word }));
  }

  it('sends nothing on an Enter that comes right after a word is made, as some browsers send one', () => {
    const submit = vi.fn();
    const editor = mountChatEditor(parent, { text: '', selection: { from: 0, to: 0 }, focused: false }, {
      ...host(),
      submit,
    } as ChatEditorHost);
    field = editor;
    type(editor, '直後');

    wordMade(editor, '直後');
    press(editor, { key: 'Enter' });

    expect(submit).not.toHaveBeenCalled();
    expect(editor.text()).toBe('直後');
  });

  it('takes no name offered on an Enter that comes right after a word is made', async () => {
    const editor = offering({ effects: ['battle'] });
    type(editor, '《');
    await new Promise((resolve) => setTimeout(resolve));

    wordMade(editor, '《');
    press(editor, { key: 'Enter' });

    expect(editor.text()).toBe('《');
    expect(parent.querySelector('[data-chip="effect"]')).toBeNull();
  });

  it('breaks the line on Shift+Enter while names are offered, picking none', async () => {
    const editor = offering({ statuses: ['HP'] });
    type(editor, '{H');
    await new Promise((resolve) => setTimeout(resolve));

    press(editor, { key: 'Enter', shiftKey: true });

    expect(editor.text()).toBe('{H\n');
  });

  it('puts the caret at a chip’s edge when asked for a caret inside it, selecting nothing', () => {
    const editor = mount('a{HP}b');

    editor.select({ from: 3, to: 3 });

    const { from, to } = editor.selection();
    expect(from).toBe(to);
  });

  it('keeps the bar over a selection clear of the toolbar above it, and close under it where it opens below', () => {
    const toolbar = { top: 60, bottom: 96, height: 36 };

    expect(chatBubbleGap(toolbar, 'top', 100, 30)).toBe(44);
    expect(chatBubbleGap(toolbar, 'top-start', 100, 30)).toBe(44);
    expect(chatBubbleGap(toolbar, 'bottom', 100, 30)).toBe(8);
  });

  it('keeps the bar close over a selection the toolbar is clear of, or where there is no toolbar', () => {
    expect(chatBubbleGap({ top: 60, bottom: 96, height: 36 }, 'top', 300, 30)).toBe(8);
    expect(chatBubbleGap(null, 'top', 100, 30)).toBe(8);
    expect(chatBubbleGap({ top: 60, bottom: 60, height: 0 }, 'top', 100, 30)).toBe(8);
  });

  it('pastes the letters as they are with their blank lines kept, where asked to paste them plain', () => {
    const editor = mount('');

    editor.editor.view.pasteText('line1\n\n**line2**');

    expect(editor.text()).toBe('line1\n\n\\**line2\\**');
  });

  it('reads a paste that follows a Ctrl+Shift+V which pasted nothing as syntax', () => {
    const editor = mount('');
    const view = editor.editor.view;
    const press = new KeyboardEvent('keydown', { key: 'V', ctrlKey: true, shiftKey: true });
    view.someProp('handleKeyDown', (handle) => handle(view, press));
    view.dom.dispatchEvent(new KeyboardEvent('keyup', { key: 'V', ctrlKey: true, shiftKey: true }));

    const paste = new Event('paste') as ClipboardEvent;
    Object.defineProperty(paste, 'clipboardData', { value: { getData: () => '**a**' } });
    view.someProp('handlePaste', (handle) => handle(view, paste, view.state.doc.slice(0, 0)));

    expect(editor.text()).toBe('**a**');
  });

  it('reads a text dropped in with markup of its own as the chat’s syntax, as a paste is read', () => {
    const editor = mount('');
    const view = editor.editor.view;
    const drop = {
      dataTransfer: {
        getData: (type: string) => (type === 'text/plain' ? '**強打** {HP}' : '<b>**強打**</b> {HP}'),
      },
      clientX: 0,
      clientY: 0,
      preventDefault: () => undefined,
    } as unknown as DragEvent;

    const taken = view.someProp('handleDrop', (handle) => handle(view, drop, view.state.doc.slice(0, 0), false));

    expect(taken).toBe(true);
    expect(editor.text()).toBe('**強打** {HP}');
  });

  it('reads a text dropped in as the chat’s syntax, as a paste is read', () => {
    const editor = mount('');
    const view = editor.editor.view;

    const slice = view.someProp('clipboardTextParser', (parse) =>
      parse('**強打** {HP}', view.state.selection.$from, false, view)
    );

    expect(slice).toBeDefined();
    view.dispatch(view.state.tr.replaceSelection(slice!));
    expect(editor.text()).toBe('**強打** {HP}');
  });

  it('draws a stamp again as the room changes, once its picture has arrived, but not at every key', () => {
    let picture: string | null = null;
    const keys = new Set<string | undefined>();
    const editor = mountChatEditor(
      parent,
      { text: '見て［絵:image:abc］', selection: { from: 0, to: 0 }, focused: false },
      {
        ...host(),
        stampHtml: (_id: string, key?: string) => {
          keys.add(key);
          return picture;
        },
      } as ChatEditorHost
    );
    field = editor;
    expect(parent.querySelector('[data-chip="stamp"]')?.textContent).toBe('［絵］');

    picture = '<img alt="絵">';
    editor.refresh(true);
    expect(parent.querySelector('[data-chip="stamp"] img')).toBeNull();
    vi.useFakeTimers();
    try {
      editor.refreshSoon();
      editor.refreshSoon();
      expect(parent.querySelector('[data-chip="stamp"] img')).toBeNull();
      vi.advanceTimersByTime(1000);
    } finally {
      vi.useRealTimers();
    }

    expect(parent.querySelector('[data-chip="stamp"] img')).not.toBeNull();
    expect(keys.size).toBe(1);
    expect([...keys][0]).toBeTruthy();
  });

  it('writes the hints over its syntax again in the language switched to', () => {
    let tongue = 'ja';
    const written = signal('見て @笑顔');
    const session = {
      scan: computed(() => scanChatSyntax(written())),
      diagnostics: signal([]),
      annotations: signal([]),
      rolls: signal([]),
    };
    const editor = mountChatEditor(parent, { text: written(), selection: { from: 0, to: 0 }, focused: false }, {
      ...host(),
      session: () => session,
      changed: (text: string) => written.set(text),
      translate: (key: string) => `${tongue}:${key}`,
    } as unknown as ChatEditorHost);
    field = editor;
    const view = editor.editor.view;
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
    type(editor, ' です');
    editor.refresh(false);
    const tip = () => parent.querySelector('[data-chip="portrait"]')?.getAttribute('data-tip');
    expect(tip()).toBe('ja:feature.chat.lint.chipNotAtEnd');

    tongue = 'en';
    editor.reconfigure();

    expect(tip()).toBe('en:feature.chat.lint.chipNotAtEnd');
  });

  it('keeps what the last check found marked while the reader types on, until the next check', () => {
    const written = signal(':気力-1 あ');
    const session = {
      scan: computed(() => scanChatSyntax(written())),
      diagnostics: signal([{ from: 0, to: 6, severity: 'error', code: 'res.unknownStatus' }]),
      annotations: signal([]),
      rolls: signal([]),
    };
    const editor = mountChatEditor(parent, { text: written(), selection: { from: 0, to: 0 }, focused: false }, {
      ...host(),
      session: () => session,
      changed: (text: string) => written.set(text),
    } as unknown as ChatEditorHost);
    field = editor;
    editor.refresh(false);
    expect(parent.querySelector('.chat-lint-error')?.textContent).toBe(':気力-1');

    const view = editor.editor.view;
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
    type(editor, 'い');
    editor.refresh(true);

    expect(parent.querySelector('.chat-lint-error')?.textContent).toBe(':気力-1');
  });

  it('shows what a roll comes out as over the roll once it is checked', () => {
    const written = signal('2d6 攻撃');
    const session = {
      scan: computed(() => scanChatSyntax(written())),
      diagnostics: signal([]),
      annotations: signal([]),
      rolls: signal([{ kind: 'roll', label: '(2D6) ＞ 7', from: 0, to: 3 }]),
    };
    field = mountChatEditor(parent, { text: written(), selection: { from: 0, to: 0 }, focused: false }, {
      ...host(),
      session: () => session,
    } as unknown as ChatEditorHost);

    field.refresh(false);

    const tipped = parent.querySelector('[data-tip="(2D6) ＞ 7"]');
    expect(tipped?.textContent).toBe('2d6');
  });

  it('tints a bubble notation with the colour it names, and one naming no colour with none of its own', () => {
    const written = '[吹き出し:桃]こんにちは[bubble:zzz]';
    const session = {
      scan: computed(() => scanChatSyntax(written)),
      diagnostics: signal([]),
      annotations: signal([]),
      rolls: signal([]),
    };
    field = mountChatEditor(parent, { text: written, selection: { from: 0, to: 0 }, focused: false }, {
      ...host(),
      session: () => session,
    } as unknown as ChatEditorHost);

    field.refresh(false);

    const tinted = [...parent.querySelectorAll<HTMLElement>('.chat-rich-balloon')].map((span) => [
      span.textContent,
      span.style.getPropertyValue('--syntax-tint').trim(),
    ]);
    expect(tinted).toEqual([
      ['[吹き出し:桃]', CHAT_COLORS.pink],
      ['[bubble:zzz]', ''],
    ]);
    expect(parent.querySelector('.chat-rich-bubble')).toBeNull();
  });

  it('says it held the keys once taken off the page while holding them, and not once they went elsewhere', () => {
    const editor = mount('words');
    editor.focus();
    parent.remove();
    expect(editor.snapshot().focused).toBe(true);

    document.body.append(parent);
    editor.focus();
    const other = document.createElement('input');
    document.body.append(other);
    try {
      other.focus();
      expect(editor.snapshot().focused).toBe(false);
    } finally {
      other.remove();
    }
  });

  it('has no bar over words selected to be shown while the keys are elsewhere, but over those the reader selects', async () => {
    const editor = mount('両手斧で斬る');
    const bar = (editor as unknown as { bubble: { element: HTMLElement } }).bubble.element;
    const settle = () => new Promise((resolve) => setTimeout(resolve, 300));

    editor.reveal({ from: 0, to: 3 });
    await settle();
    expect(editor.selection()).toEqual({ from: 0, to: 3 });
    expect(bar.isConnected).toBe(false);

    editor.focus();
    const { view } = editor.editor;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 3)));
    await settle();
    expect(bar.isConnected).toBe(true);
  });

  it('names the buttons of the bar over a selection again as the language changes', () => {
    let tongue = 'ja';
    const editor = mountChatEditor(parent, { text: '', selection: { from: 0, to: 0 }, focused: false }, {
      ...host(),
      translate: (key: string) => `${tongue}:${key}`,
    } as unknown as ChatEditorHost);
    field = editor;
    const bar = (editor as unknown as { bubble: { element: HTMLElement } }).bubble.element;
    expect(bar.querySelector('button')?.getAttribute('aria-label')).toBe('ja:feature.chat.decoration.bold');

    tongue = 'en';
    editor.reconfigure();

    expect(bar.querySelector('button')?.getAttribute('aria-label')).toBe('en:feature.chat.decoration.bold');
    expect(bar.querySelector('.chat-rich-bubble-clear')?.getAttribute('title')).toBe(
      'en:feature.chat.toolbar.clearColor'
    );
  });

  it('breaks the line on Shift+Enter where Enter sends nothing, as in a palette', () => {
    const editor = mountChatEditor(parent, { text: 'ab', selection: { from: 1, to: 1 }, focused: false }, {
      ...host(),
      mode: 'palette',
    } as ChatEditorHost);
    field = editor;
    const view = editor.editor.view;

    view.someProp('handleKeyDown', (handle) =>
      handle(view, new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true }))
    );

    expect(editor.text()).toBe('a\nb');
  });

  it('keeps a line that came bold over its quote mark as no quote, once a letter is typed into it', () => {
    const editor = mount('**> x**');
    const view = editor.editor.view;
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));

    type(editor, 'y');

    expect(editor.text()).toBe('**> xy**');
  });

  it('puts a portrait picked in place of the one the line already ends with', () => {
    const editor = mount('hello @hide');

    editor.insertChip({ kind: 'portrait', raw: '@face', command: { type: 'name', name: 'face' } }, 'end');

    expect(editor.text()).toBe('hello @face');
  });

  it('makes a decoration closed round a chip, as round any other text', () => {
    const editor = mount('');

    type(editor, '**{HP}**');

    expect(editor.text()).toBe('**{HP}**');
    expect(parent.querySelector('strong, .chat-deco-bold, b')).not.toBeNull();
  });

  it('splits a paragraph where a line break comes into it, so that each line is a paragraph', () => {
    const editor = mount('ab');
    const view = editor.editor.view;

    editor.select({ from: 1, to: 1 });
    view.dispatch(view.state.tr.insertText('x\ny'));

    expect(view.state.doc.childCount).toBe(2);
    expect(editor.text()).toBe('ax\nyb');
    expect(editor.selection()).toEqual({ from: 4, to: 4 });
  });

  it('puts a portrait in at the end plain, whatever the caret stands in', () => {
    const editor = mount('**ab**');
    editor.select({ from: 3, to: 3 });

    editor.insertChip({ kind: 'portrait', command: { type: 'name', name: 'face' }, raw: '@face' }, 'end');

    expect(editor.text()).toBe('**ab** @face');
    expect(editor.editor.state.doc.lastChild!.lastChild!.marks).toEqual([]);
  });

  it('keeps a line written as it was when the reader switches the language, until it is touched again', () => {
    const editor = mount('[赤]x[/赤]');
    editor.select({ from: 5, to: 5 });
    type(editor, 'y');
    expect(editor.text()).toBe('[赤]xy[/赤]');

    language = 'en';
    expect(editor.text()).toBe('[赤]xy[/赤]');

    type(editor, 'z');
    expect(editor.text()).toBe('[red]xyz[/red]');
  });

  it('brings back no line cleared as sent with an undo', () => {
    const editor = mount('');
    type(editor, 'sent');
    const view = editor.editor.view;
    view.dispatch(closeHistory(view.state.tr));

    editor.setText('', undefined, false);
    editor.editor.commands.undo();

    expect(editor.text()).toBe('');
  });

  it('brings back nothing of what was written before a line cleared as sent, however many times undone', () => {
    const editor = mount('');
    type(editor, 'hello');
    const view = editor.editor.view;
    view.dispatch(closeHistory(view.state.tr));
    view.dispatch(view.state.tr.delete(view.state.selection.from - 1, view.state.selection.from));
    expect(editor.text()).toBe('hell');

    editor.setText('', undefined, false);
    for (let undo = 0; undo < 3; undo++) editor.editor.commands.undo();

    expect(editor.text()).toBe('');
  });

  it('puts a text that waited on a word being made in as asked, and tells the holder what it then holds', async () => {
    const told: string[] = [];
    const editor = mountChatEditor(parent, { text: '', selection: { from: 0, to: 0 }, focused: false }, {
      ...host(),
      changed: (text: string) => told.push(text),
    } as ChatEditorHost);
    field = editor;
    type(editor, 'sent');
    const view = editor.editor.view;
    view.dispatch(closeHistory(view.state.tr));
    const input = (view as unknown as { input: { composing: boolean } }).input;

    input.composing = true;
    editor.setText('', undefined, false);
    view.dispatch(view.state.tr.insertText('語'));
    await endComposition(editor);

    expect(editor.text()).toBe('');
    expect(told.at(-1)).toBe('');
    editor.editor.commands.undo();
    expect(editor.text()).not.toContain('sent');
  });

  it('keeps a clear not to be undone so, though the same text is set again while the word is made', async () => {
    const editor = mount('');
    type(editor, 'sent');
    const view = editor.editor.view;
    view.dispatch(closeHistory(view.state.tr));
    const input = (view as unknown as { input: { composing: boolean } }).input;

    input.composing = true;
    editor.setText('', undefined, false);
    editor.setText('');
    await endComposition(editor);
    editor.editor.commands.undo();

    expect(editor.text()).toBe('');
  });

  it('makes no change on the Backspace the view hands on as a word being made loses a letter', () => {
    const editor = mount('');
    type(editor, 'こんにち');
    const view = editor.editor.view;
    const input = (view as unknown as { input: { composing: boolean } }).input;
    let changes = 0;
    editor.editor.on('transaction', () => (changes += 1));

    input.composing = true;
    const taken = view.someProp('handleKeyDown', (handle) =>
      handle(view, new KeyboardEvent('keydown', { key: 'Backspace', keyCode: 8 }))
    );
    input.composing = false;

    expect(taken).toBeFalsy();
    expect(changes).toBe(0);
    expect(editor.text()).toBe('こんにち');
  });

  it('still takes away what is selected on Backspace once no word is being made', () => {
    const editor = mount('abc');
    const view = editor.editor.view;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 4)));

    view.someProp('handleKeyDown', (handle) =>
      handle(view, new KeyboardEvent('keydown', { key: 'Backspace', keyCode: 8 }))
    );

    expect(editor.text()).toBe('');
  });

  it('puts in nothing that waited on a word being made once the editor is taken down', async () => {
    const told: string[] = [];
    const editor = mountChatEditor(parent, { text: 'sent', selection: { from: 0, to: 0 }, focused: false }, {
      ...host(),
      changed: (text: string) => told.push(text),
    } as ChatEditorHost);
    const input = (editor.editor.view as unknown as { input: { composing: boolean } }).input;
    input.composing = true;
    editor.setText('');
    const ended = endComposition(editor);

    editor.destroy();

    await expect(ended).resolves.toBeUndefined();
    expect(told).toEqual([]);
  });

  it('writes over a stretch across the edge of a decoration, leaving its marks where they stand', () => {
    const editor = mount('**abc**d');

    editor.replaceRange(4, 8, '2D6 ');

    expect(withoutChatDecoration(editor.text())).toBe('ab2D6 ');
    expect(editor.text().startsWith('**ab')).toBe(true);
  });

  it('makes a ruby typed in the chip the line is read back as, split where the chat splits it', () => {
    const editor = mount('');

    type(editor, '|漢《か《な》');

    const chips: Record<string, unknown>[] = [];
    editor.editor.state.doc.descendants((node) => void (node.isAtom && chips.push(node.attrs)));
    expect(editor.text()).toBe('|漢《か《な》');
    expect(chips).toEqual([expect.objectContaining({ base: '漢', reading: 'か《な' })]);
  });

  it('reads what it writes as syntax, as typed syntax is read', () => {
    const editor = mount('ab');

    editor.replaceRange(1, 1, '**x**');

    expect(editor.text()).toBe('a**x**b');
    expect(editor.editor.state.doc.firstChild!.child(1).marks.map((mark) => mark.type.name)).toContain('chatBold');
  });

  it('writes what is asked to go in plain outside the decoration it is written into', () => {
    const editor = mount('**ab**');

    editor.replaceRange(4, 4, ' :HP-1', undefined, true);

    expect(editor.text()).toBe('**ab** :HP-1');
  });

  it('writes what begins a line before the decoration the line starts with', () => {
    const editor = mount('**大事な話**');

    editor.replaceRange(0, 0, '> ');

    expect(editor.text()).toBe('> **大事な話**');
  });

  it('puts what it writes where it was written, a letter like its stand-in elsewhere in the line or not', () => {
    const editor = mount('\ue000a');

    editor.replaceRange(2, 2, 'b');

    expect(editor.text()).toBe('\ue000ab');
  });

  it('puts the caret after what it wrote, and keeps a selection beyond it where it stood', () => {
    const editor = mount('x **y** z');

    editor.replaceRange(0, 0, 'S', { from: 4 + 1, to: 5 + 1 });

    expect(editor.text()).toBe('Sx **y** z');
    expect(editor.selection()).toEqual({ from: 5, to: 6 });
  });
});
