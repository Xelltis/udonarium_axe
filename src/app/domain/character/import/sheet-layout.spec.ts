import { ImportedSection } from '@axe/domain/character/import/imported-character';
import { addSections, SheetLayout, SheetReading, SheetReads } from '@axe/domain/character/import/sheet-layout';

const groupsOf = (sections: ImportedSection[], label: string): Record<string, Record<string, string | number>> =>
  Object.fromEntries(
    (sections.find((section) => section.label === label)?.groups ?? []).map((group) => [
      group.label,
      Object.fromEntries(group.fields.map((field) => [field.label, field.value])),
    ])
  );

describe('SheetReading', () => {
  it('lists the things of parallel arrays, of an array of objects and of numbered keys alike', () => {
    const layout: SheetLayout = [
      { title: '武器', list: { 'arms_name[]': '名称', 'arms_hit[]': '命中' } },
      { title: 'ギフト', list: { 'gifts[].name': 'ギフト名', 'gifts[].cost': '条件' } },
      { title: '防具', list: { 'armor#Name': '名称', 'armor#Def': '装甲' } },
    ];
    const sections = new SheetReading(
      {
        arms_name: ['剣', '', '槍'],
        arms_hit: ['5', '', '3'],
        gifts: [{ name: '祝福', cost: 'なし' }, { name: null }],
        armor2Name: '鎧',
        armor2Def: '4',
      },
      layout
    ).sections();

    expect(groupsOf(sections, '武器')).toEqual({ 剣: { 命中: 5 }, 槍: { 命中: 3 } });
    expect(groupsOf(sections, 'ギフト')).toEqual({ 祝福: { 条件: 'なし' } });
    expect(groupsOf(sections, '防具')).toEqual({ 鎧: { 装甲: 4 } });
    expect(sections.every((section) => section.table)).toBe(true);
  });

  it('names the rows the page names itself, and leaves out those with nothing in them', () => {
    const layout: SheetLayout = [
      { title: '技能', list: { 'skill_sl[]': 'SL', 'skill_total[]': '判定値' }, rows: ['白兵', '回避', '運転'] },
    ];
    const sections = new SheetReading({ skill_sl: ['1', '', '0'], skill_total: ['3r+1', '', '0'] }, layout).sections();

    expect(groupsOf(sections, '技能')).toEqual({ 白兵: { SL: 1, 判定値: '3r+1' } });
  });

  it('lays a table out by its rows and columns, without the rows nobody filled in', () => {
    const layout: SheetLayout = [
      {
        title: '能力値',
        grid: { S1: ['成長', '体力'], S2: ['成長', '敏捷'], T1: ['その他', '体力'], T2: ['その他', '敏捷'] },
      },
    ];

    expect(groupsOf(new SheetReading({ S1: '2', S2: '0', T1: '0', T2: '' }, layout).sections(), '能力値')).toEqual({
      成長: { 体力: 2, 敏捷: 0 },
    });
  });

  it('says the words of a choice, and nothing for one the page has no words for', () => {
    const layout: SheetLayout = [
      {
        title: '武器',
        list: { 'arms_name[]': '名称', 'arms_cate[]': '種類', 'arms_lv[]': 'レベル' },
        choices: { 'arms_cate[]': { '3': '斧' } },
      },
    ];
    const sections = new SheetReading(
      { arms_name: ['大斧', '棒'], arms_cate: ['3', '99'], arms_lv: ['12', '★'] },
      layout
    ).sections();

    expect(groupsOf(sections, '武器')).toEqual({ 大斧: { 種類: '斧', レベル: 12 }, 棒: { レベル: '★' } });
  });

  it('ticks a field that is ticked, and says nothing of one that is not', () => {
    const layout: SheetLayout = [{ title: '状態', fields: { a: '覚醒', b: '重傷' }, checks: ['a', 'b'] }];

    expect(new SheetReading({ a: 'on', b: '' }, layout).sections()).toEqual([
      { label: '状態', groups: [{ label: '基本', fields: [{ label: '覚醒', value: 1, kind: 'check' }] }] },
    ]);
  });

  it('puts together two fields that go by one heading', () => {
    const layout: SheetLayout = [{ title: '出自', fields: { race: '種族', raceFree: '種族', raceBase: '種族' } }];

    expect(
      groupsOf(new SheetReading({ race: '獣人', raceFree: '猫', raceBase: '獣人' }, layout).sections(), '出自')
    ).toEqual({
      基本: { 種族: '獣人 猫' },
    });
  });

  it('calls the lists under one heading of the page by what their things are', () => {
    const layout: SheetLayout = [
      { title: '武器・防具', list: { 'arms_name[]': '武器', 'arms_hit[]': '命中' } },
      { title: '武器・防具', list: { 'armor_name[]': '防具名', 'armor_def[]': '装甲' } },
    ];
    const sections = new SheetReading({ arms_name: ['剣'], armor_name: ['鎧'] }, layout).sections();

    expect(sections.map((section) => section.label)).toEqual(['武器', '防具']);
  });

  it('leaves out what something else has taken, and calls what is left of a table its workings', () => {
    const layout: SheetLayout = [{ title: '能力値', grid: { S1: ['成長', '体力'], NP1: ['合計', '体力'] } }];

    expect(
      groupsOf(new SheetReading({ S1: '2', NP1: '9' }, layout, (key) => key === 'NP1').sections(), '能力値の内訳')
    ).toEqual({
      成長: { 体力: 2 },
    });
  });
});

describe('the sections a page has under one heading', () => {
  const layout: SheetLayout = [
    { title: '武器', fields: { arms_sum: '合計金額', note: '備考' } },
    { title: '武器', grid: { sum_hit: ['合計', '命中'], sum_dmg: ['合計', '威力'] } },
    { title: '武器', list: { 'arms_name[]': '名称', 'arms_hit[]': '命中' } },
  ];

  it('leaves the heading to the list of things, and names its sums and what is told beside it after it', () => {
    const sections = new SheetReading(
      { arms_sum: '300', sum_hit: '7', arms_name: ['剣'], arms_hit: ['5'] },
      layout
    ).sections();

    expect(sections.map((section) => section.label)).toEqual(['武器の補足', '武器の表', '武器']);
  });

  it('does not tell again what the table under the heading already tells', () => {
    const page: SheetLayout = [
      {
        title: 'ライフパス',
        grid: { birth_name: ['覚醒', '名称'], birth_memo: ['覚醒', '効果'], think_name: ['衝動', '名称'] },
      },
      { title: 'ライフパス', fields: { birth: '覚醒', luck: '幸運' } },
    ];
    const sections = new SheetReading({ birth_name: '素体', birth: '素体', luck: '3' }, page).sections();

    expect(groupsOf(sections, 'ライフパスの補足')).toEqual({ 基本: { 幸運: 3 } });
  });

  it('puts what went into the sums of the piece after everything else', () => {
    const page: SheetLayout = [
      { title: '能力値', grid: { S1: ['成長', '体力'], NP1: ['合計', '体力'] } },
      { title: '所持品', fields: { money: '所持金' } },
    ];

    expect(
      new SheetReading({ S1: '2', NP1: '9', money: '10' }, page, (key) => key === 'NP1')
        .sections()
        .map(({ label }) => label)
    ).toEqual(['所持品', '能力値の内訳']);
  });

  it('takes a count or a price with no name for an empty row, and words with no name for a thing', () => {
    const page: SheetLayout = [
      { title: '所持品', list: { 'item_name[]': '名称', 'item_num[]': '個数', 'item_memo[]': '備考' } },
    ];
    const sections = new SheetReading(
      { item_name: ['卵', '', ''], item_num: ['1', '1', '1'], item_memo: ['', '', '預かり物'] },
      page
    ).sections();

    expect(groupsOf(sections, '所持品')).toEqual({ 卵: { 個数: 1 }, '2': { 個数: 1, 備考: '預かり物' } });
  });
});

describe('SheetReads', () => {
  it('knows the values something looked at by the keys a layout calls them by', () => {
    const reads = new SheetReads({
      NP1: '3',
      NP2: '4',
      arms_name: ['剣'],
      weapon1Name: '槍',
      base: { hp: { max: 3 } },
    });
    const sheet = reads.record as Record<string, unknown>;
    void sheet['NP1'];
    void (sheet['arms_name'] as string[]).map((name) => name);
    void sheet['weapon1Name'];
    void (sheet['base'] as { hp: { max: number } }).hp.max;

    expect(['NP1', 'arms_name[]', 'weapon1Name', 'weapon#Name', 'base.hp.max'].every((key) => reads.has(key))).toBe(
      true
    );
    expect(reads.has('NP2')).toBe(false);
  });

  it('counts nothing as read for its key having been seen', () => {
    const reads = new SheetReads({ NP1: '3', arms_name: ['剣'] });
    void Object.keys(reads.record as object);
    void Array.isArray((reads.record as Record<string, unknown>)['arms_name']);

    expect(reads.has('NP1')).toBe(false);
    expect(reads.has('arms_name[]')).toBe(false);
  });
});

describe('addSections', () => {
  const own: ImportedSection[] = [
    {
      label: '武器',
      groups: [
        { label: '剣', fields: [{ label: '命中', value: 5, kind: 'number' }] },
        { label: '剣', fields: [{ label: '命中', value: 6, kind: 'number' }] },
      ],
    },
  ];

  it('gives the rows a character already lists the columns it did not have, in turn where two share a name', () => {
    const page: ImportedSection[] = [
      {
        label: '戦闘・武器・防具',
        table: true,
        groups: [
          { label: '剣', fields: [{ label: '重量', value: 1, kind: 'number' }] },
          { label: '剣', fields: [{ label: '重量', value: 2, kind: 'number' }] },
        ],
      },
    ];

    expect(addSections(own, page)).toEqual([
      {
        label: '武器',
        groups: [
          {
            label: '剣',
            fields: [
              { label: '命中', value: 5, kind: 'number' },
              { label: '重量', value: 1, kind: 'number' },
            ],
          },
          {
            label: '剣',
            fields: [
              { label: '命中', value: 6, kind: 'number' },
              { label: '重量', value: 2, kind: 'number' },
            ],
          },
        ],
      },
    ]);
  });

  it('keeps every other section after them, under a heading of its own', () => {
    const page: ImportedSection[] = [
      { label: '武器', table: true, groups: [{ label: '弓', fields: [{ label: '射程', value: 20, kind: 'number' }] }] },
      { label: '所持品', groups: [{ label: '基本', fields: [{ label: '所持金', value: 10, kind: 'number' }] }] },
    ];

    expect(addSections(own, page).map((section) => section.label)).toEqual(['武器', '武器の詳細', '所持品']);
  });
});
