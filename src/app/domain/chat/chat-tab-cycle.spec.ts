import { ChatTab } from '@axe/domain/chat/chat-tab';
import { type HeldTab, keptTabOf, NOTHING_HELD, tabBeside, tabToShow } from '@axe/domain/chat/chat-tab-cycle';

describe('tabBeside()', () => {
  const tab = (identifier: string) => ({ identifier }) as ChatTab;
  const tabs = [tab('main'), tab('sub'), tab('system')];

  it('steps either way along the tabs, wrapping round at either end', () => {
    expect(tabBeside(tabs, 'main', 1)?.identifier).toBe('sub');
    expect(tabBeside(tabs, 'system', 1)?.identifier).toBe('main');
    expect(tabBeside(tabs, 'main', -1)?.identifier).toBe('system');
  });

  it('answers null where the current tab is not among them', () => {
    expect(tabBeside(tabs, 'gone', 1)).toBeNull();
    expect(tabBeside([], 'main', 1)).toBeNull();
  });
});

describe('tabToShow()', () => {
  const tab = (identifier: string) => ({ identifier, isSystemTab: identifier === 'SystemTab' }) as ChatTab;
  const system = tab('SystemTab');
  const lost = (identifier: string): HeldTab => ({ lost: identifier, fellBack: false });

  it('keeps the tab shown while it is in view, and falls to the first tab to talk in, past the system tab', () => {
    expect(tabToShow([tab('main'), tab('sub'), system], 'sub', NOTHING_HELD)).toBe('sub');
    expect(tabToShow([system, tab('talk')], 'gone', NOTHING_HELD)).toBe('talk');
    expect(tabToShow([system], 'gone', NOTHING_HELD)).toBe('SystemTab');
    expect(tabToShow([], 'gone', NOTHING_HELD)).toBe('');
  });

  it('goes back to the tab it lost once that is back, and leaves the system tab it fell on for a tab to talk in', () => {
    expect(tabToShow([system, tab('main')], 'SystemTab', lost('main'))).toBe('main');
    expect(tabToShow([system, tab('room-tab')], 'SystemTab', lost('main'))).toBe('room-tab');
    expect(tabToShow([system], 'SystemTab', lost('main'))).toBe('SystemTab');
  });

  it('leaves the system tab it fell on for want of any other once a tab to talk in comes', () => {
    expect(tabToShow([system, tab('main')], 'SystemTab', { lost: '', fellBack: true })).toBe('main');
    expect(tabToShow([system], 'SystemTab', { lost: '', fellBack: true })).toBe('SystemTab');
  });

  it('keeps the system tab the reader chose, with no tab lost', () => {
    expect(tabToShow([tab('main'), system], 'SystemTab', NOTHING_HELD)).toBe('SystemTab');
  });
});

describe('keptTabOf()', () => {
  const tab = (identifier: string) => ({ identifier, isSystemTab: identifier === 'SystemTab' }) as ChatTab;
  const system = tab('SystemTab');
  const lost = (identifier: string, fellBack = false): HeldTab => ({ lost: identifier, fellBack });

  it('stays on the tab shown while it is in view, with nothing remembered', () => {
    expect(keptTabOf([tab('main'), tab('sub')], 'sub', NOTHING_HELD)).toEqual({ tab: 'sub', held: NOTHING_HELD });
  });

  it('moves off a tab gone out of view and remembers it', () => {
    expect(keptTabOf([system, tab('sub')], 'main', NOTHING_HELD)).toEqual({ tab: 'sub', held: lost('main') });
    expect(keptTabOf([system], 'main', NOTHING_HELD)).toEqual({ tab: 'SystemTab', held: lost('main', true) });
  });

  it('goes back to the tab it lost once that is back, and forgets it', () => {
    expect(keptTabOf([system, tab('main')], 'SystemTab', lost('main', true))).toEqual({
      tab: 'main',
      held: NOTHING_HELD,
    });
  });

  it('keeps the first tab lost while it moves on from another', () => {
    expect(keptTabOf([system], 'sub', lost('main'))).toEqual({ tab: 'SystemTab', held: lost('main', true) });
  });

  it('remembers nothing where no tab was shown', () => {
    expect(keptTabOf([tab('main')], '', NOTHING_HELD)).toEqual({ tab: 'main', held: NOTHING_HELD });
    expect(keptTabOf([], '', NOTHING_HELD)).toEqual({ tab: '', held: NOTHING_HELD });
  });

  it('falls on the system tab where it is the only one, and moves on to a tab to talk in once one comes', () => {
    const opened = keptTabOf([system], '', NOTHING_HELD);
    expect(opened).toEqual({ tab: 'SystemTab', held: lost('', true) });

    expect(keptTabOf([system, tab('main')], opened.tab, opened.held)).toEqual({ tab: 'main', held: NOTHING_HELD });
  });

  it('stays on the system tab the reader chose as tabs come and go', () => {
    expect(keptTabOf([system, tab('main'), tab('sub')], 'SystemTab', NOTHING_HELD)).toEqual({
      tab: 'SystemTab',
      held: NOTHING_HELD,
    });
  });
});
