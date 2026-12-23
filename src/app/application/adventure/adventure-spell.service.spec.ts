import { TestBed } from '@angular/core/testing';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureSpellService } from '@axe/application/adventure/adventure-spell.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept, readRunBands } from '@axe/domain/adventure/run-records';
import { readRunTime } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { asideUsesOf } from '@axe/domain/rules5e/casting-aside';
import type { HandOrder } from '@axe/domain/rules5e/hand';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('AdventureSpellService', () => {
  let store: ObjectStore;
  let spells: AdventureSpellService;
  let floor: LittleFloor;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    store = TestBed.inject(ObjectStore);
    spells = TestBed.inject(AdventureSpellService);
    TestBed.inject(AdventureFightService).draw = () => 0.5;
    said = [];
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** A floor on which `a` is of a calling, at a level. */
  async function out(rows: string[], role: AdventurerRole, level = 5): Promise<void> {
    floor = littleFloor(rows);
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role, level });
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
  }

  const read = (): AdventureBoard => TestBed.inject(AdventureBoardService).read(floor.run)!;
  const keptOf = (letter: string) => readFightersKept(floor.run.fighters)[floor.piece(letter).sceneKey];
  const hpOf = (letter: string) => Number(rulesFieldOf(floor.piece(letter), 'hp')!.currentValue);
  const setHp = (letter: string, hp: number) => (rulesFieldOf(floor.piece(letter), 'hp')!.currentValue = hp);
  const now = () => readRunTime(floor.run.storyTime).now;

  function cast(order: HandOrder): boolean {
    const board = read();
    return spells.cast(
      board,
      board.cast.find(({ piece }) => piece === floor.piece('a'))!,
      order
    );
  }

  it('heals a friend out of a slot, walking up to them, which takes a round, and says so', async () => {
    await out(['a...b'], 'cleric');
    setHp('b', 1);
    const before = now();
    expect(cast({ key: 'action/spell/cure-wounds/1', targets: [floor.piece('b').sceneKey], to: 3 })).toBe(true);
    expect(hpOf('b')).toBeGreaterThan(1);
    expect(keptOf('a')?.used?.['slot:1']).toBe(1);
    expect([now() - before, floor.standing(floor.piece('a'))]).toEqual([6, [3, 0]]);
    expect(said.join('\n')).toContain('aの傷の治療 → b');
  });

  it('casts a ritual out of no slot, ten minutes longer, and says it is one', async () => {
    await out(['a'], 'paladin');
    const before = now();
    expect(cast({ key: 'action/spell/detect-poison-and-disease/ritual' })).toBe(true);
    expect(now() - before).toBe(606);
    expect(keptOf('a')?.used?.['slot:1']).toBeUndefined();
    expect(said.join('\n')).toContain('の儀式');
  });

  it('has the party pay for what a spell uses up, and does nothing they cannot pay for', async () => {
    await out(['ab'], 'cleric');
    const mark = floor.piece('b').sceneKey;
    setHp('b', 0);
    floor.run.fighters = JSON.stringify({ [mark]: { dead: true } });
    const pouch = readRunPouch(floor.run.pouch);
    const revive: HandOrder = { key: 'action/spell/revivify/3', targets: [mark] };
    floor.run.pouch = writeRunPouch({ ...pouch, gold: 500, goods: { 'material/diamond/50': 6 } });
    expect(cast(revive)).toBe(false);
    floor.run.pouch = writeRunPouch({ ...pouch, gold: 500, goods: { 'material/diamond/300': 2 } });
    expect(asideUsesOf(read().battle, read().cast[0].fighter).some(({ key }) => key === revive.key)).toBe(true);
    expect(cast(revive)).toBe(true);
    const { gold, goods } = readRunPouch(floor.run.pouch);
    expect([gold, goods, hpOf('b')]).toEqual([500, { 'material/diamond/300': 1 }, 1]);
  });

  it('has a band it harms come at the party', async () => {
    await out(['a...G'], 'wizard');
    setHp('G', 99);
    expect(cast({ key: 'action/spell/shatter/2', at: 4 })).toBe(true);
    expect(hpOf('G')).toBeLessThan(99);
    expect(readRunBands(floor.run.bands)[0].stung).toBe(true);
  });

  it('has only those who act by themselves see to the party after a fight, and nobody while one is on', async () => {
    await out(['a...b'], 'cleric');
    setHp('b', 1);
    TestBed.inject(AdventureDeedsService).do(floor.run, { is: 'tend' });
    expect(hpOf('b')).toBe(1);
    floor.piece('a').autoPlay = '1';
    TestBed.inject(AdventureDeedsService).do(floor.run, { is: 'tend' });
    expect(hpOf('b')).toBeGreaterThan(5);
  });
});
