import { RulesWords } from '@axe/application/adventure/rules-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { fighterFrom } from '@axe/domain/rules5e/battle';
import { attackOfSpell, scaled, type SpellCast } from '@axe/domain/rules5e/blows';
import { HOUSE_NAMES } from '@axe/domain/rules5e/house-names';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { dummy, rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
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

  it('names in every language what no book has a name for', () => {
    for (const name of HOUSE_NAMES)
      for (const language of ['ja', 'en', 'ko'] as const) {
        const own = new RulesWords(createSyncTranslate(language), null, spellOf);
        expect([own.action(name), own.doing(name)].filter((said) => said === name || said.includes('.'))).toEqual([]);
      }
    expect([words.action('light-keg'), words.doing('snare-keg')]).toEqual(['火薬の樽に火をつける', '火薬の樽']);
  });

  describe('the casting of a spell', () => {
    const caster = fighterFrom('me', 'party', dummy({ cr: 1 }), 0, 1);
    const NOT_DONE = ['text', 'dispel', 'counter'];

    function castingOf(told: RulesWords, spell: Spell, level = spell.level): string {
      const cast: SpellCast = { spell, known: { spell: spell.id }, level, dc: 13, bonus: 5, plus: 3 };
      return told.casting(cast, scaled(caster, cast), attackOfSpell(caster, cast));
    }

    it.each(['ja', 'en', 'ko'] as const)('is told in a line for every spell a fight does, in %s', (language) => {
      const translate = createSyncTranslate(language);
      for (const edition of ['5.1', '5.2.1'] as const) {
        const { spells, spellOf: found } = rulesShelf(edition);
        const told = new RulesWords(translate, rulesNames(), found);
        for (const spell of spells.filter(({ kind }) => !NOT_DONE.includes(kind))) {
          const line = castingOf(told, spell);
          expect(line, `${edition} ${spell.id}`).not.toBe('');
          expect(line, `${edition} ${spell.id}`).not.toMatch(/feature\.|\{\{|undefined|NaN|object/);
        }
      }
    });

    it('says what it does at the level it is cast at', () => {
      const line = (id: string, level?: number) => castingOf(words, spellOf(id)!, level);
      expect(line('magic-missile')).toBe('必ず当たる矢が3本、1本につき1d4+1力場');
      expect(line('magic-missile', 3)).toContain('5本');
      expect(line('fireball')).toContain('敏捷力');
      expect(line('cure-wounds')).toBe('2d8+3回復');
      expect(line('bless')).toContain('集中が要る');
      expect(line('misty-step')).toBe('30フィートまで瞬間移動');
    });

    it('says what a spell adds to blows, grown by its slot, and what a mark does', () => {
      const line = (id: string, level?: number) => castingOf(words, spellOf(id)!, level);
      expect(line('divine-favor')).toBe('武器の一撃に+1d4光輝');
      expect(line('divine-smite')).toBe('次に当てた近接の一撃に+2d8光輝');
      expect(line('divine-smite', 3)).toBe('次に当てた近接の一撃に+4d8光輝');
      expect(line('hex')).toBe('かけた者の攻撃が当たると+1d6壊死、集中が要る');
      expect(words.boon({ hits: [{ dice: '2', type: 'same' }], hitsBy: 'strength' })).toBe('近接の一撃に+2');
    });

    it('says what a spell guards a friend from, and that a foe is shut away', () => {
      const line = (id: string, level?: number) => castingOf(words, spellOf(id)!, level);
      expect(line('heroism')).toBe('次の状態にならない（恐怖）、手番の始めに術者の能力修正の一時HP、集中が要る');
      expect(line('freedom-of-movement')).toBe('次の状態にならない（麻痺、拘束、つかまれている）');
      expect(line('mind-blank')).toBe('精神ダメージを受けない、次の状態にならない（魅了）');
      expect(line('death-ward')).toBe('HPが0になるとき一度だけHP1で耐える');
      expect(line('maze')).toBe(
        '戦いから外す、手番ごとに行動を使い、知力〈捜査〉の判定（難易度20）に成功すると戻ってきて呪文が終わる、集中が要る'
      );
      const older = rulesShelf('5.1').spellOf('maze')!;
      expect(castingOf(words, older)).toBe(
        '戦いから外す、手番ごとに行動を使い、知力の判定（難易度20）に成功すると戻ってきて呪文が終わる（ミノタウロスは必ず成功する）、集中が要る'
      );
      expect(line('banishment')).toBe('難易度13の魅力セーヴ、失敗すると戦いから外す、集中が要る');
      expect(line('power-word-stun')).toBe('HP150以下の相手を朦朧にする');
      expect(line('shining-smite')).toBe('次に当てた近接の一撃に+2d6光輝、集中が要る');
      expect(words.boon({ heartens: 4 })).toBe('手番の始めに一時HP4');
      expect(line('confusion')).toBe(
        '半径10フィートの球、難易度13の判断力セーヴ、失敗すると相手はリアクション不可。手番の始めにd10を振る（1は無作為な方向へ移動だけ、2〜6は何もしない、7〜8は間合いの誰か1体を近接攻撃、9〜10は自由に動ける）、集中が要る'
      );
      expect(line('bane')).toBe('難易度13の魅力セーヴ、失敗すると相手は命中とセーヴ-1d4、集中が要る');
      expect(line('irresistible-dance')).toBe(
        '難易度13の判断力セーヴ、失敗すると相手は移動できない、攻撃が不利、攻撃されると有利、敏捷力セーヴが不利、アクションを使ってセーヴをやり直せる、魅了、成功しても相手は移動できない、次の手番の終わりまで、集中が要る'
      );
      expect(line('dominate-person')).toBe(
        '難易度13の判断力セーヴ、失敗すると術者に心を支配され、その側で戦う（傷つくたびにセーヴをやり直す）、集中が要る'
      );
    });

    it('says who a mark makes a foe easy to hit for, and from when', () => {
      expect([
        words.boon({ easyToHit: true }),
        words.boon({ easyToHit: true, ownOnly: true }),
        words.boon({ easyToHit: true, ownOnly: true, laterTurns: true }),
      ]).toEqual([
        '攻撃されると有利',
        'かけた者に攻撃されると有利',
        'かけた者の次の手番から、かけた者に攻撃されると有利',
      ]);
    });
  });

  it('calls the spell only a thing casts by the name of the thing', () => {
    expect([words.spell('staff-of-the-python'), words.spell('fireball')]).toEqual(['大蛇の杖', '火球']);
    expect([words.spell('wild-shape-0.5'), words.spell('no-such-spell')]).toEqual(['野生の姿', 'no-such-spell']);
    expect(new RulesWords(ja, null, spellOf).spell('wild-shape-0.5')).toBe('Wild Shape');
    expect(words.itemDoes('elemental-gem-of-fire')).toContain('火の精霊');
  });

  it('tells what something magic does, a healing potion by its dice', () => {
    expect(['potion-of-healing', 'potion-of-resistance/fire', 'shield-1'].map((id) => words.itemDoes(id))).toEqual([
      '2d4+2回復',
      '火のダメージを半分にする。次の戦闘の終わりまで',
      'AC+1',
    ]);
  });
});
