import {
  defaultSwitchDefinition,
  encodeSwitchDefinition,
  everySwitchAction,
  LEGACY_SWITCH_ACTIONS,
  MAX_SWITCH_ACTIONS,
  MAX_SWITCH_DEPTH,
  newSwitchAction,
  parseSwitchDefinition,
  SwitchAction,
  SwitchDefinition,
  switchDoesAnything,
  switchNeedsSteps,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { SWITCH_EFFECT_KINDS } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import {
  drawSwitchLot,
  SWITCH_NESTED_KINDS,
  SwitchBranch,
} from '@axe/domain/tabletop/board-switch/switch-nested-action';

function say(text: string): SwitchAction {
  return { ...newSwitchAction('say'), text };
}

/** A branch holding the list given on both of its ways. */
function branchHolding(inside: SwitchAction[]): SwitchBranch {
  return { ...(newSwitchAction('branch') as SwitchBranch), then: inside, otherwise: [say('no')] };
}

/** What an older version, which knows none of the steps, writes back after changing the label. */
function writtenBackByAnOlderVersion(stored: string, label: string): string {
  const held = JSON.parse(stored) as Record<string, unknown>;
  return JSON.stringify({ ...held, label });
}

describe('a switch written in steps', () => {
  it('keeps the shape an older version reads for a switch that uses nothing new', () => {
    const written = { ...defaultSwitchDefinition(), label: 'lever', actions: [say('ガコン')] };

    const stored = JSON.parse(encodeSwitchDefinition(written)) as Record<string, unknown>;

    expect(switchNeedsSteps(written)).toBe(false);
    expect(stored['actions']).toEqual([{ kind: 'say', delayMs: 0, text: 'ガコン' }]);
    for (const key of ['steps', 'offSteps', 'when', 'flow', 'requires', 'refusal'])
      expect(stored).not.toHaveProperty(key);
  });

  it('writes a switch that uses anything new in steps, and leaves the actions an older version reads empty', () => {
    const uses: Partial<SwitchDefinition>[] = [
      { flow: 'toggle' },
      { when: ['press', 'stop'] },
      { when: ['adjacent'] },
      { requires: [{ kind: 'flag', name: 'レバー', compare: 'ge', value: 3, extra: {} }] },
      { refusal: '鍵がかかっている' },
      { offActions: [say('off')] },
      { actions: [{ ...newSwitchAction('reveal'), copy: true }] },
      { actions: [{ ...newSwitchAction('tableSetting'), bgsStop: true }] },
      ...SWITCH_NESTED_KINDS.map((kind) => ({ actions: [newSwitchAction(kind)] })),
      ...SWITCH_EFFECT_KINDS.map((kind) => ({ actions: [newSwitchAction(kind)] })),
    ];

    for (const use of uses) {
      const written = { ...defaultSwitchDefinition(), actions: [say('first')], ...use };
      const stored = JSON.parse(encodeSwitchDefinition(written)) as Record<string, unknown>;

      expect(switchNeedsSteps(written), JSON.stringify(use)).toBe(true);
      expect(stored['actions'], JSON.stringify(use)).toEqual([]);
      expect(Array.isArray(stored['steps']), JSON.stringify(use)).toBe(true);
    }
  });

  it('writes a switch doing more than an older version reads in steps, rather than letting it do the first part', () => {
    const legacy = Array.from({ length: LEGACY_SWITCH_ACTIONS }, (_, at) => say(`line ${at}`));

    expect(switchNeedsSteps({ ...defaultSwitchDefinition(), actions: legacy })).toBe(false);
    expect(switchNeedsSteps({ ...defaultSwitchDefinition(), actions: [...legacy, say('one more')] })).toBe(true);
  });

  it('brings back everything a switch in steps holds', () => {
    const written: SwitchDefinition = {
      ...defaultSwitchDefinition(),
      label: '宝箱',
      when: ['press', 'adjacent'],
      flow: 'toggle',
      requires: [
        { kind: 'sheet', name: '鍵', compare: 'ge', value: 1, consume: 1, extra: {} },
        { kind: 'flag', name: '門番', compare: 'eq', value: 0, extra: {} },
      ],
      refusal: '鍵がかかっている',
      actions: [
        { ...newSwitchAction('flag'), name: 'レバー', move: 'add', value: 1 },
        {
          kind: 'branch',
          test: { kind: 'roll', formula: '2d6>=10', secret: true, extra: {} },
          then: [
            { ...newSwitchAction('reveal'), target: { identifier: 'g1', name: 'ゴブリン' }, copy: true, count: 3 },
          ],
          otherwise: [{ ...newSwitchAction('area'), line: ':HP-1d6', radius: 2, side: 'allies', sharedRoll: true }],
          delayMs: 300,
          extra: {},
        },
        {
          kind: 'choice',
          prompt: 'どうする？',
          options: [
            {
              label: '開ける',
              actions: [{ ...newSwitchAction('deal'), deck: { identifier: 'd1', name: '宝' } }],
              extra: {},
            },
            { label: 'やめる', actions: [], extra: {} },
          ],
          announce: false,
          delayMs: 0,
          extra: {},
        },
        {
          kind: 'random',
          lots: [
            { weight: 3, actions: [say('当たり')], extra: {} },
            { weight: 1, actions: [{ ...newSwitchAction('handout'), title: '落書き', text: '北へ' }], extra: {} },
          ],
          announce: true,
          delayMs: 0,
          extra: {},
        },
        {
          kind: 'timer',
          title: '天井',
          seconds: 90,
          audience: 'presser',
          actions: [
            { ...newSwitchAction('move'), target: { identifier: 'c1', name: '天井' }, place: 'by', dy: 1, lift: -2 },
          ],
          delayMs: 0,
          extra: {},
        },
        { ...newSwitchAction('timerStop'), title: '天井' },
        { ...newSwitchAction('switch'), target: { identifier: 'w1', name: '北壁', face: 'n' }, move: 'disable' },
        { ...newSwitchAction('clock'), move: 'period', period: 3 },
        { ...newSwitchAction('progress'), name: '警備', by: -2 },
        { ...newSwitchAction('focus'), on: 'cell', col: 4, row: 5 },
        { ...newSwitchAction('turn'), move: 'add', who: 'made' },
        {
          ...newSwitchAction('tableSetting'),
          bgs: [{ identifier: 'rain', name: '雨' }],
          bgsStop: true,
        },
      ],
      offActions: [say('切った')],
    };

    expect(parseSwitchDefinition(encodeSwitchDefinition(written))).toEqual(written);
  });

  it('reads a switch an older version wrote, which has no steps, just as it read it then', () => {
    const older = JSON.stringify({
      v: 1,
      label: 'lever',
      repeat: 'once',
      actions: [{ kind: 'say', text: 'ガコン', delayMs: 0 }],
    });

    const read = parseSwitchDefinition(older);

    expect(read.actions).toEqual([say('ガコン')]);
    expect(read.offActions).toEqual([]);
    expect(read.when).toEqual(['press']);
    expect(read.flow).toBe('same');
    expect(read.requires).toEqual([]);
    expect(read.refusal).toBe('');
    expect(read.extra).toEqual({});
  });

  it('reads steps an older version handed back, with the label it changed, as they were written', () => {
    const written: SwitchDefinition = {
      ...defaultSwitchDefinition(),
      flow: 'toggle',
      actions: [say('on')],
      offActions: [say('off')],
      requires: [{ kind: 'flag', name: 'レバー', compare: 'ge', value: 3, extra: {} }],
    };

    const read = parseSwitchDefinition(writtenBackByAnOlderVersion(encodeSwitchDefinition(written), '改名'));

    expect(read).toEqual({ ...written, label: '改名' });
  });

  it('reads moments it does not know, none at all, or the same one twice as it can', () => {
    const read = (when: unknown) => parseSwitchDefinition(JSON.stringify({ steps: [], when })).when;

    expect(read(undefined)).toEqual(['press']);
    expect(read([])).toEqual(['press']);
    expect(read(['someday'])).toEqual(['press']);
    expect(read(['adjacent', 'press', 'press'])).toEqual(['press', 'adjacent']);
  });

  it('reads a flow it does not know as the same each time', () => {
    expect(parseSwitchDefinition(JSON.stringify({ steps: [], flow: 'spiral' })).flow).toBe('same');
  });

  it('reads lists no deeper than the deepest allowed, and anything deeper as empty', () => {
    let inside: SwitchAction[] = [say('deepest')];
    for (let level = 0; level <= MAX_SWITCH_DEPTH; level++) inside = [branchHolding(inside)];
    const written = { ...defaultSwitchDefinition(), actions: inside };

    const read = parseSwitchDefinition(encodeSwitchDefinition(written));

    let reached = read.actions[0] as SwitchBranch;
    for (let level = 1; level <= MAX_SWITCH_DEPTH; level++) {
      expect(reached.otherwise, `level ${level}`).toEqual([say('no')]);
      reached = reached.then[0] as SwitchBranch;
    }
    expect(reached.kind).toBe('branch');
    expect(reached.then).toEqual([]);
    expect(reached.otherwise).toEqual([]);
  });

  it('keeps no more than the most actions, those held inside others and those of both lists counted', () => {
    const many = (count: number) => Array.from({ length: count }, (_, at) => say(`${at}`));
    const written: SwitchDefinition = {
      ...defaultSwitchDefinition(),
      flow: 'toggle',
      actions: [branchHolding(many(40)), ...many(10)],
      offActions: many(30),
    };

    const read = parseSwitchDefinition(encodeSwitchDefinition(written));

    const kept = everySwitchAction(read.actions).length + everySwitchAction(read.offActions).length;
    expect(kept).toBe(MAX_SWITCH_ACTIONS);
    expect(everySwitchAction(read.actions)).toHaveLength(1 + 40 + 1 + 10);
    expect(read.offActions).toHaveLength(MAX_SWITCH_ACTIONS - 52);
  });

  it('keeps an action, a test or a requirement a newer version wrote, and passes it on unchanged', () => {
    const stored = JSON.stringify({
      v: 1,
      actions: [],
      steps: [
        { kind: 'summon-dragon', delayMs: 0, colour: 'red' },
        { kind: 'branch', delayMs: 0, test: { kind: 'moon', phase: 'full' }, then: [], otherwise: [] },
      ],
      requires: [{ kind: 'password', word: 'mellon' }],
    });

    const read = parseSwitchDefinition(stored);
    const again = JSON.parse(encodeSwitchDefinition(read)) as Record<string, unknown>;

    expect(again['steps']).toEqual([
      { kind: 'summon-dragon', delayMs: 0, colour: 'red' },
      { kind: 'branch', delayMs: 0, test: { kind: 'moon', phase: 'full' }, then: [], otherwise: [] },
    ]);
    expect(again['requires']).toEqual([{ kind: 'password', word: 'mellon' }]);
  });

  it('says a switch going on and off does something when only its off list would', () => {
    expect(switchDoesAnything({ ...defaultSwitchDefinition(), flow: 'toggle', offActions: [say('off')] })).toBe(true);
    expect(switchDoesAnything({ ...defaultSwitchDefinition(), flow: 'toggle', offActions: [say('  ')] })).toBe(false);
  });

  it('says a branch does something only when one of its ways would', () => {
    const empty = { ...(newSwitchAction('branch') as SwitchBranch), then: [], otherwise: [say(' ')] };

    expect(switchDoesAnything({ ...defaultSwitchDefinition(), actions: [empty] })).toBe(false);
    expect(switchDoesAnything({ ...defaultSwitchDefinition(), actions: [branchHolding([say('yes')])] })).toBe(true);
  });

  it('says a move does something only where it names a thing and shifts, sets, raises or turns it', () => {
    const wall = { ...newSwitchAction('move'), target: { identifier: 'wall', name: '隠し壁' } };
    const does = (change: Partial<typeof wall>) =>
      switchDoesAnything({ ...defaultSwitchDefinition(), actions: [{ ...wall, ...change }] });

    expect(does({ place: 'by' })).toBe(false);
    expect(does({ place: 'keep' })).toBe(false);
    expect(does({ place: 'by', dy: -1 })).toBe(true);
    expect(does({ place: 'by', dx: 2 })).toBe(true);
    expect(does({ place: 'to' })).toBe(true);
    expect(does({ place: 'keep', lift: 1 })).toBe(true);
    expect(does({ place: 'keep', turn: -1 })).toBe(true);
    expect(does({ place: 'to', target: { identifier: '', name: '' } })).toBe(false);
  });
});

describe('drawing one of the lots', () => {
  const lots = [{ weight: 1 }, { weight: 3 }, { weight: 6 }];

  it('lands on each lot over as much of the way as its weight', () => {
    expect(drawSwitchLot(lots, 0)).toBe(0);
    expect(drawSwitchLot(lots, 0.099)).toBe(0);
    expect(drawSwitchLot(lots, 0.1)).toBe(1);
    expect(drawSwitchLot(lots, 0.399)).toBe(1);
    expect(drawSwitchLot(lots, 0.4)).toBe(2);
    expect(drawSwitchLot(lots, 0.999)).toBe(2);
  });

  it('keeps a point past either end on the lot at that end, and draws nothing from no lots', () => {
    expect(drawSwitchLot(lots, 1)).toBe(2);
    expect(drawSwitchLot(lots, -0.5)).toBe(0);
    expect(drawSwitchLot([], 0.5)).toBe(-1);
  });

  it('weighs a lot stored with no weight as the lightest', () => {
    expect(drawSwitchLot([{ weight: 0 }, { weight: 1 }], 0.49)).toBe(0);
    expect(drawSwitchLot([{ weight: 0 }, { weight: 1 }], 0.5)).toBe(1);
  });
});
