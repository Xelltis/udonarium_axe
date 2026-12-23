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
  partyOrder$,
  pieceWord$,
  revealSealedDice$,
  rollsShown$,
  selectFile$,
  selectGameTable$,
  sendMessage$,
  startCutIn$,
  stopCutInByBgm$,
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
    unsub();

    expect(asked).toEqual([
      { ...order, to: 12, at: 4, targets: ['foe'], from: 'peer-a' },
      { ...order, from: 'peer-a' },
      { ...order, targets: Array(40).fill('foe'), from: 'peer-a' },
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
    ]);

    const send = vi.spyOn(Network.instance, 'send').mockImplementation(() => undefined);
    callPartyOrder({ run: 'run', doing: 'longRest' }, null);
    expect([asked.length, send.mock.calls.length]).toEqual([8, 0]);
    callPartyOrder({ run: 'run', doing: 'longRest' }, 'peer-b');
    unsub();
    expect(asked).toHaveLength(8);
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
