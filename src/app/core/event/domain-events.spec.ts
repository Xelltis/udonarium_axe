import {
  aimTaken$,
  alarmPop$,
  alarmTimeUp$,
  callDiceThrow,
  callHandOrder,
  callLineToHear,
  callPartyOrder,
  diceThrow$,
  emitAlarmPop,
  emitAlarmTimeUp,
  emitFinishVote,
  emitMessageAdded,
  emitSelectFile,
  emitSelectGameTable,
  emitSendMessage,
  emitStartCutIn,
  emitStopCutInByBgm,
  finishVote$,
  focusViews$,
  gatherViews$,
  handOrder$,
  lineToHear$,
  messageAdded$,
  modelMotion$,
  NO_FIGHT_NTH,
  partyOrder$,
  pieceWord$,
  revealSealedDice$,
  rollsShown$,
  selectFile$,
  selectGameTable$,
  sendMessage$,
  startCutIn$,
  stopCutInByBgm$,
  type WallOrdered,
} from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { localDispatch } from '@axe/core/network/network-messaging';

describe('domain-events emit→subscribe wiring', () => {
  it('sends a message onto its channel', () => {
    const received: unknown[] = [];
    const unsub = sendMessage$.subscribe((e) => received.push(e));
    emitSendMessage({ messageIdentifier: 'm1', messageTarget: null });
    unsub();
    expect(received).toEqual([{ messageIdentifier: 'm1', messageTarget: null }]);
  });

  it('sends a table selection onto its channel', () => {
    const received: unknown[] = [];
    const unsub = selectGameTable$.subscribe((e) => received.push(e));
    emitSelectGameTable({ identifier: 'table-1' });
    unsub();
    expect(received).toEqual([{ identifier: 'table-1' }]);
  });

  it('sends an added message onto its channel', () => {
    const received: unknown[] = [];
    const unsub = messageAdded$.subscribe((e) => received.push(e));
    emitMessageAdded({ tabIdentifier: 't1', messageIdentifier: 'm1' });
    unsub();
    expect(received).toHaveLength(1);
  });

  it('sends a cut-in start onto its channel', () => {
    const received: unknown[] = [];
    const unsub = startCutIn$.subscribe((e) => received.push(e));
    emitStartCutIn({ cutIn: { identifier: 'c1' } });
    unsub();
    expect(received).toHaveLength(1);
  });

  it('triggers the music-stopped channel with nothing to carry', () => {
    let count = 0;
    const unsub = stopCutInByBgm$.subscribe(() => count++);
    emitStopCutInByBgm();
    emitStopCutInByBgm();
    unsub();
    expect(count).toBe(2);
  });

  it('sends a finished vote onto its channel', () => {
    const received: unknown[] = [];
    const unsub = finishVote$.subscribe((e) => received.push(e));
    const result = {
      isRollCall: true,
      voteTitle: '点呼',
      voted: 2,
      total: 2,
      abstained: 0,
      unanswered: 0,
      tally: [],
    };
    emitFinishVote(result);
    unsub();
    expect(received).toEqual([result]);
  });

  it('sends each alarm event onto its own channel', () => {
    const timeUp: unknown[] = [];
    const pop: unknown[] = [];
    const u1 = alarmTimeUp$.subscribe((e) => timeUp.push(e));
    const u2 = alarmPop$.subscribe((e) => pop.push(e));
    emitAlarmTimeUp({ seconds: 1, target: '', title: 'ring' });
    emitAlarmPop({ title: 'pop', time: 1000 });
    u1();
    u2();
    expect(timeUp).toEqual([{ seconds: 1, target: '', title: 'ring' }]);
    expect(pop).toEqual([{ title: 'pop', time: 1000 }]);
  });

  it('sends a file selection onto its channel', () => {
    const received: unknown[] = [];
    const unsub = selectFile$.subscribe((e) => received.push(e));
    emitSelectFile({ fileIdentifier: 'file-1' });
    unsub();
    expect(received).toEqual([{ fileIdentifier: 'file-1' }]);
  });

  it('delivers nothing once unsubscribed', () => {
    let count = 0;
    const unsub = sendMessage$.subscribe(() => count++);
    emitSendMessage({ messageIdentifier: 'a', messageTarget: null });
    unsub();
    emitSendMessage({ messageIdentifier: 'b', messageTarget: null });
    expect(count).toBe(1);
  });

  it('throws the dice of a roll on this device alone when asked to keep it here', () => {
    const received: unknown[] = [];
    const unsub = diceThrow$.subscribe((e) => received.push(e));
    callDiceThrow({ messageIdentifier: 'answer-1', speakerIdentifier: 'goblin' }, 'here');
    callDiceThrow({ messageIdentifier: 'answer-2' }, 'here');
    unsub();
    expect(received).toEqual([
      { messageIdentifier: 'answer-1', speakerIdentifier: 'goblin' },
      { messageIdentifier: 'answer-2', speakerIdentifier: '' },
    ]);
  });

  it('passes over a dice throw that names no line', () => {
    const received: unknown[] = [];
    const unsub = diceThrow$.subscribe((e) => received.push(e));
    localDispatch('DICE_THROW', { messageIdentifier: 42 });
    localDispatch('DICE_THROW', null);
    unsub();
    expect(received).toEqual([]);
  });

  it('tells of a motion a piece’s model is asked to play, and of nothing where the piece or the motion is no text', () => {
    const received: unknown[] = [];
    const unsub = modelMotion$.subscribe((event) => received.push(event));

    localDispatch('MODEL_MOTION', { identifier: 'piece-1', motion: 'Wave' }, 'peer-a');
    localDispatch('MODEL_MOTION', { identifier: 'piece-1' }, 'peer-a');
    localDispatch('MODEL_MOTION', { identifier: 7, motion: 'Wave' }, 'peer-a');
    localDispatch('MODEL_MOTION', null, 'peer-a');
    localDispatch('MODEL_MOTION', { identifier: 'piece-1', motion: 'x'.repeat(500) }, 'peer-b');
    localDispatch('MODEL_MOTION', { identifier: 'piece-1', motion: 'Attack', named: true }, 'peer-b');
    localDispatch('MODEL_MOTION', { identifier: 'piece-1', motion: 'Attack', named: 'yes' }, 'peer-b');
    unsub();

    expect(received).toEqual([
      { identifier: 'piece-1', motion: 'Wave', from: 'peer-a' },
      { identifier: 'piece-1', motion: 'x'.repeat(120), from: 'peer-b' },
      { identifier: 'piece-1', motion: 'Attack', named: true, from: 'peer-b' },
      { identifier: 'piece-1', motion: 'Attack', from: 'peer-b' },
    ]);
  });

  it('tells every seat it is asked to show the dice it sealed, by which asking and by which peer', () => {
    const asked: unknown[] = [];
    const unsub = revealSealedDice$.subscribe((event) => asked.push(event));

    localDispatch('REVEAL_SEALED_DICE', { asking: 'a1' }, 'peer-gm');
    localDispatch('REVEAL_SEALED_DICE', null, 'peer-gm');
    unsub();

    expect(asked).toEqual([
      { asking: 'a1', from: 'peer-gm' },
      { asking: '', from: 'peer-gm' },
    ]);
  });

  it('tells every screen which piece its view is called to and by which peer, and of nothing that names no piece', () => {
    const called: unknown[] = [];
    const unsub = gatherViews$.subscribe((event) => called.push(event));

    localDispatch('GATHER_VIEWS', { identifier: 'piece-1' }, 'peer-gm');
    localDispatch('GATHER_VIEWS', { identifier: 7 }, 'peer-gm');
    localDispatch('GATHER_VIEWS', { identifier: '' }, 'peer-gm');
    localDispatch('GATHER_VIEWS', null, 'peer-gm');
    unsub();

    expect(called).toEqual([{ identifier: 'piece-1', from: 'peer-gm' }]);
  });

  it('tells every screen who takes aim at whom, within measure, and of nothing that names nobody', () => {
    const taken: unknown[] = [];
    const unsub = aimTaken$.subscribe((event) => taken.push(event));

    localDispatch('AIM_TAKEN', { by: 'piece-1', at: ['piece-2', 7], ms: 900 }, 'peer-gm');
    localDispatch('AIM_TAKEN', { by: 'piece-1', at: Array(99).fill('piece-2'), ms: 1e9 }, 'peer-gm');
    localDispatch('AIM_TAKEN', { by: 'piece-1', at: [], ms: 900 }, 'peer-gm');
    localDispatch('AIM_TAKEN', { by: 'piece-1', at: 'piece-2', ms: 900 }, 'peer-gm');
    localDispatch('AIM_TAKEN', { at: ['piece-2'], ms: 900 }, 'peer-gm');
    localDispatch('AIM_TAKEN', { by: 'piece-1', at: ['piece-2'], ms: Number.NaN }, 'peer-gm');
    localDispatch('AIM_TAKEN', null, 'peer-gm');
    unsub();

    expect(taken).toEqual([
      { by: 'piece-1', at: ['piece-2'], ms: 900 },
      { by: 'piece-1', at: Array(40).fill('piece-2'), ms: 10_000 },
    ]);
  });

  it('shows the dice somebody rolled, and nothing it cannot read of them', () => {
    const shown: unknown[] = [];
    const unsub = rollsShown$.subscribe((event) => shown.push(event));
    const roll = { who: 'a', at: 'b', isFoe: false, dice: [{ sides: 20, face: 14 }], plus: 5, total: 19, of: '' };
    const event = { what: 'Longsword', rolls: [roll], goesOn: false, ms: 800 };
    const readIn = (data: unknown): void => localDispatch('ROLLS_SHOWN', data, 'peer-gm');

    readIn({ ...event, rolls: [{ ...roll, against: 13, isArmour: true, end: 'hit' }] });
    readIn({ ...event, goesOn: true, ms: 1e9, rolls: [roll, { ...roll, total: 'many' }, null] });
    readIn({
      ...event,
      rolls: [
        {
          ...roll,
          dice: [
            { sides: 20, face: 21 },
            { sides: 7, face: 1 },
            { sides: 6, face: 2.5 },
            { sides: 4, face: 3, as: 'less' },
            { sides: 4, face: 1, as: 'more' },
          ],
          end: 'won',
        },
      ],
    });
    readIn({ ...event, rolls: Array(99).fill({ ...roll, dice: Array(99).fill({ sides: 6, face: 1 }) }) });
    for (const bad of [{ rolls: [] }, { rolls: [{ ...roll, who: 7 }] }, { what: 'a'.repeat(9999) }, { ms: -1 }]) {
      readIn({ ...event, ...bad });
    }
    readIn(null);
    unsub();

    expect(shown).toHaveLength(4);
    expect(shown[0]).toEqual({ ...event, rolls: [{ ...roll, against: 13, isArmour: true, end: 'hit' }] });
    expect(shown[1]).toEqual({ ...event, goesOn: true, ms: 5000 });
    expect(shown[2]).toEqual({
      ...event,
      rolls: [
        {
          ...roll,
          dice: [
            { sides: 4, face: 3, as: 'less' },
            { sides: 4, face: 1 },
          ],
        },
      ],
    });
    const most = (shown[3] as { rolls: { dice: unknown[] }[] }).rolls;
    expect([most.length, most[0].dice.length]).toEqual([40, 60]);
  });

  it('hears what is answered with no fight on, which nothing is counted in', () => {
    const asked: unknown[] = [];
    const unsub = handOrder$.subscribe((event) => asked.push(event));
    const order = { run: 'run', who: 'hero', key: 'answer', answer: { key: 'ask', pick: '-' } };

    localDispatch('HAND_ORDER', { ...order, nth: NO_FIGHT_NTH }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, nth: NO_FIGHT_NTH - 1 }, 'peer-a');
    unsub();

    expect(asked).toEqual([{ ...order, nth: NO_FIGHT_NTH, from: 'peer-a' }]);
  });

  it('tells of what a hand asks for in its turn and of whose seat it was, and of nothing it cannot read', () => {
    const asked: unknown[] = [];
    const unsub = handOrder$.subscribe((event) => asked.push(event));
    const order = { run: 'run', who: 'hero', nth: 3, key: 'walk' };

    localDispatch('HAND_ORDER', { ...order, to: 12, at: 4, targets: ['foe', 7, ''] }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, to: -1, at: 'here', targets: 'foe' }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, targets: Array(99).fill('foe') }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, nth: 1.5 }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, key: 'a'.repeat(201) }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, who: undefined }, 'peer-a');
    localDispatch('HAND_ORDER', null, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, amount: 9, cures: ['poisoned', 3, ''] }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, amount: -1, cures: 'poisoned' }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, amount: 1.5, cures: Array(99).fill('poisoned') }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, at: 5, item: 'Shortbow' }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, at: 5, up: 30 }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, up: -5 }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, to: 5, aloft: 30 }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, to: 5, aloft: -5 }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, item: 3 }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, item: 'a'.repeat(201) }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, at: 5, spared: ['friend', 4, ''] }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, spared: 'friend' }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, whoever: true }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, whoever: 'yes' }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, spared: Array(99).fill('friend') }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, answer: { key: 'a'.repeat(400), pick: '-', more: 1 } }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, answer: { key: 'a'.repeat(401), pick: '-' } }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, answer: { key: 'ask' } }, 'peer-a');
    unsub();

    expect(asked).toEqual([
      { ...order, to: 12, at: 4, targets: ['foe'], from: 'peer-a' },
      { ...order, from: 'peer-a' },
      { ...order, targets: Array(40).fill('foe'), from: 'peer-a' },
      { ...order, amount: 9, cures: ['poisoned'], from: 'peer-a' },
      { ...order, from: 'peer-a' },
      { ...order, cures: Array(20).fill('poisoned'), from: 'peer-a' },
      { ...order, at: 5, item: 'Shortbow', from: 'peer-a' },
      { ...order, at: 5, up: 30, from: 'peer-a' },
      { ...order, from: 'peer-a' },
      { ...order, to: 5, aloft: 30, from: 'peer-a' },
      { ...order, to: 5, from: 'peer-a' },
      { ...order, from: 'peer-a' },
      { ...order, from: 'peer-a' },
      { ...order, at: 5, spared: ['friend'], from: 'peer-a' },
      { ...order, from: 'peer-a' },
      { ...order, whoever: true, from: 'peer-a' },
      { ...order, from: 'peer-a' },
      { ...order, spared: Array(40).fill('friend'), from: 'peer-a' },
      { ...order, answer: { key: 'a'.repeat(400), pick: '-' }, from: 'peer-a' },
      { ...order, from: 'peer-a' },
      { ...order, from: 'peer-a' },
    ]);
  });

  it('tells of what the party is to do and of whose seat it was, and of nothing it does not know', () => {
    const asked: unknown[] = [];
    const unsub = partyOrder$.subscribe((event) => asked.push(event));
    localDispatch('PARTY_ORDER', { run: 'run', doing: 'shortRest', more: 1 }, 'peer-a');
    localDispatch('PARTY_ORDER', { run: 'run', doing: 'sneak', who: 'hero' }, 'peer-a');
    localDispatch('PARTY_ORDER', { run: 'run', doing: 'sneak', who: 7 }, 'peer-a');
    localDispatch('PARTY_ORDER', { run: 'run', doing: 'strikeFirst', who: '3' }, 'peer-a');
    localDispatch('PARTY_ORDER', { run: 'run', doing: 'descend' }, 'peer-a');
    localDispatch('PARTY_ORDER', { run: 'run', doing: 'open', who: 'hero', what: 'f9' }, 'peer-a');
    localDispatch('PARTY_ORDER', { run: 'run', doing: 'putOn', who: 'hero', what: ['shield-1'] }, 'peer-a');
    localDispatch('PARTY_ORDER', { run: 'run', doing: 'dance' }, 'peer-a');
    localDispatch(
      'PARTY_ORDER',
      { run: 'run', doing: 'cast', who: 'hero', order: { key: 'k', at: 4, up: 'x' } },
      'peer-a'
    );
    localDispatch('PARTY_ORDER', { run: 'run', doing: 'cast', who: 'hero', order: { at: 4 } }, 'peer-a');
    localDispatch('PARTY_ORDER', { run: '', doing: 'longRest' }, 'peer-a');
    localDispatch('PARTY_ORDER', null, 'peer-a');
    expect(asked).toEqual([
      { run: 'run', doing: 'shortRest', from: 'peer-a' },
      { run: 'run', doing: 'sneak', who: 'hero', from: 'peer-a' },
      { run: 'run', doing: 'sneak', from: 'peer-a' },
      { run: 'run', doing: 'strikeFirst', who: '3', from: 'peer-a' },
      { run: 'run', doing: 'descend', from: 'peer-a' },
      { run: 'run', doing: 'open', who: 'hero', what: 'f9', from: 'peer-a' },
      { run: 'run', doing: 'putOn', who: 'hero', from: 'peer-a' },
      { run: 'run', doing: 'cast', who: 'hero', order: { key: 'k', at: 4 }, from: 'peer-a' },
      { run: 'run', doing: 'cast', who: 'hero', from: 'peer-a' },
    ]);

    const send = vi.spyOn(Network.instance, 'send').mockImplementation(() => undefined);
    callPartyOrder({ run: 'run', doing: 'longRest' }, null);
    expect([asked.length, send.mock.calls.length]).toEqual([10, 0]);
    callPartyOrder({ run: 'run', doing: 'longRest' }, 'peer-b');
    unsub();
    expect(asked).toHaveLength(10);
    expect(send.mock.calls).toEqual([[expect.objectContaining({ eventName: 'PARTY_ORDER' }), 'peer-b']]);
    send.mockRestore();
  });

  it('asks one seat to hear a line, reading nothing out of it that is not what it should be', () => {
    const send = vi.spyOn(Network.instance, 'send').mockImplementation(() => undefined);
    const asked: unknown[] = [];
    const unsub = lineToHear$.subscribe((event) => asked.push(event));
    const line = { line: 'line-1', rolled: 'line-0', trail: { chain: ['bell'], presser: 'hero', seat: 'me' } };

    callLineToHear(line, 'peer-gm');
    localDispatch('LINE_TO_HEAR', line, 'peer-a');
    localDispatch('LINE_TO_HEAR', { line: 'line-2', trail: { chain: ['bell', 7, ''], presser: 3 } }, 'peer-a');
    localDispatch('LINE_TO_HEAR', { line: 'line-3', rolled: {}, trail: { chain: Array(50).fill('x') } }, 'peer-a');
    localDispatch('LINE_TO_HEAR', { line: 4 }, 'peer-a');
    localDispatch('LINE_TO_HEAR', null, 'peer-a');
    unsub();

    expect(send.mock.calls).toEqual([[expect.objectContaining({ eventName: 'LINE_TO_HEAR', data: line }), 'peer-gm']]);
    expect(asked).toEqual([
      { ...line, from: 'peer-a' },
      { line: 'line-2', rolled: '', trail: { chain: ['bell'], presser: '', seat: '' }, from: 'peer-a' },
      { line: 'line-3', rolled: '', trail: { chain: Array(20).fill('x'), presser: '', seat: '' }, from: 'peer-a' },
    ]);
    send.mockRestore();
  });

  it('asks the seat that runs an adventure alone, which may be this one', () => {
    const send = vi.spyOn(Network.instance, 'send').mockImplementation(() => undefined);
    const asked: unknown[] = [];
    const unsub = handOrder$.subscribe((event) => asked.push(event));
    const order = { run: 'run', who: 'hero', nth: 3, key: 'walk', to: 2 };

    callHandOrder(order, null);
    expect([asked.length, send.mock.calls.length]).toEqual([1, 0]);
    callHandOrder(order, 'peer-b');
    unsub();

    expect(asked).toHaveLength(1);
    expect(send.mock.calls).toEqual([[expect.objectContaining({ eventName: 'HAND_ORDER', data: order }), 'peer-b']]);
    send.mockRestore();
  });

  it('hears how a wall is to be laid, and of one it cannot read nothing', () => {
    const asked: { readonly wall?: unknown }[] = [];
    const unsub = handOrder$.subscribe((event) => asked.push(event));
    const order = { run: 'run', who: 'hero', nth: 3, key: 'wall' };
    const wall = {
      points: [4, 18, 20],
      side: 'left',
      flat: true,
      slopes: true,
      spares: ['friend'],
      pushes: { foe: 7 },
      about: 'up',
      up: 15,
      lifts: { ogre: 'under', giant: 'over' },
    };

    localDispatch('HAND_ORDER', { ...order, wall }, 'peer-a');
    const told = {
      points: [4],
      side: 'up',
      flat: 'yes',
      slopes: 1,
      spares: ['a', 3, ''],
      pushes: { foe: -1, friend: 2 },
      about: 7,
      up: -5,
      lifts: { ogre: 'beside', '': 'over', giant: 1 },
    };
    localDispatch('HAND_ORDER', { ...order, wall: told }, 'peer-a');
    localDispatch('HAND_ORDER', { ...order, wall: { points: [4], pushes: 'foe', spares: 'friend' } }, 'peer-a');
    for (const points of [undefined, [], [4, -1], [4, 1.5], Array(49).fill(4)])
      localDispatch('HAND_ORDER', { ...order, wall: { ...wall, points } }, 'peer-a');
    const lifts = Object.fromEntries(Array.from({ length: 99 }, (_, nth) => [`foe${nth}`, 'over']));
    localDispatch('HAND_ORDER', { ...order, wall: { ...wall, lifts, spares: Array(99).fill('friend') } }, 'peer-a');
    unsub();

    expect(asked.slice(0, 3).map((one) => one.wall)).toEqual([
      wall,
      { points: [4], spares: ['a'], pushes: { friend: 2 } },
      { points: [4] },
    ]);
    expect(asked.slice(3, 8).every((one) => !('wall' in one))).toBe(true);
    expect(asked[8].wall).toMatchObject({ spares: Array(40).fill('friend') });
    expect(Object.keys((asked[8].wall as WallOrdered).lifts!)).toHaveLength(40);
  });

  it('hears what is asked of a spell, by name and in words, leaving out what is too long and what is one too many', () => {
    const heard: { readonly asked?: unknown }[] = [];
    const unsub = handOrder$.subscribe((event) => heard.push(event));
    const order = { run: 'run', who: 'hero', nth: 3, key: 'commune' };
    const words = ['Is it far?', 7, '', 'a'.repeat(200), 'a'.repeat(201)];
    for (const asked of [
      { of: ['foes', 3], words },
      { of: Array(40).fill('foes'), words: Array(40).fill('Why?') },
    ])
      localDispatch('HAND_ORDER', { ...order, asked }, 'peer-a');
    for (const asked of ['foes', null, { of: ['foes'] }, { words }])
      localDispatch('HAND_ORDER', { ...order, asked }, 'peer-a');
    unsub();
    expect(heard.map(({ asked }) => asked)).toEqual([
      { of: ['foes'], words: ['Is it far?', 'a'.repeat(200)] },
      { of: Array(10).fill('foes'), words: Array(10).fill('Why?') },
      ...[undefined, undefined, undefined, undefined],
    ]);
  });

  it('hears where lights are to be put up, leaving out what is no cell, and no more of them than there may be', () => {
    const asked: { readonly points?: unknown }[] = [];
    const unsub = handOrder$.subscribe((event) => asked.push(event));
    const order = { run: 'run', who: 'hero', nth: 3, key: 'places' };
    for (const points of [[4, 18], [4, -1, 1.5, '7'], 'here', Array(40).fill(4)])
      localDispatch('HAND_ORDER', { ...order, points }, 'peer-a');
    unsub();

    expect(asked.map((one) => one.points)).toEqual([[4, 18], [4], undefined, Array(12).fill(4)]);
  });

  it('hears how the hit points a spell divides are shared out, by whole numbers alone and for as many as there may be', () => {
    const asked: { readonly shares?: unknown }[] = [];
    const unsub = handOrder$.subscribe((event) => asked.push(event));
    const order = { run: 'run', who: 'hero', nth: 3, key: 'mass-heal', targets: ['a', 'b'] };
    for (const shares of [[400, 300], [400, -1, 1.5, '7', null], 700, Array(60).fill(10)])
      localDispatch('HAND_ORDER', { ...order, shares }, 'peer-a');
    unsub();

    expect(asked.map((one) => one.shares)).toEqual([[400, 300], [400], undefined, Array(40).fill(10)]);
  });

  it('has a word shown over a piece, meant as it says or neither way, and none too long to be one', () => {
    const words: unknown[] = [];
    const unsub = pieceWord$.subscribe((event) => words.push(event));

    localDispatch('PIECE_WORD', { identifier: 'piece-1', word: 'miss', tone: 'good' }, 'peer-gm');
    localDispatch('PIECE_WORD', { identifier: 'piece-1', word: 'miss', tone: 'loud' }, 'peer-gm');
    localDispatch('PIECE_WORD', { identifier: 'piece-1', word: '', tone: 'good' }, 'peer-gm');
    localDispatch('PIECE_WORD', { identifier: 'piece-1', word: 'a'.repeat(401), tone: 'good' }, 'peer-gm');
    localDispatch('PIECE_WORD', { word: 'miss', tone: 'good' }, 'peer-gm');
    localDispatch('PIECE_WORD', undefined, 'peer-gm');
    unsub();

    expect(words).toEqual([
      { identifier: 'piece-1', word: 'miss', tone: 'good' },
      { identifier: 'piece-1', word: 'miss', tone: 'plain' },
    ]);
  });

  it('tells every screen where a switch brings its view, a piece or a point on a table, and of nothing else', () => {
    const brought: unknown[] = [];
    const unsub = focusViews$.subscribe((event) => brought.push(event));

    localDispatch('FOCUS_VIEWS', { piece: 'piece-1', table: 'table-1', x: 1, y: 2 }, 'peer-pl');
    localDispatch('FOCUS_VIEWS', { table: 'table-1', x: 10, y: 20, z: 30 }, 'peer-pl');
    localDispatch('FOCUS_VIEWS', { table: 'table-1', x: 10, y: 20, z: 'up' }, 'peer-pl');
    localDispatch('FOCUS_VIEWS', { piece: '', table: '', x: 10, y: 20 }, 'peer-pl');
    localDispatch('FOCUS_VIEWS', { table: 'table-1', x: Number.NaN, y: 20 }, 'peer-pl');
    localDispatch('FOCUS_VIEWS', { table: 'table-1', x: 10, y: '20' }, 'peer-pl');
    localDispatch('FOCUS_VIEWS', null, 'peer-pl');
    localDispatch('FOCUS_VIEWS', undefined, 'peer-pl');
    localDispatch('FOCUS_VIEWS', 'table-1', 'peer-pl');
    unsub();

    expect(brought).toEqual([
      { piece: 'piece-1' },
      { table: 'table-1', x: 10, y: 20, z: 30 },
      { table: 'table-1', x: 10, y: 20, z: 0 },
    ]);
  });
});
