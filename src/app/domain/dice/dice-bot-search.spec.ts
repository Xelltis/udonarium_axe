import { DiceBotSearchable, matchesDiceBotSearch } from '@axe/domain/dice/dice-bot-search';

const SWORD_WORLD_25: DiceBotSearchable = {
  id: 'SwordWorld2.5',
  name: 'ソード・ワールド2.5',
  sortKey: 'そおとわあると2.5',
};
const SWORD_WORLD_20: DiceBotSearchable = {
  id: 'SwordWorld2.0',
  name: 'ソード・ワールド2.0',
  sortKey: 'そおとわあると2.0',
};
const NEW_CTHULHU: DiceBotSearchable = {
  id: 'Cthulhu7th',
  name: '新クトゥルフ神話TRPG',
  sortKey: 'しんくとうるふしんわTRPG',
};
const STRANGER: DiceBotSearchable = {
  id: 'StrangerOfSwordCity',
  name: '剣の街の異邦人TRPG',
  sortKey: 'つるきのまちのいほうしんTRPG',
};
const PLAIN: DiceBotSearchable = { id: 'DiceBot', name: 'DiceBot', sortKey: '*たいすほつと' };

const CATALOG = [PLAIN, SWORD_WORLD_20, SWORD_WORLD_25, NEW_CTHULHU, STRANGER];

function found(term: string): string[] {
  return CATALOG.filter((bot) => matchesDiceBotSearch(term, bot)).map((bot) => bot.id);
}

describe('matchesDiceBotSearch', () => {
  it('finds a dice bot by a part of the name it is listed under', () => {
    expect(found('ワールド2.5')).toEqual(['SwordWorld2.5']);
    expect(found('神話')).toEqual(['Cthulhu7th']);
  });

  it('finds a dice bot by a part of its id', () => {
    expect(found('cthulhu')).toEqual(['Cthulhu7th']);
    expect(found('StrangerOf')).toEqual(['StrangerOfSwordCity']);
  });

  it('finds a dice bot by its id shortened to its capitals', () => {
    expect(found('sw2.5')).toEqual(['SwordWorld2.5']);
    expect(found('SOSC')).toEqual(['StrangerOfSwordCity']);
  });

  it('finds a dice bot by its reading, typed with the voicing, small kana and long sounds the reading leaves out', () => {
    expect(found('つるぎのまち')).toEqual(['StrangerOfSwordCity']);
    expect(found('いほうじん')).toEqual(['StrangerOfSwordCity']);
    expect(found('しんくとぅるふ')).toEqual(['Cthulhu7th']);
    expect(found('だいす')).toEqual(['DiceBot']);
  });

  it('reads full and half widths, capitals and small letters, and hiragana and katakana as the same', () => {
    expect(found('ＣＴＨＵＬＨＵ')).toEqual(['Cthulhu7th']);
    expect(found('そーどわーるど２．５')).toEqual(['SwordWorld2.5']);
    expect(found('ｿｰﾄﾞﾜｰﾙﾄﾞ')).toEqual(['SwordWorld2.0', 'SwordWorld2.5']);
    expect(found('ツルギノマチ')).toEqual(['StrangerOfSwordCity']);
  });

  it('leaves out spaces and marks on both sides', () => {
    expect(found('ＳＷ２．５')).toEqual(['SwordWorld2.5']);
    expect(found('ソードワールド2.5')).toEqual(['SwordWorld2.5']);
    expect(found('sword world 2-5')).toEqual(['SwordWorld2.5']);
    expect(found('ソード・ワールド：2.0')).toEqual(['SwordWorld2.0']);
  });

  it('finds none for what no dice bot is known by', () => {
    expect(found('ゆうやけこやけ')).toEqual([]);
    expect(found('sw3')).toEqual([]);
  });

  it('finds every dice bot for nothing typed, or nothing but spaces and marks', () => {
    const every = CATALOG.map((bot) => bot.id);

    expect(found('')).toEqual(every);
    expect(found('　 ')).toEqual(every);
    expect(found('・.')).toEqual(every);
  });

  it('finds a dice bot that has no reading by its name and id', () => {
    const custom: DiceBotSearchable = { id: 'HomeRule', name: '自作ルール' };

    expect(matchesDiceBotSearch('自作', custom)).toBe(true);
    expect(matchesDiceBotSearch('homerule', custom)).toBe(true);
    expect(matchesDiceBotSearch('ほか', custom)).toBe(false);
  });
});
