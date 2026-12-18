import { ObjectStore } from '@axe/core/sync/object-store';
import { xml2element } from '@axe/core/util/xml-util';
import type { OwnArm } from '@axe/domain/adventure/own-arms';
import {
  armsOffered,
  ownCreatureOf,
  type OwnField,
  ownItemsOf,
  pickOwnItem,
  readOwnSheet,
  settleOwnSheet,
  typeOwnNumber,
  writeOwnArms,
} from '@axe/domain/adventure/own-hero';
import { markRulesSection, rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatPalette } from '@axe/domain/chat/chat-palette';
import { DataElement } from '@axe/domain/data/data-element';
import { savedAttributes } from '@axe/testing/saved-attributes';
import { afterEach, describe, expect, it } from 'vitest';

type Row = readonly [name: string, value: string | number, attributes?: Record<string, string>];

describe('a character of somebody’s own', () => {
  const store = ObjectStore.instance;

  afterEach(() => {
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function sheetOf(sections: Record<string, readonly Row[]>, palette = ''): GameCharacter {
    const piece = GameCharacter.create('勇者', 1, '');
    for (const child of [...piece.detailDataElement!.children]) child.destroy();
    for (const [name, rows] of Object.entries(sections)) {
      const section = DataElement.create(name, '', { role: 'section' });
      const group = DataElement.create('基本', '', { role: 'group' });
      for (const [label, value, attributes = {}] of rows) {
        group.appendChild(DataElement.create(label, value, { role: 'field', ...attributes }));
      }
      section.appendChild(group);
      piece.detailDataElement!.appendChild(section);
    }
    const lines = new ChatPalette(`ChatPalette_${piece.identifier}`);
    lines.setPalette(palette);
    lines.initialize();
    for (const old of piece.children.filter((child) => child instanceof ChatPalette)) old.destroy();
    piece.appendChild(lines);
    return piece;
  }

  const HP: Row = ['HP', 24, { type: 'numberResource', currentValue: '20' }];
  const named = (piece: GameCharacter, name: string) => piece.detailDataElement!.getFirstElementByName(name)!;
  const cameFrom = (piece: GameCharacter, guesses = true) =>
    Object.fromEntries(
      [...readOwnSheet(piece, guesses).picks].map(([field, pick]) => [
        field,
        'item' in pick ? pick.item.name : pick.typed,
      ])
    );

  it('is read off the items that go by the names such numbers have', () => {
    const piece = sheetOf({
      リソース: [['HPの最大値', 99], HP],
      パラメータ: [
        ['レベル', 4],
        ['アーマークラス', '17（盾こみ）'],
        ['イニシアチブ', '+2'],
        ['移動速度', '30フィート'],
        ['〈隠密〉', 6],
      ],
      能力値: [
        ['筋力(筋)', 16],
        ['敏捷力', 14],
        ['【耐久力】', 15],
        ['知力', 8],
        ['判断力', 12],
        ['魅力', 10],
      ],
      セーヴィングスロー: [
        ['筋力', '+5'],
        ['耐久力', '+4'],
      ],
    });
    const { numbers } = readOwnSheet(piece, true);
    expect(numbers).toEqual({
      hp: 24,
      level: 4,
      ac: 17,
      initiative: 2,
      speed: 6,
      stealth: 6,
      scores: [16, 14, 15, 8, 12, 10],
      saves: [5, 2, 4, -1, 1, 0],
    });
  });

  it('knows the names in English, and a save named along with its ability', () => {
    const piece = sheetOf({
      Stats: [
        ['Hit Points', 30, { type: 'numberResource', currentValue: '30' }],
        ['Armor Class', 15],
        ['Speed', 35],
        ['DEX', 18],
        ['Dexterity Saving Throw', '+7'],
        ['WIS save', '+1'],
      ],
    });
    const { numbers } = readOwnSheet(piece, true);
    expect(numbers).toMatchObject({ hp: 30, ac: 15, speed: 7, initiative: 4, stealth: 4 });
    expect(numbers.scores[1]).toBe(18);
    expect([numbers.saves[1], numbers.saves[4]]).toEqual([7, 1]);
  });

  it('tells a score from a save of the same name by what it lies in', () => {
    const piece = sheetOf({ セーヴ: [['筋力', 5]], 能力値: [['筋力', 16]] });
    const { scores, saves } = readOwnSheet(piece, true).numbers;
    expect([scores[0], saves[0]]).toEqual([16, 5]);
  });

  it('works out what the sheet says nothing of as the rules do, and does without hit points alone', () => {
    const piece = sheetOf({ 能力: [['敏捷', 16]] });
    expect(readOwnSheet(piece, true).numbers).toMatchObject({
      hp: 0,
      level: 1,
      ac: 13,
      initiative: 3,
      speed: 6,
      stealth: 3,
    });
    expect(readOwnSheet(piece).numbers).toMatchObject({ ac: 10, initiative: 0 });
  });

  it('takes a speed for cells, for feet or for metres by how it is written', () => {
    const cells = (value: string | number, attributes?: Record<string, string>) =>
      readOwnSheet(sheetOf({ 基本: [['移動力', value, attributes]] }), true).numbers.speed;
    expect([cells(6), cells('6マス'), cells(30), cells('30ft'), cells('9m'), cells('10 フィート')]).toEqual([
      6, 6, 6, 6, 6, 2,
    ]);
    expect([cells(9, { unit: 'm' }), cells(25, { unit: 'ft' }), cells('ゆっくり')]).toEqual([6, 5, 6]);
  });

  it('passes over an item with no number in it, and one an adventure lent it', () => {
    const piece = sheetOf({ 一: [['AC', '']], 二: [['AC', 12]], 三: [['イニシアチブ', 9]] });
    markRulesSection(named(piece, '三'), 'lent');
    expect(readOwnSheet(piece, true).numbers).toMatchObject({ ac: 12, initiative: 0 });
    expect(ownItemsOf(piece, 'ac').map(({ section, name, text }) => [section, name, text])).toEqual([
      ['二', 'AC', '12'],
    ]);
  });

  it('offers for the hit points only what runs down, with what is left of it', () => {
    const piece = sheetOf({ 基本: [HP, ['AC', 12], ['メモ', '']] });
    const offered = (field: OwnField) => ownItemsOf(piece, field).map(({ name, text }) => `${name} ${text}`);
    expect(offered('hp')).toEqual(['HP 20/24']);
    expect(offered('ac')).toEqual(['HP 20/24', 'AC 12']);
  });

  it('reads an item that is worked out from the others', () => {
    const piece = sheetOf({
      基本: [
        ['敏捷', 14],
        ['AC', '', { fieldType: 'calc', formula: '12+{敏捷}/7' }],
      ],
    });
    expect(readOwnSheet(piece, true).numbers.ac).toBe(14);
    expect(ownItemsOf(piece, 'ac').map(({ text }) => text)).toContain('14');
  });

  it('goes by the item chosen, one item for several numbers where that is how it is chosen', () => {
    const piece = sheetOf({
      基本: [
        ['AC', 12],
        ['受け流し', 18],
        ['敏捷修正', 3],
      ],
    });
    pickOwnItem(piece, 'ac', named(piece, '受け流し'));
    pickOwnItem(piece, 'initiative', named(piece, '敏捷修正'));
    pickOwnItem(piece, 'save:dex', named(piece, '敏捷修正'));
    expect(cameFrom(piece, false)).toEqual({ ac: '受け流し', initiative: '敏捷修正', 'save:dex': '敏捷修正' });

    pickOwnItem(piece, 'initiative', named(piece, 'AC'));
    expect(cameFrom(piece, false)).toEqual({ ac: '受け流し', initiative: 'AC', 'save:dex': '敏捷修正' });
    pickOwnItem(piece, 'initiative', named(piece, '敏捷修正'));
    expect(cameFrom(piece, false)).toEqual({ ac: '受け流し', initiative: '敏捷修正', 'save:dex': '敏捷修正' });
  });

  it('goes by a number somebody writes in the stead of an item, until one is chosen again', () => {
    const piece = sheetOf({ 基本: [['AC', 12]] });
    typeOwnNumber(piece, 'ac', 19);
    expect([cameFrom(piece), readOwnSheet(piece).numbers.ac]).toEqual([{ ac: 19 }, 19]);
    pickOwnItem(piece, 'ac', named(piece, 'AC'));
    expect([cameFrom(piece), readOwnSheet(piece).numbers.ac]).toEqual([{ ac: 'AC' }, 12]);
  });

  const SWORD: OwnArm = { name: '長剣', bonus: 5, damage: '1d8+3', kind: 'slashing', cells: 1 };

  it('has the attacks of its palette filled in with its sheet, three at the most, until others are written', () => {
    const line = (name: string) => `1d20+{命中} ${name}\n1d8+{筋力修正} ${name}`;
    const piece = sheetOf(
      {
        基本: [
          ['命中', 5],
          ['筋力修正', 3],
        ],
      },
      ['長剣', '槍', '長剣', '斧', '槌'].map(line).join('\n')
    );
    expect(armsOffered(piece).map(({ name }) => name)).toEqual(['長剣', '槍', '斧', '槌']);
    expect(armsOffered(piece)[0]).toEqual(SWORD);
    expect(readOwnSheet(piece, true).arms.map(({ name }) => name)).toEqual(['長剣', '槍', '斧']);
    expect(readOwnSheet(piece).arms).toEqual([]);

    writeOwnArms(piece, { arms: [] });
    expect(readOwnSheet(piece, true).arms).toEqual([]);
  });

  it('goes on being read as it was settled, however its items are renamed', () => {
    const piece = sheetOf({ 基本: [HP, ['AC', 15]] }, '1d20+5 長剣\n1d8+3 長剣');
    typeOwnNumber(piece, 'level', 3);
    settleOwnSheet(piece);
    named(piece, 'AC').name = '守り';
    named(piece, 'HP').name = '命';
    piece.chatPalette!.setPalette('');
    expect(readOwnSheet(piece)).toMatchObject({ numbers: { hp: 24, ac: 15, level: 3 }, arms: [SWORD] });
    expect(rulesFieldOf(piece, 'hp')!.name).toBe('命');
  });

  it('is played by the rules as a creature of that size, with its attacks by hand and from afar', () => {
    const piece = sheetOf({ 基本: [HP, ['AC', 15], ['筋力', 16], ['判断力', 14], ['レベル', 5]] });
    piece.size = 2;
    const bow: OwnArm = { name: '長弓', bonus: 6, damage: '1d8+1d6+2', kind: 'piercing', cells: 30 };
    writeOwnArms(piece, { arms: [SWORD, bow], blows: 2 });
    settleOwnSheet(piece);

    const creature = ownCreatureOf(piece);
    expect(creature).toMatchObject({
      id: 'own',
      name: '勇者',
      size: 'large',
      type: 'humanoid',
      ac: 15,
      hp: 24,
      cr: 5,
      hitDice: '5d8',
      speed: { walk: 30 },
      passivePerception: 12,
      skills: { stealth: 0 },
    });
    const [several, sword, shot] = creature.actions!;
    expect(several).toMatchObject({ kind: 'multi', steps: [{ times: 2, of: ['長剣', '長弓'] }] });
    expect(sword).toEqual({
      kind: 'attack',
      name: '長剣',
      text: '',
      to: 'melee',
      bonus: 5,
      reach: 5,
      hit: { damage: [{ dice: '1d8+3', type: 'slashing' }] },
    });
    expect(shot).toMatchObject({
      to: 'ranged',
      range: [150, 150],
      hit: {
        damage: [
          { dice: '1d8+2', type: 'piercing' },
          { dice: '1d6', type: 'piercing' },
        ],
      },
    });
  });

  it('fights with bare hands where it has no attack, and tells two of one name apart', () => {
    const piece = sheetOf({ 基本: [HP, ['筋力', 16], ['レベル', 5]] });
    settleOwnSheet(piece);
    expect(ownCreatureOf(piece).actions).toEqual([
      expect.objectContaining({
        name: 'Unarmed Strike',
        bonus: 6,
        reach: 5,
        hit: { damage: [{ dice: '4', type: 'bludgeoning' }] },
      }),
    ]);
    writeOwnArms(piece, { arms: [SWORD, SWORD, { ...SWORD, name: 'Multiattack' }], blows: 9 });
    const [several, ...arms] = ownCreatureOf(piece).actions!;
    expect(arms.map(({ name }) => name)).toEqual(['長剣', '長剣 2', 'Multiattack 2']);
    expect(several).toMatchObject({ steps: [{ times: 4, of: ['長剣', '長剣 2', 'Multiattack 2'] }] });
  });

  it('comes back with a save as it was written, and out of an older one as nobody has written it', () => {
    const piece = sheetOf({ 基本: [HP, ['回避', 12]] });
    pickOwnItem(piece, 'ac', named(piece, '回避'));
    typeOwnNumber(piece, 'level', 5);
    writeOwnArms(piece, {
      arms: [{ name: '"剣"<弓>', bonus: 4, damage: '1d8+2', kind: 'slashing', cells: 1 }],
      blows: 2,
    });
    const { numbers, arms, blows } = readOwnSheet(piece);

    const saved = / rulesOwn="[^"]*"/.exec(piece.toXml())![0];
    const written = xml2element(`<character${saved}></character>`)!.getAttribute('rulesOwn')!;
    piece.parseAttributes(savedAttributes({ rulesOwn: written }));
    expect(readOwnSheet(piece)).toMatchObject({ numbers, arms, blows });

    piece.parseAttributes(savedAttributes({ rulesOwn: '' }));
    const unsaid = { numbers: { ...numbers, level: 1 }, arms: [], blows: 1 };
    expect(readOwnSheet(piece)).toMatchObject(unsaid);
    expect(GameCharacter.create('旅人', 1, '').rulesOwn).toBe('');
  });

  it('reads nothing at all out of what cannot be read', () => {
    const piece = sheetOf({ 基本: [['AC', 12]] }, '1d20+5 長剣\n1d8+3 長剣');
    for (const raw of [
      '',
      '{',
      '3',
      '[]',
      '{"typed":3,"arms":"x","blows":"many"}',
      '{"typed":{"ac":"19"},"blows":0}',
    ]) {
      piece.rulesOwn = raw;
      const read = readOwnSheet(piece, true);
      expect([raw, read.numbers.ac, read.arms.length, read.blows]).toEqual([raw, 12, 1, 1]);
    }
  });
});
