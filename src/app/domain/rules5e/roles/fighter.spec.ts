import { checkOddsOf } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import { bestPlan, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { feetLeft, speedOf } from '@axe/domain/rules5e/conditions';
import { cellsToPutAt } from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature } from '@axe/domain/rules5e/rules-data';
import { facing, handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const CLAW: AttackAction = {
  kind: 'attack',
  name: 'Claw',
  text: '',
  to: 'melee',
  bonus: 9,
  reach: 5,
  hit: { damage: [{ dice: '1', type: 'slashing' }] },
};
const CLAWED: Partial<Creature> = { actions: [CLAW] };

function swordOf({ creature }: Fighter): AttackAction {
  return creature.actions?.find(({ name }) => name === 'Longsword') as AttackAction;
}

/** The ways a blow may be struck now, by the names of the masteries. */
function waysOf(battle: Battle, me: Fighter, name: string): (string | undefined)[] {
  return offered(battle, me, name).flatMap(({ sort, way }) => (sort === 'blow' ? [way] : []));
}

describe('a fighter', () => {
  it.each(['5.1', '5.2.1'] as const)(
    'surges but once in a turn however often it may, by the rules of %s',
    (edition) => {
      const { battle, me } = facing(heroOf('fighter', 17, edition), edition);
      me.spent.action = true;
      handDoes(battle, me, 'Action Surge');
      me.spent.action = true;
      expect(offered(battle, me, 'Action Surge').some(({ isReady }) => isReady)).toBe(false);
      me.spent = { ...freshTurn(), action: true };
      expect(offered(battle, me, 'Action Surge').some(({ isReady }) => isReady)).toBe(true);
    }
  );

  it('has advantage on checks of athletics by the newer rules, and on no other of strength', () => {
    const { battle, me } = facing(heroOf('fighter', 3));
    expect(checkOddsOf(battle, me, { ability: 'str', skill: 'athletics' }).mode).toBe('advantage');
    expect(checkOddsOf(battle, me, { ability: 'str' }).mode).toBe('plain');
    const older = facing(heroOf('fighter', 7, '5.1'), '5.1');
    expect(checkOddsOf(older.battle, older.me, { ability: 'str', skill: 'athletics' }).mode).toBe('plain');
  });

  it('goes half its speed with nobody striking at it right after a critical hit, and keeps the rest of its moving', () => {
    const { battle, me, foe } = facing(heroOf('fighter', 3), '5.2.1', CLAWED);
    expect(offered(battle, me, 'Remarkable Athlete')).toEqual([]);
    strike(battle, me, swordOf(me), foe, rolls([15, 20]));
    expect(offered(battle, me, 'Remarkable Athlete')).toEqual([]);
    strike(battle, me, swordOf(me), foe, rolls([19, 20]));
    const [use] = offered(battle, me, 'Remarkable Athlete');
    expect(use).toMatchObject({ isReady: true, isFree: true, asks: 'place' });
    const cells = cellsToPutAt(battle, me, use.key);
    expect(cells).toContain(5 * 20 + 2);
    expect(cells).not.toContain(5 * 20 + 1);
    const left = feetLeft(battle, me);
    const beats = handDoes(battle, me, 'Remarkable Athlete', { at: 8 * 20 + 5 });
    expect(me.at).toBe(8 * 20 + 5);
    expect(beats.filter(({ is }) => is === 'attack')).toEqual([]);
    expect(foe.reacted).toBeFalsy();
    expect(feetLeft(battle, me)).toBe(left);
    expect(offered(battle, me, 'Remarkable Athlete')).toEqual([]);
  });

  it('loses the chance to go so once it does something else first', () => {
    const { battle, me, foe } = facing(heroOf('fighter', 3));
    strike(battle, me, swordOf(me), foe, rolls([20, 20]));
    handDoes(battle, me, 'Second Wind');
    expect(offered(battle, me, 'Remarkable Athlete')).toEqual([]);
  });

  it('goes half its speed as it uses Second Wind from its fifth level on', () => {
    const young = facing(heroOf('fighter', 4));
    handDoes(young.battle, young.me, 'Second Wind');
    expect(offered(young.battle, young.me, 'Tactical Shift')).toEqual([]);
    const { battle, me, foe } = facing(heroOf('fighter', 5), '5.2.1', CLAWED);
    handDoes(battle, me, 'Second Wind');
    handDoes(battle, me, 'Tactical Shift', { at: 5 * 20 + 2 });
    expect([me.at, foe.reacted ?? false, me.spent.action ?? false]).toEqual([5 * 20 + 2, false, false]);
  });

  it('comes nearer an enemy so by itself', () => {
    const battle = battleOf([
      ['me', heroOf('fighter', 5), 0, 0],
      ['foe', dummy(), 19, 0],
    ]);
    const me = fighterIn(battle, 'me');
    handDoes(battle, me, 'Second Wind');
    const beats = takeStep(battle, me, rolls());
    expect([me.at, beats?.map(({ is }) => is)]).toEqual([3, ['use', 'walk']]);
  });

  it('strikes with another mastery in place of that of its weapon from its ninth level on', () => {
    const young = facing(heroOf('fighter', 8));
    expect(waysOf(young.battle, young.me, 'Longsword')).toEqual([undefined]);
    const { battle, me, foe } = facing(heroOf('fighter', 9));
    expect(waysOf(battle, me, 'Longsword')).toEqual(['sap', 'push', 'slow']);
    expect(waysOf(battle, me, 'Javelin')).toEqual(['slow', 'push', 'sap']);
    const strikes = (way: string) => {
      handDoes(battle, me, 'Longsword', { targets: ['foe'] }, rolls([15, 20]), (use) => use.way === way);
      return { at: foe.at, speed: speedOf(battle, foe), isSapped: foe.effects.some(({ boon }) => boon?.attacksBadly) };
    };
    expect(strikes('slow')).toEqual({ at: 5 * 20 + 6, speed: 20, isSapped: false });
    expect(waysOf(battle, me, 'Longsword')).toEqual(['sap', 'push', 'slow']);
    expect(strikes('push')).toEqual({ at: 5 * 20 + 8, speed: 20, isSapped: false });
  });

  it('pushes nobody larger than large with a mastery', () => {
    const { battle, me, foe } = facing(heroOf('fighter', 9), '5.2.1', { size: 'huge' });
    const push = (use: { way?: string }) => use.way === 'push';
    handDoes(battle, me, 'Longsword', { targets: ['foe'] }, rolls([15, 20]), push);
    expect(foe.at).toBe(5 * 20 + 6);
    expect(foe.hp).toBeLessThan(200);
  });

  it('slows somebody by ten feet and no more however many weapons that slow hit them', () => {
    const { battle, me, foe } = facing(heroOf('fighter', 9));
    const slow = (use: { way?: string }) => use.way === 'slow';
    handDoes(battle, me, 'Longsword', { targets: ['foe'] }, rolls([15, 20]), slow);
    handDoes(battle, me, 'Javelin', { targets: ['foe'] }, rolls([15, 20]), slow);
    expect(foe.effects.filter(({ boon }) => boon?.slows)).toHaveLength(2);
    expect(speedOf(battle, foe)).toBe(20);
  });

  it('has advantage on its next attack at whoever it missed from its thirteenth level on', () => {
    const modeAt = (level: number, face: number): string | undefined => {
      const { battle, me, foe, friend } = facing(heroOf('fighter', level), '5.2.1', { ac: 15 });
      me.used['Heroic Inspiration'] = 1;
      strike(battle, me, swordOf(me), foe, rolls([face, 20]));
      const other = strike(battle, me, swordOf(me), friend, rolls()).find((beat) => beat.is === 'attack');
      expect(other?.is === 'attack' && other.roll.mode).toBe('plain');
      const next = strike(battle, me, swordOf(me), foe, rolls()).find((beat) => beat.is === 'attack');
      return next?.is === 'attack' ? next.roll.mode : undefined;
    };
    expect([modeAt(13, 2), modeAt(13, 15), modeAt(12, 2)]).toEqual(['advantage', 'plain', 'plain']);
  });

  it('chooses among its masteries by itself, and strikes', () => {
    const { battle, me } = facing(heroOf('fighter', 9));
    takeStep(battle, me, rolls());
    expect(me.spent.pending).toHaveLength(1);
    const plan = bestPlan(battle, me, 'action', 0, temperOf(me));
    expect(['sap', 'push', 'slow']).toContain(plan?.use.way);
  });
});

describe('a champion', () => {
  const crits =
    (edition: '5.1' | '5.2.1', level: number, face: number) =>
    (name: string): boolean => {
      const own = heroOf('fighter', level, edition);
      const spells = { kind: 'spells', name: 'Spellcasting', text: '', ability: 'int', dc: 13, bonus: 5 } as const;
      const { battle, me } = facing(
        { ...own, actions: [...(own.actions ?? []), { ...spells, spells: [{ spell: 'fire-bolt' }], slots: {} }] },
        edition
      );
      const beats = handDoes(battle, me, name, { targets: ['foe'] }, rolls([face, 20], [face, 20]));
      return beats.some((one) => one.is === 'attack' && one.crit);
    };

  it.each(['5.1', '5.2.1'] as const)('has critical hits on less with weapons and fists alone, by %s', (edition) => {
    const all = (level: number, face: number) =>
      ['Longsword', 'Unarmed Strike', 'fire-bolt'].map(crits(edition, level, face));
    expect(all(2, 19)).toEqual([false, false, false]);
    expect([all(3, 18), all(3, 19), all(3, 20)]).toEqual([
      [false, false, false],
      [true, true, false],
      [true, true, true],
    ]);
    expect([all(15, 17), all(15, 18)]).toEqual([
      [false, false, false],
      [true, true, false],
    ]);
  });
});
