import { growthBetween, sheetOf } from '@axe/domain/campaign/sheet-growth';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';

describe('sheetOf', () => {
  it('reads the numbers of a sheet by where they stand, a resource by the most it holds', () => {
    const piece = GameCharacter.create('アキラ', 1, '');
    const detail = piece.detailDataElement!;
    for (const child of [...detail.children]) child.destroy();
    const section = DataElement.create('能力', '', {}, 'grown-ability');
    detail.appendChild(section);
    section.appendChild(DataElement.create('STR', 12, {}, 'grown-str'));
    section.appendChild(DataElement.create('DEX', ' 9 ', {}, 'grown-dex'));
    section.appendChild(DataElement.create('職業', '探偵', {}, 'grown-job'));
    section.appendChild(DataElement.create('HP', 14, { type: 'numberResource', currentValue: 3 }, 'grown-hp'));

    expect(sheetOf(piece)).toEqual({
      name: 'アキラ',
      numbers: { '能力\u001fSTR': 12, '能力\u001fDEX': 9, '能力\u001fHP': 14 },
    });
    piece.destroy();
  });
});

describe('growthBetween', () => {
  it('tells what changed on each sheet, and what it stands under where its name is not its own', () => {
    const before = [
      { name: 'アキラ', numbers: { '能力\u001fSTR': 12, '剣\u001f熟練': 1, '弓\u001f熟練': 1, '能力\u001fDEX': 9 } },
    ];
    const after = [
      {
        name: 'アキラ',
        numbers: {
          '能力\u001fSTR': 14,
          '剣\u001f熟練': 1,
          '弓\u001f熟練': 2,
          '能力\u001fDEX': 9,
          '能力\u001f運': 3,
          '能力\u001f恩': 0,
        },
      },
    ];

    expect(growthBetween(before, after)).toEqual([
      {
        name: 'アキラ',
        changes: [
          { label: 'STR', from: 12, to: 14 },
          { label: '弓 / 熟練', from: 1, to: 2 },
          { label: '運', from: null, to: 3 },
        ],
      },
    ]);
  });

  it('passes over one met for the first time and one nothing changed on', () => {
    const sheet = { name: 'ミナ', numbers: { STR: 8 } };

    expect(growthBetween([sheet], [sheet, { name: 'ノア', numbers: { STR: 10 } }])).toEqual([]);
  });
});
