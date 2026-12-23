import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition, SmallAction } from '@axe/domain/rules5e/rules-data';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const CURSED: Partial<EffectOn> = { name: 'Bite', ails: 'curse', until: 'cured', boon: {}, sways: true };
const CHARMED: Partial<EffectOn> = { name: 'dominate-person', condition: 'charmed', sways: true, turns: 10 };

/** One beside a friend that something of the foe's has turned against them, both of them hurt. */
function parted(mine: Creature, by: Partial<EffectOn>, edition: RulesEdition = '5.1') {
  const battle = battleOf(
    [
      ['me', mine, 5, 5],
      ['friend', dummy({ hp: 100 }), 6, 5],
      ['foe', dummy(), 12, 12],
    ],
    { edition }
  );
  const [me, friend] = ['me', 'friend'].map((id) => fighterIn(battle, id));
  friend.hp = 20;
  friend.home = friend.side;
  friend.side = 'foes';
  friend.effects.push({ name: '', from: 'foe', ...by });
  battle.turn = 'me';
  return { battle, me, friend };
}

/** Whether the hand is let do something at the friend, and whether one that acts by itself would. */
function mayTurn({ battle, me }: { battle: Battle; me: Fighter }, name: string): [byHand: boolean, byItself: boolean] {
  const { key } = handUsesOf(battle, me).find((use) => use.key.includes(name))!;
  const byHand = prospectsOf(battle, me, key, handReach(battle, me)).some(({ who }) => who === 'friend');
  const uses = [...usesOf(battle, me, 'action'), ...usesOf(battle, me, 'bonus')];
  const use = uses.find(({ action, cast }) => (cast?.spell.id ?? action.name).includes(name))!;
  const { worth, aim } = bestAim(battle, me, use, temperOf(me));
  me.spent = freshTurn();
  return [byHand, worth > 0 && aim.targets?.[0] === 'friend'];
}

const touch = (more: Partial<SmallAction>): Creature =>
  dummy({ actions: [{ kind: 'heal', name: 'Touch', text: '', range: 5, dice: '1d4', perDay: 20, ...more }] });

describe('one of its own that something has turned against them', () => {
  it('is given back by a spell that ends that', () => {
    const at = parted(casterOf({ 'remove-curse': 3 }), CURSED);
    expect(mayTurn(at, 'remove-curse')).toEqual([true, true]);
    const { battle, me, friend } = at;
    doByHand(battle, me, { key: 'action/spell/remove-curse/3', targets: ['friend'] }, rolls());
    expect([friend.side, friend.home, friend.effects]).toEqual(['party', undefined, []]);
  });

  it('is nobody to help with anything else, healing among it', () => {
    expect(mayTurn(parted(casterOf({ 'remove-curse': 3 }), CHARMED), 'remove-curse')).toEqual([false, false]);
    expect(mayTurn(parted(casterOf({ 'cure-wounds': 1 }), CURSED), 'cure-wounds')).toEqual([false, false]);
  });

  it('is given back by a touch that ends that, or out of a store of points that has them', () => {
    expect(mayTurn(parted(touch({ lifts: ['curse'] }), CURSED), 'Touch')).toEqual([true, true]);
    expect(mayTurn(parted(touch({ lifts: ['disease'] }), CURSED), 'Touch')).toEqual([false, false]);
    const store = touch({ pooled: { cures: ['charmed', 'disease'], cost: 5 } });
    expect(mayTurn(parted(store, CHARMED), 'Touch')).toEqual([true, true]);
    const short = parted(store, CHARMED);
    short.me.used['Touch'] = 16;
    expect(mayTurn(short, 'Touch')[1]).toBe(false);
  });

  it('is worth more given back than one as badly off that is not turned', () => {
    const at = parted(casterOf({ 'remove-curse': 3 }), CURSED);
    const other = { ...at.friend, id: 'other', side: at.me.side, home: undefined, at: at.me.at + 20 };
    other.effects = [{ ...CURSED, sways: undefined, name: 'Bite', from: 'foe' }];
    at.battle.fighters.push(other);
    expect(mayTurn(at, 'remove-curse')).toEqual([true, true]);
  });

  it('is given back lying down as well, and left be where it stands by out of the fight', () => {
    const at = parted(casterOf({ 'remove-curse': 3 }), CURSED);
    at.friend.hp = 0;
    expect(mayTurn(at, 'remove-curse')).toEqual([true, true]);
    at.friend.idle = true;
    expect(mayTurn(at, 'remove-curse')).toEqual([false, false]);
  });

  it('is none of the foes, whatever turned one of those', () => {
    const at = parted(casterOf({ 'remove-curse': 3 }), CURSED);
    at.friend.home = 'foes';
    expect(mayTurn(at, 'remove-curse')).toEqual([false, false]);
  });
});
