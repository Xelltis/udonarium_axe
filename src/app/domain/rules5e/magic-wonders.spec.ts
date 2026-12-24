import { checkOddsOf } from '@axe/domain/rules5e/ability-checks';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { harmOfFall } from '@axe/domain/rules5e/aloft';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { flies, freshTurn } from '@axe/domain/rules5e/battle';
import { modeOfBlow, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { breathesWater } from '@axe/domain/rules5e/breath';
import { isUnread } from '@axe/domain/rules5e/closed-minds';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { endUnworn } from '@axe/domain/rules5e/donning';
import { doByHand, handUsesOf, keepOf } from '@axe/domain/rules5e/hand';
import { asFound } from '@axe/domain/rules5e/item-charges';
import { gearOf, withGear } from '@axe/domain/rules5e/magic-items';
import { beadsDrawn, beadsIn } from '@axe/domain/rules5e/magic-wonders';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isKnownTo } from '@axe/domain/rules5e/sensing';
import { energyIn } from '@axe/domain/rules5e/slots-lent';
import { spellsIn } from '@axe/domain/rules5e/spells-in-things';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const HIGH = [20, 20] as const;
const LOW = [1, 20] as const;
const at = (col: number, row: number): number => row * 20 + col;
type Placed = readonly [string, Creature, number, number];

const stout = (over: Partial<Creature> = {}): Creature => dummy({ hp: 900, ac: 10, ...over });

/** One of the ninth level with something magic on, and others about. */
function wearing(
  id: string,
  edition: RulesEdition,
  others: readonly Placed[] = [['foe', stout(), 8, 5]],
  role: AdventurerRole = 'wizard'
) {
  const { spells } = rulesShelf(edition);
  const own = adventurerOf(role, 9, edition, { spells, seed: 'wonders' });
  const battle: Battle = battleOf([['me', { ...withGear(own, [id], edition), hp: 900 }, 5, 5], ...others], { edition });
  const me = fighterIn(battle, 'me');
  me.grip = /^(?:wand|rod)-/.test(id) ? [id] : [];
  return { battle, me, one: (name: string) => fighterIn(battle, name) };
}

const keysOf = (battle: Battle, who: Fighter, part: RegExp): string[] =>
  handUsesOf(battle, who)
    .filter(({ key, isReady }) => isReady && part.test(key))
    .map(({ key }) => key);
const has = (one: Fighter, condition: string): boolean => one.effects.some((each) => each.condition === condition);
const lostBy = ({ maxHp, hp }: Fighter): number => maxHp - hp;
const again = (who: Fighter): void => {
  who.spent = freshTurn();
};
const does = (battle: Battle, who: Fighter, order: Parameters<typeof doByHand>[2], draw: Draw = rolls()): Beat[] =>
  doByHand(battle, who, order, draw) ?? [];

describe.each(EDITIONS)('the rings that change how one goes about, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  it('swim, walk on water, and have one fall unhurt', () => {
    expect(speedOf(wearing('ring-of-swimming', edition).battle, wearing('ring-of-swimming', edition).me, 'swim')).toBe(
      40
    );
    const wet = wearing('ring-of-water-walking', edition);
    expect(keysOf(wet.battle, wet.me, /water-walk/)).toHaveLength(isOlder ? 0 : 1);
    expect(wet.me.creature.traits?.some(({ boon }) => boon?.overWater) ?? false).toBe(isOlder);
    expect(harmOfFall(wearing('ring-of-feather-falling', edition).me, 100)).toBe(0);
    expect(harmOfFall(wearing('ring-of-swimming', edition).me, 100)).toBe(10);
  });

  it('move things by thought alone, by the older book none that anybody has on', () => {
    const { battle, me } = wearing('ring-of-telekinesis', edition);
    expect(keysOf(battle, me, /telekinesis/).map((key) => key.split('/').at(-1))).toEqual(
      isOlder ? ['object'] : ['creature', 'object']
    );
  });

  it('frighten beasts alone', () => {
    const wolf = rulesShelf(edition).monster('wolf');
    const { battle, me, one } = wearing('ring-of-animal-influence', edition, [
      ['foe', stout(), 7, 5],
      ['foe-wolf', { ...wolf, hp: 90 }, 7, 6],
    ]);
    const [key] = keysOf(battle, me, /spell\/fear.*animal-influence/);
    does(battle, me, { key, at: at(7, 5) }, rolls(LOW, LOW));
    expect([
      has(one('foe'), 'frightened'),
      has(one('foe-wolf'), 'frightened'),
      me.used['ring-of-animal-influence'],
    ]).toEqual([false, true, 1]);
  });

  it('see through walls, at a price from the second time on', () => {
    const { battle, me, one } = wearing('ring-of-x-ray-vision', edition);
    one('foe').hidden = 30;
    battle.ground = { ...battle.ground, cells: battle.ground.cells.map((_, cell) => (cell % 20 === 7 ? 3 : 0)) };
    const [key] = keysOf(battle, me, /x-ray/);
    does(battle, me, { key });
    expect([isKnownTo(battle, me, one('foe')), exhaustionOf(me)]).toEqual([true, 0]);
    me.effects = [];
    again(me);
    does(battle, me, { key }, rolls(LOW));
    expect(exhaustionOf(me)).toBe(1);
  });

  it('close wounds as time goes by, and have a lost hand grow back', () => {
    const { battle, me } = wearing('ring-of-regeneration', edition, []);
    battle.turn = '';
    me.hp = 500;
    me.effects.push({ name: 'x', from: 'x', boon: { maimed: 1, until: 'cured' } });
    wearBetweenFights(battle, 150, () => 0.5);
    expect(me.hp).toBe(504);
    wearBetweenFights(battle, 50, () => 0.5);
    expect(me.hp).toBe(508);
    expect(me.effects.some(({ boon }) => boon?.maimed)).toBe(true);
    wearBetweenFights(battle, 6 * 14400, () => 0.5);
    expect(me.effects.some(({ boon }) => boon?.maimed)).toBe(false);
  });

  it('grant wishes, and are but rings after the third', () => {
    const { battle, me } = wearing('ring-of-three-wishes', edition);
    expect(me.creature.actions?.some(({ name }) => name === 'ring-of-three-wishes')).toBe(true);
    me.used['ring-of-three-wishes'] = 2;
    battle.leisure = true;
    const [key] = keysOf(battle, me, /wish.*three-wishes/);
    does(battle, me, { key, targets: ['me'], at: me.at }, () => 0.5);
    expect(battle.gearCame).toEqual([{ who: 'me', id: 'ring-of-three-wishes', as: 'plain' }]);
  });
});

describe.each(EDITIONS)('a ring of shooting stars, by the %s rules', (edition) => {
  const RING = 'ring-of-shooting-stars';
  const isOlder = edition === '5.1';

  it('lets as many motes fly as charges go into it, each harming by itself', () => {
    const { battle, me, one } = wearing(RING, edition, [
      ['foe', stout(), 10, 5],
      ['foe-far', stout(), 10, 14],
    ]);
    const all = keysOf(battle, me, /:stars/);
    expect(all.map((key) => key.split('/').at(-1))).toEqual(['0*1', '0*2', '0*3']);
    const beats = does(battle, me, { key: all[2], points: [at(10, 5), at(10, 6), at(10, 14)] }, () => 0.01);
    expect(dealtTo(beats, 'foe')).toEqual({ [isOlder ? 'fire' : 'radiant']: 10 });
    expect([lostBy(one('foe-far')), me.used[RING]]).toEqual([5, 3]);
  });

  it('puts up spheres that go off at whoever comes near, the fewer the harder', () => {
    const { battle, me, one } = wearing(RING, edition, [['foe', stout(), 14, 5]]);
    const [key] = keysOf(battle, me, /spheres/);
    does(battle, me, { key, points: [at(10, 5), at(10, 9)] }, () => 0.01);
    expect([me.holding, battle.standing[0].points]).toEqual([`${RING}:spheres`, [at(10, 5), at(10, 9)]]);
    one('foe').at = at(11, 5);
    const beats = settleStanding(battle, () => 0.01);
    expect(dealtTo(beats, 'foe')).toEqual({ lightning: 5 });
    expect(battle.standing[0].points).toEqual([at(10, 9)]);
    one('foe').at = at(11, 9);
    const last = settleStanding(battle, () => 0.99);
    expect(dealtTo(last, 'foe')).toEqual(isOlder ? {} : { lightning: 10 });
    expect([battle.standing, me.used[RING]]).toEqual([[], 2]);
  });
});

describe('the rings of elemental command', () => {
  const RING = 'ring-of-fire-elemental-command';
  const elemental = (edition: RulesEdition, id = 'fire-elemental') => ({
    ...rulesShelf(edition).monster(id),
    hp: 200,
  });

  it('strike elementals the better, by the older book those of their plane alone, and are struck the worse', () => {
    const modes = (edition: RulesEdition, id: string) => {
      const { battle, me, one } = wearing(RING, edition, [['foe', elemental(edition, id), 6, 5]]);
      return [
        modeOfBlow(battle, me, one('foe'), { far: false, long: false }),
        modeOfBlow(battle, one('foe'), me, { far: false, long: false }),
      ];
    };
    expect(modes('5.1', 'fire-elemental')).toEqual(['advantage', 'disadvantage']);
    expect(modes('5.1', 'water-elemental')).toEqual(['plain', 'plain']);
    expect(modes('5.2.1', 'water-elemental')).toEqual(['advantage', 'disadvantage']);
  });

  it('is roused by the older book as one of its plane is slain, and has its spells from then on', () => {
    const before = wearing(RING, '5.1', [['foe', { ...elemental('5.1'), hp: 1 }, 6, 5]]);
    expect(keysOf(before.battle, before.me, /@ring/).map((key) => key.split('/')[2])).toEqual(['dominate-monster']);
    before.me.grip = undefined;
    does(before.battle, before.me, { key: 'action/blow/Dagger', targets: ['foe'] }, rolls(HIGH, [4, 4], [4, 4]));
    expect(before.battle.gearCame).toEqual([{ who: 'me', id: RING, as: `${RING}-roused` }]);
    const after = wearing(`${RING}-roused`, '5.1');
    expect(keysOf(after.battle, after.me, /@ring/).map((key) => key.split('/')[2])).toEqual([
      'dominate-monster',
      'burning-hands',
      'fireball',
      'wall-of-fire',
      'wall-of-fire',
    ]);
    expect(after.me.creature.immune).toContain('fire');
  });

  it('compels an elemental for a turn by the newer book', () => {
    const { battle, me, one } = wearing(RING, '5.2.1', [['foe', elemental('5.2.1'), 7, 5]]);
    const [key] = keysOf(battle, me, /compels/);
    does(battle, me, { key, targets: ['foe'] }, rolls(LOW));
    expect([has(one('foe'), 'charmed'), one('foe').side]).toEqual([true, 'party']);
  });
});

describe.each(EDITIONS)('what spells are cast into, by the %s rules', (edition) => {
  const RING = 'ring-of-spell-storing';

  it('keeps five levels of them for its wearer, with the numbers of whoever cast them in', () => {
    const friend = casterOf({ harm: 6, 'cure-wounds': 1, 'scorching-ray': 2 }, { hp: 60 });
    const { battle, me, one } = wearing(RING, edition, [
      ['friend', friend, 5, 6],
      ['foe', stout(), 9, 5],
    ]);
    battle.turn = 'friend';
    const caster = one('friend');
    const into = (key: string) => {
      again(caster);
      const keep = keepOf(battle, caster, key);
      if (!keep) return null;
      does(battle, caster, { key: keep.key });
      return keep.guardian;
    };
    expect(into('action/spell/scorching-ray/2')).toBe(`me|${RING}`);
    expect(into('action/spell/scorching-ray/3')).toBe(`me|${RING}`);
    expect(spellsIn(me, RING).map(({ known, dc }) => [known.spell, known.level, dc])).toEqual([
      ['scorching-ray', 2, 13],
      ['scorching-ray', 3, 13],
    ]);
    expect([me.used[RING], into('action/spell/cure-wounds/1'), caster.used['slot:2']]).toEqual([5, null, 1]);
    battle.turn = 'me';
    const kept = keysOf(battle, me, /scorching-ray.*@ring/);
    expect(kept).toHaveLength(2);
    does(battle, me, { key: kept[0], targets: ['foe'] }, () => 0.9);
    expect([spellsIn(me, RING).length, me.used[RING], lostBy(one('foe')) > 0]).toEqual([1, 3, true]);
  });

  it('is found with some in it', () => {
    const { spells } = rulesShelf(edition);
    const state = asFound(RING, edition, () => 0.99, spells);
    expect([state?.[RING].used, (state?.[RING].spells ?? []).length > 0]).toEqual([5, true]);
    expect(asFound(RING, edition, () => 0.01, spells)).toBeUndefined();
  });
});

describe.each(EDITIONS)('what is worn for more than guarding, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  it('flies in the dark with both hands free, and turns into a bat that keeps its mind', () => {
    const { battle, me } = wearing('cloak-of-the-bat', edition, [['foe', stout(), 16, 16]]);
    expect(checkOddsOf(battle, me, { ability: 'dex', skill: 'stealth' }).mode).toBe('advantage');
    settleStanding(battle, rolls());
    expect(flies(me)).toBe(false);
    battle.ground = { ...battle.ground, cells: battle.ground.cells.map(() => 16) };
    settleStanding(battle, rolls());
    expect([flies(me), speedOf(battle, me, 'fly')]).toEqual([true, 40]);
    me.grip = ['Dagger'];
    settleStanding(battle, rolls());
    expect(flies(me)).toBe(false);
    me.grip = [];
    const [key] = keysOf(battle, me, /polymorph.*bat/);
    const mind = me.creature.scores[3];
    does(battle, me, { key, targets: ['me'] });
    expect([me.creature.id, me.creature.scores[3], me.used['cloak-of-the-bat:bat']]).toEqual(['bat', mind, 1]);
  });

  it('breathes under water and swims in a cloak of the manta ray', () => {
    const { battle, me } = wearing('cloak-of-the-manta-ray', edition);
    expect([breathesWater(me), speedOf(battle, me, 'swim')]).toEqual([true, 60]);
  });

  it('leaves its wearer looking like themselves again as the hat of disguise comes off, and not one who never had it on', () => {
    const { battle, me } = wearing('hat-of-disguise', edition);
    const [key] = keysOf(battle, me, /hat-of-disguise/);
    does(battle, me, { key });
    const isDisguised = (): boolean => me.effects.some(({ name }) => name === 'disguise-self');
    expect(isDisguised()).toBe(true);
    endUnworn(me, ['ring-of-swimming']);
    expect(isDisguised()).toBe(true);
    endUnworn(me, ['hat-of-disguise']);
    expect(isDisguised()).toBe(false);
  });

  it('casts what the book has it cast, as often as that says', () => {
    const uses = (id: string) => {
      const { battle, me } = wearing(id, edition);
      return keysOf(battle, me, new RegExp(id)).map((key) => key.split('/')[2]);
    };
    expect(uses('boots-of-levitation')).toEqual(['levitate']);
    expect(uses('hat-of-disguise')).toEqual(['disguise-self']);
    expect(uses('medallion-of-thoughts').length).toBeGreaterThan(0);
    const { battle, me } = wearing('helm-of-telepathy', edition);
    me.used = { 'helm-of-telepathy:reads': 1, 'helm-of-telepathy:suggests': 1 };
    expect(new Set(keysOf(battle, me, /telepathy/).map((key) => key.split('/')[2]))).toEqual(
      new Set(isOlder ? ['detect-thoughts'] : [])
    );
  });

  it('keeps its wearer from being read, and from what is breathed in', () => {
    const { battle, me } = wearing('ring-of-mind-shielding', edition);
    expect([isUnread(battle, me, { by: 'foe' }), isUnread(battle, me, { by: 'me' })]).toEqual([true, false]);
    const { battle: airy, me: at_ } = wearing('necklace-of-adaptation', edition);
    const mode = (against: object) => saveOddsOf(airy, at_, 'con', { name: 'x', by: 'foe', ...against }).mode;
    expect([mode({ name: 'cloudkill', spell: true }), mode({ brings: ['poisoned'] }), mode({})]).toEqual(
      isOlder ? ['advantage', 'plain', 'plain'] : ['plain', 'advantage', 'plain']
    );
  });

  it('knows where foes are for as long as the wand is held', () => {
    const { battle, me, one } = wearing('wand-of-enemy-detection', edition);
    one('foe').effects.push({ name: 'x', from: 'foe', condition: 'invisible' });
    one('foe').hidden = 30;
    const [key] = keysOf(battle, me, /enemy-detection/);
    does(battle, me, { key });
    expect(isKnownTo(battle, me, one('foe'))).toBe(true);
    me.grip = [];
    settleStanding(battle, rolls());
    expect(me.effects).toEqual([]);
  });

  it('cancels a spell by a stone, till so many levels are canceled', () => {
    const foe = casterOf({ 'hold-person': 2, harm: 6 });
    const { battle, me, one } = wearing('ioun-stone-of-absorption', edition, [['foe', foe, 8, 5]], 'fighter');
    battle.turn = 'foe';
    does(battle, one('foe'), { key: 'action/spell/hold-person/2', targets: ['me'] }, rolls(LOW));
    expect([has(me, 'paralyzed'), me.used['ioun-stone-of-absorption'], me.reacted]).toEqual([false, 2, true]);
    again(one('foe'));
    me.reacted = undefined;
    does(battle, one('foe'), { key: 'action/spell/harm/6', targets: ['me'] }, () => 0.01);
    expect(lostBy(me) > 0 || me.maxHp < 900).toBe(true);
    me.used['ioun-stone-of-absorption'] = 18;
    again(one('foe'));
    does(battle, one('foe'), { key: 'action/spell/hold-person/2', targets: ['me'] }, rolls(LOW));
    expect(battle.gearCame).toEqual([{ who: 'me', id: 'ioun-stone-of-absorption', as: 'plain' }]);
  });

  it('gives back fifteen hit points an hour', () => {
    const { battle, me } = wearing('ioun-stone-of-regeneration', edition, []);
    battle.turn = '';
    me.hp = 500;
    wearBetweenFights(battle, 1250, () => 0.5);
    expect(me.hp).toBe(530);
  });

  it('takes a spell in with a rod, to cast by its energy in place of a slot', () => {
    const ROD = 'rod-of-absorption';
    const { battle, me, one } = wearing(ROD, edition, [['foe', casterOf({ 'hold-person': 2 }), 8, 5]], 'cleric');
    battle.turn = 'foe';
    does(battle, one('foe'), { key: 'action/spell/hold-person/2', targets: ['me'] }, rolls(LOW));
    expect([has(me, 'paralyzed'), energyIn(me, ROD)]).toEqual([false, 2]);
    battle.turn = 'me';
    const lent = keysOf(battle, me, /~rod/);
    expect(new Set(lent.map((key) => /\/(\d)~/.exec(key)?.[1]))).toEqual(new Set(['1', '2']));
    const before = { ...me.used };
    const use = handUsesOf(battle, me).find(({ key }) => key === lent[0])!;
    does(battle, me, { key: use.key, targets: [use.asks === 'foe' ? 'foe' : 'me'], at: at(8, 5) }, () => 0.5);
    expect(Object.keys(me.used).filter((key) => key.startsWith('slot:') && me.used[key] !== before[key])).toEqual([]);
    expect(energyIn(me, ROD)).toBe(2 - (use.slot ?? 0));
  });

  it('rules those it is shown to for hours, till they are harmed', () => {
    const { battle, me, one } = wearing('rod-of-rulership', edition);
    const [key] = keysOf(battle, me, /rulership/);
    does(battle, me, { key }, rolls(LOW));
    expect([has(one('foe'), 'charmed'), one('foe').side]).toEqual([true, 'party']);
  });
});

describe('a necklace of prayer beads', () => {
  it('has three to six beads, drawn as it is found, each cast once a day with a bonus action', () => {
    const cleric = adventurerOf('cleric', 5, '5.2.1');
    const [offered] = gearOf('rare', '5.2.1', [cleric]).filter((id) => id.startsWith('necklace-of-prayer'));
    const drawn = beadsDrawn(offered, rolls([2, 4], [5, 20], [5, 20], [16, 20], [20, 20]));
    expect(beadsIn(drawn.split('/')[1])).toEqual(['blessing', 'blessing', 'favor', 'windwalking']);
    const { battle, me } = wearing(drawn, '5.2.1', undefined, 'cleric');
    const keys = keysOf(battle, me, /^bonus\/spell\/bless.*prayer/);
    expect(keys).toHaveLength(2);
    does(battle, me, { key: keys[0], targets: ['me'] });
    again(me);
    expect(keysOf(battle, me, /^bonus\/spell\/bless.*prayer/)).toHaveLength(1);
    expect(beadsDrawn('ring-of-swimming', rolls())).toBe('ring-of-swimming');
  });
});
