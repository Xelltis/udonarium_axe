import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { HandQuestionsService } from '@axe/application/adventure/hand-questions.service';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { partyOrder$, type PartyOrderEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { ADVENTURE_PROVIDERS, floorInFight, littleFloor } from '@axe/testing/adventure-room';
import { seedKnowing } from '@axe/testing/wall-casters';

describe('HandQuestionsService', () => {
  let store: ObjectStore;
  let hand: HandTurnService;
  let questions: HandQuestionsService;
  let orders: PartyOrderEvent[];
  let stop: () => void;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    hand = TestBed.inject(HandTurnService);
    questions = TestBed.inject(HandQuestionsService);
    orders = [];
    stop = partyOrder$.subscribe((order) => orders.push(order));
  });

  afterEach(() => {
    stop();
    TestBed.resetTestingModule();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** One of a calling who knows a spell, called for with no fight on, the spell taken up. */
  async function taken(spell: string, role: AdventurerRole, level: number): Promise<void> {
    const floor = littleFloor(['a....']);
    const seed = seedKnowing(spell, role, level);
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role, level, seed });
    const goods = { 'material/diamond-dust': 200 };
    floor.run.pouch = writeRunPouch({ ...readRunPouch(floor.run.pouch), goods, gold: 5000 });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    hand.callFor(floor.piece('a').sceneKey);
    await take(spell);
  }

  async function take(spell: string): Promise<void> {
    await new Promise<void>((done) => setTimeout(done));
    TestBed.tick();
    hand.choose(hand.turn()!.uses.find((one) => one.name === spell && one.isReady && !one.ritual)!);
    TestBed.tick();
  }

  const askedOf = () => orders.map(({ order }) => order?.asked);

  it('has none to ask while nothing that answers any has been taken up', () => {
    expect([questions.isAsking(), questions.isReady(), questions.questions(), questions.most()]).toEqual([
      false,
      false,
      [],
      0,
    ]);
    expect(questions.write('Is it far?')).toBe(false);
  });

  it('casts with those picked and those written, up to as many as are answered, and not before there is one', async () => {
    await taken('commune', 'cleric', 9);
    expect([questions.isAsking(), questions.most(), questions.takesWords()]).toEqual([true, 3, true]);
    questions.ask();
    expect([orders, questions.isReady()]).toEqual([[], false]);

    questions.toggle('foes');
    questions.toggle('traps');
    expect([questions.write('  '), questions.write(' Is the king a liar? ')]).toEqual([false, true]);
    expect([questions.isFull(), questions.count()]).toEqual([true, 3]);
    questions.toggle('riches');
    expect(questions.write('Why?')).toBe(false);
    questions.toggle('foes');
    questions.toggle('riches');
    expect(questions.questions().flatMap(({ question, isOn }) => (isOn ? [question] : []))).toEqual([
      'traps',
      'riches',
    ]);

    questions.ask();
    expect(askedOf()).toEqual([{ of: ['traps', 'riches'], words: ['Is the king a liar?'] }]);
  });

  it('takes a question in words back, and forgets them all as the spell is put down', async () => {
    await taken('commune', 'cleric', 9);
    questions.write('Is it far?');
    questions.write('Is it near?');
    questions.strike(0);
    expect(questions.words()).toEqual(['Is it near?']);
    hand.putDown();
    expect([questions.isAsking(), questions.count()]).toEqual([false, 0]);
    await take('commune');
    expect(questions.count()).toBe(0);
  });

  it('takes no words where a spell answers none, and has the land asked of what it knows alone', async () => {
    await taken('commune-with-nature', 'druid', 9);
    expect([questions.most(), questions.takesWords(), questions.write('Why?')]).toEqual([3, false, false]);
    expect(questions.questions().map(({ question }) => question)).toContain('commonPlant');
    questions.toggle('stairs');
    expect(questions.isReady()).toBe(false);
  });

  it('has what sets a glyph off chosen as it is pointed at its place, one taking the place of another', async () => {
    await taken('glyph-of-warding', 'wizard', 5);
    expect([questions.says(), questions.takesWords(), questions.most()]).toEqual(['trigger', false, 1]);
    const said = vi.spyOn(hand, 'sayWithIt');
    const chosen = () => questions.questions().flatMap(({ question, isOn }) => (isOn ? [question] : []));
    questions.toggle('within20');
    expect([questions.isFull(), questions.isShut()]).toEqual([true, false]);
    questions.toggle('steps');
    expect(chosen()).toEqual(['steps']);
    expect(said).toHaveBeenLastCalledWith({ of: ['steps'], words: [] });
  });

  it('has a glyph put down with nothing chosen to set it off, which one that is told what to do is not', async () => {
    await taken('glyph-of-warding', 'wizard', 5);
    hand.turnOnCell(1);
    expect(orders.map(({ order }) => [order?.at, order?.asked])).toEqual([[1, undefined]]);
  });

  it('has what somebody is told to do go with the spell as it is pointed at them, and nothing else be done', async () => {
    await floorInFight(['a.G...'], 'a', { role: 'bard', level: 9, seed: seedKnowing('suggestion', 'bard', 9) });
    const use = hand.turn()!.uses.find((one) => one.name === 'suggestion' && one.way === 'words' && one.isReady)!;
    hand.choose(use);
    TestBed.tick();
    expect([questions.says(), questions.takesWords(), questions.most()]).toEqual(['deed', true, 1]);
    const said = vi.spyOn(hand, 'sayWithIt');
    questions.write(' Guard the door ');
    expect(said).toHaveBeenLastCalledWith({ of: [], words: ['Guard the door'] });
    questions.strike(0);
    expect(said).toHaveBeenLastCalledWith(null);
  });
});
