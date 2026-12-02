import {
  buildCharacterRoster,
  isOnRoster,
  ROSTER_GAUGE_LIMIT,
  type RosterCard,
  rosterGaugesOf,
  type RosterStanding,
  sameRosterCard,
} from '@axe/domain/character/character-roster';
import {
  HIDDEN_GAUGE_COLOR,
  HIDDEN_GAUGE_NUMBERS,
  NO_PIECE_GAUGE_NAMES,
  readPieceGaugeNames,
} from '@axe/domain/character/piece-gauge';
import { DataElement, DataElementAttribute, DataElementType } from '@axe/domain/data/data-element';

const STANDING: RosterStanding = { onTable: true, nameable: true, hiddenFromInventory: false, side: null };

function standing(overrides: Partial<RosterStanding> = {}): RosterStanding {
  return { ...STANDING, ...overrides };
}

function card(name: string, overrides: Partial<RosterStanding> = {}): RosterCard<string> {
  return { piece: name, standing: standing(overrides), name, initial: name[0], image: '', gauges: [] };
}

describe('isOnRoster', () => {
  const master = { seesHidden: true };
  const player = { seesHidden: false };

  it('lists a piece out on the table and offered by name, to every reader', () => {
    expect([isOnRoster(standing(), master), isOnRoster(standing(), player)]).toEqual([true, true]);
  });

  it('lists no piece off the table, put out of sight, in the graveyard or an inventory, to any reader', () => {
    expect([
      isOnRoster(standing({ onTable: false }), master),
      isOnRoster(standing({ onTable: false }), player),
    ]).toEqual([false, false]);
  });

  it('lists no piece the reader may not be offered by name, one unseen or one whose name is kept from them', () => {
    expect([
      isOnRoster(standing({ nameable: false }), master),
      isOnRoster(standing({ nameable: false }), player),
    ]).toEqual([false, false]);
  });

  it('lists a piece hidden from the inventory only to a reader shown what is hidden', () => {
    const hidden = standing({ hiddenFromInventory: true });

    expect([isOnRoster(hidden, master), isOnRoster(hidden, player)]).toEqual([true, false]);
  });
});

describe('buildCharacterRoster', () => {
  it('gathers the pieces it lists by side, left, right and then neither, each in the order given', () => {
    const cards = [
      card('ゴブリン', { side: 'right' }),
      card('村人'),
      card('勇者', { side: 'left' }),
      card('オーク', { side: 'right' }),
      card('伏兵', { side: 'right', nameable: false }),
    ];

    const sections = buildCharacterRoster(cards, { seesHidden: false });

    expect(sections.map((section) => [section.side, section.items.map((item) => item.name)])).toEqual([
      ['left', ['勇者']],
      ['right', ['ゴブリン', 'オーク']],
      ['none', ['村人']],
    ]);
  });

  it('holds nothing where nothing is listed', () => {
    expect(buildCharacterRoster([card('墓', { onTable: false })], { seesHidden: true })).toEqual([]);
  });
});

describe('rosterGaugesOf', () => {
  const created: DataElement[] = [];

  afterEach(() => {
    for (const element of created.splice(0)) element.destroy();
  });

  function sheet(...resources: [name: string, current: number, max: number, onPiece?: boolean][]): DataElement {
    const root = DataElement.create('detail', '', {});
    created.push(root);
    for (const [name, current, max, onPiece] of resources) {
      const element = DataElement.create(name, max, { type: DataElementType.NUMBER_RESOURCE, currentValue: current });
      if (onPiece !== undefined) element.setAttribute(DataElementAttribute.PIECE_GAUGE, `${onPiece}`);
      created.push(element);
      root.appendChild(element);
    }
    return root;
  }

  it('shows the bars the piece shows over its head, from the top, no more than three', () => {
    const detail = sheet(['HP', 12, 20, true], ['MP', 3, 10, true], ['SAN', 50, 99, true], ['弾', 6, 6, true]);

    const gauges = rosterGaugesOf(detail, NO_PIECE_GAUGE_NAMES, true);

    expect(gauges).toHaveLength(ROSTER_GAUGE_LIMIT);
    expect(gauges.map((row) => [row.gauge.name, row.numbers, row.kept])).toEqual([
      ['HP', '12/20', false],
      ['MP', '3/10', false],
      ['SAN', '50/99', false],
    ]);
  });

  it('shows the bars the room names where the sheet says nothing, and none the sheet takes off', () => {
    const detail = sheet(['HP', 12, 20, false], ['MP', 3, 10], ['所持金', 100, 999]);

    const gauges = rosterGaugesOf(detail, readPieceGaugeNames('HP,MP'), true);

    expect(gauges.map((row) => row.gauge.name)).toEqual(['MP']);
  });

  it('shows the bars of a piece whose sheet the reader may not read full, grey and without their numbers', () => {
    const [row] = rosterGaugesOf(sheet(['HP', 5, 20, true]), NO_PIECE_GAUGE_NAMES, false);

    expect([row.kept, row.numbers, row.gauge.ratio, row.gauge.color]).toEqual([
      true,
      HIDDEN_GAUGE_NUMBERS,
      1,
      HIDDEN_GAUGE_COLOR,
    ]);
  });

  it('shows no bar for a piece without a sheet', () => {
    expect(rosterGaugesOf(null, NO_PIECE_GAUGE_NAMES, true)).toEqual([]);
  });
});

describe('sameRosterCard', () => {
  it('takes two readings that draw alike as the same, as a piece moved reads again', () => {
    expect(sameRosterCard(card('勇者', { side: 'left' }), card('勇者', { side: 'left' }))).toBe(true);
  });

  it('tells apart two readings that differ in anything drawn or in how the piece stands', () => {
    const base = card('勇者');
    const gauge = {
      gauge: {
        identifier: 'hp',
        name: 'HP',
        initial: 'H',
        current: 1,
        max: 2,
        ratio: 0.5,
        inverted: false,
        color: '#4caf50',
      },
      numbers: '1/2',
      kept: false,
    };

    expect([
      sameRosterCard(base, { ...base, name: '魔王' }),
      sameRosterCard(base, { ...base, image: 'blob:x' }),
      sameRosterCard(base, card('勇者', { onTable: false })),
      sameRosterCard(base, card('勇者', { nameable: false })),
      sameRosterCard(base, card('勇者', { hiddenFromInventory: true })),
      sameRosterCard(base, card('勇者', { side: 'right' })),
      sameRosterCard(base, { ...base, gauges: [gauge] }),
      sameRosterCard({ ...base, gauges: [gauge] }, { ...base, gauges: [{ ...gauge, numbers: '2/2' }] }),
    ]).toEqual([false, false, false, false, false, false, false, false]);
  });
});
