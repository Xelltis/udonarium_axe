import { PeerRole } from '@axe/domain/peer/peer-role';
import { defaultSwitchDefinition, SwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { pressRefusal, SwitchPressState } from '@axe/domain/tabletop/board-switch/switch-press-rules';

describe('pressRefusal', () => {
  const speaks: SwitchDefinition = {
    ...defaultSwitchDefinition(),
    actions: [{ kind: 'say', text: 'creak', delayMs: 0, extra: {} }],
  };
  const plays: SwitchDefinition = {
    ...defaultSwitchDefinition(),
    actions: [{ kind: 'sound', name: 'bell', delayMs: 0, extra: {} }],
  };
  const openTab = { plCanView: true, plCanSpeak: true, guestCanView: true, guestCanSpeak: true };

  function state(change: Partial<SwitchPressState>): SwitchPressState {
    return { definition: speaks, role: PeerRole.Player, tab: openTab, retired: false, ...change };
  }

  it('lets a player press a switch that speaks into a tab they may speak in', () => {
    expect(pressRefusal(state({}))).toBeNull();
  });

  it('turns away a switch with nothing in it, or one taken off the table', () => {
    expect(pressRefusal(state({ definition: defaultSwitchDefinition() }))).toBe('nothing');
    expect(pressRefusal(state({ retired: true }))).toBe('retired');
  });

  it('gives a hand nothing to press on a switch that does nothing but listen, bar the master trying it out', () => {
    const listens: SwitchDefinition = { ...speaks, when: ['heard'] };

    expect(pressRefusal(state({ definition: listens }))).toBe('nothing');
    expect(pressRefusal(state({ definition: listens, role: PeerRole.GameMaster }))).toBe('nothing');
    expect(pressRefusal(state({ definition: listens, trial: true }))).toBeNull();
    expect(pressRefusal(state({ definition: { ...speaks, when: ['press', 'heard'] } }))).toBeNull();
  });

  it('asks of a switch a line sets off only what it does for that line, and holds it to its conditions as ever', () => {
    const listens: SwitchDefinition = { ...speaks, when: ['heard'] };
    const closed = { ...openTab, plCanSpeak: false };

    expect(pressRefusal(state({ definition: listens, heard: listens.actions }))).toBeNull();
    expect(pressRefusal(state({ definition: listens, heard: [] }))).toBe('nothing');
    expect(pressRefusal(state({ definition: listens, heard: listens.actions, tab: closed }))).toBe('cannotSpeak');
    expect(pressRefusal(state({ definition: listens, heard: plays.actions, tab: closed }))).toBeNull();
    expect(pressRefusal(state({ definition: listens, heard: listens.actions, hasGo: false }))).toBe('spent');
    expect(pressRefusal(state({ definition: listens, heard: listens.actions, requirement: 'unmet' }))).toBe('unmet');
  });

  it('turns a watcher away unless the switch is left open to watchers', () => {
    expect(pressRefusal(state({ role: PeerRole.Guest }))).toBe('watching');
    expect(pressRefusal(state({ role: PeerRole.Guest, definition: { ...speaks, guests: true } }))).toBeNull();
  });

  it('turns a watcher away from every switch where a room server keeps watchers off the table', () => {
    const open = { ...speaks, guests: true };

    expect(pressRefusal(state({ role: PeerRole.Guest, definition: open, guestsKeptOut: true }))).toBe('watching');
    expect(pressRefusal(state({ definition: open, guestsKeptOut: true }))).toBeNull();
  });

  it('holds a switch that speaks to the tab it speaks into', () => {
    expect(pressRefusal(state({ tab: { ...openTab, plCanSpeak: false } }))).toBe('cannotSpeak');
    expect(pressRefusal(state({ tab: null }))).toBe('cannotSpeak');
    expect(pressRefusal(state({ role: PeerRole.GameMaster, tab: { ...openTab, isSystemTab: true } }))).toBe(
      'cannotSpeak'
    );
    expect(
      pressRefusal(
        state({
          role: PeerRole.Guest,
          definition: { ...speaks, guests: true },
          tab: { ...openTab, guestCanSpeak: false },
        })
      )
    ).toBe('cannotSpeak');
  });

  it('turns away a press where the switch has none left for the presser, bar a trial', () => {
    expect(pressRefusal(state({ hasGo: false }))).toBe('spent');
    expect(pressRefusal(state({ hasGo: false, role: PeerRole.GameMaster }))).toBe('spent');
    expect(pressRefusal(state({ hasGo: false, trial: true }))).toBeNull();
  });

  it('holds a player to where the switch has to be reached and seen from, but not the master', () => {
    const reached = { ...speaks, range: 2 };
    expect(pressRefusal(state({ definition: reached, reach: 'near' }))).toBeNull();
    expect(pressRefusal(state({ definition: reached, reach: 'tooFar' }))).toBe('tooFar');
    expect(pressRefusal(state({ definition: reached, reach: 'noPiece' }))).toBe('noPiece');
    expect(pressRefusal(state({ definition: reached, reach: 'tooFar', role: PeerRole.GameMaster }))).toBeNull();

    const seen = { ...speaks, needsSight: true };
    expect(pressRefusal(state({ definition: seen, inSight: false }))).toBe('unseen');
    expect(pressRefusal(state({ definition: seen, inSight: true }))).toBeNull();
    expect(pressRefusal(state({ definition: seen, inSight: false, role: PeerRole.GameMaster }))).toBeNull();
  });

  it('turns away a switch stopped from working, bar the master trying it out', () => {
    expect(pressRefusal(state({ disabled: true }))).toBe('disabled');
    expect(pressRefusal(state({ disabled: true, role: PeerRole.GameMaster }))).toBe('disabled');
    expect(pressRefusal(state({ disabled: true, role: PeerRole.GameMaster, trial: true }))).toBeNull();
    expect(pressRefusal(state({ disabled: true, retired: true }))).toBe('retired');
  });

  it('turns away a switch asking for what is not held, the master too, bar a trial', () => {
    expect(pressRefusal(state({ requirement: 'unmet' }))).toBe('unmet');
    expect(pressRefusal(state({ requirement: 'noPiece' }))).toBe('noPiece');
    expect(pressRefusal(state({ requirement: 'unmet', role: PeerRole.GameMaster }))).toBe('unmet');
    expect(pressRefusal(state({ requirement: 'unmet', trial: true }))).toBeNull();
    expect(pressRefusal(state({ requirement: 'met' }))).toBeNull();
    expect(pressRefusal(state({ requirement: 'unmet', hasGo: false }))).toBe('spent');
  });

  it('holds a switch to the tab where it speaks only as it goes off, or inside what it holds', () => {
    const silentTab = { ...openTab, plCanSpeak: false };
    const say = { kind: 'say' as const, text: 'creak', delayMs: 0, extra: {} };
    const offSpeaks: SwitchDefinition = { ...plays, flow: 'toggle', offActions: [say] };
    const nestedSpeaks: SwitchDefinition = {
      ...defaultSwitchDefinition(),
      actions: [
        {
          kind: 'random',
          lots: [{ weight: 1, actions: [say], extra: {} }],
          announce: false,
          delayMs: 0,
          extra: {},
        },
      ],
    };

    expect(pressRefusal(state({ definition: offSpeaks, tab: silentTab }))).toBe('cannotSpeak');
    expect(pressRefusal(state({ definition: nestedSpeaks, tab: silentTab }))).toBe('cannotSpeak');
    expect(pressRefusal(state({ definition: plays, tab: silentTab }))).toBeNull();
  });

  it('asks nothing of the tab for a switch that only plays something', () => {
    expect(pressRefusal(state({ definition: plays, tab: null }))).toBeNull();
  });
});
