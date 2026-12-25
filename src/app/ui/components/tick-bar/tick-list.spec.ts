import { signal } from '@angular/core';
import { TickList } from '@axe/ui/components/tick-bar/tick-list';

describe('TickList', () => {
  const everything = ['a', 'b', 'c', 'd', 'e', 'f'];
  let shown: ReturnType<typeof signal<string[]>>;
  let ticks: TickList;

  beforeEach(() => {
    shown = signal(everything);
    ticks = new TickList(shown, () => everything);
  });

  it('acts on what is ticked in the order it is shown, and unticks on a second press', () => {
    ticks.toggle('d');
    ticks.toggle('b');
    expect(ticks.acted()).toEqual(['b', 'd']);

    ticks.toggle('d');
    expect(ticks.acted()).toEqual(['b']);
  });

  it('ticks all it shows and no more, keeping a tick under another tag, which it counts and does not act on', () => {
    ticks.toggle('f');
    shown.set(['a', 'b']);

    ticks.tickShown();

    expect(ticks.acted()).toEqual(['a', 'b']);
    expect(ticks.allShownTicked()).toBe(true);
    expect(ticks.elsewhereCount()).toBe(1);
    expect(ticks.has('c')).toBe(false);
  });

  it('unticks everything at once, under other tags too', () => {
    ticks.toggle('f');
    shown.set(['a', 'b']);
    ticks.tickShown();

    ticks.clear();

    expect([ticks.acted(), ticks.elsewhereCount()]).toEqual([[], 0]);
  });

  it('counts no tick on what is gone altogether', () => {
    let held = everything;
    const some = signal(everything);
    const list = new TickList(some, () => held);
    list.toggle('f');
    held = ['a', 'b'];
    some.set(['a', 'b']);

    expect(list.elsewhereCount()).toBe(0);
  });

  it.each([
    ['down', 'b', 'e'],
    ['up', 'e', 'b'],
  ])('ticks everything from the last one pressed with Shift held, going %s the list', (_way, from, to) => {
    ticks.toggle(from);
    ticks.toggle(to, true);

    expect(ticks.acted()).toEqual(['b', 'c', 'd', 'e']);
  });

  it('unticks everything from the last one pressed where the one pressed with Shift was ticked', () => {
    ticks.tickShown();
    ticks.toggle('b');
    ticks.toggle('d', true);

    expect(ticks.acted()).toEqual(['a', 'e', 'f']);
  });

  it('ticks the one pressed alone with Shift held where the last one pressed is no longer shown, or all were unticked', () => {
    ticks.toggle('a');
    shown.set(['c', 'd', 'e']);
    ticks.toggle('e', true);
    expect(ticks.acted()).toEqual(['e']);

    ticks.clear();
    ticks.toggle('c', true);
    expect(ticks.acted()).toEqual(['c']);
  });

  it('moves a tick to what took the place of the one ticked', () => {
    ticks.toggle('b');
    ticks.passOn('b', 'c');

    expect(ticks.acted()).toEqual(['c']);
  });

  it('has not everything ticked while it shows nothing', () => {
    shown.set([]);

    expect(ticks.allShownTicked()).toBe(false);
  });
});
