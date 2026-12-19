import {
  clampSwitchDelay,
  defaultSwitchDefinition,
  encodeSwitchDefinition,
  isWorkingSwitchKind,
  MAX_SWITCH_ACTIONS,
  MAX_SWITCH_DELAY_MS,
  MAX_SWITCH_DEPTH,
  newSwitchAction,
  parseSwitchDefinition,
  readSwitchActionList,
  readSwitchDoorMove,
  readSwitchMoments,
  SWITCH_ACTION_KINDS,
  switchAsksOfPresser,
  switchDoesAnything,
  switchKindFitsAt,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { SWITCH_EFFECT_KINDS } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { SWITCH_NESTED_KINDS } from '@axe/domain/tabletop/board-switch/switch-nested-action';

describe('switch definitions', () => {
  it('reads nothing, or anything unreadable, as a switch that speaks for its presser and does nothing', () => {
    for (const stored of [undefined, null, '', '   ', '{', '[]', '"text"', '42']) {
      expect(parseSwitchDefinition(stored as string)).toEqual(defaultSwitchDefinition());
    }
  });

  it('brings back what it wrote', () => {
    const written = {
      ...defaultSwitchDefinition(),
      label: '宝箱を開ける',
      speaker: 'host' as const,
      tab: 'tab-1',
      gameType: 'Cthulhu7th',
      guests: true,
      range: 3,
      needsSight: true,
      repeat: 'oncePerPiece' as const,
      actions: [
        { ...newSwitchAction('say'), text: '1d100<={目星}' },
        { ...newSwitchAction('secret'), text: '床板の下に鍵', to: 'master' as const },
        { kind: 'sound' as const, name: 'chest.mp3', delayMs: 500, extra: {} },
        { kind: 'effect' as const, name: 'sparkle', delayMs: 0, extra: {} },
        { kind: 'cutIn' as const, name: 'found', delayMs: 1200, extra: {} },
        {
          kind: 'reveal' as const,
          target: { identifier: 'door-1', name: '隠し扉' },
          copy: false,
          count: 1,
          place: 'origin' as const,
          delayMs: 0,
          extra: {},
        },
        { kind: 'conceal' as const, target: { identifier: 'wall-1', name: '壁' }, delayMs: 0, extra: {} },
        {
          kind: 'door' as const,
          target: { identifier: 'gate-1', name: '鉄格子' },
          move: 'open' as const,
          delayMs: 400,
          extra: {},
        },
        { kind: 'removeSelf' as const, delayMs: 0, extra: {} },
        { kind: 'battle' as const, delayMs: 300, extra: {} },
        { kind: 'showTable' as const, table: { identifier: 'cellar', name: '地下室' }, delayMs: 0, extra: {} },
        {
          kind: 'scene' as const,
          scene: { identifier: 'scene-night', name: '夜の村' },
          keepBgm: true,
          keepCast: true,
          delayMs: 0,
          extra: {},
        },
        {
          kind: 'carry' as const,
          col: 3,
          row: 4,
          table: { identifier: '', name: '' },
          height: 2.5,
          delayMs: 0,
          extra: {},
        },
        {
          kind: 'tableSetting' as const,
          darkness: 'on' as const,
          fog: 'keep' as const,
          image: { identifier: 'img', name: 'map.png' },
          bgm: { identifier: '', name: '' },
          bgmStop: true,
          bgs: [],
          bgsStop: false,
          delayMs: 0,
          extra: {},
        },
        {
          kind: 'spawn' as const,
          target: { identifier: 'goblin-1', name: 'ゴブリン' },
          count: 3,
          place: 'presser' as const,
          delayMs: 0,
          extra: {},
        },
      ],
    };

    expect(parseSwitchDefinition(encodeSwitchDefinition(written))).toEqual(written);
  });

  it('reads a reach, a sight rule and a count that make no sense as none', () => {
    const read = parseSwitchDefinition(JSON.stringify({ range: -3, needsSight: 'no', repeat: 'twice' }));

    expect(read.range).toBe(0);
    expect(read.needsSight).toBe(true);
    expect(read.repeat).toBe('always');
    expect(parseSwitchDefinition(JSON.stringify({ range: 500 })).range).toBe(99);
    expect(parseSwitchDefinition(JSON.stringify({ needsSight: 'false' })).needsSight).toBe(false);
  });

  it('calls up at least one copy and no more than the most', () => {
    const count = (value: unknown) =>
      parseSwitchDefinition(JSON.stringify({ actions: [{ kind: 'spawn', count: value }] })).actions[0];

    expect(count(0)).toMatchObject({ count: 1, place: 'host' });
    expect(count(99)).toMatchObject({ count: 10 });
  });

  it('reads a carry with no height, or an empty one, as setting the piece on top of what stands there', () => {
    const carry = (raw: Record<string, unknown>) =>
      parseSwitchDefinition(JSON.stringify({ actions: [{ kind: 'carry', col: 1, row: 1, ...raw }] })).actions[0];

    expect(carry({})).toMatchObject({ kind: 'carry', height: null });
    expect(carry({ height: '' })).toMatchObject({ height: null });
    expect(carry({ height: 0 })).toMatchObject({ height: 0 });
    expect(carry({ height: 500 })).toMatchObject({ height: 99 });
  });

  it('leaves the height out of a carry that sets the piece on top of what stands there', () => {
    const written = parseSwitchDefinition(JSON.stringify({ actions: [{ kind: 'carry', col: 1, row: 1 }] }));

    expect(JSON.parse(encodeSwitchDefinition(written)).actions[0]).not.toHaveProperty('height');
  });

  it('reads a speaker it has never heard of as the presser', () => {
    expect(parseSwitchDefinition('{"speaker":"narrator"}').speaker).toBe('presser');
  });

  it('reads the written forms of no as no, for a watcher flag handed back as text', () => {
    for (const no of ['', '0', 'false', 'FALSE', 0, false, null]) {
      expect(parseSwitchDefinition(JSON.stringify({ guests: no })).guests).toBe(false);
    }
    for (const yes of ['1', 'true', 1, true]) {
      expect(parseSwitchDefinition(JSON.stringify({ guests: yes })).guests).toBe(true);
    }
  });

  it('keeps what a newer version wrote, on the switch and on its actions, when it writes the switch back', () => {
    const newer = JSON.stringify({
      v: 2,
      label: 'lever',
      range: 2,
      actions: [
        { kind: 'say', text: 'creak', delayMs: 0, to: 'presser' },
        { kind: 'weather', sky: { name: 'storm' }, strength: 3, delayMs: 200 },
      ],
    });

    const read = parseSwitchDefinition(newer);
    const again = JSON.parse(encodeSwitchDefinition(read));

    expect(read.actions.map((action) => action.kind)).toEqual(['say', 'unknown']);
    expect(again.range).toBe(2);
    expect(again.actions[0].to).toBe('presser');
    expect(again.actions[1]).toEqual({ kind: 'weather', sky: { name: 'storm' }, strength: 3, delayMs: 200 });
  });

  it('keeps a battle stage a version without one cannot play, and plays it once it can', () => {
    // A version before the stage reads it as something it does not know, which it keeps and hands back.
    const older = JSON.stringify({ actions: [{ kind: 'battle', delayMs: 0, cue: 'kept' }] });

    const read = parseSwitchDefinition(older);

    expect(read.actions).toEqual([{ kind: 'battle', delayMs: 0, extra: { cue: 'kept' } }]);
    expect(JSON.parse(encodeSwitchDefinition(read)).actions[0]).toEqual({ kind: 'battle', delayMs: 0, cue: 'kept' });
  });

  it('drops an action with no kind at all rather than taking the rest with it', () => {
    const read = parseSwitchDefinition(
      JSON.stringify({ actions: [42, { text: 'no kind' }, { kind: 'say', text: 'kept' }] })
    );

    expect(read.actions).toHaveLength(1);
    expect(read.actions[0]).toMatchObject({ kind: 'say', text: 'kept' });
  });

  it('keeps waits between none and the longest, and the list of actions to its limit', () => {
    expect(clampSwitchDelay(-5)).toBe(0);
    expect(clampSwitchDelay('')).toBe(0);
    expect(clampSwitchDelay('abc')).toBe(0);
    expect(clampSwitchDelay(1234.4)).toBe(1234);
    expect(clampSwitchDelay(60_000)).toBe(MAX_SWITCH_DELAY_MS);

    const many = Array.from({ length: MAX_SWITCH_ACTIONS + 5 }, () => ({ kind: 'say', text: 'x' }));
    expect(parseSwitchDefinition(JSON.stringify({ actions: many })).actions).toHaveLength(MAX_SWITCH_ACTIONS);
  });

  it('says a switch does something only when something in it would be said or played', () => {
    const blank = defaultSwitchDefinition();
    expect(switchDoesAnything(blank)).toBe(false);
    expect(switchDoesAnything({ ...blank, actions: [newSwitchAction('say'), newSwitchAction('sound')] })).toBe(false);
    expect(
      switchDoesAnything({ ...blank, actions: [{ kind: 'unknown', raw: { kind: 'weather' }, delayMs: 0, extra: {} }] })
    ).toBe(false);
    expect(switchDoesAnything({ ...blank, actions: [{ ...newSwitchAction('say'), text: 'hello' }] })).toBe(true);
    expect(switchDoesAnything({ ...blank, actions: [newSwitchAction('battle')] })).toBe(true);
    expect(switchDoesAnything({ ...blank, actions: [{ kind: 'sound', name: 'bell', delayMs: 0, extra: {} }] })).toBe(
      true
    );
  });
  it('says a switch asks something of its presser once anything past what every switch starts with is set', () => {
    const blank = defaultSwitchDefinition();
    expect(switchAsksOfPresser(blank)).toBe(false);
    expect(switchAsksOfPresser({ ...blank, label: 'chest', flow: 'toggle', when: ['press', 'stop'] })).toBe(false);
    expect(switchAsksOfPresser({ ...blank, repeat: 'once' })).toBe(true);
    expect(switchAsksOfPresser({ ...blank, range: 2 })).toBe(true);
    expect(switchAsksOfPresser({ ...blank, needsSight: true })).toBe(true);
    expect(switchAsksOfPresser({ ...blank, guests: true })).toBe(true);
    expect(switchAsksOfPresser({ ...blank, refusal: 'Locked.' })).toBe(true);
    expect(switchAsksOfPresser({ ...blank, requires: [{ kind: 'unknown', raw: { kind: 'weather' } }] })).toBe(true);
  });
});

describe('a switch that works a door', () => {
  const gate = { identifier: 'gate-1', name: '鉄格子' };

  it('names no door and turns it until somebody chooses one, and does nothing till then', () => {
    const fresh = newSwitchAction('door');

    expect(fresh).toEqual({
      kind: 'door',
      target: { identifier: '', name: '' },
      move: 'toggle',
      delayMs: 0,
      extra: {},
    });
    expect(switchDoesAnything({ ...defaultSwitchDefinition(), actions: [fresh] })).toBe(false);
    expect(switchDoesAnything({ ...defaultSwitchDefinition(), actions: [{ ...fresh, target: gate }] })).toBe(true);
    expect(
      switchDoesAnything({
        ...defaultSwitchDefinition(),
        actions: [{ ...fresh, target: { identifier: '', name: '門' } }],
      })
    ).toBe(true);
  });

  it('reads a move left out, left empty or never heard of as turning the door', () => {
    const moveOf = (move: unknown) =>
      parseSwitchDefinition(JSON.stringify({ actions: [{ kind: 'door', target: gate, move }] })).actions[0];

    for (const move of [undefined, '', 'smash', 1, null]) expect(moveOf(move)).toMatchObject({ move: 'toggle' });
    expect(moveOf('open')).toMatchObject({ move: 'open' });
    expect(moveOf('close')).toMatchObject({ move: 'close' });
    expect(readSwitchDoorMove('close')).toBe('close');
    expect(readSwitchDoorMove('CLOSE')).toBe('toggle');
  });

  it('reads a door with no target, or one it cannot read, as naming none', () => {
    const read = parseSwitchDefinition(
      JSON.stringify({
        actions: [
          { kind: 'door', move: 'open' },
          { kind: 'door', target: 'gate-1' },
        ],
      })
    );

    expect(read.actions.map((action) => (action.kind === 'door' ? action.target : null))).toEqual([
      { identifier: '', name: '' },
      { identifier: '', name: '' },
    ]);
    expect(switchDoesAnything(read)).toBe(false);
  });

  it('keeps what a newer version wrote beside a door action', () => {
    const read = parseSwitchDefinition(
      JSON.stringify({ actions: [{ kind: 'door', target: gate, move: 'close', delayMs: 300, sound: 'creak' }] })
    );

    expect(read.actions[0]).toEqual({
      kind: 'door',
      target: gate,
      move: 'close',
      delayMs: 300,
      extra: { sound: 'creak' },
    });
    expect(JSON.parse(encodeSwitchDefinition(read)).actions[0]).toEqual({
      kind: 'door',
      target: gate,
      move: 'close',
      delayMs: 300,
      sound: 'creak',
    });
  });

  it('reads a switch written before doors could be worked just as it read it then', () => {
    const older = JSON.stringify({
      v: 1,
      label: 'lever',
      actions: [
        { kind: 'reveal', target: gate, delayMs: 0 },
        { kind: 'say', text: 'ガコン', delayMs: 500 },
      ],
    });

    expect(parseSwitchDefinition(older).actions).toEqual([
      { kind: 'reveal', target: gate, copy: false, count: 1, place: 'origin', delayMs: 0, extra: {} },
      { kind: 'say', text: 'ガコン', delayMs: 500, extra: {} },
    ]);
  });

  it('writes a door as one more action with a kind of its own, which a reader that has never heard of the kind keeps whole and passes over while reading the rest', () => {
    const written = encodeSwitchDefinition({
      ...defaultSwitchDefinition(),
      actions: [
        { kind: 'say', text: 'before', delayMs: 0, extra: {} },
        { kind: 'door', target: gate, move: 'open', delayMs: 200, extra: {} },
        { kind: 'say', text: 'after', delayMs: 0, extra: {} },
      ],
    });
    const stored = JSON.parse(written) as { v: number; actions: Record<string, unknown>[] };
    expect(stored.v).toBe(1);
    expect(stored.actions[1]).toEqual({ kind: 'door', target: gate, move: 'open', delayMs: 200 });

    const unheardOf = {
      ...stored,
      actions: stored.actions.map((action, at) => (at === 1 ? { ...action, kind: 'door-unheard-of' } : action)),
    };
    const read = parseSwitchDefinition(JSON.stringify(unheardOf));

    expect(read.actions.map((action) => action.kind)).toEqual(['say', 'unknown', 'say']);
    expect(switchDoesAnything({ ...read, actions: [read.actions[1]] })).toBe(false);
    expect(JSON.parse(encodeSwitchDefinition(read)).actions).toEqual(unheardOf.actions);
  });
});

describe('a switch that puts a scene on', () => {
  it('names no scene and puts its music on until somebody chooses one, and does nothing till then', () => {
    const fresh = newSwitchAction('scene');

    expect(fresh).toEqual({
      kind: 'scene',
      scene: { identifier: '', name: '' },
      keepBgm: false,
      keepCast: false,
      delayMs: 0,
      extra: {},
    });
    expect(switchDoesAnything({ ...parseSwitchDefinition(''), actions: [fresh] })).toBe(false);
    expect(
      switchDoesAnything({
        ...parseSwitchDefinition(''),
        actions: [{ ...fresh, scene: { identifier: '', name: '夜' } }],
      })
    ).toBe(true);
  });

  it('keeps what an older version wrote beside the action', () => {
    const read = parseSwitchDefinition(
      JSON.stringify({ actions: [{ kind: 'scene', scene: { identifier: 's', name: '夜' }, later: 1 }] })
    );

    expect(read.actions[0]).toMatchObject({ kind: 'scene', keepBgm: false, keepCast: false, extra: { later: 1 } });
  });
});

describe('the kinds a switch is written with', () => {
  it('does every kind this version knows, and keeps one a newer version wrote without doing it', () => {
    for (const kind of [...SWITCH_ACTION_KINDS, ...SWITCH_NESTED_KINDS, ...SWITCH_EFFECT_KINDS]) {
      expect(isWorkingSwitchKind(kind)).toBe(true);
    }
    expect(isWorkingSwitchKind('unknown')).toBe(false);
    expect(isWorkingSwitchKind('dance')).toBe(false);
  });

  it('writes a kind that holds lists only where what it holds is still read back', () => {
    expect(switchKindFitsAt('branch', MAX_SWITCH_DEPTH - 1)).toBe(true);
    expect(switchKindFitsAt('branch', MAX_SWITCH_DEPTH)).toBe(false);
    expect(switchKindFitsAt('say', MAX_SWITCH_DEPTH)).toBe(true);
    expect(switchKindFitsAt('timer', MAX_SWITCH_DEPTH - 1)).toBe(true);
    expect(switchKindFitsAt('timer', MAX_SWITCH_DEPTH)).toBe(false);
    expect(switchKindFitsAt('timerStop', MAX_SWITCH_DEPTH)).toBe(true);
    expect(switchKindFitsAt('dance', 0)).toBe(false);
  });

  it('reads a list handed over up to the most given, so one past the most tells a list too long', () => {
    const lines = Array.from({ length: MAX_SWITCH_ACTIONS + 5 }, () => ({ kind: 'say', text: 'x' }));

    expect(readSwitchActionList(lines)).toHaveLength(MAX_SWITCH_ACTIONS);
    expect(readSwitchActionList(lines, MAX_SWITCH_ACTIONS + 1)).toHaveLength(MAX_SWITCH_ACTIONS + 1);
  });
});

describe('when a switch goes off', () => {
  it('reads the moments named in their own order and each once, and a press where none is named', () => {
    expect(readSwitchMoments(['adjacent', 'press', 'adjacent', 'fly'])).toEqual(['press', 'adjacent']);
    expect(readSwitchMoments([])).toEqual(['press']);
    expect(readSwitchMoments('stop')).toEqual(['press']);
  });
});
