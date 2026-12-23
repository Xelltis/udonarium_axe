import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { canSee, findsOut } from '@axe/domain/rules5e/conditions';
import { type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { restLong } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { walk } from '@axe/domain/rules5e/walking';
import { facing, handDoes, heroOf, knowing, offered } from '@axe/testing/rules5e-adventurers';
import { rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const POTENT = { 'blessed-strikes': 'potent-spellcasting' };

function wisdomOf({ scores }: Creature): number {
  return Math.floor((scores[4] - 10) / 2);
}

/** What was dealt to somebody, by its kinds. */
function harmTo(beats: readonly Beat[], who: string): Record<string, number> {
  const all: Record<string, number> = {};
  for (const one of beats) {
    if (one.is !== 'hurt' || one.who !== who) continue;
    for (const { type, amount } of one.parts) all[type] = (all[type] ?? 0) + amount;
  }
  return all;
}

function healed(beats: readonly Beat[], who: string): number {
  return beats.reduce((sum, one) => (one.is === 'heal' && one.who === who ? sum + one.amount : sum), 0);
}

describe('Stonecunning', () => {
  const steadied = (outdoors: boolean) => {
    const faced = facing(heroOf('cleric', 3));
    faced.battle.ground.outdoors = outdoors;
    return faced;
  };

  it('feels what stands on the stone near by for ten minutes, as a bonus action', () => {
    const { battle, me, foe } = steadied(false);
    foe.effects.push({ name: 'invisibility', from: foe.id, condition: 'invisible' });
    foe.hidden = 30;
    expect([canSee(battle, me, foe), findsOut(battle, me, foe)]).toEqual([false, false]);
    handDoes(battle, me, 'Stonecunning');
    expect([canSee(battle, me, foe), findsOut(battle, me, foe)]).toEqual([false, true]);
    expect([me.spent.bonus, me.used['Stonecunning']]).toEqual([true, 1]);
    expect(me.effects.find(({ name }) => name === 'Stonecunning')?.turns).toBe(100);
  });

  it('takes stone underfoot, which open country is not unless it is rocky', () => {
    const { battle, me } = steadied(true);
    expect(offered(battle, me, 'Stonecunning').some(({ isReady }) => isReady)).toBe(false);
    battle.ground.land = 'rocky';
    expect(offered(battle, me, 'Stonecunning').some(({ isReady }) => isReady)).toBe(true);
  });
});

describe('a cleric', () => {
  it('knows more of magic and one cantrip more as a thaumaturge, and goes without the heavy armor of a protector', () => {
    const guard = heroOf('cleric', 6);
    const sage = heroOf('cleric', 6, '5.2.1', { 'divine-order': 'thaumaturge' });
    const wise = wisdomOf(sage);
    const intelligence = Math.floor((sage.scores[3] - 10) / 2);
    expect(guard.ac).toBe(18);
    expect(sage.ac).toBe(16 + Math.min(2, Math.floor((sage.scores[1] - 10) / 2)));
    expect(sage.skills?.['arcana']).toBe(intelligence + wise);
    expect(sage.skills?.['religion']).toBe((guard.skills?.['religion'] ?? 0) + wise);
    const cantrips = (one: Creature): number =>
      one.actions
        ?.flatMap((each) => (each.kind === 'spells' ? each.spells : []))
        .filter(({ slot, perDay, of }) => !slot && !perDay && of === 'cleric').length ?? 0;
    expect(cantrips(sage)).toBe(cantrips(guard) + 1);
    expect(sage.traits?.map(({ name }) => name)).toContain('Divine Order: Thaumaturge');
    expect(sage.traits?.map(({ name }) => name)).not.toContain('Divine Order: Protector');
  });

  it('adds its wisdom to the cantrips of its calling alone, where it has chosen that', () => {
    const dealt = (picks: Record<string, string>, of?: string): number => {
      const me = knowing(heroOf('cleric', 7, '5.2.1', picks), [{ spell: 'sacred-flame', ...(of ? { of } : {}) }]);
      const { battle, me: caster } = facing(me);
      const beats = handDoes(battle, caster, 'sacred-flame', { targets: ['foe'] }, rolls([3, 8], [4, 8], [1, 20]));
      return harmTo(beats, 'foe')['radiant'];
    };
    const wise = wisdomOf(heroOf('cleric', 7));
    expect(dealt(POTENT, 'cleric')).toBe(7 + wise);
    expect(dealt(POTENT)).toBe(7);
    expect(dealt({}, 'cleric')).toBe(7);
  });

  it('strikes once a turn with what its god lends it, of the kind that is worse for whom it hits', () => {
    const { battle, me } = facing(heroOf('cleric', 7), '5.2.1', { resists: ['radiant'] });
    me.used['Heroic Inspiration'] = 1;
    const strikes = (): Record<string, number> =>
      harmTo(handDoes(battle, me, 'Warhammer', { targets: ['foe'] }, rolls([15, 20], [5, 8], [6, 8])), 'foe');
    const first = strikes();
    expect(first['necrotic']).toBe(6);
    expect(first['radiant']).toBeUndefined();
    me.spent = { ...freshTurn(), blessed: me.spent.blessed };
    expect(strikes()['necrotic']).toBeUndefined();
    me.spent = freshTurn();
    expect(strikes()['necrotic']).toBe(6);
  });

  it.each([
    ['5.2.1', { slot: 1 }, 3],
    ['5.2.1', { perDay: 1 }, 0],
    ['5.1', { slot: 1 }, 3],
    ['5.1', { perDay: 1 }, 3],
  ] as const)('regains hit points as it heals somebody else, by %s with %o', (edition: RulesEdition, how, regained) => {
    const { battle, me, friend } = facing(
      knowing(heroOf('cleric', 6, edition), [{ spell: 'cure-wounds', ...how }], { 1: 1 }),
      edition
    );
    me.hp -= 20;
    friend.hp -= 10;
    const beats = handDoes(battle, me, 'cure-wounds', { targets: ['friend'] });
    expect(healed(beats, 'friend')).toBeGreaterThan(0);
    expect(healed(beats, 'me')).toBe(regained);
  });

  it('regains nothing besides as it heals itself', () => {
    const { battle, me } = facing(knowing(heroOf('cleric', 6), [{ spell: 'cure-wounds', slot: 1 }], { 1: 1 }));
    me.hp -= 40;
    const beats = handDoes(battle, me, 'cure-wounds', { targets: ['me'] });
    expect(beats.filter(({ is }) => is === 'heal')).toHaveLength(1);
  });

  it('gives temporary hit points to the worst off near it as a cantrip of its calling hurts somebody', () => {
    const me = knowing(heroOf('cleric', 14, '5.2.1', POTENT), [{ spell: 'sacred-flame', of: 'cleric' }]);
    const { battle, me: caster, friend } = facing(me);
    friend.hp = 1;
    handDoes(battle, caster, 'sacred-flame', { targets: ['foe'] }, rolls([3, 8], [3, 8], [3, 8], [1, 20]));
    expect(friend.tempHp).toBe(2 * wisdomOf(me));
    expect(caster.tempHp).toBe(0);
    friend.tempHp = 0;
    caster.spent = freshTurn();
    handDoes(battle, caster, 'sacred-flame', { targets: ['foe'] }, rolls([3, 8], [3, 8], [3, 8], [20, 20]));
    expect(friend.tempHp).toBe(0);
  });

  it('heals as much as the dice can from its seventeenth level on, by its Channel Divinity too', () => {
    const { battle, me, friend } = facing(heroOf('cleric', 17), '5.2.1', {}, { hp: 200 });
    friend.hp = 1;
    const beats = handDoes(
      battle,
      me,
      'Divine Spark (Healing)',
      { targets: ['friend'] },
      rolls([1, 8], [1, 8], [1, 8])
    );
    expect(healed(beats, 'friend')).toBe(3 * 8 + wisdomOf(me.creature));
  });
});

describe('Divine Intervention', () => {
  const CALL = 'Divine Intervention';
  const WISH = 'Divine Intervention (Wish)';
  const ANSWER = 'Divine Answer';
  const askedOf = (battle: Battle, who: Fighter, by: string): HandUse[] =>
    handUsesOf(battle, who).filter(({ from }) => from === by);
  const canAsk = (battle: Battle, who: Fighter, by: string): boolean =>
    askedOf(battle, who, by).some(({ isReady }) => isReady);
  const askFor = (battle: Battle, who: Fighter, by: string, spell: string, order: object, draw = rolls()): Beat[] =>
    handDoes(battle, who, spell, order, draw, ({ from }) => from === by);

  it('casts any cleric spell of level 5 or lower but a reaction, with no slot, once between long rests', () => {
    const { battle, me } = facing(heroOf('cleric', 10));
    const names = askedOf(battle, me, CALL).map(({ name }) => name);
    const { spells } = rulesShelf('5.2.1');
    const levels = names.map((name) => spells.find(({ id }) => id === name)!);
    expect(names).toEqual(expect.arrayContaining(['flame-strike', 'healing-word', 'spiritual-weapon', 'sacred-flame']));
    expect(levels.every(({ level, classes }) => level <= 5 && classes?.includes('cleric'))).toBe(true);
    askFor(battle, me, CALL, 'flame-strike', { at: 5 * 20 + 9 }, () => 0.5);
    expect([me.used, me.spent.action, me.spent.slot ?? false]).toEqual([{ [CALL]: 1 }, true, false]);
    me.spent = freshTurn();
    expect([canAsk(battle, me, CALL), askedOf(battle, me, CALL)[0].left]).toEqual([false, 0]);
    restLong(me, '5.2.1');
    expect(canAsk(battle, me, CALL)).toBe(true);
  });

  it('takes the action, though the spell be one of a bonus action, and leaves its own slots to its own spells', () => {
    const { battle, me, friend } = facing(heroOf('cleric', 10));
    friend.hp = 1;
    const beats = askFor(battle, me, CALL, 'healing-word', { targets: ['friend'] }, () => 0.5);
    expect([healed(beats, 'friend') > 0, me.spent.action, me.spent.bonus ?? false]).toEqual([true, true, false]);
    const own = heroOf('cleric', 10).actions!.flatMap((one) => (one.kind === 'spells' && !one.asked ? one.spells : []));
    const [{ spell }] = own.filter(({ slot }) => slot === 1);
    const fresh = facing(heroOf('cleric', 10));
    const ways = handUsesOf(fresh.battle, fresh.me).filter(({ name, from }) => name === spell && !from);
    expect(ways.length).toBeGreaterThan(0);
    expect(new Set(handUsesOf(fresh.battle, fresh.me).map(({ key }) => key)).size).toBe(
      handUsesOf(fresh.battle, fresh.me).length
    );
  });

  it('comes to a wish at the twentieth level, for which it is not heard again before so many long rests', () => {
    const { battle, me } = facing(heroOf('cleric', 20));
    const names = askedOf(battle, me, WISH).map(({ name }) => name);
    expect([names.includes('fireball'), names.includes('meteor-swarm')]).toEqual([true, false]);
    askFor(battle, me, WISH, 'blur', { targets: ['me'] }, rolls([1, 4], [2, 4]));
    expect(me.awaits).toEqual({ [CALL]: { rests: 3 } });
    for (const isOpen of [false, false, true]) {
      restLong(me, '5.2.1');
      me.spent = freshTurn();
      expect([canAsk(battle, me, CALL), canAsk(battle, me, WISH)]).toEqual([isOpen, isOpen]);
    }
  });

  it('is heard by the older rules on its level or less, and then does any cleric spell once in the same turn', () => {
    const { battle, me, friend } = facing(heroOf('cleric', 11, '5.1'), '5.1');
    expect(askedOf(battle, me, ANSWER)).toEqual([]);
    const beats = handDoes(battle, me, CALL, {}, rolls([11, 100]));
    expect(beats.find(({ is }) => is === 'calls')).toMatchObject({ made: true, face: 11, of: 11, days: 7 });
    const names = askedOf(battle, me, ANSWER).map(({ name }) => name);
    expect(names).toEqual(expect.arrayContaining(['mass-heal', 'fire-storm', 'conjure-celestial']));
    friend.hp = 1;
    walk(battle, me, [me.at, me.at + 20], 30, rolls());
    askFor(battle, me, ANSWER, 'mass-heal', { targets: ['friend'] });
    expect([friend.hp, askedOf(battle, me, ANSWER)]).toEqual([friend.maxHp, []]);
  });

  it('may be tried again after a long rest where nobody heard, and after seven days where somebody did', () => {
    const isOpen = (faces: number, rest: (battle: Battle, me: Fighter) => void): boolean => {
      const { battle, me } = facing(heroOf('cleric', 11, '5.1'), '5.1');
      handDoes(battle, me, CALL, {}, rolls([faces, 100]));
      me.spent = freshTurn();
      expect(offered(battle, me, CALL).some(({ isReady }) => isReady)).toBe(false);
      rest(battle, me);
      return offered(battle, me, CALL).some(({ isReady }) => isReady);
    };
    const day = 24 * 60 * 10;
    const sleeps = (days: number) => (battle: Battle, me: Fighter) => {
      wearBetweenFights(battle, days * day, rolls());
      restLong(me, '5.1');
    };
    expect([isOpen(12, sleeps(0)), isOpen(11, sleeps(6)), isOpen(11, sleeps(7))]).toEqual([true, false, true]);
  });

  it('never fails by the older rules at the twentieth level', () => {
    const { battle, me } = facing(heroOf('cleric', 20, '5.1'), '5.1');
    const [beat] = handDoes(battle, me, CALL).filter(({ is }) => is === 'calls');
    expect(beat).toEqual({ is: 'calls', who: 'me', name: CALL, made: true, days: 7 });
  });

  it('is turned to by one left to itself for those who are down, and not for want of anything else to do', () => {
    const plan = (hp: number) => {
      const { battle, me, friend } = facing(heroOf('cleric', 10));
      friend.hp = hp;
      if (hp < 1) friend.dead = false;
      for (const level of [1, 2, 3, 4, 5]) me.used[`slot:${level}`] = 9;
      const found = bestPlan(battle, me, 'action', 0, temperOf(me));
      return found?.use.action.name === CALL ? found.use.cast?.spell.id : undefined;
    };
    expect(plan(0)).toMatch(/^mass-/);
    expect(plan(20)).toBeUndefined();
  });
});
