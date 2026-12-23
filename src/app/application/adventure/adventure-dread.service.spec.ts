import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { dreadIn } from '@axe/domain/adventure/run-dread';
import { changeRunOptions, readFightersKept } from '@axe/domain/adventure/run-records';
import { readRunThings, type RunThingKind } from '@axe/domain/adventure/run-things';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor, spendAllInspiration } from '@axe/testing/adventure-room';

const ZONE = 'cathedral';

/** A seed by which the first thing of a floor has something dreadful in it, or none. */
function seedFor(kind: RunThingKind, isDreadful: boolean): number {
  const asked = { zone: ZONE, floor: 1, edition: '5.2.1', dreads: true } as const;
  for (let seed = 1; ; seed++)
    if ((dreadIn({ ...asked, seed, thing: { id: 't0', kind } }) !== null) === isDreadful) return seed;
}

describe('AdventureDreadService', () => {
  let store: ObjectStore;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    TestBed.inject(AdventureFightService).draw = () => 0.1;
    vi.spyOn(TestBed.inject(AdventureDeedsService), 'isAskable').mockReturnValue(false);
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

  /** Has somebody put a hand to a thing of a kind, on a floor with something dreadful in it or not. */
  async function touched(rows: string[], kind: RunThingKind, isDreadful = true, dreads = true): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    const { run, piece } = floor;
    run.zone = ZONE;
    run.floor = 1;
    run.seed = seedFor(kind, isDreadful);
    run.options = changeRunOptions('', { dreads, traps: 0, pace: 'instant' });
    run.things = JSON.stringify(readRunThings(run.things).map((one) => ({ ...one, kind })));
    spendAllInspiration(run);
    await TestBed.inject(AdventureBoardService).prepare(run);
    said.length = 0;
    TestBed.inject(AdventurePartyService).obey(
      run,
      { doing: 'open', who: piece('a').sceneKey, what: 't0' },
      PeerCursor.myCursor
    );
    return floor;
  }

  const conditionsOf = ({ run, piece }: LittleFloor, letter: string) =>
    (readFightersKept(run.fighters)[piece(letter).sceneKey]?.effects ?? []).map(({ condition, mad }) =>
      mad ? mad.kind : condition
    );

  it('has an apparition come out of a tomb for all of the party who see it', async () => {
    const floor = await touched(['$a.b#c'], 'sarcophagus');
    expect(['a', 'b', 'c'].map((letter) => conditionsOf(floor, letter))).toEqual([['frightened'], ['frightened'], []]);
    expect(said.join('\n')).toContain('棺から現れた幻影');
    expect(readRunThings(floor.run.things)[0].done).toBe(true);
  });

  it('has an idol tear at the mind of whoever touches it alone, in place of what a shrine answers', async () => {
    const floor = await touched(['&a.b'], 'shrine');
    expect(['a', 'b'].map((letter) => conditionsOf(floor, letter))).toEqual([['short'], []]);
    expect(Number(rulesFieldOf(floor.piece('a'), 'hp')!.currentValue)).toBeLessThan(12);
    expect(said.join('\n')).toContain('悪魔の偶像');
  });

  it.each([
    ['nothing waits', false, true],
    ['the adventure has none of it', true, false],
  ])('does nothing where %s', async (_, isDreadful, dreads) => {
    const floor = await touched(['$a.b'], 'sarcophagus', isDreadful, dreads);
    expect(['a', 'b'].map((letter) => conditionsOf(floor, letter))).toEqual([[], []]);
    expect(readRunThings(floor.run.things)[0].done).toBe(true);
  });
});
