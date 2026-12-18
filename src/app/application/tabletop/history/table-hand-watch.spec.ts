import { type HandKeeper, TableHandWatch } from '@axe/application/tabletop/history/table-hand-watch';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';

describe('TableHandWatch', () => {
  const told: string[] = [];
  let watch: TableHandWatch;
  let field: HTMLInputElement;
  let button: HTMLButtonElement;

  const nameOf = (element: object | null | undefined) => (element === field ? ' field' : element ? ' other' : '');
  const keeper: HandKeeper = {
    press: (of) => told.push(`press${nameOf(of)}`),
    letGo: () => told.push('let go'),
    touch: (of) => told.push(`touch${nameOf(of)}`),
    leave: (of) => told.push(`leave${nameOf(of)}`),
    revert: (command) => told.push(command),
    mayRevert: () => mayRevert,
  };
  let mayRevert = true;

  beforeEach(() => {
    AttachedDocuments.reset(document);
    field = document.createElement('input');
    button = document.createElement('button');
    document.body.append(field, button);
    watch = new TableHandWatch(keeper);
    told.length = 0;
    mayRevert = true;
  });

  afterEach(() => {
    watch.destroy();
    field.remove();
    button.remove();
    AttachedDocuments.reset(document);
  });

  const point = (type: string, pointerId = 1, isPrimary = true) =>
    button.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId, isPrimary }));
  const key = (target: HTMLElement, name: string, init: KeyboardEventInit = {}) =>
    target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, ...init }));

  it('tells of a press, its release and the click that comes of it', () => {
    point('pointerdown');
    point('pointerup');
    button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(told).toEqual(['press', 'let go', 'touch']);
  });

  it('hears a press and its release ahead of a tool that keeps them from the rest of the page', () => {
    const takeForItsOwn = (event: Event) => event.stopImmediatePropagation();
    const kinds = ['pointerdown', 'pointerup'];
    for (const kind of kinds) window.addEventListener(kind, takeForItsOwn, true);
    try {
      point('pointerdown');
      point('pointerup');
    } finally {
      for (const kind of kinds) window.removeEventListener(kind, takeForItsOwn, true);
    }
    expect(told).toEqual(['press', 'let go']);
  });

  it('takes further fingers for part of the first one, which alone lets go', () => {
    point('pointerdown');
    point('pointerdown', 2, false);
    point('pointerup', 2, false);
    point('pointercancel');
    expect(told).toEqual(['press', 'let go']);
  });

  it('tells of a key, but not of one that only goes with another nor of those that undo', () => {
    key(button, 'Shift');
    key(button, 'g');
    key(button, 'g', { repeat: true });
    expect(told).toEqual(['press', 'let go', 'touch']);
  });

  it('takes the keys pressed while the pointer is held for part of that press, taking nothing back', () => {
    point('pointerdown');
    key(button, 'g');
    key(button, 'z', { ctrlKey: true });
    point('pointerup');
    key(button, 'z', { ctrlKey: true });
    expect(told).toEqual(['press', 'let go', 'undo']);
  });

  describe('the keys that take things back', () => {
    const pressed = (target: HTMLElement, name: string, init: KeyboardEventInit) => {
      told.length = 0;
      const went = key(target, name, { cancelable: true, ...init });
      return [...told, went ? 'left to the browser' : 'taken'];
    };

    it('reads Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y, with Command as well', () => {
      expect(pressed(button, 'z', { ctrlKey: true })).toEqual(['undo', 'taken']);
      expect(pressed(button, 'Z', { metaKey: true, shiftKey: true })).toEqual(['redo', 'taken']);
      expect(pressed(button, 'y', { ctrlKey: true })).toEqual(['redo', 'taken']);
      expect(pressed(button, 'z', { ctrlKey: true, altKey: true })).not.toContain('undo');
      expect(pressed(button, 'z', {})).not.toContain('undo');
    });

    it('leaves them to an editor that took them, and to a dialog', () => {
      const take = (event: Event) => event.preventDefault();
      button.addEventListener('keydown', take);
      expect(pressed(button, 'z', { ctrlKey: true })).toEqual(['taken']);
      button.removeEventListener('keydown', take);
      mayRevert = false;
      expect(pressed(button, 'z', { ctrlKey: true })).toEqual(['left to the browser']);
    });

    const type = (text: string) => {
      field.value = text;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    };

    it('leaves them to the text of the field they are pressed in, though it was just rubbed out', () => {
      type('abc');
      expect(pressed(field, 'z', { ctrlKey: true })).toEqual(['left to the browser']);
      type('');
      expect(pressed(field, 'z', { ctrlKey: true })).toEqual(['left to the browser']);
    });

    it('reads them in a field the app has emptied, as the chat box is once its line is sent', () => {
      type(':HP-5');
      field.value = '';
      expect(pressed(field, 'z', { ctrlKey: true })).toEqual(['undo', 'taken']);
    });

    it('leaves them to the typing they have just undone, though nothing of it is left', () => {
      const undoTyping = () => (field.value = '');
      field.addEventListener('keydown', undoTyping);
      type('abc');
      expect(pressed(field, 'z', { ctrlKey: true })).toEqual(['left to the browser']);
      expect(pressed(field, 'z', { ctrlKey: true })).toEqual(['left to the browser']);
      field.removeEventListener('keydown', undoTyping);
    });

    it('reads them in the editor of the chat once the line is sent, which holds them back from the browser', () => {
      let text = '';
      const editor = Object.defineProperties(document.createElement('div'), {
        isContentEditable: { value: true },
        chatText: { value: () => text },
      });
      editor.addEventListener('keydown', (event) => event.preventDefault());
      document.body.append(editor);
      const write = (next: string) => {
        editor.textContent = next;
        editor.dispatchEvent(new Event('input', { bubbles: true }));
        text = next;
      };
      write('abc');
      expect(pressed(editor, 'z', { ctrlKey: true })).toEqual(['taken']);
      text = '';
      expect(pressed(editor, 'z', { ctrlKey: true })).toEqual(['undo', 'taken']);
      write('');
      expect(pressed(editor, 'z', { ctrlKey: true })).toEqual(['taken']);
      editor.remove();
    });
  });

  it('tells of a field as it is written in and settled, not of each key', () => {
    key(field, 'a');
    field.dispatchEvent(new Event('input', { bubbles: true }));
    key(field, 'Enter');
    field.dispatchEvent(new Event('change', { bubbles: true }));
    expect(told).toEqual(['touch field', 'touch field', 'touch field']);
  });

  it('takes a checkbox for something pressed and a slider for a field', () => {
    const box = Object.assign(document.createElement('input'), { type: 'checkbox' });
    const slider = Object.assign(document.createElement('input'), { type: 'range' });
    document.body.append(box, slider);
    box.dispatchEvent(new Event('change', { bubbles: true }));
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    box.remove();
    slider.remove();
    expect(told).toEqual(['touch', 'touch other']);
  });

  it('settles a field left by a press, then goes on with the press as its own', () => {
    point('pointerdown');
    field.dispatchEvent(new FocusEvent('blur'));
    field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(told).toEqual(['press', 'touch field', 'leave field', 'press']);
  });

  it('follows the windows panels are drawn in until they close', () => {
    const other = document.implementation.createHTMLDocument();
    const view = new EventTarget();
    vi.spyOn(other, 'defaultView', 'get').mockReturnValue(view as unknown as Window & typeof globalThis);
    const point = (type: string) => view.dispatchEvent(new PointerEvent(type, { pointerId: 3, isPrimary: true }));
    AttachedDocuments.attach(other);
    point('pointerdown');
    AttachedDocuments.detach(other);
    point('pointerup');
    expect(told).toEqual(['press']);
  });
});
