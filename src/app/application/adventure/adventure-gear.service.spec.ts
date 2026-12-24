import { TestBed } from '@angular/core/testing';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureGearService } from '@axe/application/adventure/adventure-gear.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunPouch, type RunPouch, writeFocus, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { withHouseGear } from '@axe/testing/house-gear';
import { rolls } from '@axe/testing/rules5e-fights';

const HOUR = 3600;
const CLOAK = 'cloak-of-protection';
const CIRCLET = 'circlet-of-blasting';
const RAM = 'ring-of-the-ram';
const WINGS = 'wings-of-flying';
const NEVER_ROLLS: Draw = () => {
  throw new Error('nothing is to be rolled');
};

const PENDANT = 'grim-pendant';

withHouseGear({
  [PENDANT]: {
    name: 'Grim Pendant',
    rarity: ['rare'],
    where: 'neck',
    attuned: ['5.1', '5.2.1'],
    suits: () => true,
    does: (creature) => ({ ...creature, ac: creature.ac + 1 }),
    curse: { clings: true },
  },
});

describe('AdventureGearService', () => {
  let gears: AdventureGearService;
  let store: ObjectStore;
  let said: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    gears = TestBed.inject(AdventureGearService);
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

  /** A floor whose party has things on, by the letters of their pieces, and the rest of what its pouch tells. */
  async function carrying(
    row: string,
    pouchOf: (mark: (letter: string) => string) => Partial<RunPouch>
  ): Promise<LittleFloor> {
    const floor = littleFloor([row]);
    await TestBed.inject(AdventureBoardService).prepare(floor.run);
    const pouch = pouchOf((letter) => floor.piece(letter).sceneKey);
    floor.run.pouch = writeRunPouch({ gold: 0, items: {}, worn: {}, ...pouch });
    return floor;
  }

  const boardOf = ({ run }: LittleFloor): AdventureBoard => TestBed.inject(AdventureBoardService).read(run)!;
  const castOf = (board: AdventureBoard, { piece }: LittleFloor, letter: string): RunCast =>
    board.cast.find(({ mark }) => mark === piece(letter).sceneKey)!;
  const pouchIn = ({ run }: LittleFloor): RunPouch => readRunPouch(run.pouch);
  const spentIn = ({ run, piece }: LittleFloor, letter: string) =>
    readFightersKept(run.fighters)[piece(letter).sceneKey]?.used ?? {};

  /** Has so many hours go by from midnight on, and all that comes of them kept. */
  function pass(floor: LittleFloor, from: number, to: number, draw: Draw = NEVER_ROLLS) {
    const board = boardOf(floor);
    const { beats, keep } = gears.passed(board, { from: from * HOUR, to: to * HOUR }, draw);
    keep();
    return beats;
  }

  describe('as time goes by', () => {
    it('has what is worn regain its charges at dawn, attuned to or not, and writes nothing till it is told to', async () => {
      const floor = await carrying('ab.', (mark) => ({ worn: { [mark('a')]: [RAM] }, attuned: {} }));
      const board = boardOf(floor);
      castOf(board, floor, 'a').fighter.used[RAM] = 3;
      const { beats, keep } = gears.passed(board, { from: 5 * HOUR, to: 6 * HOUR }, rolls([2, 3]));
      expect(beats).toEqual([
        { is: 'refills', who: floor.piece('a').sceneKey, name: RAM, of: 'charges', count: 2, left: 2 },
      ]);
      expect(spentIn(floor, 'a')[RAM]).toBeUndefined();
      keep();
      expect(spentIn(floor, 'a')[RAM]).toBe(1);
      expect(said).toEqual([]);
    });

    it('has what lies in the pouch fill as well, and tells of no state it is as good as new in', async () => {
      const floor = await carrying('ab.', () => ({
        items: { [RAM]: 2, [WINGS]: 1 },
        kept: {
          [RAM]: [{ [RAM]: { used: 3 } }, { [RAM]: { used: 1 } }],
          [WINGS]: [{ [WINGS]: { used: 1, waits: [7 * HOUR] } }],
        },
      }));
      pass(floor, 5, 6, rolls([1, 3], [3, 3]));
      expect(pouchIn(floor).kept).toEqual({
        [RAM]: [{ [RAM]: { used: 2 } }],
        [WINGS]: [{ [WINGS]: { used: 1, waits: [6 * HOUR] } }],
      });
      pass(floor, 6, 12);
      expect(pouchIn(floor)).toEqual({
        gold: 0,
        items: { [RAM]: 2, [WINGS]: 1 },
        worn: {},
        kept: { [RAM]: [{ [RAM]: { used: 2 } }] },
      });
    });

    it('counts how long somebody is far from what they are attuned to, and ends that after a day of it', async () => {
      const row = `a${'.'.repeat(20)}b`;
      const floor = await carrying(row, (mark) => ({
        worn: { [mark('b')]: [CLOAK] },
        attuned: { [mark('a')]: [CLOAK] },
      }));
      const a = floor.piece('a').sceneKey;
      pass(floor, 0, 23);
      expect([pouchIn(floor).apart, pouchIn(floor).attuned]).toEqual([
        { [a]: { [CLOAK]: 23 * HOUR } },
        { [a]: [CLOAK] },
      ]);
      expect(said).toEqual([]);
      pass(floor, 23, 24);
      expect([pouchIn(floor).apart, pouchIn(floor).attuned]).toEqual([undefined, {}]);
      expect(said).toEqual(['aは守りの外套から24時間離れていたため、同調が切れました']);
    });

    it('starts that over for one that came near it again, and counts none within a hundred feet', async () => {
      const row = `a${'.'.repeat(19)}b`;
      const floor = await carrying(row, (mark) => ({
        worn: { [mark('b')]: [CLOAK] },
        attuned: { [mark('a')]: [CLOAK] },
        apart: { [mark('a')]: { [CLOAK]: 23 * HOUR } },
      }));
      pass(floor, 0, 20);
      const { apart, attuned } = pouchIn(floor);
      expect([apart, attuned]).toEqual([undefined, { [floor.piece('a').sceneKey]: [CLOAK] }]);
    });

    it('counts nobody far from one they have on, wherever another of its name is', async () => {
      const row = `a${'.'.repeat(20)}b`;
      const floor = await carrying(row, (mark) => ({ worn: { [mark('a')]: [CLOAK], [mark('b')]: [CLOAK] } }));
      const { pouch } = floor.run;
      pass(floor, 0, 24);
      expect([floor.run.pouch, said]).toEqual([pouch, []]);
    });
  });

  describe('once something has come of what was done', () => {
    it('has what broke be gone, with the attunement to it, and be so on the sheet', async () => {
      const floor = await carrying('ab.', (mark) => ({ worn: { [mark('a')]: [CLOAK] } }));
      const ac = (): number => Number(rulesFieldOf(floor.piece('a'), 'ac')!.value);
      const bare = ac();
      const board = boardOf(floor);
      gears.write(board, { ...gears.pouchOf(board), worn: {} });
      gears.write(board, {
        ...gears.pouchOf(board),
        worn: { [floor.piece('a').sceneKey]: [CLOAK] },
        attuned: undefined,
      });
      expect(ac()).toBe(bare);
      gears.write(board, { ...gears.pouchOf(board), items: { [RAM]: 1 } });
      expect(board.battle.pouch).toEqual({ [RAM]: 1 });
      gears.write(board, { ...gears.pouchOf(board), items: {} });
      board.battle.gearCame = [{ who: floor.piece('a').sceneKey, id: CLOAK, as: 'gone' }];
      gears.settle(board);
      expect(pouchIn(floor)).toEqual({ gold: 0, items: {}, worn: {}, attuned: {} });
      expect([ac(), board.battle.gearCame, said]).toEqual([bare - 1, undefined, []]);
    });

    it('has what turned into something else be that on them, or in the pouch where that is of no use to them', async () => {
      const floor = await carrying('ab.', (mark) => ({
        worn: { [mark('a')]: ['staff-of-power/Quarterstaff', CIRCLET] },
      }));
      const board = boardOf(floor);
      const who = floor.piece('a').sceneKey;
      board.battle.gearCame = [{ who, id: CIRCLET, as: 'cloak-of-elvenkind' }];
      gears.settle(board);
      expect(pouchIn(floor).worn[who]).toEqual(['staff-of-power/Quarterstaff', 'cloak-of-elvenkind']);
      const next = boardOf(floor);
      next.battle.gearCame = [{ who, id: 'cloak-of-elvenkind', as: 'wand-of-the-war-mage-1' }];
      gears.settle(next);
      expect(pouchIn(floor)).toMatchObject({
        items: { 'wand-of-the-war-mage-1': 1 },
        worn: { [who]: ['staff-of-power/Quarterstaff'] },
      });
    });

    it('has none of it left where what it turned into is but a thing of its kind', async () => {
      const floor = await carrying('ab.', (mark) => ({
        worn: { [mark('a')]: [RAM] },
        attuned: { [mark('a')]: [RAM] },
      }));
      const board = boardOf(floor);
      board.battle.gearCame = [{ who: floor.piece('a').sceneKey, id: RAM, as: 'plain' }];
      gears.settle(board);
      expect(pouchIn(floor)).toEqual({ gold: 0, items: {}, worn: {}, attuned: {} });
    });

    it('has a shield changed in a fight be where it was put: among the goods, in the pouch or on their arm', async () => {
      const floor = await carrying('ab.', (mark) => ({
        worn: { [mark('a')]: ['shield-1'] },
        items: { 'shield-2': 1 },
        goods: {},
      }));
      const who = floor.piece('a').sceneKey;
      const change = (shield: boolean, came: { id: string; as: string }, taken?: string): void => {
        const board = boardOf(floor);
        const { fighter } = castOf(board, floor, 'a');
        fighter.creature = board.battle.redress!(fighter, { shield }, taken)!;
        board.battle.gearCame = [{ who, ...came }];
        gears.settle(board);
      };
      change(false, { id: 'shield', as: 'doffed' });
      expect(pouchIn(floor)).toMatchObject({ worn: {}, items: { 'shield-1': 1, 'shield-2': 1 } });
      change(true, { id: 'shield-2', as: 'donned' }, 'shield-2');
      expect(pouchIn(floor)).toMatchObject({ worn: { [who]: ['shield-2'] }, items: { 'shield-1': 1 } });
      expect(castOf(boardOf(floor), floor, 'a').fighter.creature.gear).toEqual(['shield-2']);
    });

    it('has what a spell told of be known wherever there is any of it', async () => {
      const floor = await carrying('ab.', (mark) => ({
        items: { [`?${RAM}`]: 1 },
        worn: { [mark('b')]: [`?${RAM}`] },
      }));
      const board = boardOf(floor);
      board.battle.gearCame = [{ who: floor.piece('a').sceneKey, id: `?${RAM}`, as: 'known' }];
      gears.settle(board);
      expect(pouchIn(floor)).toMatchObject({ items: { [RAM]: 1 }, worn: { [floor.piece('b').sceneKey]: [RAM] } });
    });

    it('has whoever died, lost it or is no more what it asks for be attuned to it no longer, and says so', async () => {
      const floor = await carrying('abc.', (mark) => ({
        worn: { [mark('a')]: [CLOAK], [mark('c')]: ['wand-of-fireballs'] },
        attuned: { [mark('a')]: [CLOAK], [mark('b')]: [RAM], [mark('c')]: ['wand-of-fireballs'] },
      }));
      const board = boardOf(floor);
      castOf(board, floor, 'a').fighter.dead = true;
      gears.settle(board);
      expect([pouchIn(floor).attuned, pouchIn(floor).worn]).toEqual([
        {},
        { [floor.piece('a').sceneKey]: [CLOAK], [floor.piece('c').sceneKey]: ['wand-of-fireballs'] },
      ]);
      expect(said.flatMap((lines) => lines.split('\n'))).toEqual([
        'aが死んで、守りの外套との同調が切れました',
        'cは火球の短杖に同調する条件を満たさなくなり、同調が切れました',
        'bの手元から雄羊の指輪がなくなり、同調が切れました',
      ]);
    });

    it('has those attuned to a dwarf’s belt go on being so to what asks for it, and no longer than that', async () => {
      const [BELT, HAMMER] = ['belt-of-dwarvenkind', 'dwarven-thrower/Warhammer'];
      const floor = await carrying('ab.', (mark) => ({
        worn: { [mark('a')]: [HAMMER, BELT] },
        attuned: { [mark('a')]: [HAMMER, BELT] },
      }));
      const { pouch } = floor.run;
      gears.settle(boardOf(floor));
      expect(floor.run.pouch).toBe(pouch);
      const board = boardOf(floor);
      board.battle.gearCame = [{ who: floor.piece('a').sceneKey, id: BELT, as: 'gone' }];
      gears.settle(board);
      expect(pouchIn(floor).attuned).toEqual({});
      expect(said).toEqual(['aはドワーフの投げ槌（戦鎚）に同調する条件を満たさなくなり、同調が切れました']);
    });

    it('writes nothing down where nothing came of it', async () => {
      const floor = await carrying('ab.', (mark) => ({ worn: { [mark('a')]: [CLOAK] } }));
      const { pouch } = floor.run;
      gears.settle(boardOf(floor));
      expect([floor.run.pouch, said]).toEqual([pouch, []]);
    });
  });

  describe('a short rest given to one thing', () => {
    it('tells of the curse somebody came under by it, which is over with their attunement once it lets go', async () => {
      const floor = await carrying('ab.', (mark) => ({
        worn: { [mark('a')]: [`~${PENDANT}`] },
        attuned: {},
        focus: { [mark('a')]: { id: `~${PENDANT}`, to: 'attune' } },
      }));
      const who = floor.piece('a').sceneKey;
      const board = boardOf(floor);
      gears.rested(board, board.cast);
      const under = { worn: { [who]: [PENDANT] }, attuned: { [who]: [PENDANT] }, cursed: { [who]: [PENDANT] } };
      expect(pouchIn(floor)).toEqual({ gold: 0, items: {}, ...under });
      expect(said).toEqual(['aがGrim Pendantに同調しました。この品には呪いがかかっていました']);
      const next = boardOf(floor);
      next.battle.gearCame = [{ who, id: PENDANT, as: 'uncursed' }];
      gears.settle(next);
      expect(pouchIn(floor)).toEqual({ gold: 0, items: {}, worn: { [who]: [PENDANT] }, attuned: {} });
    });

    it('is given of their own accord by those who act by themselves and were told nothing of it', async () => {
      const floor = await carrying('abc.', (mark) => ({
        worn: { [mark('a')]: [CLOAK], [mark('b')]: [WINGS], [mark('c')]: [RAM, 'ring-of-protection'] },
        attuned: { [mark('c')]: [RAM] },
        focus: { [mark('c')]: { id: RAM, to: 'part' } },
      }));
      floor.piece('a').autoPlay = '1';
      floor.piece('c').autoPlay = '1';
      const board = boardOf(floor);
      gears.rested(board, board.cast);
      expect(pouchIn(floor).attuned).toEqual({ [floor.piece('a').sceneKey]: [CLOAK] });
    });

    it('is offered for what there is, and written down as it is asked for, but for what may not be', async () => {
      const floor = await carrying('ab.', (mark) => ({
        items: { [RAM]: 1, 'wand-of-fireballs': 1 },
        worn: { [mark('a')]: [CLOAK] },
        attuned: { [mark('a')]: [CLOAK] },
      }));
      const board = boardOf(floor);
      const a = castOf(board, floor, 'a');
      expect(gears.focusOf(board, a)).toEqual({
        now: null,
        open: [
          { id: RAM, to: 'attune' },
          { id: CLOAK, to: 'part' },
        ],
      });
      gears.focus(board, a, writeFocus({ id: 'wand-of-fireballs', to: 'attune' }));
      expect(pouchIn(floor).focus).toBeUndefined();
      gears.focus(board, a, writeFocus({ id: RAM, to: 'attune' }));
      expect(gears.focusOf(boardOf(floor), a).now).toEqual({ id: RAM, to: 'attune' });
      gears.focus(boardOf(floor), a, writeFocus(null));
      expect(pouchIn(floor).focus).toBeUndefined();
    });

    it('brings it about with the rest, and says what came of it', async () => {
      const floor = await carrying('abc.', (mark) => ({
        items: { [`?${RAM}`]: 1 },
        worn: { [mark('a')]: [CLOAK], [mark('c')]: [WINGS] },
        attuned: { [mark('c')]: [WINGS] },
        focus: {
          [mark('a')]: { id: CLOAK, to: 'attune' },
          [mark('b')]: { id: `?${RAM}`, to: 'learn' },
          [mark('c')]: { id: WINGS, to: 'part' },
        },
      }));
      const ac = (): number => Number(rulesFieldOf(floor.piece('a'), 'ac')!.value);
      const bare = ac();
      const board = boardOf(floor);
      gears.rested(board, board.cast);
      expect(pouchIn(floor)).toEqual({
        gold: 0,
        items: { [RAM]: 1 },
        worn: { [floor.piece('a').sceneKey]: [CLOAK], [floor.piece('c').sceneKey]: [WINGS] },
        attuned: { [floor.piece('a').sceneKey]: [CLOAK] },
      });
      expect(ac()).toBe(bare + 1);
      expect(said.flatMap((lines) => lines.split('\n'))).toEqual([
        'aが守りの外套に同調しました',
        'bが短い休憩を使って調べ、雄羊の指輪だと分かりました',
        'cが飛行の翼との同調を解きました',
      ]);
    });
  });
});
