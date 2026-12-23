import { type TaleNames, taleOf } from '@axe/application/adventure/battle-tale';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import { scenesOf } from '@axe/domain/adventure/beat-look';
import type { Beat } from '@axe/domain/rules5e/battle';
import { scaled, type SpellCast } from '@axe/domain/rules5e/blows';
import type { CreatureAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const ja = createSyncTranslate('ja');

/** What a creature of a book does by a name, in every part of its block. */
function deedsOf(edition: RulesEdition, id: string, name: string): CreatureAction[] {
  const { actions = [], bonus = [], reactions = [], legendary = [] } = rulesShelf(edition).monster(id)!;
  return [...actions, ...bonus, ...reactions, ...legendary].filter((one) => one.name === name);
}

/** What the monsters alone do that words tell of here, by the book and the creature. */
const DEEDS: readonly (readonly [RulesEdition, string, string])[] = [
  ['5.1', 'stone-giant', 'Rock Catching'],
  ['5.1', 'shield-guardian', 'Shield'],
  ['5.2.1', 'shield-guardian', 'Protection'],
  ['5.1', 'shrieker', 'Shriek'],
  ['5.2.1', 'shrieker-fungus', 'Shriek'],
  ['5.2.1', 'nalfeshnee', 'Pursuit'],
  ['5.2.1', 'goblin-boss', 'Redirect Attack'],
  ['5.2.1', 'sphinx-of-wonder', 'Burst of Ingenuity'],
  ['5.2.1', 'seahorse', 'Bubble Dash'],
  ['5.2.1', 'roc', 'Swoop'],
  ['5.2.1', 'dryad', 'Tree Stride'],
  ['5.1', 'dryad', 'Tree Stride'],
  ['5.1', 'unicorn', 'Teleport'],
  ['5.2.1', 'centaur-trooper', 'Trampling Charge'],
  ['5.1', 'treant', 'Animate Trees'],
  ['5.1', 'solar', 'Flying Sword'],
  ['5.1', 'sprite', 'Heart Sight'],
  ['5.2.1', 'sprite', 'Heart Sight'],
  ['5.1', 'knight', 'Leadership'],
  ['5.1', 'night-hag', 'Nightmare Haunting'],
  ['5.2.1', 'night-hag', 'Nightmare Haunting'],
  ['5.1', 'doppelganger', 'Read Thoughts'],
  ['5.1', 'sea-hag', 'Illusory Appearance'],
];

/** The spells that stand for what a creature does, by who does it. */
const CALLS: readonly (readonly [RulesEdition, string, string])[] = [
  ['5.1', 'chain-devil', 'animate-chains'],
  ['5.2.1', 'treant', 'animate-trees'],
  ['5.1', 'vampire', 'children-of-the-night'],
  ['5.1', 'wraith', 'create-specter'],
  ['5.1', 'solar', 'flying-sword'],
  ['5.1', 'ice-devil', 'ice-devil-wall'],
];

const wordsIn = (lang: (typeof SUPPORTED_LANGS)[number], edition: RulesEdition): RulesWords =>
  new RulesWords(createSyncTranslate(lang), rulesNames(), rulesShelf(edition).spellOf);

/** What one of those spells is told to do. */
function callTold(lang: (typeof SUPPORTED_LANGS)[number], [edition, id, spell]: (typeof CALLS)[number]): string {
  const one = rulesShelf(edition).spellOf(spell)!;
  const cast: SpellCast = { spell: one, dc: 17, plus: 0, bonus: 15, level: 0, known: { spell } };
  const caster = fighterIn(battleOf([['foe', dummy(), 1, 1]]), 'foe');
  const blow = { name: spell, text: '', kind: 'attack', to: 'melee', bonus: 15 } as const;
  return `${id}: ${wordsIn(lang, edition).casting(cast, scaled(caster, cast), blow)}`;
}

describe('the words of what single monsters do', () => {
  it('has a line for each of them in every language', () => {
    const blank: string[] = [];
    for (const lang of SUPPORTED_LANGS) {
      for (const [edition, id, name] of DEEDS) {
        const lines = deedsOf(edition, id, name).map((one) => wordsIn(lang, edition).line(one));
        if (lines.length < 1 || lines.some((line) => line === '' || line.includes('{{') || line.includes('feature.')))
          blank.push(`${lang} ${edition} ${id} ${name}: ${lines.join(' / ')}`);
      }
      for (const call of CALLS) {
        const line = callTold(lang, call);
        if (line.endsWith(': ') || line.includes('{{') || line.includes('feature.')) blank.push(`${lang} ${line}`);
      }
    }
    expect(blank).toEqual([]);
  });

  it('tells in Japanese what they come to', () => {
    const line = (edition: RulesEdition, id: string, name: string, at = 0): string =>
      wordsIn('ja', edition).line(deedsOf(edition, id, name)[at]);
    expect([
      line('5.2.1', 'shield-guardian', 'Protection'),
      line('5.2.1', 'roc', 'Swoop'),
      line('5.1', 'treant', 'Animate Trees', 1),
      line('5.1', 'sprite', 'Heart Sight'),
      line('5.1', 'night-hag', 'Nightmare Haunting'),
      line('5.2.1', 'night-hag', 'Nightmare Haunting'),
      callTold('ja', CALLS[3]),
    ]).toEqual([
      '5フィート以内にいる護符の持ち主に攻撃が当たったとき、次の自分の手番の始めまで持ち主のAC+5（その攻撃にも効く）',
      '飛行速度の半分まで飛ぶ、上がった先で、つかんでいる者を落とす、この移動は機会攻撃を受けない',
      '「木を動かす」で動かしたものを1つだけ元に戻す',
      '5フィート以内の1体、難易度10の魅力セーヴ、天上の者か悪魔かアンデッドは振らずに失敗、失敗すると今の気持ちと属性を知る、成功すると今の気持ちを知る',
      '長い休憩で眠っている人型生物1体の最大HPを1d10減らし、休憩の効果をなくす。減った最大HPは魔法でしか戻らない、これで死んだ悪の者の魂を魂の袋に閉じ込め、そのあいだは生き返らせられない',
      '難易度14の判断力セーヴ、失敗すると長い休憩の効果がなくなり、目を覚ますときに3d6精神ダメージを受け、最大HPもそのぶん減る、これで死んだ者の魂を魂の袋に閉じ込め、そのあいだは生き返らせられない',
      'wraith: 死んで1分以内の人型生物の死体から呼び起こす、一度に7体まで',
    ]);
  });

  it('calls what they call up, and what they do, by Japanese names', () => {
    const words = wordsIn('ja', '5.1');
    expect(['animated-tree', 'animated-chain'].map((id) => words.creature({ id, name: id }))).toEqual([
      '動く木',
      '動く鎖',
    ]);
    const named = CALLS.map(([edition, , spell]) => wordsIn('ja', edition).doing(spell));
    expect(named.filter((name) => /[a-z]/i.test(name))).toEqual([]);
  });
});

describe('the tale of what single monsters do', () => {
  const NAMES: Record<string, string> = { f: '戦士', s: 'スプライト', v: '吸血鬼' };
  const names: TaleNames = {
    nameOf: (id) => NAMES[id],
    isHero: (id) => id === 'f',
    words: new RulesWords(() => '', rulesNames(), rulesShelf('5.1').spellOf).said(),
  };
  const told = (beat: Beat): string =>
    scenesOf([beat])
      .map((scene) => decodeI18nMessage(taleOf(scene, names), ja))
      .join();

  it('says what is learnt of a heart, who is haunted, and who is on the way', () => {
    const reads = { is: 'reads', who: 'f', by: 's', name: 'Heart Sight' } as const;
    expect(told(reads)).toBe('スプライトは戦士の今の気持ちを読み取った');
    expect(told({ ...reads, alignment: 'neutral good' })).toBe(
      'スプライトは戦士の今の気持ちと属性（中立にして善）を読み取った'
    );
    expect(told({ ...reads, alignment: 'any alignment' })).toContain('決まっていない');
    expect(told({ is: 'haunted', who: 'f', by: 'v', name: 'Nightmare Haunting' })).toBe(
      '戦士は吸血鬼の見せる悪夢にうなされた'
    );
    const kept = { is: 'soulKept', who: 'f', by: 'v', name: 'Soul Bag' } as const;
    expect([true, false].map((on) => told({ ...kept, on }))).toEqual([
      '戦士の魂が吸血鬼の魂の袋に閉じ込められた',
      '戦士の魂が吸血鬼の魂の袋から解き放たれた',
    ]);
    const coming = {
      is: 'coming',
      who: 'v',
      spell: 'children-of-the-night',
      creature: 'swarm-of-bats',
      name: 'Swarm of Bats',
    } as const;
    expect(told({ ...coming, count: 5, rounds: 3 })).toBe(
      'コウモリの群れが5体、吸血鬼の所へ向かっている（着くまで3ラウンド）'
    );
  });
});

describe('the badge of what single monsters lay on somebody', () => {
  it('tells what it does', () => {
    const words = wordsIn('ja', '5.1');
    const told = [{ leads: { dice: '1d4', feet: 30 } }, { bared: 60 }, { disguised: { dc: 20 } }].map((boon) =>
      words.boon(boon)
    );
    expect(told).toEqual([
      '30フィート以内にいて、声が聞こえ言葉の通じる味方の攻撃とセーヴに+1d4',
      '考えを読まれている。読む側はこの相手への洞察、欺き、威圧、説得の判定が有利。60フィートより離れると終わる',
      '別の者の姿に見える（難易度20の〈捜査〉で見破れる）',
    ]);
  });
});
