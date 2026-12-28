import {
  isPaletteTabLine,
  paletteCommandGroups,
  paletteHeadingLabel,
  paletteRowsOf,
  paletteTabsOf,
  withTabRow,
} from '@axe/domain/chat/palette-rows';

describe('reading a palette line for what it is', () => {
  it('tells a heading from what follows it', () => {
    const rows = paletteRowsOf(['//----戦闘----', '◆移動', '2d6+3 攻撃']);

    expect(rows.map((row) => row.kind)).toEqual(['heading', 'heading', 'command']);
    expect(rows[0].headingName).toBe('戦闘');
    expect(rows[1].headingName).toBe('移動');
  });

  it('tells a variable from a line to say', () => {
    const rows = paletteRowsOf(['//威力=7', '//全角＝も', '2d6+{威力}']);

    expect(rows.map((row) => row.kind)).toEqual(['variable', 'variable', 'command']);
  });

  it('calls a line with nothing on it empty', () => {
    expect(paletteRowsOf(['', '   ']).map((row) => row.kind)).toEqual(['empty', 'empty']);
  });

  it('keeps the place of each line', () => {
    expect(paletteRowsOf(['a', 'b', 'c']).map((row) => row.lineIndex)).toEqual([0, 1, 2]);
  });

  it('gathers only what is worth sending, under the heading it sits below', () => {
    const lines = ['//----戦闘----', '  2d6+3 攻撃  ', '//威力=7', '', '◆回復', ':HP+5'];

    expect(paletteCommandGroups(lines)).toEqual([
      { tab: '', heading: '戦闘', lines: ['2d6+3 攻撃'] },
      { tab: '', heading: '回復', lines: [':HP+5'] },
    ]);
  });

  it('keeps the lines written before any heading together', () => {
    expect(paletteCommandGroups(['1d100', '◆戦闘', '2d6'])).toEqual([
      { tab: '', heading: '', lines: ['1d100'] },
      { tab: '', heading: '戦闘', lines: ['2d6'] },
    ]);
  });

  it('drops a heading with nothing to send under it', () => {
    expect(paletteCommandGroups(['◆空', '', '//威力=7'])).toEqual([]);
  });

  it('drops a heading with nothing to send under it', () => {
    expect(paletteCommandGroups(['◆空', '', '//威力=7'])).toEqual([]);
  });
});

describe('parting a palette into tabs', () => {
  const lines = ['//威力=7', '1d100 目星', '◆◆戦闘', '◆攻撃', '2d6+{威力}', '◆◆◆飾り', '◆◆ 探索 ', 'CC<=50'];

  it('reads two diamonds as a tab, and one or three or more as a heading as before', () => {
    const rows = paletteRowsOf(lines);

    expect(rows.map((row) => row.kind)).toEqual([
      'variable',
      'command',
      'tab',
      'heading',
      'command',
      'heading',
      'tab',
      'command',
    ]);
    expect(rows[2].tabName).toBe('戦闘');
    expect(rows[6].tabName).toBe('探索');
    expect(isPaletteTabLine('◆◆戦闘')).toBe(true);
    expect(isPaletteTabLine('◆◆◆戦闘')).toBe(false);
  });

  it('puts the lines before the first tab in a tab of their own, and the rest under the tab they follow', () => {
    const tabs = paletteTabsOf(paletteRowsOf(lines));

    expect(tabs.map((tab) => [tab.name, tab.rows.map((row) => row.text)])).toEqual([
      ['', ['//威力=7', '1d100 目星']],
      ['戦闘', ['◆攻撃', '2d6+{威力}', '◆◆◆飾り']],
      ['探索', ['CC<=50']],
    ]);
  });

  it('keeps a tab with nothing in it yet, the first of them too', () => {
    expect(paletteTabsOf(paletteRowsOf(['◆◆戦闘', '◆◆探索', 'CC<=50'])).map((tab) => tab.name)).toEqual([
      '戦闘',
      '探索',
    ]);
  });

  it('makes no tab of nothing written before the first, nor any tab at all of a palette with none', () => {
    expect(paletteTabsOf(paletteRowsOf(['', '◆◆戦闘', '2d6'])).map((tab) => tab.name)).toEqual(['戦闘']);
    expect(paletteTabsOf(paletteRowsOf(['◆攻撃', '2d6']))).toEqual([]);
  });

  describe('standing in rows', () => {
    const tabsOf = (written: string[]) => paletteTabsOf(paletteRowsOf(written));
    const rowsOf = (written: string[]) =>
      tabsOf(written).reduce<string[][]>((rows, tab) => {
        if (tab.startsRow || rows.length === 0) rows.push([]);
        rows.at(-1)!.push(tab.name);
        return rows;
      }, []);

    it('has the tabs after a line of two diamonds and an arrow stand in a new row, whatever is noted on it', () => {
      const written = ['1d100', '◆◆戦闘', '2d6', '◆◆↓　ここから2段目', '', '◆◆回復', '◆◆↓', '◆◆↓', '◆◆探索', '◆◆知識'];

      expect(rowsOf(written)).toEqual([['', '戦闘'], ['回復'], ['探索', '知識']]);
      expect(tabsOf(written).flatMap((tab) => tab.rows.map((row) => row.text))).toEqual(['1d100', '2d6', '']);
      expect(paletteCommandGroups(written).flatMap((group) => group.lines)).toEqual(['1d100', '2d6']);
    });

    it('makes no row of nothing: before the first tab, after the last, nor in a palette with no tabs', () => {
      expect(rowsOf(['◆◆↓', '◆◆戦闘', '◆◆回復', '◆◆↓'])).toEqual([['戦闘', '回復']]);
      expect(tabsOf(['2d6', '◆◆↓', '1d100'])).toEqual([]);
    });

    it('still names a tab by an arrow run on into words, and reads three diamonds as a heading', () => {
      expect(rowsOf(['◆◆戦闘', '◆◆↓下段', '◆◆ ↓'])).toEqual([['戦闘', '↓下段', '↓']]);
      expect(paletteRowsOf(['◆◆◆↓'])[0].kind).toBe('heading');
    });

    it('is written before a tab for a row to start from it, and taken out again, leaving the rest as written', () => {
      const written = ['1d100', '', '◆◆戦闘', '2d6', '◆◆回復', ':HP+5', ''];
      const tab = (lines: string[], name: string) => tabsOf(lines).find((one) => one.name === name)!;

      const parted = withTabRow(written, tab(written, '回復'), true);
      expect(parted).toEqual(['1d100', '', '◆◆戦闘', '2d6', '◆◆↓', '◆◆回復', ':HP+5', '']);
      expect(withTabRow(parted, tab(parted, '回復'), true)).toEqual(parted);
      expect(withTabRow(parted, tab(parted, '回復'), false)).toEqual(written);

      const first = withTabRow(parted, tab(parted, '戦闘'), true);
      expect(rowsOf(first)).toEqual([[''], ['戦闘'], ['回復']]);
      expect(rowsOf(withTabRow(first, tab(first, '回復'), false))).toEqual([[''], ['戦闘', '回復']]);
      expect(withTabRow(written, tab(written, ''), true)).toEqual(written);
    });
  });

  it('gathers what is worth sending under its tab as well as its heading', () => {
    expect(paletteCommandGroups(lines)).toEqual([
      { tab: '', heading: '', lines: ['1d100 目星'] },
      { tab: '戦闘', heading: '攻撃', lines: ['2d6+{威力}'] },
      { tab: '探索', heading: '', lines: ['CC<=50'] },
    ]);
  });
});

describe('reading a square line as a sub-heading', () => {
  const kinds = (lines: string[]) => paletteRowsOf(lines).map((row) => row.kind);
  const parentOf = (lines: string[], index: number) => paletteRowsOf(lines)[index].parent?.lineIndex;

  it('reads a square line under a diamond heading as a sub-heading, with nothing else written to ask for it', () => {
    const lines = ['◆戦闘', '■攻撃', '2d6+3', '■HP{HP}/{HP^}'];

    expect(kinds(lines)).toEqual(['heading', 'heading', 'command', 'heading']);
    expect(paletteCommandGroups(lines)).toEqual([{ tab: '', heading: '戦闘 / 攻撃', lines: ['2d6+3'] }]);
  });

  it('says every square line of a palette parted by squares alone, with no diamond or dashed heading', () => {
    const lines = ['■攻撃', '2d6+3', '■防御', '2d6 回避', '◆◆探索', '■目星', 'CC<=50'];

    expect(kinds(lines)).toEqual(['command', 'command', 'command', 'command', 'tab', 'command', 'command']);
    expect(paletteCommandGroups(lines)).toEqual([
      { tab: '', heading: '', lines: ['■攻撃', '2d6+3', '■防御', '2d6 回避'] },
      { tab: '探索', heading: '', lines: ['■目星', 'CC<=50'] },
    ]);
  });

  it('reads a line setting a variable named for sub-headings as a variable, the squares read the same with it or not', () => {
    const lines = ['◆戦闘', '■攻撃', '2d6'];

    expect(kinds(['//小見出し=■', ...lines])).toEqual(['variable', ...kinds(lines)]);
    expect(kinds(['//小見出し=■', '■攻撃'])).toEqual(['variable', 'command']);
    expect(paletteCommandGroups(['//小見出し=■', ...lines])).toEqual(paletteCommandGroups(lines));
  });

  it('sets a square line under the heading above it, written with a diamond, dashes or three diamonds', () => {
    const lines = ['◆戦闘', '■攻撃', '2d6', '■防御', '//---技能---', '■探索', '◆◆◆飾り', '■小'];
    const rows = paletteRowsOf(lines);

    expect(rows.map((row) => row.kind)).toEqual([
      'heading',
      'heading',
      'command',
      'heading',
      'heading',
      'heading',
      'heading',
      'heading',
    ]);
    expect([1, 3, 5, 7].map((index) => rows[index].parent?.lineIndex)).toEqual([0, 0, 4, 6]);
    expect(rows[0].parent).toBeUndefined();
  });

  it('keeps the space after the square, half or full width, out of the name', () => {
    const rows = paletteRowsOf(['◆戦闘', '■ 攻撃', '■　防御 ', '■■重ね']);

    expect(rows.slice(1).map((row) => row.headingName)).toEqual(['攻撃', '防御', '■重ね']);
  });

  it('says a square line with no heading above it in its tab, as before the first heading or after a tab', () => {
    const lines = ['■前', '◆戦闘', '■攻撃', '◆◆探索', '■タブの頭', '◆調べる', '■目星'];

    expect(kinds(lines)).toEqual(['command', 'heading', 'heading', 'tab', 'command', 'heading', 'heading']);
    expect(parentOf(lines, 6)).toBe(5);
  });

  it('says a line of nothing but squares and spaces, and a square set in from the start of the line', () => {
    expect(kinds(['◆戦闘', '■', '■■■■', '■　 ', ' ■攻撃', '　■攻撃'])).toEqual([
      'heading',
      'command',
      'command',
      'command',
      'command',
      'command',
    ]);
  });

  it('sets a square line after another under the same heading, not under the square line', () => {
    const lines = ['◆戦闘', '■攻撃', '■防御'];

    expect(parentOf(lines, 2)).toBe(0);
  });

  it('names a sub-heading away from the palette after the heading it stands under', () => {
    const rows = paletteRowsOf(['◆ 戦闘 ', '■攻撃', '◆', '■防御']);

    expect(rows.map(paletteHeadingLabel)).toEqual(['戦闘', '戦闘 / 攻撃', '', '防御']);
  });

  it('gathers the lines under a sub-heading under both headings, and offers no sub-heading to send', () => {
    const lines = ['◆◆戦闘', '◆攻撃', '2d6 命中', '■ダメージ', 'k20', '■追加', '◆防御', '2d6 回避'];

    expect(paletteCommandGroups(lines)).toEqual([
      { tab: '戦闘', heading: '攻撃', lines: ['2d6 命中'] },
      { tab: '戦闘', heading: '攻撃 / ダメージ', lines: ['k20'] },
      { tab: '戦闘', heading: '防御', lines: ['2d6 回避'] },
    ]);
  });
});
