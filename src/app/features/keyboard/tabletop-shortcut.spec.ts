import { shortcutProbesOf } from '@axe/domain/ui/keyboard-shortcuts';
import { TabletopKeyContext, tabletopKeyDown } from '@axe/features/keyboard/tabletop-shortcut';

describe('tabletopKeyDown', () => {
  const idle: TabletopKeyContext = {
    focus: 'none',
    modal: false,
    typing: false,
    composing: false,
    chord: false,
    shift: false,
  };

  it('aims at the picked pieces on T', () => {
    expect(tabletopKeyDown('t', idle)).toBe('target');
    expect(tabletopKeyDown('T', idle)).toBe('target');
  });

  it('takes every aim away on Shift+T', () => {
    expect(tabletopKeyDown('T', { ...idle, shift: true })).toBe('clearTargets');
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

  it.each([
    ['t', false, 'target'],
    ['T', true, 'clearTargets'],
    ['g', false, 'toggleDisclosure'],
    ['m', false, 'toggleRuler'],
  ] as const)(
    'reads %s with the focus left on a control the pointer pressed, as with it on nothing',
    (key, shift, command) => {
      expect(tabletopKeyDown(key, { ...idle, shift, focus: 'none' })).toBe(command);
      expect(tabletopKeyDown(key, { ...idle, shift, focus: 'pressed' })).toBe(command);
    }
  );

  it('leaves the letters to where the keyboard moved the focus, and to a field that is typed in though the pointer pressed it', () => {
    expect(tabletopKeyDown('t', { ...idle, focus: 'keyboard' })).toBeNull();
    expect(tabletopKeyDown('m', { ...idle, focus: 'keyboard' })).toBeNull();
    expect(tabletopKeyDown('t', { ...idle, focus: 'pressed', typing: true })).toBeNull();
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
        modal: false,
        typing: false,
        composing: false,
        chord: !!(probe.ctrl || probe.alt),
        shift: !!probe.shift,
      };
      expect(tabletopKeyDown(probe.key ?? '', context)).toBe(probe.command);
    });
  }
});
