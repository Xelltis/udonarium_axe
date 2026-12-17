import { RulesWords } from '@axe/application/adventure/rules-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

describe('RulesWords', () => {
  const ja = createSyncTranslate('ja');
  const { spellOf } = rulesShelf('5.2.1');
  const words = new RulesWords(ja, rulesNames(), spellOf);

  it('names what is magic with what tells it from others of the name, and with its bonus', () => {
    const ids = [
      'potion-of-healing',
      'potion-of-resistance/fire',
      'spell-scroll/fireball',
      'weapon-1/Longsword',
      'flame-tongue/Longsword',
      'armour-2',
      'ring-of-protection',
    ];
    const named = ['回復の薬', '耐性の薬（火）', '火球の巻物', '長剣+1', '炎の舌（長剣）', '鎧+2', '守りの指輪'];
    expect(ids.map((id) => words.item(id))).toEqual(named);
    expect(ids.map((id) => [words.action(id), words.doing(id)])).toEqual(named.map((name) => [name, name]));
    const said = new RulesWords(() => '', rulesNames(), spellOf).said();
    expect(ids.map((id) => decodeI18nMessage(said.item(id), ja))).toEqual(named);
  });

  it('has the English of the books where a language has no names, and leaves alone what is no such thing', () => {
    const plain = new RulesWords(createSyncTranslate('en'), null, spellOf);
    expect(
      ['potion-of-resistance/fire', 'weapon-1/Longsword', 'ring-of-protection'].map((id) => plain.item(id))
    ).toEqual(['Potion of Resistance (fire)', 'Longsword +1', 'Ring of Protection']);
    expect([words.item('nothing'), words.itemDoes('nothing')]).toEqual(['nothing', '']);
  });

  it('tells what something magic does, a healing potion by its dice', () => {
    expect(['potion-of-healing', 'potion-of-resistance/fire', 'shield-1'].map((id) => words.itemDoes(id))).toEqual([
      '2d4+2回復',
      '火のダメージを半分にする。次の戦闘の終わりまで',
      'AC+1',
    ]);
  });
});
