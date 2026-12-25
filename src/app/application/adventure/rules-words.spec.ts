import { RulesWords } from '@axe/application/adventure/rules-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { fighterFrom } from '@axe/domain/rules5e/battle';
import { attackOfSpell, scaled, type SpellCast } from '@axe/domain/rules5e/blows';
import { HOUSE_NAMES } from '@axe/domain/rules5e/house-names';
import {
  type BoonGiven,
  type DamageRoll,
  type RulesEdition,
  type SaveTopic,
  type Spell,
  spellInWay,
} from '@axe/domain/rules5e/rules-data';
import { APP_LANGUAGES } from '@axe/testing/app-words';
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

  it.each(['5.1', '5.2.1'] as const)(
    'names a spell alike by its id and as printed, but for one that goes by the name of a trait, in %s',
    (edition) => {
      const { spells, spellOf: of } = rulesShelf(edition);
      const own = new RulesWords(ja, rulesNames(), of);
      expect(own.doing('Storm of Vengeance')).toBe('復讐の嵐');
      const apart = spells.filter(({ id, name }) => own.doing(name) !== own.spell(id));
      expect([apart.map(({ id }) => id), own.doing('Telepathic Bond')]).toEqual([['telepathic-bond'], '念話の絆']);
      expect(own.doing('No Such Spell')).toBe('No Such Spell');
    }
  );

  it('names in every language what no book has a name for', () => {
    for (const name of HOUSE_NAMES)
      for (const language of APP_LANGUAGES) {
        const own = new RulesWords(createSyncTranslate(language), null, spellOf);
        expect([own.action(name), own.doing(name)].filter((said) => said === name || said.includes('.'))).toEqual([]);
      }
    expect([words.action('light-keg'), words.doing('snare-keg')]).toEqual(['火薬の樽に火をつける', '火薬の樽']);
  });

  it.each(APP_LANGUAGES)('tells in %s all that somebody may be let find', (language) => {
    const own = new RulesWords(createSyncTranslate(language), null, spellOf);
    const told = own.boon({
      finds: [
        { sort: 'magic', feet: 30 },
        { sort: 'poison', feet: 30 },
        { sort: 'hallowed', feet: 60 },
        { way: 'met', feet: 1000, bars: 'runningWater' },
        { way: 'thing', feet: 1000 },
        { way: 'treasureChest', feet: 1000 },
      ],
    });
    expect(told).toContain('1000');
    expect(told).not.toContain('dungeonRun');
  });

  it('tells what a rage does, what it goes on by and what ends it, by either edition', () => {
    const told = (edition: RulesEdition): string[] =>
      (adventurerOf('barbarian', 6, edition).bonus ?? [])
        .filter(({ kind }) => kind !== 'attack')
        .map((one) => `${words.action(one.name)}: ${words.line(one)}`);
    expect(told('5.1')).toEqual([
      '激怒: 自分だけ、近接の一撃に+2、呪文を唱えられない、打撃、刺突、斬撃に抵抗、次の状態にならず、すでになっているものは続く間だけ止まる（魅了、恐怖）、筋力セーヴが有利、筋力の能力判定が有利、前の手番が終わってから、敵を攻撃せずダメージも受けていなければ、手番の終わりに終わる',
      '狂乱: 自分だけ、近接の一撃に+2、呪文を唱えられない、打撃、刺突、斬撃に抵抗、次の状態にならず、すでになっているものは続く間だけ止まる（魅了、恐怖）、筋力セーヴが有利、筋力の能力判定が有利、次の手番からボーナスアクションで近接武器の攻撃が1回でき、終わると消耗が1段階進む、前の手番が終わってから、敵を攻撃せずダメージも受けていなければ、手番の終わりに終わる',
      '激怒を終える: 激怒か狂乱を終える',
    ]);
    expect(told('5.2.1')).toEqual([
      '激怒: 自分だけ、筋力での一撃に+2、呪文を唱えられない、打撃、刺突、斬撃に抵抗、次の状態にならない（魅了、恐怖）、筋力セーヴが有利、筋力の能力判定が有利、次からの手番で敵を攻撃するか、敵にセーヴをさせるか、ボーナスアクションで続けるかしなければ、その手番の終わりに終わる',
      '激怒を続ける: 激怒が次の手番の終わりまで続く',
      '血のたぎり: 移動速度まで動く、一時HP3',
    ]);
  });

  describe('the casting of a spell', () => {
    const caster = fighterFrom('me', 'party', dummy({ cr: 1 }), 0, 1);
    const NOT_DONE = ['text', 'dispel', 'counter'];

    function castingOf(told: RulesWords, spell: Spell, level = spell.level): string {
      const cast: SpellCast = { spell, known: { spell: spell.id }, level, dc: 13, bonus: 5, plus: 3 };
      return told.casting(cast, scaled(caster, cast), attackOfSpell(caster, cast));
    }

    it.each(APP_LANGUAGES)('is told in a line for every spell a fight does, in %s', (language) => {
      const translate = createSyncTranslate(language);
      for (const edition of ['5.1', '5.2.1'] as const) {
        const { spells, spellOf: found } = rulesShelf(edition);
        const told = new RulesWords(translate, rulesNames(), found);
        for (const spell of spells.filter(({ kind }) => !NOT_DONE.includes(kind))) {
          const line = castingOf(told, spell);
          expect(line, `${edition} ${spell.id}`).not.toBe('');
          expect(line, `${edition} ${spell.id}`).not.toMatch(/feature\.|\{\{|undefined|NaN|\[object/);
        }
      }
    });

    it('says what another body or a filled weapon does, as each edition has it', () => {
      const said = (edition: RulesEdition, id: string, way?: string, level?: number) => {
        const found = rulesShelf(edition).spellOf(id)!;
        return castingOf(new RulesWords(ja, rulesNames(), rulesShelf(edition).spellOf), spellInWay(found, way), level);
      };
      expect(said('5.1', 'gaseous-form')).toBe(
        '実体のない者には効かない、筋力、敏捷力、耐久力セーヴが有利、動き方は飛行10フィートだけになり、空中に留まる、話せず、物に触れず、攻撃も呪文もできない、魔法でないダメージに抵抗、HPが0になると終わる、どんな狭い隙間も通り抜ける、ほかの者のいる場所に入って止まれる、集中が要る'
      );
      expect(said('5.2.1', 'gaseous-form')).toBe(
        '打撃、刺突、斬撃に抵抗、次の状態にならない（転倒）、筋力、敏捷力、耐久力セーヴが有利、動き方は飛行10フィートだけになり、空中に留まる、話せず、物に触れず、攻撃も呪文もできない、HPが0になると終わる、魔法のアクションで自分から終えられる、どんな狭い隙間も通り抜ける、ほかの者のいる場所に入って止まれる、集中が要る'
      );
      expect(said('5.1', 'warding-bond')).toBe(
        'AC+1、すべてのダメージに抵抗、すべてのセーヴ+1、受けたダメージと同じ量を使い手も受ける、使い手から60フィートを超えて離れるか使い手のHPが0になると終わる'
      );
      expect(said('5.1', 'shillelagh')).toBe(
        '手に持つ棍棒か杖のダメージのダイスが1d8になる、その攻撃の命中とダメージに、呪文発動能力の修正を使える、その武器は魔法の武器になる'
      );
      expect(said('5.2.1', 'shillelagh')).toBe(
        '手に持つ棍棒か杖のダメージのダイスが1d8になる、その攻撃の命中とダメージに、呪文発動能力の修正を使える、その武器のダメージを力場にもできる、使い手のレベルが5・11・17になるとダイスが1d10 / 1d12 / 2d6に上がる'
      );
      expect(said('5.2.1', 'dragons-breath', 'cold', 3)).toBe(
        '魔法のアクションで息を吐ける（15フィートの円錐、難易度13の敏捷力セーヴ、失敗すると4d6冷気、成功で半分）、集中が要る'
      );
      expect(said('5.1', 'alter-self', 'claws')).toBe(
        '素手攻撃が1d6の斬撃ダメージになる、素手攻撃の命中とダメージ+1、素手攻撃が魔法の攻撃になる、続く間、アクションでほかの使い方に替えられる、集中が要る'
      );
      expect(said('5.2.1', 'alter-self', 'horns')).toBe(
        '素手攻撃が1d6の刺突ダメージになる、その攻撃の命中とダメージに、呪文発動能力の修正を使える、続く間、アクションでほかの使い方に替えられる、集中が要る'
      );
      expect(said('5.2.1', 'alter-self', 'aquatic')).toBe(
        '水中でも息ができる、歩くのと同じ速さで泳げる、続く間、アクションでほかの使い方に替えられる、集中が要る'
      );
      expect(said('5.2.1', 'alter-self', 'appearance')).toBe(
        '別の者の姿になっている、続く間、アクションでほかの使い方に替えられる、集中が要る'
      );
    });

    it('says what one of use outside of a fight does, as each book has it', () => {
      const said = (edition: RulesEdition, id: string, way?: string) => {
        const found = rulesShelf(edition).spellOf(id)!;
        return castingOf(new RulesWords(ja, rulesNames(), rulesShelf(edition).spellOf), spellInWay(found, way));
      };
      expect(said('5.1', 'commune')).toContain('問いを3つまで選んで尋ねる：');
      expect(said('5.1', 'commune')).toContain('言葉で書いた問いには、GMが答える、答えは「はい」か「いいえ」');
      expect(said('5.1', 'dimension-door', 'together')).toContain('自分より大きくない同意した仲間1人を連れて行く');
      expect(said('5.2.1', 'dimension-door', 'together')).toContain('隣にいる同意した仲間1人を連れて行く');
      expect(said('5.2.1', 'dimension-door', 'alone')).not.toContain('連れて行く');
      expect(said('5.2.1', 'tree-stride')).toContain('木');
      expect(
        [said('5.1', 'tiny-hut'), said('5.2.1', 'tiny-hut')].map((one) => /(\d+)レベル以下/.exec(one)?.[1])
      ).toEqual(['9', '3']);
      expect(said('5.2.1', 'magnificent-mansion')).toContain('この世の外の住まいへの戸口を開く');
      expect(said('5.2.1', 'prayer-of-healing')).toBe(
        '2d8回復、短い休憩の効果も受ける。同じ相手には、長い休憩を終えるまで2度とは効かない'
      );
      expect(said('5.2.1', 'heroes-feast')).toContain('最大HP+2d10');
      expect(said('5.1', 'reincarnate')).toContain('死んで10日以内の仲間を、全快の体で生き返らせる、人型の者に限る');
      expect(said('5.1', 'reincarnate')).toContain('どの種族になるかは振って決まる');
      expect(said('5.1', 'forbiddance', 'necrotic')).toContain(
        '瞬間移動でも別の次元からも、誰も中へ入れない。天上の者か精霊か妖精か悪魔かアンデッドのうち選んだ種別の敵は、中へ入るたびと中で手番を始めるたびに、5d10壊死を受ける'
      );
      expect(said('5.2.1', 'forbiddance', 'radiant')).toContain('中で手番を終えるたびに、5d10光輝を受ける');
      expect(said('5.1', 'contingency')).toContain('5レベルまでの、アクションで唱えて自分に効く呪文を1つ');
      expect(said('5.2.1', 'glyph-of-warding', 'stored')).toContain('発動させた者を狙うか、その者を中心に広がり');
      expect(said('5.2.1', 'glyph-of-warding', 'fire')).not.toContain('発動させた者を狙うか');
      const names = new RulesWords(ja, rulesNames(), rulesShelf('5.2.1').spellOf);
      expect([names.way('keep-stoneskin'), names.way('keep-protection-from-energy:cold')]).toEqual([
        '石の肌',
        '力からの守り、冷気',
      ]);
      for (const edition of ['5.1', '5.2.1'] as const) {
        const line = said(edition, 'wind-walk');
        expect(line).toContain('アクションでできるのは走ることと、元の体に戻り始めることだけ');
        expect(line).toContain('1分間は毎ラウンド60フィートずつ降り、無傷で着地する');
        expect(line).toContain('30フィート以内の味方を10体まで連れて行ける');
      }
    });

    it('says what it does at the level it is cast at', () => {
      const line = (id: string, level?: number) => castingOf(words, spellOf(id)!, level);
      expect(line('magic-missile')).toBe('必ず当たる矢が3本、1本につき1d4+1力場、使い手から見える者だけ');
      expect(line('magic-missile', 3)).toContain('5本');
      expect(line('fireball')).toContain('敏捷力');
      expect(line('cure-wounds')).toBe('2d8+3回復');
      expect(line('bless')).toContain('集中が要る');
      expect(line('misty-step')).toBe('30フィートまで瞬間移動、使い手に見える場所にだけ置ける');
    });

    it('says every kind of harm the caster may choose from, and that the dice of a burst roll again', () => {
      const line = (id: string, level?: number) => castingOf(words, spellOf(id)!, level);
      expect(line('sorcerous-burst')).toBe(
        '遠隔命中+5、射程120フィート、1d8酸か冷気か火か電撃か毒か精神か轟音（最大の目ごとに1個振り足す、呪文発動の修正値の数まで）'
      );
      expect(line('chromatic-orb')).toMatch(/^遠隔命中\+5、射程90フィート、3d8酸か冷気か火か電撃か毒か轟音、/);
    });

    it('says what each failure of a save made again lays, grown by its slot, and what the failure laid first', () => {
      const line = (id: string, level?: number) => castingOf(words, spellOf(id)!, level);
      expect(line('phantasmal-killer', 5)).toBe(
        '難易度13の判断力セーヴ、失敗すると5d10精神、相手は攻撃が不利、能力判定が不利、成功で半分、手番の終わりごとに判断力セーヴ、成功で呪文が終わり、失敗するたびに5d10精神、使い手から見える者だけ、集中が要る'
      );
      expect(line('weird')).toBe(
        '半径30フィートの球、範囲の中の選んだ者だけ、難易度13の判断力セーヴ、失敗すると10d10精神、恐怖、成功で半分、手番の終わりごとに判断力セーヴ、成功で解け、失敗するたびに5d10精神、集中が要る'
      );
    });

    it('says what a ray weakens, each book its own way, and what it lays on one who saves', () => {
      expect(castingOf(words, rulesShelf('5.1').spellOf('ray-of-enfeeblement')!)).toBe(
        '遠隔命中+5、射程60フィート、相手は筋力の武器攻撃のダメージが半分、手番の終わりごとにセーヴを振り直し、成功で解ける、集中が要る'
      );
      expect(castingOf(words, spellOf('ray-of-enfeeblement')!)).toBe(
        '難易度13の耐久力セーヴ、失敗すると相手は筋力のd20テストが不利、ダメージのロールから1d8を引く、手番の終わりごとにセーヴを振り直し、成功で解ける、成功すると相手は次の攻撃が不利、使い手の次の手番の始めまで、集中が要る'
      );
    });

    it('says that one hit by chill touch regains no hit points, and what an undead hit by it gets besides by 5.1', () => {
      expect(castingOf(words, rulesShelf('5.1').spellOf('chill-touch')!)).toBe(
        '遠隔命中+5、射程120フィート、1d8壊死、相手はHPを回復できない、使い手の次の手番の始めまで、アンデッドなら、さらに相手はかけた者への攻撃が不利、使い手の次の手番の終わりまで'
      );
      expect(castingOf(words, rulesShelf('5.2.1').spellOf('chill-touch')!)).toBe(
        '近接命中+5、間合い5フィート、1d10壊死、相手はHPを回復できない、使い手の次の手番の終わりまで'
      );
    });

    it('says that chromatic orb leaps on as two of its dice come up alike, as many times as its level', () => {
      expect(castingOf(words, rulesShelf('5.2.1').spellOf('chromatic-orb')!, 2)).toBe(
        '遠隔命中+5、射程90フィート、4d8酸か冷気か火か電撃か毒か轟音、ダメージのダイスに同じ目が2つ以上出ると、30フィート以内のまだ狙っていない相手に跳ねる（2回まで）'
      );
    });

    it('says what slow does to one who fails its save, each book its own way', () => {
      expect(castingOf(words, rulesShelf('5.1').spellOf('slow')!)).toBe(
        '一辺40フィートの立方体、範囲の中から選んだ6体まで、難易度13の判断力セーヴ、失敗すると相手はAC-2、移動0.5倍、敏捷力セーヴ-2、リアクションを取れない、手番にはアクションかボーナスアクションのどちらか1つだけ、手番に近接か遠隔の攻撃は1回だけ、1アクションの呪文はd20で11以上なら次の手番に効く（次の手番のアクションを使う）、手番の終わりごとにセーヴを振り直し、成功で解ける、集中が要る'
      );
      expect(castingOf(words, spellOf('slow')!)).toBe(
        '一辺40フィートの立方体、範囲の中から選んだ6体まで、難易度13の判断力セーヴ、失敗すると相手はAC-2、移動0.5倍、敏捷力セーヴ-2、リアクションを取れない、手番にはアクションかボーナスアクションのどちらか1つだけ、攻撃のアクションでは攻撃1回だけ、動作要素のある呪文は25%で失敗する、手番の終わりごとにセーヴを振り直し、成功で解ける、集中が要る'
      );
    });

    it('says how clever one must be, or not be, for a spell to take hold of it', () => {
      const shelf = rulesShelf('5.1');
      expect([
        castingOf(words, shelf.spellOf('animal-friendship')!),
        castingOf(words, shelf.spellOf('hideous-laughter')!),
      ]).toEqual([
        '獣だけ、知力4以上には効かない、使い手を見て声も聞ける者だけ、難易度13の判断力セーヴ、失敗すると魅了、使い手か使い手の味方に傷つけられると解ける、使い手から見える者だけ',
        '知力4以下には効かない、難易度13の判断力セーヴ、失敗すると行動不能、転倒、手番の終わりごとにセーヴを振り直し、成功で解ける、傷つくたびにも、有利でセーヴを振り直す、使い手から見える者だけ、集中が要る',
      ]);
    });

    it('says what each way of a spell cast one of several ways does, and what ends it', () => {
      const line = (edition: '5.1' | '5.2.1', id: string, way: string, level?: number) =>
        castingOf(words, spellInWay(rulesShelf(edition).spellOf(id)!, way), level);
      expect(line('5.2.1', 'command', 'drop')).toBe(
        '難易度13の判断力セーヴ、失敗すると相手は手に持った武器を落として手番を終える、次の手番の終わりまで、使い手から見える者だけ'
      );
      expect(line('5.1', 'bestow-curse', 'dex')).toBe(
        '難易度13の判断力セーヴ、失敗すると相手は呪われる、敏捷力の能力判定が不利、敏捷力セーヴが不利、集中が要る'
      );
      expect(line('5.1', 'bestow-curse', 'turns')).toContain('失敗するとアクションを無駄にする');
      expect(line('5.2.1', 'bestow-curse', 'turns')).toContain('失敗すると回避のアクションしか取れない');
      expect(line('5.2.1', 'bestow-curse', 'harm')).toContain('かけた者の攻撃か呪文で傷つくと+1d8壊死');
      expect(line('5.2.1', 'eyebite', 'asleep')).toBe(
        '難易度13の判断力セーヴ、失敗すると気絶、傷つくと解ける、そばの者がアクションを使って起こすと解ける、使い手から見える者だけ、以後の手番ごとに、アクションでもう一度行える、この呪文にセーヴで耐えた者は、もう狙えない、集中が要る'
      );
      expect(line('5.2.1', 'eyebite', 'panicked')).toContain(
        '使い手から60フィート以上離れ、使い手の見えない所へ動くと解ける'
      );
      expect(castingOf(words, spellOf('hypnotic-pattern')!)).toContain('それが見える者だけ');
      expect(castingOf(words, rulesShelf('5.1').spellOf('charm-person')!)).toContain(
        '使い手か使い手の味方に害をなされると解ける'
      );
    });

    it('says what one warded by sanctuary does that ends it, by either edition', () => {
      const ends = (['5.1', '5.2.1'] as const).map(
        (edition) => castingOf(words, rulesShelf(edition).spellOf('sanctuary')!).match(/[^、]+と終わる/)?.[0]
      );
      expect(ends).toEqual([
        '攻撃するか敵に影響する呪文を唱えると終わる',
        '攻撃するか呪文を唱えるかダメージを与えると終わる',
      ]);
    });

    it('says what a word does by the hit points left, and but once what becomes of some kinds of creature', () => {
      const line = castingOf(words, rulesShelf('5.1').spellOf('divine-word')!);
      expect(line.slice(line.indexOf('失敗すると'))).toBe(
        '失敗するとHPが50以下なら耳が聞こえない（1分）、HPが40以下なら耳が聞こえない（10分）、目が見えない（10分）、HPが30以下なら耳が聞こえない（1時間）、目が見えない（1時間）、朦朧（1時間）、HPが20以下なら死亡する、天上の者か精霊か妖精か悪魔なら、さらに別の次元へ送る、使い手から見える者だけ'
      );
    });

    it('says what a spell that cures ends, and that it ends but one thing where it does', () => {
      expect(castingOf(words, spellOf('remove-curse')!)).toBe('呪いを解く');
      const restoring = (way: string) => castingOf(words, spellInWay(spellOf('greater-restoration')!, way));
      expect(['charmed', 'curse', 'scores', 'maxHp'].map(restoring)).toEqual([
        '魅了を治す',
        '呪いを解く、解けるのは1つだけ',
        '下がった能力値を元に戻す、解けるのは1つだけ',
        '減らされた最大HPを元に戻す、解けるのは1つだけ',
      ]);
    });

    it('says that the caster of mind spike knows where one who failed it is for as long as it lasts', () => {
      expect(castingOf(words, spellOf('mind-spike')!)).toBe(
        '難易度13の判断力セーヴ、失敗すると3d8精神、相手は使い手に居場所を知られ、使い手から隠れられず、透明も使い手には効かない、成功で半分、使い手から見える者だけ、集中が要る'
      );
    });

    it('says what shocking grasp does to one it hits, and whom it strikes at an advantage, each book its own way', () => {
      expect(castingOf(words, rulesShelf('5.1').spellOf('shocking-grasp')!)).toBe(
        '近接命中+5、間合い5フィート、1d8電撃、相手はリアクションを取れない、次の手番の始めまで、金属の鎧を着た相手への攻撃は有利'
      );
      expect(castingOf(words, spellOf('shocking-grasp')!)).toBe(
        '近接命中+5、間合い5フィート、1d8電撃、相手は機会攻撃ができない、次の手番の始めまで'
      );
    });

    it('says what one who fails the save against feeblemind or befuddlement cannot do, and what ends it', () => {
      expect(castingOf(words, rulesShelf('5.1').spellOf('feeblemind')!)).toBe(
        '4d6精神、難易度13の知力セーヴ、失敗すると相手は呪文を唱えられない、魔法の品を起動できない、知力1、魅力1になる、言葉を解さず、話せない、上位の回復か癒やしか願いで解ける、使い手から見える者だけ'
      );
      expect(castingOf(words, rulesShelf('5.2.1').spellOf('befuddlement')!)).toBe(
        '難易度13の知力セーヴ、失敗すると10d12精神、相手は呪文を唱えられない、魔法のアクションを取れない、上位の回復か癒やしか願いで解ける、成功で半分、使い手から見える者だけ'
      );
    });

    it('says who must hear or see the caster to be asked a save, and what a mockery lays besides its harm', () => {
      expect(castingOf(words, rulesShelf('5.1').spellOf('vicious-mockery')!)).toBe(
        '使い手の声が聞こえる者だけ、難易度13の判断力セーヴ、失敗すると1d4精神、相手は次の攻撃が不利、次の手番の終わりまで、使い手から見える者だけ'
      );
      expect(castingOf(words, rulesShelf('5.2.1').spellOf('vicious-mockery')!)).toBe(
        '難易度13の判断力セーヴ、失敗すると1d6精神、相手は次の攻撃が不利、次の手番の終わりまで、使い手から見えるか、音の聞こえる者だけ'
      );
    });

    it('says how the undead are turned in each book', () => {
      const turnOf = (edition: '5.1' | '5.2.1') =>
        adventurerOf('cleric', 2, edition).actions!.find(({ name }) => name === 'Turn Undead')!;
      expect(words.line(turnOf('5.1'))).toBe(
        '周囲30フィート、アンデッドだけ、使い手を見るか聞くことのできる者だけ、難易度13の判断力セーヴ、失敗すると退散する（毎手番ダッシュでできるだけ遠くへ離れ、使い手の30フィート以内では近づかない。アクションはダッシュか脱出だけで、動けなければ回避。リアクションは取れない）、傷つくと解ける'
      );
      expect(words.line(turnOf('5.2.1'))).toBe(
        '周囲30フィート、範囲の中の選んだ者だけ、アンデッドだけ、難易度13の判断力セーヴ、失敗すると恐怖、行動不能、毎手番できるだけ遠くへ使い手から離れる、使い手が行動不能になるか死ぬと解ける、傷つくと解ける'
      );
    });

    it('says that one abjured does only one thing on each of its turns', () => {
      const abjure = adventurerOf('paladin', 9, '5.2.1').actions!.find(({ name }) => name === 'Abjure Foes')!;
      expect(words.line(abjure)).toBe(
        '60フィート以内の2体まで、使い手から見える者だけ、難易度14の判断力セーヴ、失敗すると恐怖、手番には移動・アクション・ボーナスアクションのうち1つだけ、傷つくと解ける'
      );
    });

    it('says that telekinesis moves one who loses where the caster likes, one at a time, by a contest in 5.1', () => {
      const line = (edition: '5.1' | '5.2.1') => {
        const found = rulesShelf(edition).spellOf;
        return castingOf(new RulesWords(ja, rulesNames(), found), spellInWay(found('telekinesis')!, 'creature'));
      };
      const after =
        '失敗すると拘束（使い手の次の手番の終わりまで）、30フィートまで好きな向きに動かす（宙にも。使い手の次の手番の終わりまで宙に留まり、そのあと落ちる）、使い手から見える者だけ、以後の手番ごとに、アクションでもう一度行える、一度に1つだけ（別の相手や物に向けると前のものは放す）、集中が要る';
      const huge = '超大型以下の相手だけ';
      expect(line('5.1')).toBe(`${huge}、術者の呪文発動能力値の判定と筋力判定の対抗（同じなら術者の負け）、${after}`);
      expect(line('5.2.1')).toBe(`${huge}、難易度13の筋力セーヴ、${after}`);
    });

    it('says what a shell of force shuts in, and by what way there is out of it', () => {
      const line = (edition: '5.1' | '5.2.1', id: string, way?: string) => {
        const found = rulesShelf(edition).spellOf;
        return castingOf(new RulesWords(ja, rulesNames(), found), spellInWay(found(id)!, way));
      };
      const sphere =
        '1体を、何も通さない力場の球で包む。中と外は互いに傷つけられない。中の者はアクションで、速度の半分まで球を転がせる。隣の者は球を持ち上げて運べる、大型以下の相手だけ、嫌がる者は難易度13の敏捷力セーヴに成功すると包まれない、エーテル界を通っても出られない、集中が要る';
      expect([line('5.1', 'resilient-sphere'), line('5.2.1', 'resilient-sphere')]).toEqual([sphere, sphere]);
      const stands = 'すっかり中にいる者は閉じ込められ、一部だけ中にいる者は外へ押し出される。';
      const out =
        '、テレポートで出るには難易度13の魅力セーヴに成功しなければならず、失敗するとその手段は無駄になる、エーテル界を通っても出られない';
      const bars = `一辺15フィートの格子の檻が立つ。${stands}格子を通す攻撃は4分の3の遮蔽を受ける${out}`;
      const solid = `一辺10フィートの隙間のない箱が立つ。${stands}中と外のあいだは、物も呪文も通らない${out}`;
      expect([line('5.1', 'forcecage', 'cage-15'), line('5.1', 'forcecage', 'box-10')]).toEqual([bars, solid]);
      expect(line('5.2.1', 'forcecage', 'box-10')).toBe(`${solid}、集中が要る`);
    });

    it('says of a spell that has one be larger or smaller what size it makes it, and what that does', () => {
      const line = (way: string) => castingOf(words, spellInWay(spellOf('enlarge-reduce')!, way));
      const asked = '難易度13の耐久力セーヴ、使い手の側の者は振らずに受けられる、失敗すると相手は';
      expect([line('enlarge'), line('reduce')]).toEqual([
        `${asked}サイズが1段階大きくなる、大きくなった武器での一撃に+1d4、筋力セーヴが有利、筋力の能力判定が有利、使い手から見える者だけ、集中が要る`,
        `${asked}サイズが1段階小さくなる、筋力の能力判定が不利、小さくなった武器での一撃のダメージから1d4を引く（1より下がらない）、筋力セーヴが不利、使い手から見える者だけ、集中が要る`,
      ]);
    });

    it('says what disintegration leaves of whom it kills, and of what is no creature', () => {
      const line = (way: string) => castingOf(words, spellInWay(spellOf('disintegrate')!, way));
      expect([line('aimed'), line('cube')]).toEqual([
        '難易度13の敏捷力セーヴ、失敗すると10d6+40力場、このダメージでHPが0になると死亡して塵になり、「真の蘇生」か「願い」でしか生き返らない、使い手から見える者だけ',
        '魔法でない物か力場でできた物を狙い、大型までなら丸ごと、それより大きければ10フィート立方だけ分解する。力場の壁は丸ごと消える、使い手から見える者だけ',
      ]);
    });

    it('says what a made hand is told to do, by a contest of its strength in 5.1 and a save in 5.2.1', () => {
      const line = (edition: '5.1' | '5.2.1', way: string) => {
        const found = rulesShelf(edition).spellOf;
        return castingOf(new RulesWords(ja, rulesNames(), found), spellInWay(found('arcane-hand')!, way));
      };
      const goes =
        '大型の手（AC20、HPは術者の最大HPと同じ、0になると呪文が終わる）が60フィートまで飛ぶ。次の手番からはボーナスアクションで命じる、';
      const against = (by: string) =>
        `手の筋力判定（+8）と相手の${by}判定の対抗（同じなら術者の負け。中型以下の相手には手が有利）、失敗すると`;
      const thrown = '20フィートまで好きな向きへ押し、手も付いて行く';
      const crushes = (harm: string) =>
        `一度に1体だけ（別の相手にかかると前の相手は解ける）、使い手に見える場所にだけ置ける、つかんでいる間は、ボーナスアクションで握りつぶして${harm}打撃ダメージを与えられる、集中が要る`;
      expect(['fist', 'push', 'grip', 'guard', 'crush', 'haul'].map((way) => line('5.1', way))).toEqual([
        `${goes}近接命中+5、間合い5フィート、4d8力場、使い手に見える場所にだけ置ける、集中が要る`,
        `${goes}${against('筋力')}${thrown}（真上にも。支えがなければ落ちる）、使い手に見える場所にだけ置ける、集中が要る`,
        `${goes}超大型以下の相手だけ、${against('筋力か敏捷力')}つかまれている（脱出は、つかんでいる側の判定との対抗）、${crushes('2d6+3')}`,
        `${goes}選んだ相手と術者の間に入り続け、その相手に対して術者は半分の遮蔽を得る。筋力26以下の相手は手を越えて術者に近づけず、それより強い相手には移動困難な地形になる。次の命令まで続く、使い手に見える場所にだけ置ける、集中が要る`,
        'つかんでいる相手を、判定なしで握りつぶす、2d6+3打撃、集中が要る',
        'つかんでいる相手を30フィートまで運ぶ（小型以下なら60フィートまで）、集中が要る',
      ]);
      expect(['fist', 'push', 'grip', 'guard', 'crush'].map((way) => line('5.2.1', way))).toEqual([
        `${goes}近接命中+5、間合い5フィート、5d8力場、使い手に見える場所にだけ置ける、集中が要る`,
        `${goes}超大型以下の相手だけ、難易度13の筋力セーヴ、失敗すると${thrown}、使い手に見える場所にだけ置ける、集中が要る`,
        `${goes}超大型以下の相手だけ、難易度13の敏捷力セーヴ、失敗するとつかまれている、${crushes('4d6+3')}`,
        `${goes}手のいる場所から来る、またはそこを通る攻撃や効果に対して、術者は半分の遮蔽を得る。その場所は敵にとって移動困難な地形になる、使い手に見える場所にだけ置ける、集中が要る`,
        'つかんでいる相手を、判定なしで握りつぶす、4d6+3打撃、集中が要る',
      ]);
    });

    it('says that telekinesis turned on a weapon pulls it out of hand, to be picked up again', () => {
      const line = (edition: '5.1' | '5.2.1') => {
        const found = rulesShelf(edition).spellOf;
        return castingOf(new RulesWords(ja, rulesNames(), found), spellInWay(found('telekinesis')!, 'object'));
      };
      const after =
        '失敗すると武器を1つ手から引き離し、30フィートまで先のマスに落とす（持ち主はそのマスで拾うまでその武器で攻撃できない）、使い手から見える者だけ、以後の手番ごとに、アクションでもう一度行える、一度に1つだけ（別の相手や物に向けると前のものは放す）、集中が要る';
      expect(line('5.1')).toBe(`術者の呪文発動能力値の判定と筋力判定の対抗（同じなら術者の負け）、${after}`);
      expect(line('5.2.1')).toBe(`難易度13の筋力セーヴ、${after}`);
    });

    it('says how hard going it is where a spell lies, and how hard to see in', () => {
      const line = (edition: '5.1' | '5.2.1', id: string) => castingOf(words, rulesShelf(edition).spellOf(id)!);
      expect(line('5.1', 'web')).toContain('、範囲は移動困難な地形、範囲は薄く遮られ、目で見つけにくい、集中が要る');
      expect(line('5.1', 'grease')).toContain('、範囲の地面は移動困難な地形');
      expect(line('5.1', 'ice-storm')).toContain('、範囲の地面は使い手の次の手番の終わりまで移動困難な地形');
      expect(line('5.1', 'spirit-guardians')).toContain('、範囲の中では移動速度が半分、');
      expect(line('5.1', 'black-tentacles')).toContain(
        '、範囲の地面は移動困難な地形、捕らえられたまま手番を始めた者はセーヴなしで3d6打撃、'
      );
      expect(line('5.1', 'blade-barrier')).toContain('、壁の中は移動困難な地形、');
      expect(line('5.1', 'wall-of-thorns')).toContain('、通り抜けるには1フィートごとに移動を4フィート使う、');
      expect(line('5.2.1', 'conjure-minor-elementals')).toBe(
        '15フィート以内の相手への攻撃に+2d8酸か冷気か火か電撃、使い手の周囲15フィートの地面は、敵にとって移動困難な地形、集中が要る'
      );
      expect(line('5.1', 'storm-of-vengeance').match(/移動困難/g)).toHaveLength(1);
    });

    it('says which kinds of creature a spell leaves be, or deals with otherwise', () => {
      const lines = (edition: '5.1' | '5.2.1', ...ids: string[]) =>
        ids.map((id) => castingOf(words, rulesShelf(edition).spellOf(id)!));
      expect(lines('5.1', 'cure-wounds', 'hold-monster', 'blight', 'stinking-cloud')).toEqual([
        '人造物かアンデッドには効かない、1d8+3回復',
        'アンデッドには効かない、難易度13の判断力セーヴ、失敗すると麻痺、手番の終わりごとにセーヴを振り直し、成功で解ける、使い手から見える者だけ、集中が要る',
        '人造物かアンデッドには効かない、難易度13の耐久力セーヴ、植物はセーヴが不利、失敗すると8d8壊死、成功で半分、植物にはダイスの最大値、使い手から見える者だけ',
        '半径20フィートの球、毒の効かない者には効かない、難易度13の耐久力セーヴ、失敗するとその手番のアクションを失う、置いた時には何もせず、中で手番を始めた時にセーヴ、強い風で散る、範囲は濃く遮られ、中も向こうも見えない、集中が要る',
      ]);
      expect(lines('5.2.1', 'blight', 'shatter', 'stinking-cloud')).toEqual([
        '難易度13の耐久力セーヴ、植物は振らずに失敗、失敗すると8d8壊死、成功で半分、使い手から見える者だけ',
        '半径10フィートの球、難易度13の耐久力セーヴ、人造物はセーヴが不利、失敗すると3d8轟音、成功で半分',
        '半径20フィートの球、難易度13の耐久力セーヴ、失敗すると毒に侵されている（相手のその手番の終わりまで）、そのあいだはアクションもボーナスアクションも取れない、置いた時には何もせず、中で手番を始めた時にセーヴ、強い風で散る、範囲は濃く遮られ、中も向こうも見えない、集中が要る',
      ]);
      expect(lines('5.1', 'command', 'shatter')).toEqual([
        'アンデッドには効かない、使い手と言葉の通じる者だけ、難易度13の判断力セーヴ、失敗すると相手は使い手のもとへまっすぐ近づく、次の手番の終わりまで、使い手から見える者だけ',
        '半径10フィートの球、難易度13の耐久力セーヴ、人造物か無機物の体の者はセーヴが不利、失敗すると3d8轟音、成功で半分',
      ]);
    });

    it('says of a save a blow asks besides what it deals which kinds it is not asked of', () => {
      const claws = (edition: '5.1' | '5.2.1') =>
        words.line(
          rulesShelf(edition)
            .monster('ghoul')
            .actions!.find(({ name }) => name.startsWith('Claw'))!
        );
      expect([claws('5.1'), claws('5.2.1')]).toEqual([
        '近接命中+4、間合い5フィート、2d4+2斬撃、エルフかアンデッド以外は難易度10の耐久力セーヴ、失敗すると麻痺（1分）、手番の終わりごとにセーヴを振り直し、成功で解ける',
        '近接命中+4、間合い5フィート、1d4+2斬撃、アンデッドかエルフ以外は難易度10の耐久力セーヴ、失敗すると麻痺（相手の次の手番の終わりまで）',
      ]);
    });

    it('says how much a paladin heals by its hands out of its store, and what else the store ends', () => {
      const hands = (edition: '5.1' | '5.2.1', level: number) => {
        const { actions = [], bonus = [] } = adventurerOf('paladin', level, edition);
        return words.line([...actions, ...bonus].find(({ name }) => name === 'Lay on Hands')!);
      };
      expect([hands('5.1', 5), hands('5.2.1', 5), hands('5.2.1', 14)]).toEqual([
        'アンデッドか人造物には効かない、蓄え25から好きな量を回復、5点ずつで病気、毒に侵されているを治す',
        '蓄え25から好きな量を回復、5点ずつで毒に侵されているを治す',
        '蓄え70から好きな量を回復、5点ずつで毒に侵されている、目が見えない、魅了、耳が聞こえない、恐怖、麻痺、朦朧を治す',
      ]);
    });

    /** What a spell of either edition is told to do as it is cast, some way where it has several. */
    const doneBy = (edition: '5.1' | '5.2.1', id: string, way?: string): string => {
      const spell = rulesShelf(edition).spellOf(id)!;
      return castingOf(words, way ? spellInWay(spell, way) : spell);
    };

    it('tells apart by edition what haste, power words and harm do, and what comes after', () => {
      const lines: [string, string, string][] = [
        ['haste', '終わると、次の自分の手番が終わるまで移動もアクションもできない', '無力状態で移動速度0'],
        ['stoneskin', '魔法でない打撃・刺突・斬撃のダメージに抵抗', '打撃、刺突、斬撃に抵抗'],
        ['power-word-stun', 'HP150以下の相手を朦朧にする', 'HPがそれより多ければ、相手は移動できない'],
        ['power-word-kill', 'HP100以下の相手を倒す', 'HPがそれより多ければ、12d12精神'],
        ['harm', '（1時間で戻る。病気を治す手段でも戻る）、HPと最大HPは1未満にならない', '（長い休憩で戻る）、最大HP'],
      ];
      for (const [id, older, newer] of lines) {
        expect(doneBy('5.1', id), id).toContain(older);
        expect(doneBy('5.2.1', id), id).toContain(newer);
        expect(doneBy('5.1', id), id).not.toContain(newer);
      }
    });

    it('tells how one in the power of another is ordered about, or talked into something', () => {
      expect(doneBy('5.1', 'dominate-beast')).toContain('いつでもすることを命じられ');
      expect(doneBy('5.1', 'dominate-beast')).toContain('次の自分の手番の終わりまですべてを決められ');
      expect(doneBy('5.2.1', 'dominate-beast')).toContain('リアクションをさせるには使い手のリアクションも使う');
      expect(doneBy('5.2.1', 'dominate-beast')).not.toContain('すべてを決められ');
      for (const edition of ['5.1', '5.2.1'] as const) {
        for (const id of ['suggestion', 'mass-suggestion']) {
          expect(doneBy(edition, id, 'leave')).toContain('自分の足で遠ざかり、見えなくなると戦いから離れる');
          expect(doneBy(edition, id, 'stop')).toContain('手番には回避だけを行う');
          expect(doneBy(edition, id, 'words')).toContain('告げられた言葉のとおりに行動する（GMが裁き、手で動かす）');
        }
      }
    });

    it('tells what holds one a spell imprisons, and what ends that', () => {
      const ways = ['burial', 'chaining', 'hedged-prison', 'minimus-containment', 'slumber'];
      const [older, newer] = (['5.1', '5.2.1'] as const).map((one) =>
        ways.map((way) => doneBy(one, 'imprisonment', way))
      );
      const shut = [true, false, true, true, false];
      expect(older.map((line) => line.includes('閉じ込められ、戦いから外れる'))).toEqual(shut);
      expect(older.map((line) => line.includes('牢は別の世界にある'))).toEqual([false, false, true, false, false]);
      for (const line of older) {
        expect(line).toContain('同じ使い手のこの呪文が二度と効かない');
        expect(line).toContain('解ける条件を言葉で決めてもよい。');
        expect(line).toContain('同じ形でもう一度唱えると、前に捕らえた相手は自由になる');
      }
      for (const line of newer) {
        expect(line).toContain('解ける条件を言葉で決める。');
        expect(line).not.toContain('もう一度唱えると');
        expect(line).toContain('レベル9以上の「魔法の解除」でだけ終わる');
      }
    });

    it('tells what a double does, and how its caster looks out of it, by the edition', () => {
      const [older, newer] = (['5.1', '5.2.1'] as const).map((one) => doneBy(one, 'mislead'));
      expect(older).toContain('ボーナスアクションで、幻の感覚と自分の感覚を切り替えられる');
      expect(newer).toContain('幻の目と耳でも周りを知る');
      for (const line of [older, newer]) expect(line).toContain('移動速度の2倍まで動かせる');
    });

    it('tells whom spirit guardians spare, what grows back, and what raising the long dead costs', () => {
      expect(doneBy('5.1', 'spirit-guardians')).toContain('唱えたときに見えていた者から、効果を受けない者を選べる');
      expect(doneBy('5.2.1', 'spirit-guardians')).toContain('唱えたときに、効果を受けない者を選べる');
      expect(doneBy('5.1', 'spirit-guardians')).toContain('使い手が悪なら壊死ダメージ');
      expect(doneBy('5.1', 'regenerate', 'regrow')).toContain('失った体の部分があと2分ほどで元に戻る');
      expect(doneBy('5.1', 'regenerate', 'knit')).toMatch(/失った体の部分が元に戻る$/);
      expect(doneBy('5.2.1', 'resurrection')).toContain(
        '死んで1年以上の者を生き返らせると、使い手は長い休憩を終えるまで'
      );
    });

    it('says which conditions heal ends besides what it gives back', () => {
      expect(castingOf(words, rulesShelf('5.1').spellOf('heal')!)).toBe(
        '人造物かアンデッドには効かない、70回復、目が見えない、耳が聞こえないを治す、病気を治す、使い手から見える者だけ'
      );
      expect(castingOf(words, rulesShelf('5.2.1').spellOf('power-word-heal')!)).toBe(
        'HPを全回復、魅了、恐怖、麻痺、毒に侵されている、朦朧を治す、倒れていれば、リアクションですぐに立ち上がれる、使い手から見える者だけ'
      );
    });

    it('says that one frightened by fear flees, and saves only out of the line of sight of the caster', () => {
      for (const edition of ['5.1', '5.2.1'] as const) {
        expect(castingOf(words, rulesShelf(edition).spellOf('fear')!), edition).toBe(
          '30フィートの円錐、難易度13の判断力セーヴ、失敗すると恐怖、毎手番ダッシュして最も安全な道で使い手から離れる、手に持っている物をすべてその場に落とす、使い手を視線の外にして手番を終えるたびにセーヴを振り直し、成功で解ける、集中が要る'
        );
      }
    });

    it('says what a spell adds to blows, grown by its slot, and what a mark does', () => {
      const line = (id: string, level?: number) => castingOf(words, spellOf(id)!, level);
      expect(line('divine-favor')).toBe('手に持つ武器の一撃に+1d4光輝（素手は除く）');
      expect(line('divine-smite')).toBe('次に当てた近接の一撃に+2d8光輝');
      expect(line('divine-smite', 3)).toBe('次に当てた近接の一撃に+4d8光輝');
      expect(line('hex')).toBe(
        'かけた者の攻撃が当たると+1d6壊死、筋力の能力判定が不利、使い手から見える者だけ、印を付けた相手のHPが0になったら、以後の手番のボーナスアクションで別の相手に付け直せる、集中が要る'
      );
      expect(
        words.boon({
          hits: [{ dice: '2', type: 'same' }],
          hitsBy: 'strength',
        })
      ).toBe('近接の一撃に+2');
    });

    it('says what saves a boon helps with, and whom magic does not bind', () => {
      const against: SaveTopic[] = ['poison', 'spell', 'magic', 'turning', 'charmed'];
      expect(words.boon({ savesWellAgainst: against })).toBe('毒、呪文、魔法、退散、魅了に対するセーヴが有利');
      expect(words.boon({ unbound: 'magic' })).toBe(
        '移動困難な地形で遅くならず、魔法で速さを落とされたり麻痺・拘束されたりしない'
      );
    });

    it('says what a spell gives to see, breathe and roll the better by, each book its own way', () => {
      const line = (id: string, edition: RulesEdition = '5.2.1') => castingOf(words, rulesShelf(edition).spellOf(id)!);
      const inWay = (id: string, way: string, edition: RulesEdition = '5.2.1') =>
        castingOf(words, spellInWay(rulesShelf(edition).spellOf(id)!, way));
      expect(line('guidance', '5.1')).toContain('判定1回に+1d4（振った後でも足せる。使うと終わる）');
      expect(line('resistance', '5.1')).toContain('セーヴ1回に+1d4（振った後でも足せる。使うと終わる）');
      expect(inWay('guidance', 'stealth')).toContain('〈隠密〉の判定+1d4');
      expect(inWay('resistance', 'fire')).toContain('火ダメージを受けると1手番に1回、ダメージの合計を1d4減らす');
      expect(line('pass-without-trace')).toMatch(
        /〈隠密〉の判定\+10.*、足跡を残さない.*30フィート以内の、使い手が選んだ者も受ける/
      );
      expect(line('pass-without-trace', '5.1')).toContain('足跡も通った跡も残さず、魔法でなければ追跡されない');
      expect(line('beacon-of-hope')).toMatch(/回復のダイスがすべて最大の目になる.*死亡セーヴが有利/);
      expect(line('see-invisibility')).toMatch(/透明なものが見える.*エーテル界が見える/);
      expect(inWay('enhance-ability', 'con', '5.1')).toContain('この一時HPは終わると失われる');
      expect(inWay('enhance-ability', 'dex', '5.1')).toContain('行動不能でなければ、20フィート以下の落下で傷つかない');
      expect(inWay('enhance-ability', 'str', '5.1')).toContain('運べる重さが2倍になる');
      expect(inWay('enhance-ability', 'str', '5.2.1')).not.toContain('運べる重さ');
      const each = ja('feature.dungeonRun.rules.casting.eachWay');
      expect(['5.1', '5.2.1'].map((one) => line('enhance-ability', one as RulesEdition).includes(each))).toEqual([
        false,
        true,
      ]);
    });

    it('says what a spell guards a friend from, and that a foe is shut away', () => {
      const line = (id: string, level?: number) => castingOf(words, spellOf(id)!, level);
      expect(line('heroism')).toBe('次の状態にならない（恐怖）、手番の始めに使い手の能力修正の一時HP、集中が要る');
      expect(line('freedom-of-movement')).toBe(
        '移動困難な地形で遅くならず、魔法で速さを落とされたり麻痺・拘束されたりしない。' +
          'つかまれても魔法でない拘束を受けても、移動を5フィート使えば抜け出す、歩くのと同じ速さで泳げる'
      );
      expect(line('mind-blank')).toBe(
        '精神ダメージを受けない、次の状態にならない（魅了）、考えも感情も読まれず、魔法で居場所を探られたり遠くから見られたりしない'
      );
      const oldWords = new RulesWords(ja, rulesNames(), rulesShelf('5.1').spellOf, '5.1');
      expect(castingOf(oldWords, rulesShelf('5.1').spellOf('mind-blank')!)).toContain(
        '占術の呪文が効かない（自分や仲間の唱えたものも）'
      );
      expect(line('death-ward')).toBe('HPが0になるとき一度だけHP1で耐える');
      expect(line('maze')).toBe(
        '戦いから外す、手番ごとにアクションを使い、知力〈捜査〉の判定（難易度20）に成功すると戻ってきて呪文が終わる、使い手から見える者だけ、集中が要る'
      );
      const older = rulesShelf('5.1').spellOf('maze')!;
      expect(castingOf(words, older)).toBe(
        '戦いから外す、手番ごとにアクションを使い、知力の判定（難易度20）に成功すると戻ってきて呪文が終わる（ミノタウロスは必ず成功する）、使い手から見える者だけ、集中が要る'
      );
      const banished =
        '難易度13の魅力セーヴ、失敗すると戦いから外す、' +
        '集中を最後まで保つと異形か天上の者か精霊か妖精か悪魔なら別の次元へ送る、使い手から見える者だけ、集中が要る';
      expect([line('banishment'), castingOf(words, rulesShelf('5.1').spellOf('banishment')!)]).toEqual([
        banished,
        banished,
      ]);
      const fail = {
        gone: true as const,
        kindsMore: { kinds: ['fiend' as const], effect: { conditions: [{ is: 'frightened' as const }] } },
      };
      expect(castingOf(words, { ...spellOf('banishment')!, full: undefined, fail })).toBe(
        '難易度13の魅力セーヴ、失敗すると戦いから外す、悪魔なら、さらに恐怖、使い手から見える者だけ、集中が要る'
      );
      expect(line('power-word-stun')).toBe(
        'HP150以下の相手を朦朧にする、手番の終わりごとにセーヴを振り直し、成功で解ける、HPがそれより多ければ、相手は移動できない、使い手の次の手番の始めまで、使い手から見える者だけ'
      );
      expect(line('shining-smite')).toBe(
        '次に当てた近接の一撃に+2d6光輝、当てた相手は呪文の間：攻撃されると有利、明るい光を5フィート放つ、透明の利を受けない、集中が要る'
      );
      expect(words.boon({ heartens: 4 })).toBe('手番の始めに一時HP4');
      expect(line('confusion')).toBe(
        '半径10フィートの球、難易度13の判断力セーヴ、失敗すると相手はリアクション不可。手番の始めにd10を振る（1は無作為な方向へ移動だけ、2〜6は何もしない、7〜8は間合いの誰か1体を近接攻撃、9〜10は自由に動ける）、手番の終わりごとにセーヴを振り直し、成功で解ける、集中が要る'
      );
      expect(line('bane')).toBe(
        '難易度13の魅力セーヴ、失敗すると相手は命中とセーヴ-1d4、使い手から見える者だけ、集中が要る'
      );
      expect(line('irresistible-dance')).toBe(
        '魅了されない者には効かない、難易度13の判断力セーヴ、失敗すると相手は移動できない、攻撃が不利、攻撃されると有利、敏捷力セーヴが不利、アクションを使ってセーヴをやり直せる、魅了、成功すると相手は移動できない、次の手番の終わりまで、使い手から見える者だけ、集中が要る'
      );
      expect(line('dominate-person')).toBe(
        '人型だけ、難易度13の判断力セーヴ、失敗すると魅了、使い手に心を支配され、その側で戦う、使い手は自分の手番に、アクションなしにすることを命じられ、命じられていないあいだは身を守る。リアクションをさせるには使い手のリアクションも使う、傷つくたびにも、セーヴを振り直す、使い手の側と戦っている者はセーヴが有利、使い手から見える者だけ、集中が要る'
      );
    });

    it('says of an area that lies there what it does to those in it, and to those who go about in it', () => {
      const line = (id: string) => castingOf(words, spellOf(id)!);
      expect([line('fog-cloud'), line('silence'), line('spike-growth')]).toEqual([
        '半径20フィートの球、強い風で散る、範囲は濃く遮られ、中も向こうも見えない、集中が要る',
        '半径20フィートの球、中では音が出ず、音は中を通らない、全身が中にいる者は声の要る呪文を唱えられない、轟音ダメージを受けない、耳が聞こえない、集中が要る',
        '半径20フィートの球、中へ、または中を5フィート動くごとに2d4刺突、唱えるところを見ていない者は、そこが危ないと気づかない、範囲の地面は移動困難な地形、集中が要る',
      ]);
    });

    it('says of a quake when it shakes again, when the ground splits, and what comes of the structures there', () => {
      const line = (edition: RulesEdition) => {
        const { spellOf: found } = rulesShelf(edition);
        return castingOf(new RulesWords(ja, rulesNames(), found), found('earthquake')!);
      };
      expect([line('5.1'), line('5.2.1')]).toEqual([
        '半径100フィートの球、難易度13の敏捷力セーヴ、失敗すると転倒、使い手に見える場所にだけ置ける、使い手の手番の終わりごとに、中の者がまたセーヴ、地面に立つ者だけ、唱えた時、集中している者は耐久力セーヴに失敗すると集中が切れる、使い手の次の手番の始めに、幅10フィート・深さ1d10×10フィートの裂け目が1d6本開き、上にいた者は敏捷力セーヴに失敗すると落ちる、建造物は唱えた時と使い手の手番ごとに50打撃を受け、崩れるとそばの者は敏捷力セーヴに失敗して5d6打撃と転倒、がれきに埋まる（難易度20の筋力〈運動〉で脱出）、成功で半分、範囲の地面は移動困難な地形、集中が要る',
        '半径100フィートの球、難易度13の敏捷力セーヴ、失敗すると転倒、呪文への集中が切れる、使い手に見える場所にだけ置ける、使い手の手番の終わりごとに、中の者がまたセーヴ、地面に立つ者だけ、唱えた手番の終わりに、幅10フィート・深さ1d10×10フィートの裂け目が1d6本開き、上にいた者は敏捷力セーヴに失敗すると落ちる、建造物は唱えた時と使い手の手番ごとに50打撃を受け、崩れるとそばの者は敏捷力セーヴに失敗して12d6打撃と転倒、がれきに埋まる（難易度20の筋力〈運動〉で脱出）、成功で半分、範囲の地面は移動困難な地形、集中が要る',
      ]);
    });

    it('says at how many places a spell is put and how those lie, and how healing is divided', () => {
      const line = (edition: RulesEdition, id: string) => {
        const { spellOf: found } = rulesShelf(edition);
        return castingOf(new RulesWords(ja, rulesNames(), found), found(id)!);
      };
      expect(line('5.1', 'fire-storm')).toContain(
        '一辺10フィートの立方体を10個まで、どれもほかの1つと面で接するように置く'
      );
      expect(line('5.2.1', 'fire-storm')).toContain(
        '一辺10フィートの立方体を10個まで、どれもほかの1つに接するように置く'
      );
      for (const edition of ['5.1', '5.2.1'] as const) {
        expect(line(edition, 'meteor-swarm')).toContain(
          '半径40フィートの球を、別々の4つの点に（2つ以上に入っても1度だけ）'
        );
        expect(line(edition, 'mass-heal')).toContain('見える者を何人でも選び、合わせて700点の回復を好きなように分ける');
        expect(line(edition, 'mass-cure-wounds')).not.toContain('合わせて');
      }
    });

    it('says how what goes off later waits, and what comes of touching, throwing and freezing', () => {
      const line = (edition: RulesEdition, id: string) => {
        const { spellOf: found } = rulesShelf(edition);
        return castingOf(new RulesWords(ja, rulesNames(), found), found(id)!);
      };
      const bead = [
        '使い手の手番が終わるたびにダメージが1d6増える',
        '触れた者は敏捷力セーヴを行い、失敗すると爆発する',
      ];
      const [older, newer] = (['5.1', '5.2.1'] as const).map((edition) => line(edition, 'delayed-blast-fireball'));
      for (const part of bead) expect([older.includes(part), newer.includes(part)]).toEqual([true, true]);
      expect([older.includes('解呪されても爆発する'), newer.includes('解呪されても爆発する')]).toEqual([false, true]);
      const globes = (['5.1', '5.2.1'] as const).map((edition) => line(edition, 'freezing-sphere'));
      for (const globe of globes)
        expect(globe).toContain(
          '球を手元に残せば、40フィートまで投げて落ちた所で爆発させられる。手渡しても下に置いてもよく、1分後に爆発する'
        );
      expect(globes[0]).toContain('30フィート四方の水が1分間凍る。水面を泳いでいた者は氷に閉じ込められ、');
      expect(globes[1]).toContain('水面を泳いでいた者は氷に閉じ込められて拘束状態になり、');
    });

    it('says what a spell that brings on a storm has of the sky, where that is told of it', () => {
      const line = (edition: RulesEdition, id: string) => {
        const { spellOf: found } = rulesShelf(edition);
        return castingOf(new RulesWords(ja, rulesNames(), found), found(id)!);
      };
      const [older, newer] = (['5.1', '5.2.1'] as const).map((edition) => line(edition, 'call-lightning'));
      expect([older, newer].map((said) => said.includes('空のない場所では唱えられない'))).toEqual([true, false]);
      expect([older, newer].map((said) => said.includes('屋外の嵐の中で唱えると、ダメージが1d10増える'))).toEqual([
        true,
        true,
      ]);
      expect(line('5.2.1', 'storm-of-vengeance')).toContain('選んだ相手か物、合わせて6つに');
    });

    it('says what a spell of light or darkness puts up, sheds or darkens, and the spells it ends', () => {
      const line = (id: string, level?: number) => castingOf(words, spellOf(id)!, level);
      expect(line('dancing-lights')).toBe(
        '光を4つまで、どれもほかの光から20フィート以内に置く、10フィートまで薄暗い光を放つ、以後、ボーナスアクションで60フィートまで動かせる、集中が要る'
      );
      expect(line('daylight')).toBe(
        '明るい光を60フィート、その先60フィートまで薄暗い光を放つ、光は陽光、重なった3レベル以下の闇の呪文を消す'
      );
      expect(castingOf(words, rulesShelf('5.1').spellOf('daylight')!)).not.toContain('陽光');
      const older = (id: string) => castingOf(words, rulesShelf('5.1').spellOf(id)!);
      expect(line('faerie-fire')).toBe(
        '一辺20フィートの立方体、難易度13の敏捷力セーヴ、失敗すると相手は見えていれば攻撃されると有利、10フィートまで薄暗い光を放つ、透明の利を受けない、集中が要る'
      );
      expect(line('starry-wisp')).toBe(
        '遠隔命中+5、射程60フィート、1d8光輝、相手は10フィートまで薄暗い光を放つ、透明の利を受けない、使い手の次の手番の終わりまで'
      );
      expect(older('guiding-bolt')).toBe(
        '遠隔命中+5、射程120フィート、4d6光輝、相手は次に攻撃されると有利、その場をほの暗い光で照らす、使い手の次の手番の終わりまで'
      );
      expect(older('branding-smite')).toBe(
        '次に当てた武器の一撃に+2d6光輝、当てた相手は呪文の間：5フィートまで薄暗い光を放つ、透明の利を受けない、集中が要る'
      );
      expect(line('moonbeam')).toBe(
        '半径5・高さ40フィートの円柱、難易度13の耐久力セーヴ、失敗すると2d10光輝、成功で半分、以後、アクションで60フィートまで動かせる、その場をほの暗い光で照らす、集中が要る'
      );
      expect(line('flaming-sphere')).toContain('明るい光を20フィート、その先20フィートまで薄暗い光を放つ');
      expect(words.boon({ sheds: { fills: 'bright' } })).toBe('その場を明るい光で照らす');
      expect(words.boon({ gleams: { bright: 10, dim: 10 } })).toBe(
        '明るい光を10フィート、その先10フィートまで薄暗い光を放つ'
      );
      expect(words.boon({ gleams: { bright: 0, dim: 0 } })).toBe('自分の放つ光も見えなくなる');
      expect(line('darkness')).toBe(
        '半径15フィートを、暗視でも見通せない魔法の闇で覆う、重なった2レベル以下の光の呪文を消す、集中が要る'
      );
    });

    it('says what a spell arms its caster with, what comes again with the action, and what ends as it does', () => {
      const line = (id: string, level?: number) => castingOf(words, spellOf(id)!, level);
      const older = (id: string, way?: string) => castingOf(words, spellInWay(rulesShelf('5.1').spellOf(id)!, way));
      expect([
        line('flame-blade'),
        older('flame-blade'),
        line('produce-flame'),
        older('produce-flame', 'hurl'),
        older('produce-flame', 'hold'),
        line('vampiric-touch'),
        line('call-lightning'),
        castingOf(words, spellInWay(spellOf('fire-shield')!, 'chill')),
      ]).toEqual([
        '近接命中+5、間合い5フィート、3d6火、明るい光を10フィート、その先10フィートまで薄暗い光を放つ、唱えると手に現れ、アクションで攻撃できる、集中が要る',
        '近接命中+5、間合い5フィート、3d6火、明るい光を10フィート、その先10フィートまで薄暗い光を放つ、唱えると手に現れ、アクションで攻撃できる、集中が要る',
        '遠隔命中+5、射程60フィート、1d8火、明るい光を20フィート、その先20フィートまで薄暗い光を放つ、唱えると手に現れ、アクションで攻撃できる',
        '遠隔命中+5、射程30フィート、1d8火',
        '遠隔命中+5、射程30フィート、1d8火、明るい光を10フィート、その先10フィートまで薄暗い光を放つ、唱えると手に現れ、アクションで攻撃できる、攻撃すると呪文が終わる',
        '近接命中+5、間合い5フィート、3d6壊死、以後の手番ごとに、アクションでもう一度行える、集中が要る',
        '点から5フィート以内、難易度13の敏捷力セーヴ、失敗すると3d10電撃、成功で半分、使い手に見える場所にだけ置ける、屋外の嵐の中で唱えると、ダメージが1d10増える、以後の手番ごとに、アクションでもう一度行える、集中が要る',
        '火に抵抗、明るい光を10フィート、その先10フィートまで薄暗い光を放つ、近くから当てた相手に2d8ダメージ',
      ]);
    });

    it('says what an aura lays on those it is laid on or on those of its side in it, and the light it sheds', () => {
      const older = castingOf(words, rulesShelf('5.1').spellOf('holy-aura')!);
      expect([castingOf(words, spellOf('holy-aura')!), older]).toEqual([
        '周囲30フィートの中にいる味方は：同じ加護を持たない者から攻撃されると不利、セーヴがすべて有利、悪魔かアンデッドが近くから当てると閃光が走り、耐久力セーヴに失敗すると目が見えない（相手の次の手番の終わりまで）、集中が要る',
        '同じ加護を持たない者から攻撃されると不利、セーヴがすべて有利、5フィートまで薄暗い光を放つ、悪魔かアンデッドが近くから当てると閃光が走り、耐久力セーヴに失敗すると目が見えない、集中が要る',
      ]);
    });

    it('says what darkness a creature wraps itself in, and what light it puts out or no light shines into', () => {
      const older = castingOf(words, rulesShelf('5.1').spellOf('darkness-aura')!);
      expect([castingOf(words, spellOf('darkness-aura')!), older]).toEqual([
        '半径15フィートを、暗視でも見通せない魔法の闇で覆う、どんな光でも照らせない、集中が要る',
        '半径15フィートを、暗視でも見通せない魔法の闇で覆う、重なった2レベル以下の光の呪文を消す、集中が要る',
      ]);
    });

    it('says what the blows of a priest of the older rules deal more in the turn it calls on its god', () => {
      const { spellOf: older } = rulesShelf('5.1');
      expect(castingOf(new RulesWords(ja, rulesNames(), older), older('divine-eminence')!)).toBe(
        '近接の一撃に+3d6光輝、この手番の終わりまで'
      );
    });

    it('says what keeps creatures, spells or all magic off, by each of the books', () => {
      const both = (id: string): string[] =>
        (['5.1', '5.2.1'] as const).map((edition) => castingOf(words, rulesShelf(edition).spellOf(id)!));
      const shell =
        '周囲10フィート、人造物かアンデッドでない者は縁を越えられず、縁の向こうへ手も届かない（呪文・遠隔武器・間合いの長い武器は通る）。使い手が動いて誰かに縁を越えさせると、呪文は終わる、集中が要る';
      const field =
        '周囲10フィート、中では呪文も魔法の品も働かず、外の魔法も中へ届かない。掛かっている魔法は中にいる間だけ止まり、残り時間は減り続ける。瞬間移動での出入りもできない、集中が要る';
      expect([both('antilife-shell'), both('antimagic-field'), both('globe-of-invulnerability')]).toEqual([
        [shell, shell],
        [field, field],
        [
          '周囲10フィート、外から唱えられた5レベル以下の呪文は、高い呪文枠で唱えられても中に効かない（呪文枠が6レベルより1つ上がるごとに、防ぐレベルも1つ上がる）、置いた場所に残り、使い手と一緒には動かない、集中が要る',
          '周囲10フィート、外から唱えられた5レベル以下の呪文は中に効かない（呪文枠が6レベルより1つ上がるごとに、防ぐレベルも1つ上がる）、置いた場所に残り、使い手と一緒には動かない、集中が要る',
        ],
      ]);
    });

    it('says what the caster of a spell against those from beyond may end it to do', () => {
      const beyond = '天上の者か精霊か妖精か悪魔かアンデッド';
      const [older, newer] = (['5.1', '5.2.1'] as const).map((edition) =>
        castingOf(words, rulesShelf(edition).spellOf('dispel-evil-and-good')!)
      );
      const frees = `後の手番のアクションで「5フィート以内の1体、${beyond}による魅了か恐怖を治す、取り憑いたものを体から追い出す」`;
      const home = `${beyond}だけ、難易度13の魅力セーヴ、失敗すると別の次元へ送る」、使うと呪文が終わる、集中が要る`;
      expect([older, newer]).toEqual([
        `${beyond}に攻撃されると不利、${frees}、後の手番のアクションで「近接呪文攻撃を当てた相手に、${home}`,
        `${beyond}に攻撃されると不利、${frees}、後の手番のアクションで「5フィート以内の1体、${home}`,
      ]);
    });

    it('says whom a circle keeps out or in, how a wave goes on, and what spells of hours do', () => {
      const cast = (id: string, way?: string, edition: '5.1' | '5.2.1' = '5.2.1'): string =>
        castingOf(words, spellInWay(rulesShelf(edition).spellOf(id)!, way));
      const beyond = '天上の者か精霊か妖精か悪魔かアンデッド';
      const later = [2, 3, 4, 5, 6]
        .map(
          (turn) =>
            `${turn}手番目（範囲と通り道にいる超大型以下の全員に難易度13の筋力セーヴ、失敗すると${7 - turn}d10打撃）`
        )
        .join('、');
      expect([
        cast('magic-circle', 'keeps-out'),
        cast('magic-circle', 'keeps-in', '5.1'),
        cast('tsunami', 'wave-150x25'),
        cast('foresight'),
        cast('foresight', undefined, '5.1'),
        cast('regenerate'),
        cast('goodberry'),
      ]).toEqual([
        `半径10・高さ20フィートの円柱、${beyond}のうち選んだ種別の者は、自分から中へ入れない（瞬間移動や別の次元からは魅力セーヴに成功すれば入れる）。中にいる者への攻撃は不利になり、中の者を魅了・恐怖・憑依できない、使い手に見える場所にだけ置ける`,
        `半径10・高さ20フィートの円柱、${beyond}のうち選んだ種別の者は、自分から外へ出られない（瞬間移動や別の次元へは魅力セーヴに成功すれば出られる）。中から外の者への攻撃は不利になり、外の者を魅了・恐怖・憑依できない、使い手に見える場所にだけ置ける`,
        `長さ150・高さ300・厚さ25フィートまでの水の壁、難易度13の筋力セーヴ、失敗すると6d10打撃、成功で半分、使い手の後の手番の始めごとに、中の者ごと使い手から50フィート遠ざかり、その手番の終わりに50フィート低くなる（高さがなくなると終わる）。中は水中で、自分の手番に筋力〈運動〉判定（難易度13）に成功しないと動けない、${later}、集中が要る`,
        '攻撃が有利、攻撃されると不利、セーヴがすべて有利、能力判定がすべて有利',
        '攻撃が有利、攻撃されると不利、セーヴがすべて有利、能力判定がすべて有利、不意を打たれない',
        '4d8+15回復、手番の始めごとにHPが1回復、失った体の部分があと2分ほどで元に戻る',
        '1個食べるごとにHPが1回復する木の実が10個',
      ]);
    });

    it('says whom a spell dazzles, calms, takes up and holds in the air', () => {
      const both = (id: string): string[] =>
        (['5.1', '5.2.1'] as const).map((edition) => castingOf(words, rulesShelf(edition).spellOf(id)!));
      const calmed = (by: string): string =>
        '半径20フィートの球、人型だけ、難易度13の魅力セーヴ、使い手の側の者は振らずに受けられる、' +
        `失敗すると対象ごとに選ぶ：魅了と恐怖を抑えて効かなくする／使い手の側への敵意をなくす（${by}のを見ると戻る）、集中が要る`;
      const held =
        '難易度13の耐久力セーヴ、使い手の側の者は振らずに受けられる、失敗すると最大20フィートまで持ち上げて宙に留める。' +
        '以後は毎手番20フィートまで上げ下げできる、使い手から見える者だけ、以後の手番ごとに、アクションでもう一度行える、集中が要る';
      expect([both('color-spray')[0], ...both('calm-emotions'), ...both('enthrall'), ...both('levitate')]).toEqual([
        '15フィートの円錐、HPの低い順に、合計6d10ぶんを、使い手の次の手番の始めまで盲目にする（目の見えない者は除く）',
        calmed('攻撃されるか、害を受けるか、仲間が害を受ける'),
        calmed('ダメージを受けるか、仲間がダメージを受ける'),
        '周囲60フィート、範囲の中の選んだ者だけ、魅了されない者には効かない、使い手の声が聞こえる者だけ、難易度13の判断力セーヴ、失敗すると相手は使い手のほかの者に気づく判断〈知覚〉判定が不利（使い手の声が聞こえなくなるまで）、行動不能になるか死ぬと終わる、使い手の側と戦っている者はセーヴが有利、使い手から見える者だけ',
        '周囲60フィート、範囲の中の選んだ者だけ、難易度13の判断力セーヴ、使い手と戦っている者は振らずに成功、失敗すると相手は〈知覚〉の判定-10、使い手から見える者だけ、集中が要る',
        `中型以下の相手だけ、${held}`,
        held,
      ]);
    });

    it('says what glows, what haunts a mind, what holds one at a time and what keeps watch', () => {
      const both = (id: string): string[] =>
        (['5.1', '5.2.1'] as const).map((edition) => castingOf(words, rulesShelf(edition).spellOf(id)!));
      const inWay = (id: string, way: string): string => castingOf(words, spellInWay(spellOf(id)!, way));
      expect([
        ...both('heat-metal'),
        inWay('phantasmal-force', ''),
        inWay('conjure-elemental', 'of-water'),
        ...both('faithful-hound'),
      ]).toEqual([
        'セーヴはできない、2d8火、着ている鎧・盾か持っている武器のうち、金属の物1つを選んで熱する。ダメージを受けた者は耐久力セーヴに失敗すると武器を落とし、落とさなければ使い手の次の手番の始めまで攻撃と能力判定が不利、使い手から見える者だけ、以後の手番ごとに、ボーナスアクションでもう一度行える、集中が要る',
        'セーヴはできない、2d8火、着ている鎧・盾か持っている武器のうち、金属の物1つを選んで熱する。ダメージを受けた者は耐久力セーヴに失敗すると武器を落とし、落とさなければ使い手の次の手番の始めまで攻撃と能力判定が不利、使い手から見える者だけ、以後の手番ごとに、相手が60フィート以内にいれば、ボーナスアクションでもう一度行える、集中が要る',
        '難易度13の知力セーヴ、失敗すると使い手の手番の始めごとに2d8精神、本人がアクションで調べて幻だと見破れる（知力〈捜査〉判定・難易度はセーヴと同じ）、幻は唱えた時に使い手が選んだ場所に留まり（一辺10フィート）、そこから5フィート以内にいる間だけ傷つく、使い手から見える者だけ、集中が要る',
        '点から5フィート以内、難易度13の敏捷力セーヴ、失敗すると8d8冷気、拘束、手番の始めごとに敏捷力セーヴ、成功で解け、失敗するたびに4d8冷気、使い手から見える者だけ、置いた時には何もせず、中へ入った時か中で手番を始めた時にセーヴ、誰か1体を捕らえている間は、ほかの者にはセーヴを求めない、入った時に求めるのは、霊のいる空間へ入った者だけ、セーヴを強いるかどうかは、敵ごとに使い手が決める、集中が要る',
        '点から5フィート以内、使い手に見える場所にだけ置ける、30フィート以内に小型以上の敵が来ると激しく吠え、味方は不意を打たれない、使い手が100フィートより遠くへ離れると終わる、以後の手番の始めごとに（選んだ1体に呪文攻撃、命中すると4d8刺突）',
        '点から5フィート以内、使い手に見える場所にだけ置ける、以後、アクションで30フィートまで動かせる、30フィート以内に小型以上の敵が来ると激しく吠え、味方は不意を打たれない、使い手が300フィートより遠くへ離れると終わる、以後の手番の始めごとに（選んだ1体に難易度13の敏捷力セーヴ、失敗すると4d8力場）',
      ]);
    });

    it('says what the image and the sound of something that is not there come to', () => {
      const both = (id: string): string[] =>
        (['5.1', '5.2.1'] as const).map((edition) => castingOf(words, rulesShelf(edition).spellOf(id)!));
      const inWay = (id: string, way: string): string => castingOf(words, spellInWay(spellOf(id)!, way));
      expect([
        inWay('minor-illusion', 'image'),
        inWay('minor-illusion', 'sound'),
        ...both('silent-image'),
        ...both('major-image'),
      ]).toEqual([
        '一辺5フィートの立方体、像だと見破っていない者には、中も向こうも見えない。触れた（中へ入った・像を重ねられた）者は見破り、アクションで調べて、呪文の難易度の知力〈捜査〉判定に成功した者も見破る',
        '一辺5フィートの立方体、好きな音が鳴り続ける。アクションで調べて、呪文の難易度の知力〈捜査〉判定に成功した者は、幻だと見破る',
        '一辺15フィートの立方体、像だと見破っていない者には、中も向こうも見えない。触れた（中へ入った・像を重ねられた）者は見破り、アクションで調べて、呪文の難易度の知力〈捜査〉判定に成功した者も見破る、以後、アクションで、使い手から60フィート以内のどこへでも動かせる、集中が要る',
        '一辺15フィートの立方体、像だと見破っていない者には、中も向こうも見えない。触れた（中へ入った・像を重ねられた）者は見破り、アクションで調べて、呪文の難易度の知力〈捜査〉判定に成功した者も見破る、以後、アクションで、使い手から60フィート以内のどこへでも動かせる、集中が要る',
        '一辺20フィートの立方体、使い手に見える場所にだけ置ける、像だと見破っていない者には、中も向こうも見えない。触れた（中へ入った・像を重ねられた）者は見破り、アクションで調べて、呪文の難易度の知力〈捜査〉判定に成功した者も見破る、以後、アクションで、使い手から120フィート以内のどこへでも動かせる、動かせるのは、使い手がその距離の中にいる間だけ、集中が要る',
        '一辺20フィートの立方体、使い手に見える場所にだけ置ける、像だと見破っていない者には、中も向こうも見えない。触れた（中へ入った・像を重ねられた）者は見破り、アクションで調べて、呪文の難易度の知力〈捜査〉判定に成功した者も見破る、以後、アクションで、使い手から120フィート以内のどこへでも動かせる、動かせるのは、使い手がその距離の中にいる間だけ、集中が要る',
      ]);
    });

    it('says where down is up, and what water is made to do and whom a whirlpool catches', () => {
      expect(castingOf(words, spellOf('reverse-gravity')!)).toBe(
        '半径50・高さ100フィートの円柱、中では上下が逆になり、つながれていない者は100フィートの高さまで上へ落ちて、呪文が終わると落ちてくる。その前に天井があれば、床へ落ちたときと同じようにぶつかり、天井の上を歩ける。壁などつかまる物が届く所にある者は敏捷力セーヴに成功すると落ちない、集中が要る'
      );
      const again = '以後の手番ごとに、アクションでもう一度行える、集中が要る';
      const cube = '一辺100フィートの立方体';
      const sized = '範囲の一辺は5フィート刻みで小さくできる';
      const whirls = '50フィート四方・深さ25フィート以上の水に渦ができ、25フィート以内の水中の者を10フィート引き寄せる';
      const bound = '拘束（アクションの筋力〈運動〉判定で脱出、難易度はセーヴと同じ）';
      const water = (edition: '5.1' | '5.2.1', way?: string): string =>
        castingOf(words, spellInWay(rulesShelf(edition).spellOf('control-water')!, way));
      expect([water('5.2.1'), water('5.1', 'flood'), water('5.1', 'whirlpool'), water('5.2.1', 'whirlpool')]).toEqual([
        `${cube}、範囲の水に次のどれかを起こす（水位が最大20フィート上がる / 水が割れて底が現れる（やめると、次の1ラウンドをかけて元の深さに戻る） / 流れる水を好きな向きへ動かす / ${whirls}）、${sized}、${again}`,
        `${cube}、水位が最大20フィート上がり、岸の乾いた地面にもあふれる、${sized}、${again}`,
        `${cube}、${whirls}、${sized}、難易度13の筋力セーヴ、失敗すると2d8打撃、${bound}、成功で半分、置いた時には何もせず、中へ入った時か中で手番を始めた時にセーヴ、${again}`,
        `${cube}、${whirls}、範囲の一辺は50フィートまで、5フィート刻みで小さくできる、${bound}、難易度13の筋力セーヴ、失敗すると2d8打撃、成功で半分、置いた時には何もせず、中へ入った時か中で手番を終えた時にセーヴ、${again}`,
      ]);
    });

    it('says how what a spell sends out goes on and strikes, and what spirits about one or in a place ask of whom', () => {
      const line = (edition: RulesEdition, id: string) => castingOf(words, rulesShelf(edition).spellOf(id)!);
      const strikes = '選んだ場所に現れ、そこから5フィート以内の1体を打つ、以後の手番ごとに、ボーナスアクションで';
      expect(line('5.1', 'spiritual-weapon')).toBe(
        `近接命中+5、間合い5フィート、1d8力場、${strikes}20フィートまで動かして、また打てる`
      );
      expect(line('5.2.1', 'spiritual-weapon')).toMatch(/また打てる、集中が要る$/);
      expect(line('5.1', 'arcane-sword')).toContain(`${strikes}、見える場所へ20フィートまで動かして、また打てる`);
      expect(line('5.2.1', 'arcane-sword')).toContain(`${strikes}、見える場所へ30フィートまで動かして、また打てる`);
      expect(line('5.2.1', 'conjure-fey')).toContain(
        `${strikes}、30フィート以内の見える空いた場所へ瞬間移動させて、また打てる、恐れる相手は、使い手と、現れたものの両方`
      );
      expect(line('5.2.1', 'conjure-animals')).toContain(
        '以後、使い手が手番に移動したら、何も使わず30フィートまで一緒に動かせる、動かす先は、使い手に見える空いた場所だけ、セーヴを強いるかどうかは、敵ごとに使い手が決める、使い手は、そこから5フィート以内にいる間、筋力セーヴが有利'
      );
      expect(line('5.2.1', 'conjure-woodland-beings')).toContain('続く間、使い手はボーナスアクションで離れる');
      expect(line('5.2.1', 'conjure-celestial')).toContain(
        '使い手は、中に見える1体ごとに、セーヴを求めるか、かわりに4d12+3回復させるかを選ぶ。入ってきた者、中で手番を終えた者、動いて重なった者にも、1体につき手番ごとに1回'
      );
      expect(line('5.2.1', 'aura-of-life')).toBe(
        '周囲30フィートの中にいる味方は：壊死に抵抗、最大HPが減らされない、HP0で手番を始めるとHPが1回復、集中が要る'
      );
    });

    it('says how berries go from hand to hand', () => {
      const berries = { name: '', text: '', kind: 'berries' } as const;
      expect([
        words.line({ ...berries, berries: 'gives', range: 5 }),
        words.line({ ...berries, berries: 'takes' }),
      ]).toEqual([
        '手の中の木の実を、5フィート以内の味方に好きな数だけ渡す',
        'すぐそばの、自分では動けない味方の木の実をすべて取る',
      ]);
    });

    it('says what no wind lets by, and how hard it strikes by either book', () => {
      const line = (edition: RulesEdition) => castingOf(words, rulesShelf(edition).spellOf('wind-wall')!);
      const stops =
        '向こうの者への矢・ボルト・投げた武器など普通の飛び道具は必ず外れる（巨人の投げる岩などは別）。飛んでいる小型以下の者と、気体の姿の者は通り抜けられず、霧や煙などの気体も越えない、難易度13の筋力セーヴ、失敗すると';
      expect(line('5.1')).toContain(`${stops}3d8打撃、成功で半分`);
      expect(line('5.2.1')).toContain(`${stops}4d8打撃、成功で半分`);
    });

    it('says what a holy nimbus sheds, burns and wards from', () => {
      const older = castingOf(words, rulesShelf('5.1').spellOf('holy-nimbus-10')!);
      expect([castingOf(words, spellOf('holy-nimbus-12')!), older]).toEqual([
        '明るい光を30フィート放つ、光は陽光、悪魔かアンデッドが強いるセーヴに有利、周囲30フィートで手番を始めた敵に12光輝',
        '明るい光を30フィート、その先30フィートまで薄暗い光を放つ、光は陽光、悪魔かアンデッドの呪文へのセーヴに有利、周囲30フィートで手番を始めた敵に10光輝',
      ]);
    });

    it('says what harms one later, and how one a spell holds breaks loose or is pulled out by another', () => {
      const older = rulesShelf('5.1');
      const toldBy = (of: typeof spellOf, id: string): string[] =>
        castingOf(new RulesWords(ja, rulesNames(), of), of(id) ?? expect.fail(`no ${id}`)).split('、');
      expect(toldBy(spellOf, 'acid-arrow').slice(-3)).toEqual([
        '4d4酸',
        '相手の次の手番の終わりに2d4酸',
        '外れても半分',
      ]);
      expect(toldBy(spellOf, 'ensnaring-strike').slice(1, 4)).toEqual([
        '失敗すると拘束（アクションの筋力〈運動〉判定で脱出',
        '難易度はセーヴと同じ',
        '5フィート以内の者も試せる）',
      ]);
      expect(toldBy(older.spellOf, 'black-tentacles')).toContain('拘束（アクションの筋力か敏捷力判定で脱出');
    });

    it('says what a storm of vengeance does on each of its turns, and what its area is from its fifth', () => {
      const older = castingOf(words, rulesShelf('5.1').spellOf('storm-of-vengeance')!);
      const turns = (acid: string, last: string) =>
        `2手番目（範囲の全員と物に${acid}酸）、3手番目（選んだ相手か物、合わせて6つに難易度13の敏捷力セーヴ、失敗すると10d6電撃、成功で半分）、` +
        `4手番目（範囲の全員に2d6打撃）、5〜10手番目（範囲の全員に1d6冷気、以後、範囲は移動困難、濃く遮られる、強い風が吹く、` +
        `武器の遠隔攻撃ができない${last}）、集中が要る`;
      expect([castingOf(words, spellOf('storm-of-vengeance')!), older]).toEqual([
        `半径300フィートの球、難易度13の耐久力セーヴ、失敗すると2d6轟音、耳が聞こえない、${turns('4d6', '')}`,
        `半径360フィートの球、難易度13の耐久力セーヴ、失敗すると2d6轟音、耳が聞こえない（5分）、使い手に見える場所にだけ置ける、${turns(
          '1d6',
          '、集中している者は難易度10の耐久力セーヴ、失敗で集中が切れる'
        )}`,
      ]);
      const still = castingOf(words, { ...spellOf('storm-of-vengeance')!, wind: undefined });
      expect([still.includes('濃く遮られる'), still.includes('強い風が吹く')]).toEqual([true, false]);
    });

    it('says what each ray a die picks for a prismatic spray does, and how what it lays is saved against later', () => {
      const older = rulesShelf('5.1').spellOf;
      const rays = (dice: string) =>
        '60フィートの円錐、難易度13の敏捷力セーヴ、目標ごとにd8を振り、' +
        [
          ['赤', '火'],
          ['橙', '酸'],
          ['黄', '電撃'],
          ['緑', '毒'],
          ['青', '冷気'],
        ]
          .map(([colour, kind], at) => `${at + 1}なら${colour}（失敗すると${dice}${kind}、成功で半分）、`)
          .join('') +
        '6なら藍（失敗すると拘束、手番の終わりごとに耐久力セーヴ、成功3回で解け、失敗3回で石化に変わる）、' +
        '7なら紫（失敗すると目が見えない、使い手の次の手番の始めに判断力セーヴ、成功で解け、失敗すると解けて別の次元へ送る）、' +
        '8なら光線2本（8は振り直す）';
      expect([castingOf(words, spellOf('prismatic-spray')!), castingOf(words, older('prismatic-spray')!)]).toEqual([
        rays('12d6'),
        rays('10d6'),
      ]);
      const held =
        '手番の終わりごとに耐久力セーヴ、成功3回で呪文が終わり、失敗3回で石化に変わる、集中を最後まで保つと石化、使い手から見える者だけ、集中が要る';
      expect([castingOf(words, spellOf('flesh-to-stone')!), castingOf(words, older('flesh-to-stone')!)]).toEqual([
        `難易度13の耐久力セーヴ、人造物は振らずに成功、失敗すると拘束、成功すると相手は移動できない、使い手の次の手番の始めまで、${held}`,
        `難易度13の耐久力セーヴ、失敗すると拘束、${held}`,
      ]);
    });

    it('tells a contagion, what it lays and how three saves decide it, and what ends a poison', () => {
      const older = rulesShelf('5.1').spellOf;
      const inWay = (spell: Spell, way: string) => castingOf(words, spellInWay(spell, way));
      expect([
        inWay(older('contagion')!, 'blinding-sickness'),
        inWay(older('contagion')!, 'flesh-rot'),
        inWay(older('contagion')!, 'slimy-doom'),
        inWay(spellOf('contagion')!, 'wis'),
        castingOf(words, older('protection-from-poison')!),
        castingOf(words, spellOf('protection-from-poison')!),
      ]).toEqual([
        '近接命中+5、間合い5フィート、「病気」のあいだは目が見えない、相手は病気になる、判断力の能力判定が不利、判断力セーヴが不利、手番の終わりごとに耐久力セーヴ、成功3回で呪文が終わり、失敗3回で以後はセーヴなしで続く',
        '近接命中+5、間合い5フィート、相手は病気になる、魅力の能力判定が不利、すべてのダメージに脆弱、手番の終わりごとに耐久力セーヴ、成功3回で呪文が終わり、失敗3回で以後はセーヴなしで続く',
        '近接命中+5、間合い5フィート、相手は病気になる、耐久力の能力判定が不利、耐久力セーヴが不利、ダメージを受けるたびに次の手番の終わりまで朦朧、手番の終わりごとに耐久力セーヴ、成功3回で呪文が終わり、失敗3回で以後はセーヴなしで続く',
        '難易度13の耐久力セーヴ、失敗すると11d8壊死、毒に侵されている（治す手段を受けても、同じセーヴに成功しなければ続く）、「毒に侵されている」のあいだは相手は判断力セーヴが不利、手番の終わりごとに耐久力セーヴ、成功3回で呪文が終わり、失敗3回で以後はセーヴなしで続く',
        '毒に侵されているを治す、解けるのは1つだけ、毒に抵抗、毒に侵されているに対するセーヴが有利',
        '毒に侵されているを治す、毒に抵抗、毒に侵されているに対するセーヴが有利',
      ]);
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

  describe('what a monster does', () => {
    function lineOf(edition: '5.1' | '5.2.1', monster: string, name: string, part?: 'legendary'): string {
      const { actions = [], bonus = [], reactions = [], legendary = [] } = rulesShelf(edition).monster(monster);
      const among = part ? legendary : [...actions, ...bonus, ...reactions, ...legendary];
      return words.line(among.find((one) => one.name === name) ?? expect.fail(`no ${name}`));
    }

    it('says how hard what holds one is to break, or what of its own holds one', () => {
      const own = '壊せば解ける：AC10・HP5・火に脆弱';
      expect(lineOf('5.1', 'ettercap', 'Web')).toContain(`${own}・打撃と毒と精神は効かない`);
      expect(lineOf('5.2.1', 'giant-spider', 'Web')).toContain(`${own}・毒と精神は効かない`);
      expect(lineOf('5.1', 'roper', 'Tendril')).toContain('巻きひげを壊せば解ける');
      expect(lineOf('5.2.1', 'erinyes', 'Entangling Rope')).toContain('魔法の縄を壊せば解ける');
    });
    const FREED = '手番の終わりごとにセーヴを振り直し、成功で解ける';
    const REST = '長い休憩で戻る';

    it('is told with what it leaves on one that goes on, and what lies under what all at once', () => {
      expect([
        lineOf('5.1', 'constrictor-snake', 'Constrict'),
        lineOf('5.1', 'pit-fiend', 'Bite'),
        lineOf('5.1', 'bearded-devil', 'Glaive'),
        lineOf('5.1', 'magmin', 'Touch'),
        lineOf('5.2.1', 'magmin', 'Touch'),
        lineOf('5.2.1', 'water-elemental', 'Whelm'),
        lineOf('5.2.1', 'horned-devil', 'Infernal Tail'),
      ]).toEqual([
        '近接命中+4、間合い5フィート、これでつかんでいるあいだは、ほかの相手に使えない、1d8+2打撃、' +
          'つかまれている（脱出の難易度14）、一度につかめるのは1体まで、「つかまれている」のあいだは拘束',
        '近接命中+14、間合い5フィート、4d6+8刺突、難易度21の耐久力セーヴ、失敗すると毒に侵されている、' +
          `「毒に侵されている」のあいだは相手はHPを回復できない、その後の手番の始めごとに6d6毒、${FREED}`,
        '近接命中+5、間合い10フィート、1d10+3斬撃、アンデッドか人造物以外は難易度12の耐久力セーヴ、' +
          '失敗するとその後の手番の始めごとにHPを1d10失う、同じ攻撃が当たるたびに1d10増える、' +
          '5フィート以内の者がアクションで止血できる（判断力〈医術〉判定・難易度12）、魔法の回復でも止まる',
        '近接命中+4、間合い5フィート、2d6火、その後の手番の終わりごとに1d6火、5フィート以内の者がアクションで消せる、すでに受けている者には重ならない',
        '近接命中+4、間合い5フィート、2d4+2火、その後の手番の始めごとに1d4火、本人がアクションで転がって消せる、' +
          'すでに受けている者には重ならない',
        '使い手と同じ場所にいる全員（味方も）、難易度15の筋力セーヴ、失敗すると4d8+4打撃、' +
          '大型以下なら、さらにつかまれている（脱出の難易度14）、一度につかめるのは2体まで（大型は2体に数える）、' +
          '5フィート以内の者がアクションの筋力判定で引き出せる、' +
          '「つかまれている」のあいだは拘束、相手は水中で呼吸できなければ息ができない、' +
          '使い手の手番の始めごとに2d8打撃、成功で半分',
        '10フィート以内の1体、使い手から見える者だけ、難易度17の敏捷力セーヴ、失敗すると1d8+6壊死、' +
          'その後の手番の始めごとにHPを3d6失う、' +
          '5フィート以内の者がアクションで止血できる（判断力〈医術〉判定・難易度17）、呪文の回復でも止まる、' +
          '1分で止まる、すでに受けている者には重ならない',
      ]);
    });

    it('is told with what failing its save again, or by a lot, brings, and how long each lasts', () => {
      expect([
        lineOf('5.1', 'cockatrice', 'Bite'),
        lineOf('5.1', 'homunculus', 'Bite'),
        lineOf('5.2.1', 'medusa', 'Petrifying Gaze'),
        lineOf('5.1', 'adult-brass-dragon', 'Sleep Breath'),
        lineOf('5.2.1', 'incubus', 'Nightmare'),
      ]).toEqual([
        '近接命中+3、間合い5フィート、1d4+1刺突、難易度11の耐久力セーヴ、失敗すると拘束、' +
          '次の手番の終わりにセーヴを振り直し、成功で解け、失敗すると石化（24時間）',
        '近接命中+4、間合い5フィート、1刺突、難易度10の耐久力セーヴ、失敗すると毒に侵されている（1分）、' +
          '5以上の差で失敗すると毒に侵されている（1d10分）、「毒に侵されている」のあいだは気絶',
        '30フィートの円錐、難易度13の耐久力セーヴ、失敗すると拘束、' +
          '次の手番の終わりにセーヴを振り直し、成功で解け、失敗すると石化（治すまで）、' +
          '鏡に映った自分の姿が見えると、自分もこのセーヴをする',
        '60フィートの円錐、難易度18の耐久力セーヴ、失敗すると気絶（10分）、傷つくと解ける、' +
          'そばの者がアクションを使って起こすと解ける',
        '60フィート以内の1体、使い手から見える者だけ、難易度15の判断力セーヴ、失敗すると4d8精神、' +
          'HPが20以下なら気絶（1時間）、傷つくと解ける、そばの者がアクションを使って起こすと解ける',
      ]);
    });

    it('is told in English of one minute and of one hour as of one', () => {
      const plain = new RulesWords(createSyncTranslate('en'), null, spellOf);
      const lasting = (minutes: number): string =>
        plain.line({
          kind: 'attack',
          name: '',
          text: '',
          to: 'melee',
          bonus: 3,
          hit: { conditions: [{ is: 'poisoned', minutes }] },
        });
      expect([1, 10, 60, 480].map((minutes) => /\(.+\)/.exec(lasting(minutes))?.[0])).toEqual([
        '(1 minute)',
        '(10 minutes)',
        '(1 hour)',
        '(8 hours)',
      ]);
    });

    it('is told of what it leaves lying as a spell that does the same is, and how it is moved and ended', () => {
      const lineIn = (edition: '5.1' | '5.2.1', id: string, name: string): string => {
        const { spellOf: found, monster } = rulesShelf(edition);
        const of = [...(monster(id).actions ?? []), ...(monster(id).legendary ?? [])].find((one) => one.name === name)!;
        return new RulesWords(ja, rulesNames(), found).line(of);
      };
      expect([
        lineIn('5.1', 'dretch', 'Fetid Cloud'),
        lineIn('5.1', 'kraken', 'Ink Cloud'),
        lineIn('5.1', 'octopus', 'Ink Cloud'),
        lineIn('5.1', 'djinni', 'Create Whirlwind'),
        lineIn('5.2.1', 'djinni', 'Create Whirlwind'),
      ]).toEqual([
        '周囲10フィート、難易度11の耐久力セーヴ、失敗すると毒に侵されている（相手の次の手番の始めまで）、「毒に侵されている」のあいだは相手はリアクションを取れない、手番にはアクションかボーナスアクションのどちらか1つだけ、次の手番の始めまで、置いた時には何もせず、中で手番を始めた時にセーヴ、置いた場所に残り、使い手と一緒には動かない、強い風で散る、範囲は薄く遮られ、目で見つけにくい',
        '周囲60フィート、難易度23の耐久力セーヴ、失敗すると3d10毒、成功で半分、水中でだけ使える、置いた時には何もせず、中で手番を終えた時にセーヴ、置いた場所に残り、使い手と一緒には動かない、使い手だけは、中も向こうも見える、水の流れに散る、範囲は濃く遮られ、中も向こうも見えない',
        '周囲5フィート、使い手はこの手番の終わりまで、ボーナスアクションでも走れる、水中でだけ使える、置いた場所に残り、使い手と一緒には動かない、水の流れに散る、範囲は濃く遮られ、中も向こうも見えない',
        '半径5・高さ30フィートの円柱、難易度18の筋力セーヴ、失敗すると拘束（アクションの筋力判定で脱出、難易度はセーヴと同じ、5フィート以内の者も試せる）、使い手に見える場所にだけ置ける、置いた時には何もせず、中へ入った時にセーヴ、以後、アクションで60フィートまで動かせる、捕らえている者を連れて動く、使い手から見えなくなると終わる、集中が要る',
        '半径20・高さ60フィートの円柱、難易度17の筋力セーヴ、失敗すると拘束、手番の終わりごとにセーヴを振り直し、成功で解ける、使い手に見える場所にだけ置ける、以後の手番の始めに、何も使わず20フィートまで動かせる、捕らえている者を連れて動く、捕らえられたまま手番を始めた者はセーヴなしで6d6轟音、集中が要る',
      ]);
    });

    it('is told with whose turn ends what it lays, as it starts or as it ends', () => {
      expect([
        lineOf('5.2.1', 'assassin', 'Shortsword'),
        lineOf('5.2.1', 'couatl', 'Bite'),
        lineOf('5.2.1', 'dretch', 'Fetid Cloud'),
        lineOf('5.2.1', 'ghast', 'Claw'),
        lineOf('5.1', 'chain-devil', 'Unnerving Mask'),
      ]).toEqual([
        '近接命中+7、間合い5フィート、1d6+4刺突＋5d6毒、毒に侵されている（使い手の次の手番の始めまで）',
        '近接命中+7、間合い5フィート、1d12+5刺突、毒に侵されている（使い手の次の手番の終わりまで）',
        '周囲10フィート、難易度11の耐久力セーヴ、失敗すると毒に侵されている（相手の次の手番の終わりまで）、' +
          '「毒に侵されている」のあいだは相手はリアクションを取れない、手番にはアクションかボーナスアクションのどちらか1つだけ',
        '近接命中+5、間合い5フィート、2d6+3斬撃、アンデッド以外は難易度10の耐久力セーヴ、' +
          '失敗すると麻痺（相手の次の手番の終わりまで）',
        '30フィート以内で手番を始めた者へリアクションで、使い手から見える者だけ、使い手が見える者だけ、' +
          '難易度14の判断力セーヴ、失敗すると恐怖（相手のその手番の終わりまで）',
      ]);
    });

    it('is told with what it takes of the most hit points one has, and what it gives back to the one who does it', () => {
      expect([
        lineOf('5.1', 'clay-golem', 'Slam'),
        lineOf('5.1', 'vampire', 'Bite'),
        lineOf('5.2.1', 'succubus', 'Draining Kiss'),
        lineOf('5.1', 'aboleth', 'Psychic Drain'),
      ]).toEqual([
        '近接命中+8、間合い5フィート、2d10+5打撃、難易度15の耐久力セーヴ、' +
          '失敗すると受けたダメージと同じだけ最大HPが減る（休憩では戻らず、呪文で戻る）',
        '近接命中+9、間合い5フィート、' +
          '自分がつかんでいる相手か「行動不能」の相手か「拘束」の相手か自分が魅了している相手にだけ使える、' +
          '1d6+4刺突＋3d6壊死、与えた壊死ダメージと同じだけ自分のHPが回復する、' +
          `受けた壊死ダメージと同じだけ最大HPが減る（${REST}）、` +
          '人型生物がこれで死ぬと、埋葬されたあと次に日が沈むと吸血鬼の眷属になって起き上がる、使った者に従う',
        '自分が魅了している相手にだけ使える、5フィート以内の1体、難易度15の耐久力セーヴ、失敗すると3d8精神、' +
          `成功で半分、成功しても受けたダメージと同じだけ最大HPが減る（${REST}）`,
        '自分が魅了している相手にだけ使える、1体、セーヴはできない、3d6精神、与えたダメージと同じだけ自分のHPが回復する',
      ]);
    });

    it('is told with how it fastens on one before what lies on that one meanwhile, and whom it may strike so', () => {
      const clings = '相手に取りつき、相手と一緒に動く（離れるには5フィートの移動を使う）';
      const only = '取りついているあいだは、ほかの相手に使えない';
      expect([
        lineOf('5.1', 'cloaker', 'Bite'),
        lineOf('5.2.1', 'cloaker', 'Attach'),
        lineOf('5.1', 'darkmantle', 'Crush'),
        lineOf('5.1', 'stirge', 'Blood Drain'),
      ]).toEqual([
        `近接命中+6、間合い5フィート、${only}、取りついている相手への攻撃は有利、2d6+3刺突、大型以下なら、さらに${clings}、` +
          '自分の受けるダメージは半分になり、相手も同じだけ受ける、' +
          '5フィート以内の者がアクションで引きはがせる（筋力判定・難易度16）、' +
          '有利で当てたときは、さらに「取りつかれている」のあいだは目が見えない、相手は息ができない',
        `近接命中+6、間合い5フィート、${only}、3d6+3刺突、大型以下なら、さらに${clings}、` +
          '自分の受けるダメージは半分になり、相手も同じだけ受ける、' +
          '5フィート以内の者がアクションで引きはがせる（筋力〈運動〉判定・難易度14）、' +
          '「取りつかれている」のあいだは目が見えない',
        `近接命中+5、間合い5フィート、${only}、取りついている相手への攻撃は有利、1d6+3打撃、${clings}、` +
          '5フィート以内の者がアクションで引きはがせる（筋力判定・難易度13）、' +
          '中型以下に有利で当てたときは、さらに「取りつかれている」のあいだは目が見えない、相手は息ができない',
        `近接命中+5、間合い5フィート、取りついているあいだは使えない、1d4+3刺突、${clings}、` +
          '使い手の手番の始めごとにHPを1d4+3失う、合計10まで、5フィート以内の者がアクションで引きはがせる',
      ]);
      expect([lineOf('5.1', 'crocodile', 'Bite'), lineOf('5.1', 'mimic', 'Pseudopod')]).toEqual([
        '近接命中+4、間合い5フィート、これでつかんでいるあいだは、ほかの相手に使えない、1d10+2刺突、' +
          'つかまれている（脱出の難易度12）、一度につかめるのは1体まで、「つかまれている」のあいだは拘束',
        '近接命中+5、間合い5フィート、つかんでいる相手への攻撃は有利、1d8+3打撃、つかまれている（使い手が中型の物の姿なら、脱出の難易度13、脱出の判定は不利）、ダメージのほかは超大型以下の相手だけに効く',
      ]);
    });

    it('is told with what it leaves on one, or on itself, for a turn', () => {
      expect([
        lineOf('5.1', 'copper-dragon-wyrmling', 'Slowing Breath'),
        lineOf('5.2.1', 'copper-dragon-wyrmling', 'Slowing Breath'),
        lineOf('5.1', 'stone-golem', 'Slow'),
        lineOf('5.1', 'balor', 'Longsword'),
        lineOf('5.2.1', 'ice-devil', 'Ice Spear'),
        lineOf('5.2.1', 'pirate-captain', 'Rapier'),
        lineOf('5.2.1', 'worg', 'Bite'),
        lineOf('5.2.1', 'adult-white-dragon', 'Freezing Burst'),
        lineOf('5.2.1', 'adult-black-dragon', 'Cloud of Insects'),
        lineOf('5.2.1', 'adult-copper-dragon', 'Giggling Magic'),
        lineOf('5.2.1', 'adult-gold-dragon', 'Banish'),
        lineOf('5.2.1', 'invisible-stalker', 'Vortex'),
        lineOf('5.2.1', 'swarm-of-ravens', 'Cacophony'),
      ]).toEqual([
        '15フィートの円錐、難易度11の耐久力セーヴ、失敗すると相手は移動0.5倍、リアクションを取れない、手番にはアクションかボーナスアクションのどちらか1つだけ、手番に近接か遠隔の攻撃は1回だけ、1分、手番の終わりごとにセーヴを振り直し、成功で解ける',
        '15フィートの円錐、難易度11の耐久力セーヴ、失敗すると相手は移動0.5倍、リアクションを取れない、手番にはアクションかボーナスアクションのどちらか1つだけ、次の手番の終わりまで',
        '周囲10フィート、範囲の中の選んだ者だけ、使い手から見える者だけ、難易度17の判断力セーヴ、失敗すると相手は移動0.5倍、リアクションを取れない、手番にはアクションかボーナスアクションのどちらか1つだけ、手番に近接か遠隔の攻撃は1回だけ、1分、手番の終わりごとにセーヴを振り直し、成功で解ける',
        '近接命中+14、間合い10フィート、3d8+8斬撃＋3d8電撃、クリティカルではダメージのダイスを3回振る',
        '近接・遠隔命中+10、間合い5フィート、射程30/120フィート、2d8+5刺突＋3d6冷気、相手は移動-2マス、リアクションを取れない、手番には移動かアクションのどちらか1つだけで、ボーナスアクションは取れない、次の手番の終わりまで',
        '近接命中+7、間合い5フィート、2d8+4刺突、当てた側は次の攻撃が有利、この手番の終わりまで',
        '近接命中+5、間合い5フィート、1d8+3刺突、相手は次に攻撃されると有利、使い手の次の手番の始めまで',
        '半径30フィートの球、難易度14の耐久力セーヴ、失敗すると2d6冷気、相手は移動できない、次の手番の終わりまで',
        '120フィート以内の1体、使い手から見える者だけ、難易度17の敏捷力セーヴ、失敗すると4d10毒、相手は集中を保つセーヴが不利、次の手番の終わりまで',
        '90フィート以内の1体、使い手から見える者だけ、難易度17の魅力セーヴ、失敗すると7d6精神、相手は命中、能力判定-1d6、次の手番の終わりまで',
        '120フィート以内の1体、使い手から見える者だけ、難易度21の魅力セーヴ、失敗すると3d6力場、行動不能（使い手の次の手番の始めまで）、戦いから外す（使い手の次の手番の始めまで）、使い手の120フィート以内の、使い手が選んだ空いた場所に戻る',
        '使い手と同じ場所の1体、大型以下の相手だけ、難易度14の耐久力セーヴ、失敗すると1d8+3轟音、つかまれている（脱出の難易度13）、「つかまれている」のあいだは相手は声の要る呪文を唱えられない、使い手の手番の始めごとに2d6轟音',
        '使い手と同じ場所の1体、難易度10の判断力セーヴ、失敗すると耳が聞こえない（使い手の次の手番の始めまで）、「耳が聞こえない」のあいだは相手は攻撃が不利、能力判定が不利',
      ]);
    });

    it('is told with what makes an end of one, and with who alone is asked its save', () => {
      expect([
        lineOf('5.1', 'solar', 'Slaying Longbow'),
        lineOf('5.2.1', 'gibbering-mouther', 'Bite'),
        lineOf('5.2.1', 'gladiator', 'Shield Bash'),
        lineOf('5.2.1', 'tarrasque', 'World-Shaking Movement (Shock Wave)'),
        lineOf('5.2.1', 'elephant', 'Trample'),
      ]).toEqual([
        '遠隔命中+13、射程150/600フィート、2d8+6刺突＋6d8光輝、残りHPが100以下の者だけ、難易度15の耐久力セーヴ、' +
          '失敗すると死亡する',
        '近接命中+2、間合い5フィート、2d6刺突、このダメージでHPが0になると死亡する、このダメージで死ぬと体は使い手に取り込まれ、持ち物だけが残る、中型以下なら、さらに転倒',
        '5フィート以内の1体、使い手から見える者だけ、難易度15の筋力セーヴ、失敗すると2d4+4打撃、中型以下なら、さらに転倒',
        '周囲60フィート、セーヴはできない、呪文への集中が切れる、中型以下なら、さらに転倒',
        '「転倒」の相手にだけ使える、5フィート以内の1体、難易度16の敏捷力セーヴ、失敗すると2d10+6打撃、成功で半分',
      ]);
    });

    it('is told with where it throws or shoves one, and what one who makes the save is spared', () => {
      expect([
        lineOf('5.1', 'air-elemental', 'Whirlwind'),
        lineOf('5.1', 'water-elemental', 'Whelm').split('、').slice(-1),
        lineOf('5.1', 'ettercap', 'Web'),
      ]).toEqual([
        '使い手と同じ場所にいる全員（味方も）、難易度13の筋力セーヴ、失敗すると3d8+2打撃、転倒、' +
          'でたらめな向きへ20フィート投げ飛ばす（10フィートごとに1d6打撃。' +
          'ぶつかった相手も難易度13の敏捷力セーヴに失敗すると同じダメージと転倒）、成功で半分',
        ['成功すると5フィート押しのける'],
        '遠隔命中+4、射程30/60フィート、大型以下の相手だけ、拘束（アクションの筋力判定で脱出、難易度11、' +
          '壊せば解ける：AC10・HP5・火に脆弱・打撃と毒と精神は効かない）',
      ]);
      expect(lineOf('5.1', 'balor', 'Whip').split('、').slice(-2)).toEqual([
        '難易度20の筋力セーヴ',
        '失敗すると25フィートまで引き寄せる（使い手が距離を選ぶ）',
      ]);
    });

    it('is told tie by tie where what it lays lies under more than one thing', () => {
      const line = words.line({
        kind: 'attack',
        name: '',
        text: '',
        to: 'melee',
        bonus: 3,
        betterOn: 'hurt',
        hit: {
          conditions: [{ is: 'restrained', while: 'grappled' }],
          gives: { unhealed: true, while: 'poisoned' },
          festers: { damage: [{ dice: '1d6', type: 'acid' }], while: 'clung', clings: true },
          charged: { moved: 20, push: 10, conditions: [{ is: 'prone' }] },
        },
      });
      expect(line.split('、')).toEqual([
        '近接命中+3',
        'HPが減っている相手への攻撃は有利',
        '相手に取りつき',
        '相手と一緒に動く（離れるには5フィートの移動を使う）',
        '「つかまれている」のあいだは拘束',
        '「毒に侵されている」のあいだは相手はHPを回復できない',
        '「取りつかれている」のあいだはその後の手番の始めごとに1d6酸',
        '20フィート以上まっすぐ近づいてから当てると',
        'さらに転倒',
        '10フィート押しのける',
      ]);
    });

    it('is told with what is rolled only where something holds, more of it or in place of the rest', () => {
      expect([
        lineOf('5.1', 'azer', 'Warhammer'),
        lineOf('5.1', 'bugbear', 'Javelin'),
        lineOf('5.2.1', 'swarm-of-ravens', 'Beaks'),
        lineOf('5.2.1', 'goat', 'Ram'),
        lineOf('5.2.1', 'mimic', 'Bite'),
        lineOf('5.2.1', 'goblin-boss', 'Scimitar'),
        lineOf('5.2.1', 'boar', 'Gore'),
      ]).toEqual([
        '近接命中+5、間合い5フィート、1d8+3打撃＋1d6火、両手で使うと代わりに1d10+3打撃',
        '近接・遠隔命中+4、間合い5フィート、射程30/120フィート、2d6+2刺突、離れた相手には代わりに1d6+2刺突',
        '近接命中+4、間合い5フィート、1d6+2刺突、使い手のHPが半分以下なら代わりに1d4刺突',
        '近接命中+2、間合い5フィート、1打撃、20フィート以上まっすぐ近づいてから当てると代わりに1d4打撃',
        '近接命中+5、間合い5フィート、つかんでいる相手への攻撃は有利、1d8+3刺突＋1d8酸、つかんでいる相手には代わりに2d8+3刺突',
        '近接命中+4、間合い5フィート、1d6+2斬撃、有利で当てるとさらに1d4斬撃',
        '近接命中+3、間合い5フィート、1d6+1刺突、20フィート以上まっすぐ近づいてから当てると、さらに1d6刺突、転倒、' +
          'ダメージのほかは中型以下の相手だけに効く',
      ]);
      const mace = { kind: 'attack', name: '', text: '', to: 'melee', bonus: 3 } as const;
      const dealt = (roll: Partial<DamageRoll>) =>
        words.line({ ...mace, hit: { damage: [{ dice: '1d6', type: 'radiant', ...roll }] } });
      expect([dealt({ vs: ['fiend', 'undead'] }), dealt({ not: ['undead'] })]).toEqual([
        '近接命中+3、悪魔かアンデッドにはさらに1d6光輝',
        '近接命中+3、アンデッド以外にはさらに1d6光輝',
      ]);
    });

    it('is told step by step where it is made of several, with how it moves first and what a step is given up for', () => {
      expect([
        lineOf('5.1', 'centaur', 'Multiattack'),
        lineOf('5.1', 'wight', 'Multiattack'),
        lineOf('5.2.1', 'tarrasque', 'Onslaught'),
        lineOf('5.2.1', 'tarrasque', 'World-Shaking Movement'),
        lineOf('5.2.1', 'sphinx-of-lore', 'Arcane Prowl'),
        lineOf('5.2.1', 'unicorn', 'Charging Horn'),
        lineOf('5.2.1', 'gnoll-warrior', 'Rampage'),
        lineOf('5.1', 'gnoll', 'Rampage'),
        lineOf('5.1', 'kraken', 'Lightning Storm'),
        lineOf('5.1', 'kraken', 'Lightning Storm', 'legendary'),
        lineOf('5.1', 'tyrannosaurus-rex', 'Multiattack'),
        lineOf('5.2.1', 'aboleth', 'Psychic Drain'),
        lineOf('5.1', 'hydra', 'Multiattack'),
      ]).toEqual([
        '長槍を1回、ひづめを1回、または長弓を2回',
        '長剣を2回、または長弓を2回、うち長剣の1回を生命吸収に替えられる',
        '移動速度の半分まで動いてから、爪か尾を1回',
        '移動速度まで動いてから、大地を揺らす歩み（衝撃波）を1回',
        '30フィートまで瞬間移動してから、爪を1回',
        '機会攻撃を受けずに、移動速度の半分まで動いてから、光の角を1回',
        'HPが半分以下の相手にダメージを与えた直後に、移動速度の半分まで動いてから、引き裂きを1回',
        '自分の手番に近接攻撃でHPを0にした後に、移動速度の半分まで動いてから、かみつきを1回',
        '稲妻の嵐（稲妻）を3回',
        '稲妻の嵐（稲妻）を3回',
        'かみつきを1回、尾を1回、同じ相手には1回しか使えない',
        '記憶の捕食を1回、1d10回復',
        'かみつきを頭の数だけ',
      ]);
    });

    it('is told with what its steps are given up for, what comes first of them and what follows as they hit', () => {
      const several = (edition: RulesEdition, id: string) => lineOf(edition, id, 'Multiattack');
      expect([
        several('5.2.1', 'adult-brass-dragon'),
        several('5.2.1', 'guardian-naga'),
        several('5.2.1', 'dryad'),
        several('5.2.1', 'clay-golem'),
        several('5.1', 'adult-red-dragon'),
        several('5.1', 'bandit-captain'),
        several('5.1', 'dragon-turtle'),
        several('5.1', 'lizardfolk'),
        several('5.1', 'wyvern'),
        several('5.1', 'grick'),
        several('5.1', 'shambling-mound'),
        several('5.1', 'violet-fungus'),
        lineOf('5.2.1', 'allosaurus', 'Claws'),
      ]).toEqual([
        '引き裂きを3回、うち1回を眠りの息か呪文での灼熱の光線に替えられる',
        'かみつきを2回、うち何回でも毒の唾に替えられる',
        '蔓の鞭か棘の炸裂を1回、呪文での怪物の魅了を1回',
        '叩きつけを2回、この手番に加速を使っていれば、代わりに叩きつけを3回',
        '先に畏怖の姿を1回、かみつきを1回、爪を2回',
        '曲刀を2回、近接で短剣を1回、または遠隔で短剣を2回',
        'かみつきを1回、爪を2回、うち爪の2回を尾に替えられる',
        '近接でかみつきか重い棍棒か投げ槍か棘つき盾を2回（それぞれ別の武器で）',
        'かみつきを1回、毒針を1回、飛んでいるあいだはうち1回を爪に替えられる',
        '触手を1回、触手が当たれば、その相手にくちばしを1回',
        '叩きつけを2回、中型以下の相手に叩きつけが2回とも当たれば、その相手につかまれている（脱出の難易度14）、呑み込みを1回',
        '腐敗の接触を1d4回',
        '近接命中+6、間合い5フィート、1d8+4斬撃、30フィート以上まっすぐ近づいてから当てると、さらに転倒、当てた相手にかみつきを1回、ダメージのほかは大型以下の相手だけに効く',
      ]);
    });

    it('is told with the curses and diseases it gives, what they do day by day and what ends them', () => {
      expect([
        lineOf('5.1', 'mummy', 'Rotting Fist'),
        lineOf('5.2.1', 'mummy-lord', 'Rotting Fist'),
        lineOf('5.1', 'otyugh', 'Bite'),
        lineOf('5.2.1', 'death-dog', 'Bite'),
        lineOf('5.2.1', 'otyugh', 'Bite'),
        lineOf('5.2.1', 'incubus', 'Restless Touch'),
        lineOf('5.1', 'aboleth', 'Tentacle'),
        lineOf('5.1', 'werewolf', 'Bite'),
        lineOf('5.2.1', 'werewolf', 'Bite'),
      ]).toEqual([
        '近接命中+5、間合い5フィート、2d6+3打撃＋3d6壊死、難易度12の耐久力セーヴ、失敗すると相手は呪われる、24時間ごとに最大HPが3d6減り、0になると死ぬ、減った最大HPは治ると戻る、最大HPが0になって死ぬと、体は塵になる、HPを回復できない、治すまで',
        '近接命中+9、間合い5フィート、2d10+4打撃＋3d6壊死、相手は呪われる、24時間ごとに最大HPが3d6減り、0になると死ぬ、長い休憩の効果を得られない、HPを回復できない、治すまで、このダメージでHPが0になると死亡して塵になり、「真の蘇生」か「願い」でしか生き返らない',
        '近接命中+6、間合い5フィート、2d8+3刺突、難易度15の耐久力セーヴ、失敗すると「病気」のあいだは毒に侵されている、相手は病気になる、24時間ごとに難易度15の耐久力セーヴ、失敗すると最大HPが1d10減り、0になると死ぬ、成功すると治る、減った最大HPは治ると戻る、治すまで',
        '近接命中+4、間合い5フィート、1d4+2刺突、難易度12の耐久力セーヴ、失敗すると毒に侵されている（24時間ごとに難易度12の耐久力セーヴ、失敗すると最大HPが1d10減り、0になると死ぬ、成功すると治る、掛かっている間にもう一度失敗すると、すぐに最大HPが1d10減る、長い休憩でも最大HPが戻らない、治すまで）',
        '近接命中+6、間合い5フィート、2d8+3刺突、毒に侵されている（長い休憩を終えるごとに難易度15の耐久力セーヴ、失敗すると最大HPが1d10減り、0になると死ぬ、成功すると治る、減った最大HPは治ると戻る、治すまで）',
        '近接命中+7、間合い5フィート、3d6+5精神、相手は呪われる、短い休憩の効果を得られない、24時間、使い手が死ぬと解ける',
        '近接命中+9、間合い10フィート、2d6+5打撃、難易度14の耐久力セーヴ、失敗すると相手は病気になる、1分、その時間が過ぎると相手は病気になる、水から出ている間、濡らさないまま10分たつごとに1d12酸、6レベル以上の呪文でだけ治る、水中にいる間しかHPを回復できない、治すまで',
        '近接命中+4、間合い5フィート、1d8+2刺突、人型なら難易度12の耐久力セーヴ、失敗すると相手は呪われる、治すまで',
        '近接命中+5、間合い5フィート、2d8+3刺突、人型なら難易度12の耐久力セーヴ、失敗すると相手は呪われる、HPが0になる代わりにHP10の狼人間になり、敵の側につく、治すまで、成功した者には、この効果が24時間及ばない',
      ]);
    });

    it('is told with whom it wins over, how long it keeps them, and what may shake them loose', () => {
      expect([
        lineOf('5.1', 'aboleth', 'Enslave'),
        lineOf('5.2.1', 'aboleth', 'Dominate Mind'),
        lineOf('5.1', 'succubus-incubus', 'Charm'),
        lineOf('5.1', 'vampire', 'Charm'),
        lineOf('5.2.1', 'vampire', 'Charm'),
        lineOf('5.1', 'dryad', 'Fey Charm'),
        lineOf('5.1', 'lamia', 'Intoxicating Touch'),
        lineOf('5.2.1', 'lamia', 'Corrupting Touch'),
      ]).toEqual([
        '30フィート以内の1体、使い手から見える者だけ、難易度14の判断力セーヴ、失敗すると魅了（使い手が死ぬか、別の次元界に離れると解ける）、「魅了」のあいだは相手はリアクションを取れない、使い手に心を支配され、その側で戦う、傷つくたびにも、セーヴを振り直す、相手から1マイル以上離れていれば、24時間に1回までセーヴを振り直す',
        '30フィート以内の1体、使い手から見える者だけ、難易度16の判断力セーヴ、失敗すると魅了（使い手が死ぬか、別の次元界に離れると解ける）、使い手から60フィート以内にいるあいだは、心を支配されてその側で戦う、傷つくたびにも、セーヴを振り直す、相手から1マイル以上離れて24時間過ごすごとに、セーヴを振り直す',
        '30フィート以内の1体、人型だけ、使い手から見える者だけ、難易度15の判断力セーヴ、失敗すると魅了（24時間）、使い手に心を支配され、その側で戦う、一度に1体だけ（別の相手にかかると前の相手は解ける）、傷つくたびにも、セーヴを振り直す、成功した者と、効果が終わった者には24時間効かない',
        '30フィート以内の1体、人型だけ、使い手から見える者だけ、使い手が見える者だけ、難易度17の判断力セーヴ、失敗すると魅了（24時間、使い手が死ぬか、別の次元界に離れると解ける）、使い手か使い手の味方に害をなされるたびに、セーヴを振り直す',
        '難易度17・命中+0\nいつでも：人の魅了（24時間、かみつきのダメージでは解けない）',
        '30フィート以内の1体、人型か獣だけ、使い手から見える者だけ、使い手が見える者だけ、難易度14の判断力セーヴ、失敗すると魅了（24時間、使い手が死ぬか、別の次元界に離れると解ける）、同時にかけておけるのは獣3体、人型1体まで、使い手か使い手の味方に害をなされるたびに、セーヴを振り直す、セーヴに成功した者には、振り直しでの成功でも24時間効かない',
        '近接命中+5、間合い5フィート、相手は呪われる、能力判定が不利、判断力セーヴが不利、1時間',
        '5フィート以内の1体、使い手から見える者だけ、難易度13の判断力セーヴ、失敗すると3d8精神、「呪い」のあいだは魅了、毒に侵されている、相手は呪われる、1時間',
      ]);
    });

    it('is told with how a song draws those under it, and what stops it', () => {
      expect([lineOf('5.1', 'harpy', 'Luring Song'), lineOf('5.2.1', 'harpy', 'Luring Song')]).toEqual([
        '周囲300フィート、人型か巨人だけ、使い手の声が聞こえる者だけ、すでにこの効果を受けている者には効かない、難易度11の判断力セーヴ、失敗すると魅了、「魅了」のあいだは行動不能、使い手が行動不能になるか死ぬと解ける、手番の始めに、使い手から5フィート以内へ最短の道で近づく（害のある所へ入る前にセーヴを振り直す）、使い手が手番ごとにボーナスアクションで続けないと終わる、手番の終わりごとにセーヴを振り直し、成功で解ける、使い手のほかに傷つけられるたびにも、セーヴを振り直す、セーヴに成功した者には、振り直しでの成功でも24時間効かない',
        '周囲300フィート、人型か巨人だけ、すでにこの効果を受けている者には効かない、難易度11の判断力セーヴ、失敗すると魅了、「魅了」のあいだは行動不能、手番の始めに、使い手から5フィート以内へ最短の道で近づく（害のある所へ入る前にセーヴを振り直す）、手番の終わりごとにセーヴを振り直し、成功で解ける、使い手のほかに傷つけられるたびにも、セーヴを振り直す、成功した者には24時間効かない、集中が要る',
      ]);
    });

    it('is told of the small things as well: a parry, a guard, a leap, a step elsewhere, going unseen', () => {
      expect([
        lineOf('5.1', 'bandit-captain', 'Parry'),
        lineOf('5.2.1', 'unicorn', 'Shimmering Shield'),
        lineOf('5.2.1', 'frost-giant', 'War Cry'),
        lineOf('5.1', 'imp', 'Invisibility'),
        lineOf('5.1', 'unicorn', 'Healing Touch'),
        lineOf('5.1', 'unicorn', 'Heal Self'),
        lineOf('5.2.1', 'bulette', 'Leap'),
        lineOf('5.1', 'tarrasque', 'Move'),
        lineOf('5.1', 'vampire', 'Move'),
        lineOf('5.1', 'balor', 'Teleport'),
        lineOf('5.2.1', 'goblin-warrior', 'Nimble Escape'),
        lineOf('5.1', 'aboleth', 'Detect'),
      ]).toEqual([
        '近接武器を持っているとき、見えている相手の近接攻撃が当たるとき、その攻撃にだけAC+2',
        '60フィート以内の1体、使い手から見える者だけ、一時HP3d6、AC+2、使い手の次の手番の終わりまで',
        '1体、使い手を見るか聞くことのできる者だけ、一時HP2d10+5、攻撃が有利、使い手の次の手番の始めまで',
        '自分だけ、透明、攻撃すると終わる、集中が要る',
        '5フィート以内の1体、自分以外、2d8+2回復、毒に侵されているを治す、病気を治す',
        '自分だけ、2d8+2回復',
        '10フィートの移動で30フィートまで跳ぶ',
        '移動速度の半分まで動く',
        '移動速度まで動く、この移動は機会攻撃を受けない',
        '120フィートまで瞬間移動',
        '離れるか隠れる',
        '判断力（知覚）の判定で、隠れた者や罠を探す',
      ]);
    });

    it('says what one that goes unseen does that ends it', () => {
      expect([lineOf('5.1', 'duergar', 'Invisibility'), lineOf('5.1', 'quasit', 'Invisibility')]).toEqual([
        '自分だけ、透明、攻撃するか呪文を唱えるか巨大化を使うと終わる、集中が要る',
        '自分だけ、透明、攻撃するかおどかしを使うと終わる、集中が要る',
      ]);
    });

    it('is told of what it has corrode, by what that has to be made of, and of what lies about it ruins', () => {
      expect([
        lineOf('5.1', 'black-pudding', 'Pseudopod').split('、').slice(-2).join('、'),
        lineOf('5.1', 'gray-ooze', 'Pseudopod').split('、').slice(-2).join('、'),
        lineOf('5.1', 'rust-monster', 'Antennae').split('、').slice(-2).join('、'),
        lineOf('5.2.1', 'rust-monster', 'Antennae').split('、').slice(-2).join('、'),
        lineOf('5.1', 'rust-monster', 'Antennae (Object)'),
        lineOf('5.2.1', 'rust-monster', 'Destroy Metal'),
        lineOf('5.2.1', 'rust-monster', 'Reflexive Antennae'),
      ]).toEqual([
        '魔法のかかっていない鎧を腐食させる（腐食するたびに働きが1ずつ落ち、しまいに壊れる）',
        '魔法のかかっていない金属の鎧を腐食させる（腐食するたびに働きが1ずつ落ち、しまいに壊れる）',
        '失敗すると魔法のかかっていない金属の鎧か盾か武器を腐食させる（腐食するたびに働きが1ずつ落ち、しまいに壊れる）',
        '失敗すると魔法のかかっていない金属の鎧か武器を腐食させる（腐食するたびに働きが1ずつ落ち、しまいに壊れる）',
        '5フィート以内に落ちている、魔法のかかっていない金属の武器を1つ壊す',
        '5フィート以内に落ちている、魔法のかかっていない金属の武器を1つ壊す',
        '攻撃を受けたとき「触角」を使う',
      ]);
    });

    it('is told of what a calling lets one do, too: once more, out of sight, or to one brought low', () => {
      const small = { name: '', text: '' };
      expect([
        words.line({ ...small, kind: 'surge' }),
        words.line({ ...small, kind: 'hide' }),
        words.line({ ...small, kind: 'parry', ac: 5, range: 120 }),
        words.line({ ...small, kind: 'heal', dice: '5d8', range: 30, on: 'others', upToHalf: true, shared: true }),
        words.line({ ...small, kind: 'gives', gives: {} }),
      ]).toEqual([
        'この手番にもう1回アクションを取れる',
        '隠れる',
        '見えている相手の攻撃が当たるとき、その攻撃にだけAC+5',
        '30フィート以内の1体、自分以外、5d8回復、最大HPの半分まで、何人かに分けられる（だれに何点かを選ぶ）',
        '',
      ]);
      const turning = adventurerOf('cleric', 5, '5.1').actions?.find((one) => one.name.includes('Turn'));
      expect(words.line(turning ?? expect.fail('no turning'))).toContain('脅威度0.5以下なら死亡する');
    });
  });

  it('tells what comes of features that sense by another, go along with somebody, or were laid to be ended', () => {
    const under: BoonGiven[] = [
      { through: { who: 'a' } },
      { through: { who: 'a', casts: true } },
      { grows: 'large' },
      { trembles: true },
      { carried: true },
      ...(['sure', 'unharmed', 'worse', 'worseOnce'] as const).map((how) => ({ meets: { spell: 'fireball', how } })),
    ];
    const told = (gives: BoonGiven) => words.line({ name: '', text: '', kind: 'gives', gives });
    expect(under.map((one) => told(one).replace('自分だけ、', ''))).toEqual([
      '触れた相手の感覚で知覚する',
      '触れた相手の感覚でも知覚し、60フィート以内ならその位置から呪文を唱えられる',
      'サイズが大型になる',
      '震えが仕込まれている（終わらせるまで無害）',
      '使い手と一緒に動く',
      '火球への最初のセーヴに、ロールなしで成功する',
      '火球への最初のセーヴに、ロールなしで成功し、成功で半減するダメージも受けない',
      '火球へのセーヴが不利',
      '火球への最初のセーヴが不利',
    ]);
    const named = (role: AdventurerRole, level: number, name: string) =>
      adventurerOf(role, level, '5.1').actions!.find((one) => one.name === name)!;
    expect(words.line(named('ranger', 11, 'Volley'))).toContain('対象のそれぞれを選んだ射撃武器で攻撃');
    expect(words.line(named('monk', 17, 'End the Vibrations'))).toMatch(/「.+」を仕込んだ相手が対象（距離は問わない）/);
  });

  it('calls the spell only a thing casts by the name of the thing', () => {
    expect([words.spell('staff-of-the-python'), words.spell('fireball')]).toEqual(['大蛇の杖', '火球']);
    expect([words.spell('wild-shape-0.5'), words.spell('no-such-spell')]).toEqual(['野生の姿', 'no-such-spell']);
    expect(new RulesWords(ja, null, spellOf).spell('wild-shape-0.5')).toBe('Wild Shape');
    expect(words.itemDoes('elemental-gem-of-fire')).toContain('火の精霊');
  });

  it('tells what something magic does, a healing potion by its dice', () => {
    expect(['potion-of-healing', 'potion-of-resistance/fire', 'shield-1'].map((id) => words.itemDoes(id))).toEqual([
      '5フィート以内の1体、2d4+2回復',
      '火のダメージを半分にする。次の戦闘の終わりまで',
      'AC+1',
    ]);
  });
});
