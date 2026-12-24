import { isDown, isUp } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { conditionsOf, dropEffects, hasCondition } from '@axe/domain/rules5e/conditions';
import { bring, grant, heal, hurt, inflict, saveAgainstDeath, shove } from '@axe/domain/rules5e/harm';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const FROM = { by: 'foe', name: 'Club' };

describe('harm done to somebody', () => {
  it('is soaked up by temporary hit points first', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    a.tempHp = 5;
    hurt(battle, a, [{ type: 'fire', amount: 8 }], FROM, rolls());
    expect([a.tempHp, a.hp]).toEqual([0, 17]);
  });

  it('kills a monster outright and lays one of the party down', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 2, 1],
    ]);
    const a = fighterIn(battle, 'a');
    const foe = fighterIn(battle, 'foe');
    expect(hurt(battle, foe, [{ type: 'fire', amount: 20 }], FROM, rolls()).at(-1)).toEqual({ is: 'dead', who: 'foe' });
    hurt(battle, a, [{ type: 'fire', amount: 20 }], FROM, rolls());
    expect(isDown(a)).toBe(true);
    expect(conditionsOf(a).sort()).toEqual(['prone', 'unconscious']);
  });

  it('kills one of the party at once when there is their whole worth of it left over', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    hurt(battle, a, [{ type: 'fire', amount: 40 }], FROM, rolls());
    expect(a.dead).toBe(true);
  });

  it('fails a death save for one struck while down, two for a critical hit', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    hurt(battle, a, [{ type: 'fire', amount: 20 }], FROM, rolls());
    hurt(battle, a, [{ type: 'fire', amount: 1 }], FROM, rolls());
    expect([a.failed, a.dead]).toEqual([1, undefined]);
    hurt(battle, a, [{ type: 'fire', amount: 1 }], { ...FROM, crit: true }, rolls());
    expect(a.dead).toBe(true);
  });

  it('leaves the walking dead up by a save, unless it was radiant', () => {
    const zombie = dummy({ traits: [{ name: 'Undead Fortitude', text: '', does: 'undeadFortitude' }] });
    const battle = battleOf([
      ['foe', zombie, 1, 1],
      ['foe2', zombie, 3, 1],
    ]);
    hurt(battle, fighterIn(battle, 'foe'), [{ type: 'fire', amount: 5 }], FROM, rolls());
    hurt(battle, fighterIn(battle, 'foe'), [{ type: 'slashing', amount: 15 }], FROM, rolls([20, 20]));
    expect(fighterIn(battle, 'foe').hp).toBe(1);
    hurt(battle, fighterIn(battle, 'foe2'), [{ type: 'radiant', amount: 20 }], FROM, rolls([20, 20]));
    expect(fighterIn(battle, 'foe2').dead).toBe(true);
  });

  it('bursts out of what dies that way, on those round it', () => {
    const mephit = dummy({
      hp: 5,
      traits: [
        {
          name: 'Death Burst',
          text: '',
          does: 'deathBurst',
          save: 'dex',
          dc: 10,
          half: true,
          fail: { damage: [{ dice: '2d4', type: 'fire' }] },
          area: { shape: 'emanation', size: 5 },
        },
      ],
    });
    const battle = battleOf([
      ['foe', mephit, 5, 5],
      ['a', dummy(), 6, 5],
      ['b', dummy(), 9, 5],
    ]);
    hurt(battle, fighterIn(battle, 'foe'), [{ type: 'cold', amount: 5 }], FROM, rolls([3, 4], [3, 4], [1, 20]));
    expect(fighterIn(battle, 'a').hp).toBe(14);
    expect(fighterIn(battle, 'b').hp).toBe(20);
  });

  it('wakes one who sleeps until hurt', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    bring(battle, a, { is: 'unconscious', until: 'hurt' }, { name: 'sleep', by: 'foe' });
    expect(hasCondition(a, 'unconscious')).toBe(true);
    hurt(battle, a, [{ type: 'fire', amount: 1 }], FROM, rolls());
    expect(hasCondition(a, 'unconscious')).toBe(false);
  });

  it('lets go of whoever a creature held as it dies', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 2, 1],
    ]);
    bring(battle, fighterIn(battle, 'a'), { is: 'grappled', escape: 12 }, { name: 'Tentacle', by: 'foe' });
    hurt(battle, fighterIn(battle, 'foe'), [{ type: 'fire', amount: 99 }], FROM, rolls());
    expect(hasCondition(fighterIn(battle, 'a'), 'grappled')).toBe(false);
  });
});

describe('what puts somebody right', () => {
  it('heals no further than whole, and gets one who is down back up, still lying', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    hurt(battle, a, [{ type: 'fire', amount: 20 }], FROM, rolls());
    const beats = heal(battle, a, 7, 'potion');
    expect(beats.map((beat) => beat.is)).toContain('up');
    expect([a.hp, isUp(a)]).toEqual([7, true]);
    expect(conditionsOf(a)).toEqual(['prone']);
    heal(battle, a, 99, 'potion');
    expect(a.hp).toBe(20);
  });

  it('steadies at three saves, dies at three failures, and gets up on a 20', () => {
    const fallen = (): ReturnType<typeof battleOf> => {
      const battle = battleOf([['a', dummy(), 1, 1]]);
      hurt(battle, fighterIn(battle, 'a'), [{ type: 'fire', amount: 20 }], FROM, rolls());
      return battle;
    };
    const steady = fallen();
    for (let at = 0; at < 3; at++) saveAgainstDeath(steady, fighterIn(steady, 'a'), rolls([12, 20]));
    expect(fighterIn(steady, 'a').steady).toBe(true);
    const lost = fallen();
    saveAgainstDeath(lost, fighterIn(lost, 'a'), rolls([1, 20]));
    saveAgainstDeath(lost, fighterIn(lost, 'a'), rolls([9, 20]));
    expect(fighterIn(lost, 'a').dead).toBe(true);
    const lucky = fallen();
    saveAgainstDeath(lucky, fighterIn(lucky, 'a'), rolls([20, 20]));
    expect(fighterIn(lucky, 'a').hp).toBe(1);
  });

  it('keeps the better of two lots of temporary hit points, and lays the same boon once', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    grant(battle, a, { tempHp: '8' }, { name: 'false-life', by: 'a' }, rolls());
    grant(battle, a, { tempHp: '5' }, { name: 'false-life', by: 'a' }, rolls());
    expect(a.tempHp).toBe(8);
    expect(a.effects).toHaveLength(1);
  });
});

describe('what is added to the most hit points somebody has, or taken from it', () => {
  const aid = { hp: 5 };
  const by = { by: 'a', name: 'Aid' };

  it('is lent for as long as the spell lasts, and once however often it is cast', () => {
    const battle = battleOf([['a', dummy(), 1, 1]]);
    const a = fighterIn(battle, 'a');
    grant(battle, a, aid, by, rolls());
    expect([a.hp, a.maxHp]).toEqual([25, 25]);
    a.hp = 10;
    grant(battle, a, aid, by, rolls());
    expect([a.hp, a.maxHp]).toEqual([10, 25]);
    grant(battle, a, { hp: 10 }, by, rolls());
    expect([a.hp, a.maxHp]).toEqual([15, 30]);
    a.hp = 28;
    dropEffects(a, ({ name }) => name === 'Aid');
    expect([a.hp, a.maxHp]).toEqual([20, 20]);
  });

  it('is taken by what drains it, kept count of, and kills the one it leaves with none', () => {
    const battle = battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 2, 1],
    ]);
    const a = fighterIn(battle, 'a');
    const drains = { damage: [{ dice: '1d1+6', type: 'necrotic' as const }], maxHpDown: true as const };
    const lost = (): number | undefined => a.sapped?.reduce((sum, { amount }) => sum + amount, 0);
    inflict(battle, fighterIn(battle, 'foe'), a, drains, FROM, {}, rolls());
    expect([a.hp, a.maxHp, lost()]).toEqual([13, 13, 7]);
    inflict(battle, fighterIn(battle, 'foe'), a, drains, FROM, {}, rolls());
    expect([a.hp, a.maxHp, lost()]).toEqual([6, 6, 14]);
    inflict(battle, fighterIn(battle, 'foe'), a, drains, FROM, {}, rolls());
    expect([a.hp, a.maxHp, lost(), a.dead]).toEqual([0, 0, 20, true]);
  });
});

describe('what is brought on somebody', () => {
  it('passes by one who is proof against it', () => {
    const battle = battleOf([['foe', dummy({ conditionImmune: ['poisoned'] }), 1, 1]]);
    expect(bring(battle, fighterIn(battle, 'foe'), { is: 'poisoned' }, { name: 'x', by: 'a' })).toEqual([]);
    expect(conditionsOf(fighterIn(battle, 'foe'))).toEqual([]);
  });

  it('pushes somebody straight away until a wall is in the way', () => {
    const ground = openGround(10, 3);
    ground.cells[10 + 5] = GROUND.solid | GROUND.opaque;
    const battle = battleOf(
      [
        ['a', dummy(), 1, 1],
        ['foe', dummy(), 2, 1],
      ],
      { ground }
    );
    const foe = fighterIn(battle, 'foe');
    shove(battle, fighterIn(battle, 'a'), foe, 10, { name: 'x' }, rolls());
    expect(foe.at).toBe(14);
    shove(battle, fighterIn(battle, 'a'), foe, 10, { name: 'x' }, rolls());
    expect(foe.at).toBe(14);
    shove(battle, fighterIn(battle, 'a'), foe, -10, { name: 'x' }, rolls());
    expect(foe.at).toBe(12);

    battle.about = battleOf([['foe2', dummy(), 3, 1]], { ground }).fighters;
    shove(battle, fighterIn(battle, 'a'), foe, 10, { name: 'x' }, rolls());
    expect(foe.at).toBe(12);
  });
});
