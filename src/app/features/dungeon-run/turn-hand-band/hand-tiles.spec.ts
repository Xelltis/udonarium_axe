import type { HandTurn } from '@axe/application/adventure/hand-turn.service';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { doByHand, HAND_STAND, handUsesOf } from '@axe/domain/rules5e/hand';
import {
  type HandTile,
  NOTHING_SPREAD,
  type SayOfHand,
  spreadOf,
  toldOfTile,
} from '@axe/features/dungeon-run/turn-hand-band/hand-tiles';
import { battleOf, dummy, fighterIn, rulesNames, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const ja = createSyncTranslate('ja');
const say: SayOfHand = (key, params = {}) => ja(`feature.dungeonRun.hand.${key}`, params);

describe('what a turn offers, as it is drawn', () => {
  let battle: Battle;
  let mover: Fighter;

  function setOut(role: AdventurerRole, level: number, pouch?: Record<string, number>): void {
    const creatures = [
      ['me', adventurerOf(role, level, '5.2.1'), 5, 5],
      ['foe1', dummy(), 6, 5],
    ] as const;
    battle = battleOf(creatures, pouch ? { pouch } : {});
    mover = fighterIn(battle, 'me');
  }

  function turn(mayStand = false): HandTurn {
    const shelf = rulesShelf('5.2.1');
    const words = new RulesWords(ja, rulesNames(), shelf.spellOf);
    const uses = handUsesOf(battle, mover);
    return { board: { words, shelf }, battle, current: { fighter: mover }, uses, mayStand } as unknown as HandTurn;
  }

  const spread = (mayStand = false) => spreadOf(turn(mayStand), say);
  const namesOf = (tiles: readonly HandTile[]) => tiles.map(({ name }) => name);
  const tileNamed = (tiles: readonly HandTile[], name: string) => tiles.find((tile) => tile.name === name)!;

  it('has what is its own before what anybody may do, and getting up before either', () => {
    setOut('fighter', 2);
    const { own, plain, spells, items } = spread(true);
    expect(namesOf(own)[0]).toBe('起き上がる');
    expect(own[0]).toMatchObject({ key: HAND_STAND, use: null, isReady: true });
    expect(namesOf(own)).toEqual(expect.arrayContaining(['長剣', '息を整える', '一気呵成']));
    expect(namesOf(plain)).toEqual(expect.arrayContaining(['走る', '隠れる']));
    expect([spells, items]).toEqual([[], []]);
    expect(namesOf(spread().own)).not.toContain('起き上がる');
    expect(NOTHING_SPREAD).toEqual({ own: [], spells: [], items: [], plain: [] });
  });

  it('marks what takes the bonus action, and not what takes nothing of the turn', () => {
    setOut('fighter', 2);
    const { own } = spread();
    expect(['長剣', '息を整える', '一気呵成'].map((name) => tileNamed(own, name).isBonus)).toEqual([
      false,
      true,
      false,
    ]);
  });

  it('counts what runs out, and says what it only waits for', () => {
    setOut('fighter', 2);
    const { own } = spread();
    expect(tileNamed(own, '長剣')).toMatchObject({ count: null, note: '', times: 1 });
    expect(tileNamed(own, '息を整える')).toMatchObject({ count: 2, note: '', isReady: true });
    expect(tileNamed(own, '一気呵成')).toMatchObject({ count: 1, note: '行動の後', isReady: false });
  });

  it('puts each spell once, on the shelf of the level it is written at', () => {
    setOut('wizard', 3);
    const { spells } = spread();
    expect(spells.map(({ name, left }) => [name, left])).toEqual([
      ['初級', '何度でも'],
      ['1環', 'あと4回'],
      ['2環', 'あと2回'],
    ]);
    const all = spells.flatMap(({ tiles }) => tiles);
    expect(new Set(namesOf(all)).size).toBe(all.length);
    const missile = all.find(({ use }) => use?.name === 'magic-missile')!;
    expect(missile).toMatchObject({ level: 1, count: null });
    expect(missile.ways.map(({ slot }) => slot)).toEqual([1, 2]);
    expect(missile.use?.slot).toBe(1);
  });

  it('casts a spell the cheapest way that is left: without a slot, and then at the lowest level there is one for', () => {
    setOut('cleric', 3);
    const wordTile = () =>
      spread()
        .spells.flatMap(({ tiles }) => tiles)
        .find(({ use }) => use?.name === 'healing-word')!;
    expect(wordTile()).toMatchObject({ count: 1, isReady: true });
    expect(wordTile().use?.key).toBe('bonus/spell/healing-word/0');
    mover.hp = 1;
    doByHand(battle, mover, { key: wordTile().use!.key, targets: ['me'] }, seededDraw(1));
    mover.spent = freshTurn();
    expect(wordTile()).toMatchObject({ count: null, isReady: true });
    expect(wordTile().use?.key).toBe('bonus/spell/healing-word/1');
  });

  it('tells of a deed by what it takes, what it is for and its numbers', () => {
    setOut('fighter', 5);
    const { own, plain } = spread();
    const told = (tile: HandTile) => toldOfTile(turn(), tile, say);
    expect(told(tileNamed(own, '息を整える'))).toEqual(['ボーナス・残り3', '自分のHPを回復します', '1d10+5回復']);
    expect(told(tileNamed(own, '一気呵成'))[0]).toBe('行動の後・残り1');
    expect(told(tileNamed(plain, '走る'))).toEqual(['行動', 'この手番に歩ける距離が、もう1回ぶん増えます']);
    const blade = told(tileNamed(own, '長剣'));
    expect([blade[0], blade.at(-1)]).toEqual(['行動', '1回の行動で2回攻撃します']);
    expect(told(spread(true).own[0])).toEqual(['移動力の半分を使って起き上がります']);
  });

  it('lays out what the party carries, a scroll marked as one', () => {
    setOut('wizard', 3, { 'spell-scroll/magic-missile': 1, 'potion-of-speed': 2 });
    const { items } = spread();
    expect(items.map(({ name, isScroll, count }) => [name, isScroll, count])).toEqual([
      ['魔法の矢の巻物', true, 1],
      ['加速の薬', false, 2],
    ]);
    expect(toldOfTile(turn(), items[1], say)).toHaveLength(2);
  });
});
