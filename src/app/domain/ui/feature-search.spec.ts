import { FeatureText, foldFeatureText, searchFeatures } from '@axe/domain/ui/feature-search';

function text(name: string, extra: Partial<FeatureText> = {}): FeatureText {
  return { name, summary: '', way: '', keywords: '', ...extra };
}

const RANGE = text('射程範囲', { summary: '攻撃の届く範囲を置く', keywords: 'しゃてい はんい' });
const INVENTORY = text('インベントリ', { summary: 'コマを一覧で見てHPを増減する', keywords: 'いちらん' });
const JUKEBOX = text('ジュークボックス', { summary: '音楽を流す', keywords: 'BGM おんがく' });
const RULER = text('物差し', { summary: '2点のあいだを測る', way: '範囲を測るときは M キー' });
const ALL = [RANGE, INVENTORY, JUKEBOX, RULER];

function names(query: string): string[] {
  return searchFeatures(ALL, foldFeatureText, query).map((held) => held.name);
}

describe('searching the guide to the features', () => {
  it('finds everything, in the order listed, for a blank search', () => {
    expect(names('  ')).toEqual(['射程範囲', 'インベントリ', 'ジュークボックス', '物差し']);
  });

  it('finds an entry by the other words it is known by, whatever the case', () => {
    expect(names('bgm')).toEqual(['ジュークボックス']);
  });

  it('finds katakana typed as hiragana', () => {
    expect(names('いんべんとり')).toEqual(['インベントリ']);
  });

  it('finds an entry by what is said of it and by the way to it', () => {
    expect(names('hp')).toEqual(['インベントリ']);
    expect(names('キー')).toEqual(['物差し']);
  });

  it('puts an entry named by the word ahead of one that only mentions it', () => {
    expect(names('範囲')).toEqual(['射程範囲', '物差し']);
  });

  it('puts an entry that says the word in more of its texts ahead of one that only goes by it', () => {
    const table = text('テーブル設定', { summary: '背景を決める', keywords: 'BGM' });
    const jukebox = text('ジュークボックス', { summary: 'BGMを流す', keywords: 'BGM' });

    expect(searchFeatures([table, jukebox], foldFeatureText, 'bgm').map((held) => held.name)).toEqual([
      'ジュークボックス',
      'テーブル設定',
    ]);
  });

  it('asks for every word of a search', () => {
    expect(names('範囲 測る')).toEqual(['物差し']);
    expect(names('範囲 音楽')).toEqual([]);
  });
});
