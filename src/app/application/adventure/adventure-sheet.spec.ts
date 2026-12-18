import { TestBed } from '@angular/core/testing';
import {
  addOrderItem,
  growSheet,
  makeCreaturePiece,
  takeOrderItemAway,
} from '@axe/application/adventure/adventure-sheet';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { TRANSLATE_FN, type TranslateFn } from '@axe/application/i18n/translate.token';
import { SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { type RulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { ADVENTURER_ROLES, adventurerOf } from '@axe/domain/rules5e/adventurers';
import { type Creature, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';
import { TranslocoService } from '@jsverse/transloco';
import { beforeEach, describe, expect, it } from 'vitest';

describe('makeCreaturePiece', () => {
  let t: TranslateFn;
  let words: RulesWords;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: provideTranslocoTesting() });
    t = TestBed.inject(TRANSLATE_FN);
    words = new RulesWords(t, rulesNames(), (id) => rulesShelf('5.2.1').spellOf(id));
  });

  function pieceOf(creature: Creature, key: RulesKey = { edition: '5.2.1', monster: creature.id }): GameCharacter {
    return makeCreaturePiece(creature, { key, name: words.creature(creature), imageIdentifier: 'face', t, words });
  }

  function valueOf(piece: GameCharacter, name: string): unknown {
    return DataElement.findElementByReference(piece.rootDataElement!, name)?.value;
  }

  it('writes a monster out as a piece anybody can play by hand', () => {
    const piece = pieceOf(rulesShelf('5.2.1').monster('ghoul'));

    expect([piece.name, piece.size, piece.rulesKey]).toEqual(['グール', 1, '5.2.1/ghoul']);
    expect([valueOf(piece, 'AC'), valueOf(piece, 'イニシアチブ'), valueOf(piece, '移動力')]).toEqual([12, 2, 6]);
    const hp = rulesFieldOf(piece, 'hp')!;
    expect([hp.name, Number(hp.value), Number(hp.currentValue), hp.getAttribute('cs-piece-gauge')]).toEqual([
      'HP',
      22,
      22,
      'true',
    ]);
    expect(valueOf(piece, '行動')).toContain(
      '**爪**：近接命中+4、間合い5フィート、1d4+2斬撃、難易度10の耐久力セーヴ、失敗すると麻痺'
    );
    expect(valueOf(piece, '行動')).toContain('Constitution Saving Throw: DC 10');
    expect(valueOf(piece, '行動')).toContain('**連続攻撃**：かみつきを2回');
    expect(valueOf(piece, '免疫')).toBe('毒、魅了、消耗、毒に侵されている');
    const palette = piece.chatPalette!.getPalette().map((line) => `${line}`);
    expect(palette).toContain('1d20+4 かみつき');
    expect(palette).toContain('1d6+2 かみつき 刺突');
    expect(palette).toContain('1d20-2 魅力セーヴ');
  });

  it('finds its numbers again by their marks, whatever the items are called', () => {
    const piece = pieceOf(rulesShelf('5.2.1').monster('skeleton'));
    rulesFieldOf(piece, 'ac')!.name = '守りの固さ';

    expect(Number(rulesFieldOf(piece, 'ac')!.value)).toBe(14);
    expect(Number(rulesFieldOf(piece, 'speed')!.value)).toBe(6);
    expect(Number(rulesFieldOf(piece, 'initiative')!.value)).toBe(3);
    expect(rulesFieldOf(new GameCharacter(), 'hp')).toBeNull();
  });

  it('spans as many cells as the creature does', () => {
    const { monster } = rulesShelf('5.2.1');
    expect(['rat', 'ogre', 'hill-giant', 'ancient-red-dragon'].map((id) => pieceOf(monster(id)).size)).toEqual([
      1, 2, 3, 4,
    ]);
  });

  it('has words for every adventurer and every monster of both editions, in every language', () => {
    const transloco = TestBed.inject(TranslocoService);
    for (const lang of SUPPORTED_LANGS) {
      transloco.setActiveLang(lang);
      for (const edition of RULES_EDITIONS) {
        const told = new RulesWords(t, lang === 'ja' ? rulesNames() : null, (id) => rulesShelf(edition).spellOf(id));
        const creatures = [
          ...rulesShelf(edition).monsters,
          ...ADVENTURER_ROLES.flatMap((role) => [1, 5].map((level) => adventurerOf(role, level, edition))),
        ];
        for (const creature of creatures) {
          const piece = makeCreaturePiece(creature, {
            key: { edition, monster: creature.id },
            name: told.creature(creature),
            imageIdentifier: '',
            t,
            words: told,
          });
          const written = [...namesAndValues(piece.detailDataElement!), ...piece.chatPalette!.getPalette()].join('\n');
          expect(written, `${lang} ${edition} ${creature.id}`).not.toMatch(/feature\.|undefined|NaN|\{\{/);
          expect(rulesFieldOf(piece, 'speed'), `${lang} ${creature.id}`).not.toBeNull();
          piece.destroy();
        }
        ObjectStore.instance.clearDeleteHistory();
      }
    }
  }, 60_000);

  it('writes what an adventurer is by the rules, for the level to be read back', () => {
    const key: RulesKey = { edition: '5.1', role: 'cleric', level: 3 };
    const piece = pieceOf(adventurerOf('cleric', 3, '5.1'), key);
    expect(piece.rulesKey).toBe(writeRulesKey(key));
    expect(piece.name).toBe('僧侶');
    expect(valueOf(piece, '技能')).toContain('宗教+');
    expect(valueOf(piece, '行動')).toContain('**呪文**：難易度13・命中+5\nいつでも：聖なる炎、');
    expect(valueOf(piece, '行動')).toContain('**不死者を退ける（神の力を使う、休憩ごとに1回）**：周囲30フィート');
  });

  it('lends a piece an item for its place in the round, and takes away no more than it lent', () => {
    const order = () => rulesFieldOf(piece, 'order');
    const piece = GameCharacter.create('旅人', 1, '');
    const before = namesAndValues(piece.detailDataElement!);
    addOrderItem(piece, t);
    addOrderItem(piece, t);
    expect([order()!.name, piece.detailDataElement!.getElementsByName('行動順')]).toEqual(['行動順', [order()]]);
    takeOrderItemAway(piece);
    expect([order(), namesAndValues(piece.detailDataElement!)]).toEqual([null, before]);
  });

  it('leaves a piece copied off one the rules made its own item, unless it goes by another name', () => {
    const piece = pieceOf(rulesShelf('5.2.1').monster('skeleton'));
    const before = namesAndValues(piece.detailDataElement!);
    addOrderItem(piece, t);
    expect(namesAndValues(piece.detailDataElement!)).toEqual(before);
    takeOrderItemAway(piece);
    expect(namesAndValues(piece.detailDataElement!)).toEqual(before);

    rulesFieldOf(piece, 'order')!.name = 'Turn order';
    addOrderItem(piece, t);
    expect(rulesFieldOf(piece, 'order')!.name).toBe('行動順');
  });

  it('writes a sheet anew for a higher level, on top of what somebody has changed of it', () => {
    const [from, to] = [1, 5].map((level) => adventurerOf('cleric', level, '5.2.1'));
    const keyAt = (level: number): RulesKey => ({ edition: '5.2.1', role: 'cleric', level });
    const piece = pieceOf(from, keyAt(1));
    const asIfNew = pieceOf(to, keyAt(5));
    const namesOf = (one: GameCharacter) => one.detailDataElement!.children.map((child) => (child as DataElement).name);
    const own = DataElement.create('持ち物', '', {});
    piece.detailDataElement!.appendChild(own);
    const hp = rulesFieldOf(piece, 'hp')!;
    hp.value = from.hp + 3;
    hp.currentValue = 4;
    rulesFieldOf(piece, 'ac')!.value = from.ac + 1;
    rulesFieldOf(piece, 'initiative')!.value = from.initiative + 2;
    const palette = piece.chatPalette!;
    palette.setPalette(`//わたしの行\n${palette.getPalette().join('\n')}\n2d6 わたしの技`);

    const grown = growSheet(piece, from, to, { key: keyAt(5), t, words });

    expect(grown).toEqual({ before: from.hp + 3, after: to.hp + 3 });
    expect([Number(hp.value), Number(hp.currentValue)]).toEqual([to.hp + 3, 4 + to.hp - from.hp]);
    expect(Number(rulesFieldOf(piece, 'ac')!.value)).toBe(to.ac + 1);
    expect(Number(rulesFieldOf(piece, 'initiative')!.value)).toBe(to.initiative + 2);
    expect(piece.rulesKey).toBe('5.2.1/@cleric/5');
    for (const name of ['行動', '技能', '能力値']) expect(valueOf(piece, name)).toEqual(valueOf(asIfNew, name));
    expect(valueOf(piece, '行動')).not.toEqual(valueOf(pieceOf(from, keyAt(1)), '行動'));
    expect([...namesOf(piece)].sort()).toEqual([...namesOf(asIfNew), '持ち物'].sort());
    expect(piece.chatPalette!.getPalette().map(String)).toEqual([
      ...asIfNew.chatPalette!.getPalette().map(String),
      '//わたしの行',
      '2d6 わたしの技',
    ]);
  });

  it('leaves one who is down without hit points as they grow', () => {
    const [from, to] = [1, 2].map((level) => adventurerOf('fighter', level, '5.2.1'));
    const piece = pieceOf(from, { edition: '5.2.1', role: 'fighter', level: 1 });
    rulesFieldOf(piece, 'hp')!.currentValue = 0;
    growSheet(piece, from, to, { key: { edition: '5.2.1', role: 'fighter', level: 2 }, t, words });
    expect(Number(rulesFieldOf(piece, 'hp')!.currentValue)).toBe(0);
  });

  it('says how often something may be done', () => {
    const { monster } = rulesShelf('5.2.1');
    const dragon = pieceOf(monster('young-red-dragon'));
    expect(valueOf(dragon, '行動')).toContain('（1d6で5以上なら戻る）**：30フィートの円錐、難易度17の敏捷力セーヴ');
    const often = (edition: RulesEdition) => valueOf(pieceOf(adventurerOf('fighter', 1, edition)), 'ボーナス行動');
    expect(often('5.2.1')).toContain('息を整える（1日2回・短い休憩で1回戻る）');
    expect(often('5.1')).toContain('息を整える（休憩ごとに1回）');
  });

  it('lists spells by how often they may be cast, with the slots there are, and what is drawn from one store', () => {
    const cleric = pieceOf(adventurerOf('cleric', 2, '5.2.1'));
    expect(valueOf(cleric, '行動')).toContain(
      [
        '**呪文**：難易度13・命中+5',
        'いつでも：聖なる炎、瀕死の手当て、導き、明かり、奇跡のわざ',
        '1日1回：癒やしの言葉',
        '1環（3枠）：癒やしの言葉、祝福、傷の治療、導きの矢、信仰の盾、命令',
        '',
        '**不死者を退ける（神の力を使う、1日2回・短い休憩で1回戻る）**：',
      ].join('\n')
    );
  });

  it('keeps what is told at length in sight on the sheet, each with a gap after the one before', () => {
    const hero = pieceOf(adventurerOf('fighter', 3, '5.2.1'));
    for (const name of ['特徴', '行動', 'ボーナス行動']) {
      expect(DataElement.findElementByReference(hero.rootDataElement!, name)!.isFormatted, name).toBe(true);
    }
    expect(`${valueOf(hero, '特徴')}`.split('\n\n').every((told) => told.startsWith('**'))).toBe(true);
    expect(`${valueOf(hero, '特徴')}`.split('\n\n').length).toBeGreaterThan(2);
  });

  it('tells the kind of creature a monster is first of what else there is to tell, and an adventurer none', () => {
    const ghoul = pieceOf(rulesShelf('5.2.1').monster('ghoul'));
    const more = DataElement.findElementByReference(ghoul.rootDataElement!, 'そのほか')!;
    expect([more.children[0]].map((one) => [(one as DataElement).name, (one as DataElement).value])).toEqual([
      ['種別', 'アンデッド'],
    ]);
    expect(valueOf(pieceOf(rulesShelf('5.1').monster('adult-red-dragon')), '種別')).toBe('竜');
    expect(valueOf(pieceOf(adventurerOf('fighter', 2, '5.2.1')), '種別')).toBeUndefined();
  });

  it('tells where an adventurer comes from and what is ruled by hand, in the words of the screen', () => {
    const hero = pieceOf(adventurerOf('fighter', 2, '5.2.1'));
    expect(valueOf(hero, '生まれと育ち')).toBe('人間・元兵士');
    expect(valueOf(hero, 'レベル')).toBe('2（習熟ボーナス+2）');
    expect(valueOf(pieceOf(adventurerOf('fighter', 5, '5.2.1')), 'レベル')).toBe('5（習熟ボーナス+3）');
    expect(valueOf(pieceOf(adventurerOf('rogue', 5, '5.2.1')), '特徴')).toContain('**急所攻撃**：3d6\nターンに1回');
    expect(valueOf(hero, '特徴')).toMatch(/\*\*戦術の頭\*\*\n能力値判定に失敗したとき、.*手で裁きます。/);
    expect(valueOf(hero, 'ボーナス行動')).toContain('自分のターンに、もう1回行動します。');
    expect(valueOf(pieceOf(rulesShelf('5.2.1').monster('ghoul')), '生まれと育ち')).toBeUndefined();
  });
});

function namesAndValues(element: DataElement): string[] {
  return element.children.flatMap((child) =>
    child instanceof DataElement ? [child.name, `${child.value}`, ...namesAndValues(child)] : []
  );
}
