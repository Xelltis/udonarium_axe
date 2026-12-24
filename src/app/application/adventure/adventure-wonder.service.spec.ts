import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventurePartyService } from '@axe/application/adventure/adventure-party.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PieceWordEvent } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { changeRunOptions, readFightersKept } from '@axe/domain/adventure/run-records';
import { readRunThings } from '@axe/domain/adventure/run-things';
import { DataElementAttribute } from '@axe/domain/data/data-element';
import { createDefaultEffectPresets } from '@axe/domain/effect/builtin-effect-presets';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { DEMONIC_POSSESSION } from '@axe/domain/rules5e/demon-possession';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor, spendInspiration } from '@axe/testing/adventure-room';

describe('AdventureWonderService', () => {
  let store: ObjectStore;
  let said: string[];
  let words: string[];
  const fire = vi.fn<EffectCastService['fire']>();

  beforeEach(() => {
    fire.mockReset().mockReturnValue(null);
    TestBed.configureTestingModule({
      providers: [...ADVENTURE_PROVIDERS, { provide: EffectCastService, useValue: { fire } }],
    });
    createDefaultEffectPresets();
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    TestBed.inject(AdventureFightService).draw = () => 0.5;
    [said, words] = [[], []];
    const read = (text: string): string => decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN));
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(read(text));
      return null;
    });
    vi.spyOn(Network.instance, 'send').mockImplementation((message) => {
      const { eventName, data } = message as { eventName: string; data: PieceWordEvent };
      if (eventName === 'PIECE_WORD') words.push(read(data.word));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function laid(...rows: string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    return floor;
  }

  const touch = ({ run, piece }: LittleFloor, letter: string, what = 't0') =>
    TestBed.inject(AdventurePartyService).obey(
      run,
      { doing: 'open', who: piece(letter).sceneKey, what },
      PeerCursor.myCursor
    );
  const hpOf = ({ piece }: LittleFloor, letter: string) => rulesFieldOf(piece(letter), 'hp')!;
  const isUsedUp = ({ run }: LittleFloor) => readRunThings(run.things).map(({ done }) => done);

  it('gives those hurt about a spring their hit points back, one lying down among them, and is dry after', async () => {
    const floor = await laid('~a.b..c', '.......', '#######', 'd......');
    const most = Number(hpOf(floor, 'a').value);
    for (const letter of 'bcd') hpOf(floor, letter).currentValue = 1;
    hpOf(floor, 'b').currentValue = 0;
    floor.piece('b').downed = '1';
    touch(floor, 'a');

    expect([...'abcd'].map((letter) => Number(hpOf(floor, letter).currentValue))).toEqual([most, 8, 1, 1]);
    expect([floor.piece('b').downed, isUsedUp(floor)]).toEqual(['', [true]]);
    expect(said).toEqual(['aが泉の水を汲んだ、bのHPが8回復、bが目を覚ました、bの「気絶」が解けた']);
    expect(fire.mock.calls.map(([{ identifier }, at]) => [identifier, at.map(({ name }) => name)])).toEqual([
      ['EffectPreset_heal_2', ['b']],
    ]);

    touch(floor, 'a');
    expect(said).toHaveLength(1);
  });

  it('leaves a spring nobody is in need of as it is, and says so', async () => {
    const floor = await laid('~ab');
    touch(floor, 'a');
    expect([isUsedUp(floor), said, words]).toEqual([[false], [], ['今は要らない']]);
  });

  it('has whoever prays at a shrine come under the omen of that shrine, which stays with them', async () => {
    const omens = new Set<string>();
    const floor = await laid('&a');
    for (let seed = 1; seed <= 40; seed++) {
      floor.run.seed = seed;
      floor.run.fighters = '';
      floor.run.things = floor.run.things.replace('"done":true', '"done":false');
      hpOf(floor, 'a').currentValue = hpOf(floor, 'a').value;
      [said, words] = [[], []];
      touch(floor, 'a');
      const first = said[0];
      const [effect] = readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey]?.effects ?? [];
      omens.add(effect?.name ?? 'none');
      expect([isUsedUp(floor), first.startsWith('aが祠に祈った、')]).toEqual([[true], true]);

      floor.run.fighters = '';
      floor.run.things = floor.run.things.replace('"done":true', '"done":false');
      hpOf(floor, 'a').currentValue = hpOf(floor, 'a').value;
      touch(floor, 'a');
      expect(said[1]).toBe(first);
    }
    expect(omens.size).toBe(7);
  });

  it('may rot the eyes of whoever drinks of a spring whose water is tainted, and of nobody at another', async () => {
    for (const foul of [true, false]) {
      const floor = await laid('~a');
      if (foul) floor.run.things = floor.run.things.replace('"done":false', '"done":false,"foul":true');
      hpOf(floor, 'a').currentValue = 1;
      spendInspiration(floor);
      TestBed.inject(AdventureFightService).draw = () => 0.1;
      touch(floor, 'a');
      const { effects = [] } = readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey] ?? {};
      expect(effects.map(({ sick }) => sick?.id)).toEqual(foul ? ['sight-rot'] : []);
      floor.run.destroy();
    }
  });

  it('has a demon answer some prayers at a place that is haunted, in an adventure that has such things', async () => {
    const taken = async (zone: string, ailments: boolean): Promise<number> => {
      const floor = await laid('&a');
      floor.run.zone = zone;
      floor.run.options = changeRunOptions(floor.run.options, { ailments });
      TestBed.inject(AdventureFightService).draw = () => 0.1;
      let many = 0;
      for (let seed = 1; seed <= 20; seed++) {
        floor.run.seed = seed;
        floor.run.fighters = '';
        spendInspiration(floor);
        floor.run.things = floor.run.things.replace('"done":true', '"done":false');
        hpOf(floor, 'a').currentValue = hpOf(floor, 'a').value;
        touch(floor, 'a');
        const { effects = [] } = readFightersKept(floor.run.fighters)[floor.piece('a').sceneKey] ?? {};
        if (effects.some(({ name }) => name === DEMONIC_POSSESSION)) many++;
      }
      floor.run.destroy();
      return many;
    };
    expect(await taken('keep', true)).toBeGreaterThan(2);
    expect([await taken('keep', false), await taken('caverns', true)]).toEqual([0, 0]);
  });

  it('marks a piece with what it came under at a shrine, for good or ill', async () => {
    const floor = await laid('&a');
    const marks = new Map<string, string>();
    for (let seed = 1; seed <= 40; seed++) {
      floor.run.seed = seed;
      floor.run.fighters = '';
      floor.run.things = floor.run.things.replace('"done":true', '"done":false');
      touch(floor, 'a');
      for (const row of floor.piece('a').buffs.list()) {
        marks.set(row.name, row.getAttribute(DataElementAttribute.BUFF_ICON));
      }
    }
    expect(marks.get('力の加護')).toBe('✨');
    expect(marks.get('迷いの呪い')).toBe('🌀');
  });
});
