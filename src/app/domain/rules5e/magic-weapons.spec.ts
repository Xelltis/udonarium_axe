import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, canSnap, freshTurn, headsLeft } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { boonsAbout } from '@axe/domain/rules5e/conditions';
import { doByHand } from '@axe/domain/rules5e/hand';
import { heal, takesAs } from '@axe/domain/rules5e/harm';
import { healableTo, sealedOf } from '@axe/domain/rules5e/kept-wounds';
import { glowsOf, glowsStill, isBright, isLit } from '@axe/domain/rules5e/light-sources';
import { gearOf, withGear } from '@axe/domain/rules5e/magic-items';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import type { AttackAction, Creature, DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { blowOfItem } from '@axe/domain/rules5e/weapons';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { armedHero, dueling } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const EDITIONS = ['5.1', '5.2.1'] as const;
const HIT = [15, 20] as const;
const TWENTY = [20, 20] as const;
const FAILED = [1, 20] as const;
const MADE = [20, 20] as const;

/** One who strikes with a plain weapon of a name for 1d6+2, at +4. */
function holder(weapon: string, over: Partial<Creature> = {}): Creature {
  const [club] = dummy().actions as AttackAction[];
  const type = /sword/i.test(weapon) ? 'slashing' : 'bludgeoning';
  const blow: AttackAction = { ...club, name: weapon, weapon: true, hit: { damage: [{ dice: '1d6+2', type }] } };
  return dummy({ hp: 100, actions: [blow], ...over });
}

interface Met {
  battle: Battle;
  me: Fighter;
  foe: Fighter;
  friend: Fighter;
  /** Strikes the foe with the magic weapon, with nothing done yet that turn. */
  hits(...dice: Parameters<typeof rolls>): Beat[];
}

/** Somebody with a magic weapon beside a foe, with a friend behind them. */
function wielding(id: string, edition: RulesEdition, foeIs: Partial<Creature> = {}, creature?: Creature): Met {
  const [, weapon] = id.split('/');
  const battle = battleOf(
    [
      ['me', withGear(creature ?? holder(weapon), [id], edition), 5, 5],
      ['foe', dummy({ hp: 200, ac: 1, ...foeIs }), 6, 5],
      ['friend', dummy(), 4, 5],
    ],
    { edition }
  );
  const [me, foe, friend] = ['me', 'foe', 'friend'].map((name) => fighterIn(battle, name));
  return { battle, me, foe, friend, hits: (...dice) => blow(battle, me, blowOfItem(id), rolls(...dice)) };
}

function blow(battle: Battle, me: Fighter, name: string, draw: Draw): Beat[] {
  battle.turn = me.id;
  me.spent = freshTurn();
  const beats = doByHand(battle, me, { key: `action/blow/${name}`, targets: ['foe'] }, draw);
  if (!beats) throw new Error(`${name} cannot be struck`);
  return beats;
}

function savesIn(beats: readonly Beat[]): Beat[] {
  return beats.filter(({ is }) => is === 'save');
}

describe('a mace of disruption', () => {
  it.each(EDITIONS)('asks what is of the grave for its life once it has little left, by %s', (edition) => {
    const { foe, hits } = wielding('mace-of-disruption/Mace', edition, { type: 'undead', hp: 31 });
    expect(savesIn(hits(HIT, [1, 6], [1, 6], [1, 6]))).toEqual([]);
    expect(foe.hp).toBe(26);
    hits(HIT, [1, 6], [1, 6], [1, 6], FAILED);
    expect(foe.dead).toBe(true);
  });

  it.each(EDITIONS)('frightens one who makes that save till the end of its next turn, by %s', (edition) => {
    const { battle, me, foe, hits } = wielding('mace-of-disruption/Mace', edition, { type: 'fiend', hp: 25 });
    hits(HIT, [1, 6], [1, 6], [1, 6], MADE);
    expect([foe.dead ?? false, foe.effects.map(({ condition }) => condition)]).toEqual([false, ['frightened']]);
    endTurn(battle, me, rolls());
    expect(foe.effects).toHaveLength(1);
    beginTurn(battle, me, rolls());
    endTurn(battle, me, rolls());
    expect(foe.effects).toEqual([]);
  });

  it('asks nothing of the living', () => {
    const { foe, hits } = wielding('mace-of-disruption/Mace', '5.2.1', { hp: 20 });
    expect(savesIn(hits(HIT, [1, 6], FAILED))).toEqual([]);
    expect([foe.hp, foe.dead ?? false]).toEqual([17, false]);
  });

  it('sheds light for as long as it is in hand', () => {
    const armed = armedHero('fighter', '5.2.1', [{ of: 'mace', count: 1 }], { level: 5 });
    const { battle, me } = dueling(withGear(armed, ['mace-of-disruption/Mace']), '5.2.1');
    const ground = openGround(20, 20);
    battle.ground = { ...ground, cells: ground.cells.map(() => GROUND.dark) };
    const lit = (cells: number): [boolean, boolean] => {
      const spot = { at: me.at + cells, span: 1 };
      return [isBright(battle, spot), isLit(battle, spot)];
    };
    me.grip = ['mace-of-disruption Mace'];
    expect([lit(4), lit(5), lit(8), lit(9)]).toEqual([
      [true, true],
      [false, true],
      [false, true],
      [false, false],
    ]);
    const [glow] = glowsOf(battle);
    expect(glowsStill(battle, glow)).toBe(true);
    me.grip = [];
    expect(lit(1)).toEqual([false, false]);
    expect(glowsStill(battle, glow)).toBe(false);
    me.grip = ['mace-of-disruption Mace'];
    me.creature = armed;
    expect(glowsStill(battle, glow)).toBe(false);
  });
});

describe('a mace of smiting', () => {
  const ID = 'mace-of-smiting/Mace';

  it.each(EDITIONS)('is the surer and the harder against constructs, by %s', (edition) => {
    const struck = (type: Creature['type']): (number | undefined)[] => {
      const { foe, hits } = wielding(ID, edition, { type });
      const attack = hits(HIT, [1, 6]).find((beat) => beat.is === 'attack');
      return [attack?.is === 'attack' ? attack.roll.total : undefined, 200 - foe.hp];
    };
    expect([struck('humanoid'), struck('construct')]).toEqual([
      [20, 4],
      [22, 6],
    ]);
  });

  it('deals more for a 20, twice as much to constructs: dice by the older rules, so much by the newer', () => {
    const dealt = (edition: RulesEdition, type: Creature['type']): number => {
      const { foe, hits } = wielding(ID, edition, { type });
      hits(TWENTY, [1, 6], [1, 6], [6, 6], [6, 6], [5, 6], [5, 6]);
      return 200 - foe.hp;
    };
    expect([dealt('5.1', 'humanoid'), dealt('5.1', 'construct')]).toEqual([17, 29]);
    expect([dealt('5.2.1', 'humanoid'), dealt('5.2.1', 'construct')]).toEqual([12, 21]);
  });

  it.each(EDITIONS)('destroys a construct a 20 leaves with 25 hit points or fewer, with no save, by %s', (edition) => {
    const left = (hp: number, type: Creature['type'], die: readonly [number, number]): [number, boolean] => {
      const met = wielding(ID, edition, { type });
      met.foe.hp = hp + (type === 'construct' ? 21 : 12);
      const beats = met.hits(die, ...Array.from({ length: 6 }, () => [1, 6] as const));
      expect(savesIn(beats)).toEqual([]);
      return [met.foe.hp > 25 ? 26 : met.foe.hp, met.foe.dead === true];
    };
    if (edition === '5.2.1') {
      expect([left(25, 'construct', TWENTY), left(26, 'construct', TWENTY)]).toEqual([
        [0, true],
        [26, false],
      ]);
    }
    expect(left(5, 'construct', TWENTY)).toEqual([0, true]);
    expect(left(5, 'humanoid', TWENTY)[1]).toBe(false);
    expect(left(5, 'construct', HIT)[1]).toBe(false);
  });
});

describe('a mace of terror', () => {
  it.each([
    ['5.1', 'turned', [false, false]],
    ['5.2.1', 'driven', [true, false]],
  ] as const)('drives off who fails, as the words of %s have it', (edition, flees, does) => {
    const { battle, me, foe, friend } = wielding('mace-of-terror/Mace', edition);
    me.spent = freshTurn();
    const order = { key: 'action/deed/mace-of-terror/Mace', targets: ['foe'] };
    doByHand(battle, me, order, rolls(FAILED));
    const save = { ability: 'wis', dc: 15 };
    expect(foe.effects).toEqual([expect.objectContaining({ condition: 'frightened', until: 'minute', flees, save })]);
    expect(friend.effects).toEqual([]);
    expect([canReact(foe), canSnap(foe)]).toEqual(does);
    const was = foe.at;
    battle.turn = 'foe';
    beginTurn(battle, foe, rolls());
    expect(foe.at % 20).toBe((was % 20) + 12);
    expect(foe.spent.action).toBeTruthy();
    endTurn(battle, foe, rolls(MADE));
    expect(foe.effects).toEqual([]);
  });

  it.each(EDITIONS)('has one with nowhere farther to go break loose of what holds it, or dodge, by %s', (edition) => {
    const fleeing = (change: (foe: Fighter, battle: Battle) => void): Beat[] => {
      const { battle, me, foe } = wielding('mace-of-terror/Mace', edition);
      me.spent = freshTurn();
      doByHand(battle, me, { key: 'action/deed/mace-of-terror/Mace', targets: ['foe'] }, rolls(FAILED));
      change(foe, battle);
      battle.turn = 'foe';
      return beginTurn(battle, foe, rolls());
    };
    const held = fleeing((foe) => {
      foe.effects.push({ name: 'net', from: 'friend', condition: 'restrained', escape: 10 });
    });
    expect(held.some((beat) => beat.is === 'use' && beat.name === 'Escape')).toBe(true);
    const cornered = fleeing((foe, battle) => {
      foe.at = 19;
      battle.ground = { ...battle.ground };
    });
    expect(cornered.some((beat) => beat.is === 'use' && beat.name === 'Dodge')).toBe(true);
  });

  it('counts for as much with one left to itself by either book', () => {
    const worth = EDITIONS.map((edition) => {
      const { battle, me } = wielding('mace-of-terror/Mace', edition);
      battle.turn = 'me';
      const use = usesOf(battle, me, 'action').find(({ action }) => action.name === 'mace-of-terror/Mace')!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    });
    expect(worth[0]).toBeGreaterThan(5);
    expect(worth[1]).toBeCloseTo(worth[0], 0);
  });
});

describe('a sword of life stealing', () => {
  const ID = 'sword-of-life-stealing/Longsword';

  it('gives as many temporary hit points as the dice it adds deal, by the older rules', () => {
    const { me, hits } = wielding(ID, '5.1');
    hits(TWENTY, [1, 6], [1, 6], [6, 6], [5, 6], [2, 6]);
    expect(me.tempHp).toBe(13);
  });

  it.each([
    ['5.1', 5],
    ['5.2.1', 7],
  ] as const)('goes by what it did, and not by what it would have, by %s', (edition, gained) => {
    const { me, hits } = wielding(ID, edition, { resists: ['necrotic'] });
    hits(TWENTY, [1, 6], [1, 6], [4, 6], [4, 6], [2, 6]);
    expect(me.tempHp).toBe(gained);
  });

  it.each(EDITIONS)('gives none off what is not alive, nor without a 20, by %s', (edition) => {
    const dead = wielding(ID, edition, { type: 'undead' });
    dead.hits(TWENTY);
    const plain = wielding(ID, edition);
    plain.hits(HIT);
    expect([dead.me.tempHp, plain.me.tempHp]).toEqual([0, 0]);
  });
});

describe('a sword of wounding by the older rules', () => {
  const ID = 'sword-of-wounding/Longsword';

  it('opens one wound in a turn, which bleeds the more for each', () => {
    const { battle, foe, hits, me } = wielding(ID, '5.1');
    hits(HIT, [1, 6]);
    me.spent = { ...freshTurn(), askedIn: me.spent.askedIn };
    doByHand(battle, me, { key: `action/blow/${blowOfItem(ID)}`, targets: ['foe'] }, rolls(HIT, [1, 6]));
    expect(foe.hp).toBe(194);
    battle.turn = 'foe';
    expect(dealtTo(beginTurn(battle, foe, rolls([3, 4], FAILED)), 'foe')).toEqual({ necrotic: 3 });
    hits(HIT, [1, 6]);
    battle.turn = 'foe';
    expect(dealtTo(beginTurn(battle, foe, rolls([3, 4], [2, 4], FAILED)), 'foe')).toEqual({ necrotic: 5 });
  });

  it('closes them all with one save, once they have bled', () => {
    const { battle, foe, hits } = wielding(ID, '5.1');
    hits(HIT, [1, 6]);
    hits(HIT, [1, 6]);
    battle.turn = 'foe';
    const beats = beginTurn(battle, foe, rolls([3, 4], [2, 4], MADE));
    expect([dealtTo(beats, 'foe'), savesIn(beats).length]).toEqual([{ necrotic: 5 }, 1]);
    expect(dealtTo(beginTurn(battle, foe, rolls()), 'foe')).toEqual({});
  });

  it('closes those of another who has such a sword as well, and asks no save of one they are the end of', () => {
    const { battle, foe, friend, hits, me } = wielding(ID, '5.1');
    hits(HIT, [1, 6]);
    friend.creature = me.creature;
    friend.at = foe.at + 1;
    blow(battle, friend, blowOfItem(ID), rolls(HIT, [1, 6]));
    expect(foe.effects.filter(({ festers }) => festers).length).toBe(2);
    battle.turn = 'foe';
    expect(savesIn(beginTurn(battle, foe, rolls([1, 4], [1, 4], MADE))).length).toBe(1);
    expect(foe.effects.some(({ festers }) => festers)).toBe(false);
    hits(HIT, [1, 6]);
    foe.hp = 1;
    battle.turn = 'foe';
    expect([savesIn(beginTurn(battle, foe, rolls([4, 4]))), foe.hp]).toEqual([[], 0]);
  });

  it('takes what nothing but a rest gives back', () => {
    const { battle, foe, hits } = wielding(ID, '5.1');
    foe.hp = 150;
    hits(HIT, [1, 6]);
    battle.turn = 'foe';
    beginTurn(battle, foe, rolls([4, 4], MADE));
    expect([foe.hp, sealedOf(foe), healableTo(foe)]).toEqual([143, 7, 193]);
    heal(battle, foe, 500, 'heal');
    expect(foe.hp).toBe(193);
    expect(heal(battle, foe, 500, 'heal')).toEqual([{ is: 'unhealed', who: 'foe', name: ID.replace('/', ' ') }]);
  });

  it('keeps nothing of what came off its temporary hit points from being regained', () => {
    const { foe, hits } = wielding(ID, '5.1');
    foe.tempHp = 2;
    hits(HIT, [1, 6]);
    expect([foe.tempHp, foe.hp, sealedOf(foe)]).toEqual([0, 199, 1]);
  });

  it.each([
    ['a short', (one: Fighter) => restShort(one, rolls([4, 8]))],
    ['a long', (one: Fighter) => restLong(one, '5.1')],
  ])('has %s rest give those back first', (_, rests) => {
    const { battle, foe, hits } = wielding(ID, '5.1');
    hits(HIT, [1, 6]);
    battle.turn = 'foe';
    beginTurn(battle, foe, rolls([1, 4], MADE));
    expect(sealedOf(foe)).toBe(4);
    rests(foe);
    expect([sealedOf(foe), foe.hp]).toEqual([0, 200]);
  });
});

describe('a sword of wounding by the newer rules', () => {
  it('keeps who fails from regaining any hit points, till a save at the end of a turn', () => {
    const { battle, foe, hits } = wielding('sword-of-wounding/Longsword', '5.2.1');
    expect(dealtTo(hits(HIT, [1, 6], [2, 6], [3, 6], FAILED), 'foe')).toEqual({ slashing: 3, necrotic: 5 });
    heal(battle, foe, 5, 'heal');
    expect([foe.hp, sealedOf(foe)]).toEqual([192, 0]);
    battle.turn = 'foe';
    endTurn(battle, foe, rolls(FAILED));
    heal(battle, foe, 5, 'heal');
    expect(foe.hp).toBe(192);
    endTurn(battle, foe, rolls(MADE));
    heal(battle, foe, 5, 'heal');
    expect(foe.hp).toBe(197);
  });
});

describe('a vorpal sword', () => {
  const ID = 'vorpal-sword/Longsword';
  const beast = (id: string, edition: RulesEdition): Creature => rulesShelf(edition).monster(id);

  it.each(EDITIONS)('goes through resistance to slashing damage and nothing else, by %s', (edition) => {
    const { battle, foe, hits } = wielding(ID, edition, { resists: ['slashing'] });
    hits(HIT, [3, 6]);
    expect(foe.hp).toBe(192);
    const struck = { by: 'weapon', through: 'slashing' } as const;
    const times = (over: Partial<Creature>, type: DamageKind): number =>
      takesAs({ ...foe, creature: { ...foe.creature, ...over } }, type, true, { battle, struck });
    expect([times({ immune: ['slashing'] }, 'slashing'), times({ resists: ['fire'] }, 'fire')]).toEqual([0, 0.5]);
  });

  it.each(EDITIONS)('takes one head of several, and the last with the life of it, by %s', (edition) => {
    const { foe, hits } = wielding(ID, edition, beast('hydra', edition));
    foe.creature = { ...foe.creature, ac: 1 };
    hits(TWENTY, [1, 6], [1, 6]);
    expect([headsLeft(foe), foe.dead ?? false]).toEqual([4, false]);
    const ettin = wielding(ID, edition, { ...beast('ettin', edition), ac: 1 });
    ettin.hits(TWENTY, [1, 6], [1, 6]);
    expect([headsLeft(ettin.foe), ettin.foe.dead ?? false]).toEqual([1, false]);
    ettin.hits(TWENTY, [1, 6], [1, 6]);
    expect(ettin.foe.dead).toBe(true);
  });

  it('deals a creature with legendary actions 6d8 more with the blow, by the older rules', () => {
    const { foe, hits } = wielding(ID, '5.1', { ...beast('adult-red-dragon', '5.1'), ac: 1 });
    const dice = Array.from({ length: 6 }, () => [2, 8] as const);
    const beats = hits(TWENTY, [1, 6], [1, 6], ...dice);
    expect([dealtTo(beats, 'foe'), beats.filter(({ is }) => is === 'hurt').length]).toEqual([{ slashing: 19 }, 1]);
    expect(foe.used).toEqual({});
  });

  it('has one with legendary resistance spend a time of it for 30 more, and die with none left, by the newer', () => {
    const { foe, hits } = wielding(ID, '5.2.1', { ...beast('adult-red-dragon', '5.2.1'), ac: 1 });
    const key = foe.creature.traits!.find(({ does }) => does === 'legendaryResistance')!.name;
    const beats = hits(TWENTY, [1, 6], [1, 6]);
    expect(dealtTo(beats, 'foe')).toEqual({ slashing: 37 });
    expect(beats).toContainEqual({ is: 'use', who: 'foe', name: key, as: 'trait', targets: [] });
    expect(foe.used).toEqual({ [key]: 1 });
    foe.used[key] = 3;
    hits(TWENTY, [1, 6], [1, 6]);
    expect(foe.dead).toBe(true);
  });

  it.each([{ type: 'ooze' }, { type: 'plant' }, { swarm: true }, { immune: ['slashing'] }, { id: 'xorn' }] as const)(
    'finds no head to take on %o',
    (over) => {
      const { foe, hits } = wielding(ID, '5.2.1', over as Partial<Creature>);
      hits(TWENTY, [1, 6], [1, 6]);
      expect(foe.dead ?? false).toBe(false);
    }
  );
});

describe('a holy avenger', () => {
  const paladin = (level: number): Creature =>
    armedHero('paladin', '5.2.1', [{ of: 'longsword', count: 1 }], { level });
  const helped = ({ battle, friend }: Pick<Met, 'battle' | 'friend'>, col: number): boolean => {
    friend.at = 5 * 20 + col;
    return boonsAbout(battle, friend).some(({ savesWellAgainst }) => savesWellAgainst?.includes('magic'));
  };

  it('has its bearer and those of its side near it save the better against magic, while it is in hand', () => {
    const met = wielding('holy-avenger/Longsword', '5.2.1', {}, paladin(16));
    met.me.grip = ['holy-avenger Longsword'];
    const own = (): boolean => boonsAbout(met.battle, met.me).some(({ savesWellAgainst }) => savesWellAgainst);
    expect([own(), helped(met, 7), helped(met, 8)]).toEqual([true, true, false]);
    expect(boonsAbout(met.battle, met.foe).some(({ savesWellAgainst }) => savesWellAgainst)).toBe(false);
    met.me.grip = [];
    expect([own(), helped(met, 7)]).toEqual([false, false]);
  });

  it('reaches 30 feet from the seventeenth level on', () => {
    const met = wielding('holy-avenger/Longsword', '5.2.1', {}, paladin(17));
    met.me.grip = ['holy-avenger Longsword'];
    expect([helped(met, 11), helped(met, 12)]).toEqual([true, false]);
  });
});

describe('a dwarven thrower', () => {
  const THROWER = 'dwarven-thrower/Warhammer';

  it.each(EDITIONS)('is thrown at whoever is up to 60 feet off, and flies back to the hand, by %s', (edition) => {
    const dwarf = armedHero('fighter', edition, [{ of: 'warhammer', count: 1 }], {
      level: 5,
      picks: { people: 'dwarf', past: 'criminal' },
    });
    const { battle, me, foe } = dueling(withGear(dwarf, [THROWER], edition), edition, 4, { type: 'humanoid' });
    me.grip = [blowOfItem(THROWER)];
    const beats = blow(battle, me, blowOfItem(THROWER), rolls(HIT));
    expect(beats.find(({ is }) => is === 'attack')).toMatchObject({ far: true, hit: true });
    expect(foe.hp).toBeLessThan(500);
    expect([me.grip, battle.dropped ?? []]).toEqual([[blowOfItem(THROWER)], []]);
  });
});

describe('other weapons', () => {
  it('has a frost brand keep off fire only while it is held', () => {
    const armed = armedHero('fighter', '5.2.1', [{ of: 'longsword', count: 1 }], { level: 5 });
    const { me } = dueling(withGear(armed, ['frost-brand/Longsword']), '5.2.1');
    const burns = (...grip: string[]): number => takesAs(Object.assign(me, { grip }), 'fire', true);
    expect([burns('frost-brand Longsword'), burns('Longsword')]).toEqual([0.5, 1]);
  });

  it('asks what a weapon asks by its magic besides what the blow does by itself', () => {
    const [mace] = holder('Longsword').actions as AttackAction[];
    const then: AttackAction['then'] = { save: 'con', dc: 10, fail: { conditions: [{ is: 'poisoned' }] } };
    const mine = holder('Longsword', { actions: [{ ...mace, then }] });
    const { foe, hits } = wielding('giant-slayer/Longsword', '5.2.1', { type: 'giant' }, mine);
    hits(HIT, [1, 6], [1, 6], [1, 6], FAILED, FAILED);
    expect(foe.effects.map(({ condition }) => condition).sort()).toEqual(['poisoned', 'prone']);
  });

  it('rolls what a vicious weapon adds for a 20 by the older rules', () => {
    const { foe, hits } = wielding('vicious-weapon/Mace', '5.1');
    hits(TWENTY, [1, 6], [1, 6], [6, 6], [3, 6]);
    expect(foe.hp).toBe(187);
  });

  it('has none of the weapons only the newer rules have in the older', () => {
    const found = (edition: RulesEdition): readonly string[] => gearOf('uncommon', edition, [holder('Mace')]);
    expect(found('5.2.1')).toContain('weapon-of-warning/Mace');
    expect(found('5.1')).not.toContain('weapon-of-warning/Mace');
  });
});
