import {
  countedWords,
  gearDeedWords,
  goodDoesWords,
  goodsWords,
  goodWords,
} from '@axe/application/adventure/gear-words';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { goodsOf, unpacked } from '@axe/domain/rules5e/gear-goods';
import { GEAR_DEEDS } from '@axe/domain/rules5e/gear-names';
import { venomOf } from '@axe/domain/rules5e/poison-vials';
import { waresOf } from '@axe/domain/rules5e/wares';
import { APP_LANGUAGES } from '@axe/testing/app-words';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const LANGUAGES = APP_LANGUAGES;
const EDITIONS = ['5.1', '5.2.1'] as const;
const creature = (id: string) => `<${id}>`;
const isTold = (said: string) => said !== '' && !said.includes('feature.') && !/[{}]|undefined|NaN/.test(said);

describe('what the gear is called and is for', () => {
  it.each(LANGUAGES)('has a name and a line of its own for everything either book sells, in %s', (language) => {
    const t = createSyncTranslate(language);
    const untold = EDITIONS.flatMap((edition) =>
      goodsOf(edition).flatMap(({ id }) => [
        ...(isTold(goodWords(t, id, creature)) ? [] : [`${edition} ${id}`]),
        ...(isTold(goodDoesWords(t, id, edition, creature)) ? [] : [`${edition} ${id} does`]),
      ])
    );
    expect(untold).toEqual([]);
  });

  it.each(LANGUAGES)('names all that comes in the packs, and what is found and not sold, in %s', (language) => {
    const t = createSyncTranslate(language);
    const packed = EDITIONS.flatMap((edition) =>
      goodsOf(edition)
        .filter(({ sort }) => sort === 'pack')
        .flatMap(({ id }) => Object.keys(unpacked(id, edition)))
    );
    const all = [...new Set([...packed, 'eyebright'])];
    expect(all.length).toBeGreaterThan(30);
    expect(all.filter((id) => !isTold(goodWords(t, id, creature)))).toEqual([]);
  });

  it.each(LANGUAGES)('says everything that is done with gear, in %s', (language) => {
    const t = createSyncTranslate(language);
    const said = GEAR_DEEDS.map((deed) => gearDeedWords(t, deed, 'Oil'));
    expect(said.filter((one) => !isTold(one))).toEqual([]);
    expect(new Set(said).size).toBe(GEAR_DEEDS.length);
    const told = GEAR_DEEDS.map((deed) => t(`feature.dungeonRun.tale.gear.${deed}`, { who: 'Aria', what: 'Oil' }));
    expect(told.filter((one) => !isTold(one) || !one.includes('Aria'))).toEqual([]);
  });

  it('tells a thing by the book in use where the two have it differ', () => {
    const t = createSyncTranslate('ja');
    const [older, newer] = EDITIONS.map((edition) => goodDoesWords(t, 'acid', edition, creature));
    expect(older).toContain('遠隔攻撃');
    expect(newer).toContain('敏捷力セーヴ');
    expect(goodDoesWords(t, 'net', '5.2.1', creature)).toContain('拘束');
  });

  it('tells armour by what it gives and takes, and a pack by what is in it, uses counted by the whole', () => {
    const t = createSyncTranslate('en');
    expect(goodDoesWords(t, 'plate', '5.1', creature)).toBe(
      'AC 18, 10 ft. slower below Strength 15, disadvantage on Stealth'
    );
    expect(goodDoesWords(t, 'half-plate', '5.1', creature)).toContain('at most 2');
    expect(goodDoesWords(t, 'leather', '5.1', creature)).toBe('AC 11 + Dexterity');
    expect(goodDoesWords(t, 'shield', '5.1', creature)).toBe('AC +2');
    expect(goodDoesWords(t, 'explorers-pack', '5.2.1', creature)).toContain('Torch ×10');
    expect(goodsWords(t, { 'healers-kit': 14, acid: 1 }, '5.1', creature)).toBe('Healer’s Kit ×2, Acid (vial)');
    expect(countedWords(t, 'Rope', 1)).toBe('Rope');
  });

  it('names a poison drawn from a creature after that', () => {
    const t = createSyncTranslate('ja');
    expect(goodWords(t, venomOf('giant-spider'), creature)).toBe('<giant-spider>の毒');
    expect(goodDoesWords(t, venomOf('giant-spider'), '5.1', creature)).toContain('<giant-spider>');
  });

  it.each(LANGUAGES)('names and tells everything a shop sells, in %s', (language) => {
    const t = createSyncTranslate(language);
    const untold = EDITIONS.flatMap((edition) => {
      const words = new RulesWords(t, null, undefined, edition);
      const wares = waresOf({ edition, market: 'none', party: [], spells: [] });
      return wares.flatMap(({ id, shelf }) => [
        ...(isTold(words.ware(id)) ? [] : [id]),
        ...(isTold(words.wareDoes(id)) || shelf === 'ammo' || shelf === 'spell' ? [] : [`${id} does`]),
      ]);
    });
    expect(untold).toEqual([]);
  });

  it('tells a weapon by its dice and by how it is held, and money by its coins', () => {
    const words = new RulesWords(createSyncTranslate('ja'), null, undefined, '5.2.1');
    expect(words.wareDoes('weapon/longsword')).toBe('1d8斬撃、両手なら1d10、習熟特性：弱らせる');
    expect(words.wareDoes('weapon/dagger')).toBe('1d4刺突、投げて20/60フィート、軽い、妙技、習熟特性：続けざまに打つ');
    expect(words.wareDoes('weapon/longbow')).toBe('1d8刺突、矢を150/600フィート、重い、両手、習熟特性：遅らせる');
    expect(words.ware('ammo/arrow')).toBe('矢');
    const older = new RulesWords(createSyncTranslate('ja'), null, undefined, '5.1');
    expect(older.wareDoes('weapon/net')).toBe('大型以下の1体を捕らえる、投げて5/15フィート');
    expect(older.ware('weapon/silvered/dagger')).toBe('銀のDagger');
    expect(older.ware('ammo/silvered/bolt')).toBe('銀の太矢');
    expect([words.price(31_242), words.price(5), words.price(0)]).toEqual(['312gp 4sp 2cp', '5cp', '0gp']);
    expect(words.price(200_000)).toBe('2,000gp');
  });
});
