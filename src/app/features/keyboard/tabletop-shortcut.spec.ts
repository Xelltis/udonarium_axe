import { shortcutProbesOf } from '@axe/domain/ui/keyboard-shortcuts';
import { TabletopKeyContext, tabletopKeyDown, walkOfCommand } from '@axe/features/keyboard/tabletop-shortcut';

describe('tabletopKeyDown', () => {
  const idle: TabletopKeyContext = {
    focus: 'none',
    onTable: true,
    wordsPicked: false,
    modal: false,
    typing: false,
    composing: false,
    chord: false,
    alt: false,
    shift: false,
    code: '',
  };

  it('aims at the picked pieces on T', () => {
    expect(tabletopKeyDown('t', idle)).toBe('target');
    expect(tabletopKeyDown('T', idle)).toBe('target');
  });

  it('takes every aim away on Shift+T', () => {
    expect(tabletopKeyDown('T', { ...idle, shift: true })).toBe('clearTargets');
  });

  it('aims at every piece on the table on Alt+T, and at every piece on a side on Alt+Shift+T, by where the T stands', () => {
    const alt = { ...idle, alt: true, code: 'KeyT' };

    expect(tabletopKeyDown('t', alt)).toBe('targetAll');
    expect(tabletopKeyDown('†', alt)).toBe('targetAll');
    expect(tabletopKeyDown('T', { ...alt, shift: true })).toBe('targetSide');
    expect(tabletopKeyDown('t', { ...alt, focus: 'pressed' })).toBeNull();
    expect(tabletopKeyDown('t', { ...alt, chord: true })).toBeNull();
  });

  it('reads no other key with Alt down', () => {
    const alt = { ...idle, alt: true };

    expect(tabletopKeyDown('g', { ...alt, code: 'KeyG' })).toBeNull();
    expect(tabletopKeyDown('m', { ...alt, code: 'KeyM' })).toBeNull();
    expect(tabletopKeyDown('Tab', { ...alt, code: 'Tab' })).toBeNull();
  });

  it('switches who the picked pieces are disclosed to on G', () => {
    expect(tabletopKeyDown('g', idle)).toBe('toggleDisclosure');
    expect(tabletopKeyDown('G', { ...idle, shift: true })).toBeNull();
  });

  it('takes the ruler up or puts it away on M, and not with Shift', () => {
    expect(tabletopKeyDown('m', idle)).toBe('toggleRuler');
    expect(tabletopKeyDown('Ｍ', idle)).toBe('toggleRuler');
    expect(tabletopKeyDown('M', { ...idle, shift: true })).toBeNull();
  });

  it('walks the picked pieces on W, A, S, D, Z and C, by where the keys stand, and not with anything held', () => {
    const on = (code: string, context: Partial<TabletopKeyContext> = {}, key = '') =>
      tabletopKeyDown(key, { ...idle, code, ...context });

    expect(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyZ', 'KeyC'].map((code) => on(code))).toEqual([
      'walk:forward',
      'walk:left',
      'walk:back',
      'walk:right',
      'walk:backLeft',
      'walk:backRight',
    ]);
    expect(on('KeyW', {}, 'Process')).toBe('walk:forward');
    expect(on('KeyZ', { chord: true }, 'z')).toBeNull();
    expect(on('KeyW', { shift: true }, 'W')).toBeNull();
    expect(on('KeyW', { alt: true })).toBeNull();
    expect(on('KeyW', { typing: true })).toBeNull();
    expect(on('KeyW', { focus: 'pressed' })).toBeNull();
    expect(on('KeyW', { modal: true })).toBeNull();
    expect(walkOfCommand('walk:backLeft')).toBe('backLeft');
    expect(walkOfCommand('target')).toBeNull();
  });

  it('aims at the next piece of the other side on Tab, and the one before on Shift+Tab, but not while typing', () => {
    expect(tabletopKeyDown('Tab', idle)).toBe('nextTarget');
    expect(tabletopKeyDown('Tab', { ...idle, shift: true })).toBe('previousTarget');
    expect(tabletopKeyDown('Tab', { ...idle, typing: true })).toBeNull();
  });

  it('reads Tab with the focus left on a control the pointer pressed, but moves the focus on where it was moved from the keyboard', () => {
    expect(tabletopKeyDown('Tab', { ...idle, focus: 'pressed' })).toBe('nextTarget');
    expect(tabletopKeyDown('Tab', { ...idle, focus: 'pressed', shift: true })).toBe('previousTarget');
    expect(tabletopKeyDown('Tab', { ...idle, focus: 'keyboard' })).toBeNull();
    expect(tabletopKeyDown('Tab', { ...idle, focus: 'keyboard', shift: true })).toBeNull();
  });

  it('reads the letters with the focus on nothing alone', () => {
    expect(tabletopKeyDown('t', { ...idle, focus: 'pressed' })).toBeNull();
    expect(tabletopKeyDown('t', { ...idle, focus: 'keyboard' })).toBeNull();
  });

  it('reads no key under a dialog', () => {
    expect(tabletopKeyDown('Tab', { ...idle, modal: true })).toBeNull();
    expect(tabletopKeyDown('t', { ...idle, modal: true })).toBeNull();
  });

  it('reads the full-width letters a board left in Japanese input sends', () => {
    expect(tabletopKeyDown('ｔ', idle)).toBe('target');
    expect(tabletopKeyDown('Ｇ', idle)).toBe('toggleDisclosure');
  });

  it('leaves the key alone while typing, composing or holding another modifier', () => {
    expect(tabletopKeyDown('t', { ...idle, typing: true })).toBeNull();
    expect(tabletopKeyDown('t', { ...idle, composing: true })).toBeNull();
    expect(tabletopKeyDown('t', { ...idle, chord: true })).toBeNull();
  });

  it('copies and pastes with Ctrl at the table, leaving words picked out on the page to the browser', () => {
    const chord = { ...idle, chord: true };
    expect(tabletopKeyDown('c', chord)).toBe('copy');
    expect(tabletopKeyDown('v', chord)).toBe('paste');
    expect(tabletopKeyDown('c', { ...chord, wordsPicked: true })).toBeNull();
    expect(tabletopKeyDown('v', { ...chord, shift: true })).toBeNull();
    expect(tabletopKeyDown('v', { ...chord, alt: true })).toBeNull();
    expect(tabletopKeyDown('v', { ...chord, modal: true })).toBeNull();
  });

  it('pastes nothing on the table while a field is written in, or where the reader is at a panel', () => {
    const chord = { ...idle, chord: true };
    expect(tabletopKeyDown('v', { ...chord, typing: true })).toBeNull();
    expect(tabletopKeyDown('v', { ...chord, focus: 'pressed', onTable: false })).toBeNull();
    expect(tabletopKeyDown('v', { ...chord, focus: 'keyboard' })).toBeNull();
    expect(tabletopKeyDown('v', { ...chord, focus: 'pressed', onTable: true })).toBe('paste');
  });

  it('answers no other key', () => {
    expect(tabletopKeyDown('r', idle)).toBeNull();
    expect(tabletopKeyDown('Enter', idle)).toBeNull();
  });
});

describe('the table’s lines on the list of keys', () => {
  for (const { id, probe } of shortcutProbesOf('tabletop')) {
    it(`answers ${id} as listed`, () => {
      const context: TabletopKeyContext = {
        focus: 'none',
        onTable: true,
        wordsPicked: false,
        modal: false,
        typing: false,
        composing: false,
        chord: !!probe.ctrl,
        alt: !!probe.alt,
        shift: !!probe.shift,
        code: probe.code ?? '',
      };
      expect(tabletopKeyDown(probe.key ?? '', context)).toBe(probe.command);
    });
  }
});
