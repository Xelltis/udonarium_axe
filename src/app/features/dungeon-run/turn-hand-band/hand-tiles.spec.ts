import type { HandTurn } from '@axe/application/adventure/hand-turn.service';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { asideUsesOf, atLeisure } from '@axe/domain/rules5e/casting-aside';
import { dropHeld } from '@axe/domain/rules5e/dropped-weapons';
import { heldThingsOf } from '@axe/domain/rules5e/grips';
import { doByHand, HAND_STAND, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { deedPicture } from '@axe/features/dungeon-run/deed-tile/deed-picture';
import {
  type HandTile,
  nameOfUse,
  NOTHING_SPREAD,
  type SayOfHand,
  slotName,
  type SpellTile,
  spreadOf,
  takesAside,
  toldOfTile,
} from '@axe/features/dungeon-run/turn-hand-band/hand-tiles';
import { followerOf } from '@axe/testing/rules5e-adventurers';
import {
  battleOf,
  casterOf,
  dummy,
  fighterIn,
  rolls,
  rulesNames,
  rulesShelf,
  seededDraw,
} from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const ja = createSyncTranslate('ja');
const say: SayOfHand = (key, params = {}) => ja(`feature.dungeonRun.hand.${key}`, params);

describe('what a turn offers, as it is drawn', () => {
  let battle: Battle;
  let mover: Fighter;

  function setOut(
    role: AdventurerRole,
    level: number,
    pouch?: Record<string, number>,
    spells?: readonly Spell[]
  ): void {
    const creatures = [
      ['me', adventurerOf(role, level, '5.2.1', { spells }), 5, 5],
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
    expect(NOTHING_SPREAD).toEqual({ own: [], spells: [], afterHit: [], items: [], plain: [] });
  });

  it('tells how long something takes with no fight on, and what it costs, in place of what it takes of a turn', () => {
    setOut('cleric', 5);
    const [at, fresh] = atLeisure({ ...battle, goods: { 'material/diamond/300': 2 } }, mover);
    const aside = {
      ...turn(),
      battle: at,
      current: { fighter: fresh },
      uses: asideUsesOf(at, fresh),
      isAside: true,
    } as unknown as HandTurn;
    const tiles = spreadOf(aside, say).spells.flatMap((one) => one.tiles);
    const told = (name: string) => toldOfTile(aside, tileNamed(tiles, name), say)[0];
    expect(told('傷の治療')).toBe('所要6秒');
    expect(told('息を吹き返す')).toBe('所要6秒・ダイヤモンド（300gp相当）を使う');
    expect(tileNamed(tiles, '癒やしの言葉').isBonus).toBe(false);
  });

  it('offers putting on again what fell off somebody, among what anybody may do, with how long that takes', () => {
    setOut('cleric', 5);
    mover.unclad = 300;
    const [at, fresh] = atLeisure(battle, mover);
    const uses = asideUsesOf(at, fresh);
    const aside = { ...turn(), battle: at, current: { fighter: fresh }, uses, isAside: true } as unknown as HandTurn;
    const tile = tileNamed(spreadOf(aside, say).plain, '装備を身に着ける');
    expect(tile).toMatchObject({ isReady: true });
    const [takes, told] = toldOfTile(aside, tile, say);
    expect([takes, told]).toEqual(['所要5分', expect.stringMatching(/^姿を変えたときに床へ落とした/)]);
  });

  it('says how long to the minute, a ritual ten more of them, and calls one that', () => {
    setOut('cleric', 5);
    const [at, fresh] = atLeisure(battle, mover);
    const takes = (seconds: number, ritual?: true): string => {
      const spell = { ...at.spellOf('bless')!, id: 'long', cast: 'long', seconds, ritual: true } as Spell;
      const knows = { ...at, spellOf: (id: string) => (id === 'long' ? spell : at.spellOf(id)) };
      const action = {
        kind: 'spells',
        name: 'Spellcasting',
        text: '',
        slots: { 1: 2 },
        spells: [{ spell: 'long', slot: 1 }],
      };
      const me = { ...fresh, creature: { ...fresh.creature, actions: [action] } } as Fighter;
      const use = asideUsesOf(knows, me).find((one) => one.ritual === ritual)!;
      expect(slotName(use, say)).toBe(ritual ? '儀式' : '1レベル');
      return takesAside({ ...turn(), battle: knows, current: { fighter: me } } as unknown as HandTurn, use, say);
    };
    expect([takes(60), takes(600), takes(3600), takes(43200)]).toEqual([
      '所要1分',
      '所要10分',
      '所要1時間',
      '所要12時間',
    ]);
    expect([takes(6, true), takes(3600, true)]).toEqual(['所要10分', '所要1時間10分']);
  });

  it('draws the one attack more of one hastened apart from its own, and tells what takes that action', () => {
    setOut('fighter', 5);
    mover.effects.push({ name: 'haste', from: 'me', boon: { extraAttack: true } });
    const { own, plain } = spread();
    const line = (tiles: readonly HandTile[], name: string) => toldOfTile(turn(), tileNamed(tiles, name), say)[0];
    expect(namesOf(own)).toEqual(expect.arrayContaining(['長剣', '長剣（追加の1回）']));
    expect(line(own, '長剣（追加の1回）')).toBe('加速の追加アクション');
    expect(line(own, '長剣')).toBe('アクション');
    expect([line(plain, '走る'), line(plain, '守りを固める')]).toEqual(['加速の追加アクション', 'アクション']);
  });

  it('calls the pointing of those a spell compels by the spell, as that', () => {
    setOut('fighter', 2);
    const told = turn();
    const use = { ...told.uses[0], key: 'k', as: 'bonus', sort: 'spell', name: 'compulsion' } as const;
    const tiles = (steers: boolean) =>
      spreadOf({ ...told, uses: [{ ...use, ...(steers ? { steers } : {}) }] }, say).spells.flatMap((one) => one.tiles);
    expect(namesOf(tiles(false))).toEqual(['強制']);
    expect(namesOf(tiles(true))).toEqual(['強制：向き']);
    expect(tiles(true)[0].isBonus).toBe(true);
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
    expect(tileNamed(own, '一気呵成')).toMatchObject({ count: 1, note: 'アクションの後', isReady: false });
  });

  it('puts each spell once, on the shelf of the level it is written at', () => {
    setOut('wizard', 3);
    const { spells } = spread();
    expect(spells.map(({ name, left }) => [name, left])).toEqual([
      ['初級', '何度でも'],
      ['1レベル', 'あと4回'],
      ['2レベル', 'あと2回'],
    ]);
    const all = spells.flatMap(({ tiles }) => tiles);
    expect(new Set(namesOf(all)).size).toBe(all.length);
    const missile = all.find(({ use }) => use?.name === 'magic-missile')!;
    expect(missile).toMatchObject({ level: 1, count: null });
    expect(missile.ways.map(({ slot }) => slot)).toEqual([1, 2]);
    expect(missile.use?.slot).toBe(1);
  });

  it('puts what is asked for through something else on shelves of its own, and says when that may be asked for again', () => {
    setOut('cleric', 20, undefined, rulesShelf('5.2.1').spells);
    const asked = () => spread().spells.filter(({ key }) => key.includes('/'));
    const [first] = asked();
    expect([first.name, first.left]).toEqual(['神の介入・初級', 'あと1回']);
    const healing = asked()
      .flatMap(({ tiles }) => tiles)
      .find(({ use }) => use?.name === 'healing-word')!;
    expect(healing).toMatchObject({ count: null, note: '', isReady: true });
    mover.awaits = { 'Divine Intervention': { rests: 3 } };
    expect(asked()[0].left).toBe('長い休憩あと3回');
    mover.awaits = { 'Divine Intervention': { seconds: 7 * 86_400 } };
    expect(asked()[0].left).toBe('あと7日');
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

  it('tells the slots of a pact from the others of one who follows another calling besides, and whose spell each is', () => {
    const both = followerOf('5.2.1', 'warlock', 6, { 4: 'cleric' });
    battle = battleOf([
      ['me', both, 5, 5],
      ['foe1', dummy(), 6, 5],
    ]);
    mover = fighterIn(battle, 'me');
    const { spells } = spread();
    expect(spells.map(({ name, left }) => [name, left])).toEqual([
      ['初級', '何度でも'],
      ['1レベル', 'あと4回'],
      ['2レベル', 'あと2回 契約の枠はあと2回'],
    ]);
    const all = spells.flatMap(({ tiles }) => tiles);
    const cure = all.find(({ use }) => use?.name === 'cure-wounds')!;
    expect(cure.ways.map((way) => slotName(way, say))).toEqual(['1レベル', '2レベル', '契約の枠 2レベル']);
    const names = all.map(({ use }) => use!.name);
    const twice = all.filter(({ use }) => names.filter((name) => name === use!.name).length > 1);
    expect(twice.every(({ note }) => ['契約術師', '僧侶'].includes(note))).toBe(true);
    expect(all.filter((one) => !twice.includes(one)).every(({ note }) => !/契約術師|僧侶/.test(note))).toBe(true);
  });

  it('draws apart the spells cast immediately after a hit, on what it struck, and only after one', () => {
    setOut('paladin', 5, undefined, rulesShelf('5.2.1').spells);
    const smiteIn = (tiles: readonly SpellTile[]) => tiles.find(({ use }) => use?.name === 'divine-smite');
    expect(spread().afterHit).toEqual([]);
    const blow = handUsesOf(battle, mover).find(({ sort }) => sort === 'blow')!;
    doByHand(battle, mover, { key: blow.key, targets: ['foe1'] }, rolls([15, 20]));
    const { afterHit, spells } = spread();
    const smite = smiteIn(afterHit);
    expect(smite?.ways.map(({ slot, asks, struck }) => [slot, asks, struck])).toEqual([
      [undefined, 'hit', 'foe1'],
      [1, 'hit', 'foe1'],
      [2, 'hit', 'foe1'],
    ]);
    expect(smite?.name).toBe('神の一撃');
    expect(smiteIn(spells.flatMap(({ tiles }) => tiles))).toBeUndefined();
  });

  it('tells of a deed by what it takes, what it is for and its numbers', () => {
    setOut('fighter', 5);
    const { own, plain } = spread();
    const told = (tile: HandTile) => toldOfTile(turn(), tile, say);
    expect(told(tileNamed(own, '息を整える'))).toEqual([
      'ボーナス・残り3',
      '自分のHPを回復します',
      '自分だけ、1d10+5回復',
    ]);
    expect(told(tileNamed(own, '一気呵成'))[0]).toBe('アクションの後・残り1');
    expect(told(tileNamed(plain, '走る'))).toEqual(['アクション', 'この手番に歩ける距離が、もう1回ぶん増えます']);
    const blade = told(tileNamed(own, '長剣'));
    expect([blade[0], blade.at(-1)]).toEqual(['アクション', '1回のアクションで2回攻撃します']);
    expect(told(spread(true).own[0])).toEqual(['移動力の半分を使って起き上がります']);
  });

  it('tells what a magic weapon does after the numbers of a blow with it, and nothing more of one that is only better', () => {
    const [tongue, keen] = ['flame-tongue/Longsword', 'weapon-1/Longsword'];
    battle = battleOf([
      ['me', withGear(adventurerOf('fighter', 1, '5.2.1'), [tongue, keen]), 5, 5],
      ['foe1', dummy(), 6, 5],
    ]);
    mover = fighterIn(battle, 'me');
    const { own } = spread();
    const { words } = turn().board;
    const told = (id: string) => {
      const tile = own.find(({ use }) => use?.name === blowOfItem(id))!;
      return [tile.picture, toldOfTile(turn(), tile, say)] as const;
    };
    const [[blazing, does], [plain, only]] = [told(tongue), told(keen)];
    expect([blazing, plain]).toEqual(['weapons/longsword', 'weapons/longsword'].map(deedPicture));
    expect(does.at(-1)).toBe(words.itemDoes(tongue));
    expect(does).toHaveLength(only.length + 1);
    expect(only).not.toContain(words.itemDoes(keen));
  });

  it('tells what is done with a spell still going on from the casting of it anew', () => {
    const left = { from: 'me', level: 3, dc: 13, bonus: 5, plus: 3, turns: 50, round: 0 };
    battle = battleOf([
      ['me', casterOf({ moonbeam: 2, 'call-lightning': 3, 'spiritual-weapon': 2 }), 5, 5],
      ['foe1', dummy(), 6, 5],
    ]);
    mover = fighterIn(battle, 'me');
    battle.standing = [
      { ...left, spell: 'moonbeam', cells: [30], centre: 30 },
      { ...left, spell: 'call-lightning', centre: 30 },
      { ...left, spell: 'spiritual-weapon', at: 30 },
    ];
    const tiles = spread().spells.flatMap((one) => one.tiles);
    const again = (name: string) => tileNamed(tiles, name)?.again;
    expect([again('月の光'), again('月の光（動かす）')]).toEqual(['', 'open_with']);
    expect([again('雷を呼ぶ'), again('雷を呼ぶ（呼び直す）')]).toEqual(['', 'flash_on']);
    expect([again('霊の武器'), again('霊の武器（打つ）')]).toEqual(['', 'gavel']);
    expect(new Set(tiles.map(({ key }) => key)).size).toBe(tiles.length);
  });

  it('puts the picking up of a weapon underfoot first among its own, and strikes out the blows of one lost', () => {
    setOut('fighter', 2);
    const sword = tileNamed(spread().own, '長剣');
    expect([sword.isLost, sword.note]).toEqual([false, '']);
    dropHeld(battle, mover);
    const { own } = spread();
    expect(own[0]).toMatchObject({
      key: 'use-pick/Longsword',
      name: '拾う：長剣',
      picture: './assets/images/deeds/weapons/longsword.webp',
      isReady: true,
      isLost: false,
    });
    expect(toldOfTile(turn(), own[0], say)).toEqual([
      '手番に1回の物の扱いで拾います（アクションもボーナスアクションも使いません）。拾うとすぐ、その武器で攻撃できます',
    ]);
    expect(tileNamed(own, '長剣')).toMatchObject({ isLost: true, note: '落とした' });
    expect(toldOfTile(turn(), tileNamed(own, '長剣'), say)[0]).toBe('アクション・落とした');
  });

  it('strikes out the blows of a weapon that has corroded till it is ruined, and says so', () => {
    setOut('fighter', 2);
    mover.corroded = { weapons: { Longsword: 5 } };
    expect(tileNamed(spread().own, '長剣')).toMatchObject({ isLost: true, note: '壊れた' });
    expect(spread().own.some(({ name }) => name.startsWith('拾う'))).toBe(false);
  });

  it('puts taking a weapon in hand and putting one away last among what anybody may do, by what each is called', () => {
    setOut('ranger', 2);
    const handles = spread().plain.filter(({ key }) => /^(?:use-)?(?:draw|stow)/.test(key));
    expect(handles.map(({ name }) => name)).toEqual([
      '手に取る：小剣',
      '手に取る：曲刀',
      '手に取る：短剣',
      'しまう：長弓',
    ]);
    expect(spread().plain.slice(-handles.length)).toEqual(handles);
    expect(handles[0].picture).toBe('./assets/images/deeds/weapons/shortsword.webp');
    expect(toldOfTile(turn(), handles[0], say)[0]).toContain('手番に1回の物の扱いを使います');
  });

  describe('about a mount', () => {
    /** A fighter beside a mount of a kind with something on it, each by the name of its piece. */
    function besideMount(kind: string, clad: string[] = []): () => HandTurn {
      setOut('fighter', 2);
      const creatures = [
        ['me', mover.creature, 5, 5],
        ['steed', rulesShelf('5.2.1').monster(kind), 6, 5],
      ] as const;
      battle = battleOf(creatures);
      mover = fighterIn(battle, 'me');
      fighterIn(battle, 'steed').clad = clad;
      const cast = ['me', 'steed'].map((mark) => ({ mark, piece: { name: `the ${mark}` } }));
      return () => {
        const now = turn();
        return { ...now, board: { ...now.board, cast } } as unknown as HandTurn;
      };
    }

    it('names whom it gets on, and strikes out one that flies and has no saddle made for that', () => {
      const mounts = (now: () => HandTurn) => spreadOf(now(), say).own.filter(({ key }) => /ride|lead/.test(key));
      const horse = mounts(besideMount('riding-horse'));
      expect(horse.map(({ name, isReady }) => [name, isReady])).toEqual([
        ['the steedに乗って手綱を取る', true],
        ['the steedに乗る', true],
      ]);
      const bare = mounts(besideMount('griffon'));
      expect(bare.length).toBeGreaterThan(0);
      expect(bare.every(({ isReady, note }) => !isReady && note === '特殊な鞍が要る')).toBe(true);
      expect(mounts(besideMount('griffon', ['saddle-exotic'])).every(({ isReady }) => isReady)).toBe(true);
    });

    it('puts what the mount does before its name, once it is led', () => {
      const now = besideMount('riding-horse');
      const lead = now().uses.find(({ sort, leads }) => sort === 'mount' && leads)!;
      doByHand(battle, mover, { key: lead.key }, seededDraw(7));
      const by = now().uses.filter(({ by: whose }) => whose === 'steed');
      expect(by.length).toBeGreaterThan(0);
      for (const use of by) expect(nameOfUse(now(), use, say)).toContain('the steed');
    });
  });

  /** Has whoever moves wear or hold some things more, all of them in their hands that go there. */
  function given(...ids: string[]): void {
    mover.creature = withGear(mover.creature, ids, '5.2.1');
    mover.grip = heldThingsOf(mover);
  }

  it('draws a spell a magic item casts apart from the same one of the caster’s own, by the charges put into it', () => {
    setOut('wizard', 5, undefined, rulesShelf('5.2.1').spells);
    given('wand-of-fireballs');
    const fireballs = spread()
      .spells.flatMap((one) => one.tiles)
      .filter(({ use }) => use?.name === 'fireball');
    const [own, wand] = [undefined, 'wand-of-fireballs'].map((by) =>
      fireballs.find(({ use }) => use?.castWith === by)!
    );
    expect(fireballs).toHaveLength(2);
    expect([own.note, own.count, own.ways.map((use) => slotName(use, say))]).toEqual(['', null, ['3レベル']]);
    expect([wand.note, wand.count]).toEqual(['火球の短杖', 7]);
    expect(wand.ways.map((use) => slotName(use, say)).slice(0, 2)).toEqual([
      'チャージ1（3レベル）',
      'チャージ2（4レベル）',
    ]);
    expect(wand.use!.charges).toEqual({ count: 1, level: 3 });
    expect([true, false].map((taken) => nameOfUse(turn(), wand.use!, say, taken))).toEqual([
      '火球（火球の短杖）',
      '火球',
    ]);
  });

  it('says how many charges alone go into what is no spell, and tells minutes left as those', () => {
    setOut('fighter', 5);
    given('ring-of-the-ram', 'boots-of-speed');
    const { own, spells } = spread();
    const ram = spells.flatMap((one) => one.tiles).find(({ use }) => use?.name === 'ring-of-the-ram')!;
    expect(ram.name).toBe('雄羊の指輪');
    expect(ram.ways.map((use) => slotName(use, say))).toEqual(['チャージ1', 'チャージ2', 'チャージ3']);
    const boots = own.find(({ use }) => use?.name === 'boots-of-speed')!;
    expect([boots.count, boots.note]).toEqual([null, '残り10分']);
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
