import { atOnce } from '@axe/core/util/slices';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { takeStep } from '@axe/domain/rules5e/choose';
import { halfSpeedOf, haltIn } from '@axe/domain/rules5e/conditions';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import { getOn } from '@axe/domain/rules5e/riding';
import { guardMount, rideByItself, type RidingAbout } from '@axe/domain/rules5e/riding-by-itself';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, fightOut, rolls, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

const COLS = 20;
const on = (col: number, row = 5): number => row * COLS + col;
const BOTH = ['5.1', '5.2.1'] as const;

interface Scene {
  battle: Battle;
  me: Fighter;
  mount: Fighter;
  foe: Fighter;
}

/** Somebody and a horse of its side in its turn, a foe as far off as told. */
function scene(edition: RulesEdition, foeAt: number, horseAt = 6, horse = 'warhorse'): Scene {
  const battle = battleOf(
    [
      ['me', dummy(), 5, 5],
      ['horse', rulesShelf(edition).monster(horse), horseAt, 5],
      ['foe', dummy({ hp: 200, conditionImmune: ['prone', 'grappled'] }), foeAt, 5],
    ],
    { edition }
  );
  const [me, mount, foe] = ['me', 'horse', 'foe'].map((id) => fighterIn(battle, id));
  if (horse === 'griffon') mount.clad = ['saddle-exotic'];
  beginTurn(battle, me, rolls());
  return { battle, me, mount, foe };
}

/** The same with that one on the horse, which it leads, its own feet all there. */
function riding(edition: RulesEdition, foeAt: number, horse?: string, leads = true): Scene {
  const at = scene(edition, foeAt, 6, horse);
  getOn(at.battle, at.me, at.mount, leads, rolls());
  at.me.spent = freshTurn();
  return at;
}

/** Plays the turn of somebody out, and answers what came of it in short. */
function played({ battle, me }: Scene): string[] {
  const told: string[] = [];
  for (let steps = 0; steps < 30; steps++) {
    const beats = takeStep(battle, me, seededDraw(3));
    if (!beats) return told;
    told.push(...beats.flatMap(inShort));
  }
  throw new Error('never ends its turn');
}

/** Where somebody would do something from, worked out as it is asked for. */
function standing(cell?: number): RidingAbout['standWith'] {
  return function* () {
    yield;
    return cell;
  };
}

const rides = (...asked: Parameters<typeof rideByItself>): Beat[] | null => atOnce(rideByItself(...asked));

/** What somebody has worked out of its turn: that it can do nothing where it gets to, on its way to a foe. */
function about(over: Partial<RidingAbout> = {}): RidingAbout {
  return { feet: 30, standWith: standing(), dreadTo: () => 0, hasWay: () => true, goTo: () => null, ...over };
}

function inShort(beat: Beat): string[] {
  if (beat.is === 'use') return [`${beat.who}: ${beat.name}`];
  if (beat.is === 'attack') return [`${beat.who} attacks`];
  if (beat.is === 'walk') return beat.how === 'along' ? [] : [`${beat.who} walks`];
  return beat.is === 'mounts' || beat.is === 'dismounts' ? [`${beat.who} ${beat.is}`] : [];
}

describe.each(BOTH)('riding left to oneself, by the rules of %s', (edition) => {
  it('gets on a faster mount beside one that reaches nobody on foot, and rides at them', () => {
    expect(played(scene(edition, 15))).toEqual(['me mounts', 'horse walks', 'me attacks', 'horse: Dodge']);
  });

  it('goes up to such a mount first', () => {
    const at = scene(edition, 17, 8);
    expect(played(at).slice(0, 2)).toEqual(['me walks', 'me mounts']);
    expect(at.me.riding).toMatchObject({ on: 'horse', leads: true });
  });

  it('stays on foot where it reaches somebody so, beside a slower mount, or one never trained to be led', () => {
    expect(played(scene(edition, 10))).not.toContain('me mounts');
    expect(played(scene(edition, 16, 6, 'griffon'))).not.toContain('me mounts');
    const slow = scene(edition, 16);
    slow.mount.creature = { ...slow.mount.creature, speed: { walk: 30 } };
    expect(played(slow)).not.toContain('me mounts');
  });

  it('stays on foot where it is no humanoid', () => {
    const at = scene(edition, 16);
    at.me.creature = { ...at.me.creature, type: 'beast' };
    expect(played(at)).not.toContain('me mounts');
  });

  it('has its mount dash where nobody is in reach without that', () => {
    const at = riding(edition, 17);
    at.mount.creature = { ...at.mount.creature, speed: { walk: 30 } };
    expect(played(at)).toEqual(['horse: Dash', 'horse walks', 'me attacks']);
  });

  it('has its mount disengage where the way to whom it goes for draws a blow', () => {
    const at = riding(edition, 12);
    const { battle, foe } = at;
    const guard = { ...foe, id: 'foe-2', at: on(8, 6), spent: { ...foe.spent }, effects: [], used: {} };
    battle.fighters.push(guard);
    foe.hp = 1;
    foe.creature = { ...foe.creature, ac: 1 };
    guard.creature = { ...guard.creature, ac: 30 };
    const told = played(at);
    expect(told).toContain('horse: Disengage');
    expect(told.indexOf('horse: Disengage')).toBeLessThan(told.indexOf('horse walks'));
  });

  it('gets off a mount that is held fast, to go at its foes on foot', () => {
    const at = riding(edition, 11);
    at.mount.effects.push({ name: 'web', from: 'foe', condition: 'restrained' });
    expect(played(at).slice(0, 2)).toEqual(['me dismounts', 'me walks']);
    expect(at.me.riding).toBeUndefined();
  });

  it('gets off one that goes no farther this turn, on the side its foes are nearest to', () => {
    for (const [foeAt, down] of [
      [15, on(8)],
      [1, on(5)],
    ]) {
      const { battle, me, mount } = riding(edition, foeAt);
      haltIn(battle, mount);
      expect(rides(battle, me, about(), rolls())).toMatchObject([{ is: 'dismounts', who: 'me' }]);
      expect([foeAt, me.at]).toEqual([foeAt, down]);
    }
  });

  it('stays on one held fast where it reaches somebody from there, or nobody at all on foot', () => {
    const { battle, me, mount } = riding(edition, 11);
    haltIn(battle, mount);
    expect(rides(battle, me, about({ standWith: standing(me.at) }), rolls())).toBeNull();
    expect(rideByItself(battle, me, about(), rolls()).next().done).toBe(false);
    expect(rides(battle, me, about({ hasWay: () => false }), rolls())).toBeNull();
  });

  it('has its mount do nothing more, and gets on none, once it has taken its action', () => {
    const { battle, me } = riding(edition, 11);
    me.spent.action = true;
    expect(rides(battle, me, about(), rolls())).toBeNull();
    const afoot = scene(edition, 16);
    afoot.me.spent.action = true;
    expect(rides(afoot.battle, afoot.me, about(), rolls())).toBeNull();
  });

  it('has its mount not dash, and gets on none, where there is no way to anybody', () => {
    const { battle, me } = riding(edition, 11);
    expect(rides(battle, me, about({ hasWay: () => false }), rolls())).toBeNull();
    const afoot = scene(edition, 16);
    expect(rides(afoot.battle, afoot.me, about({ hasWay: () => false }), rolls())).toBeNull();
  });

  it('keeps the feet back that getting on takes as it goes up to a mount', () => {
    const { battle, me } = scene(edition, 17, 9);
    const goTo = vi.fn(() => null);
    rides(battle, me, about({ goTo }), rolls());
    expect(goTo).toHaveBeenCalledExactlyOnceWith(expect.any(Function), 30 - halfSpeedOf(battle, me));
  });

  it('has its mount be on its guard where a foe that can do anything may come up to it', () => {
    const guards = (foeAt: number, change: (at: Scene) => void = () => undefined): string[] => {
      const at = riding(edition, foeAt);
      change(at);
      return (guardMount(at.battle, at.me, false, rolls()) ?? []).flatMap(inShort);
    };
    expect([guards(8), guards(14), guards(15)]).toEqual([['horse: Dodge'], ['horse: Dodge'], []]);
    const out = ({ foe }: Scene) => foe.effects.push({ name: 'test', from: 'me', condition: 'incapacitated' });
    expect(guards(8, out)).toEqual([]);
    expect(guards(8, ({ mount }) => (mount.spent.action = true))).toEqual([]);
  });

  it('has its mount disengage as they go off, only from beside a foe', () => {
    const slips = (foeAt: number): string[] => {
      const { battle, me } = riding(edition, foeAt);
      return (guardMount(battle, me, true, rolls()) ?? []).flatMap(inShort);
    };
    expect([slips(8), slips(9)]).toEqual([['horse: Disengage'], []]);
  });

  it('gets off a mount that goes as it likes and will not be led', () => {
    expect(played(riding(edition, 12, 'griffon', false))[0]).toBe('me dismounts');
  });

  it('takes the lead of one that will', () => {
    const at = riding(edition, 15, 'warhorse', false);
    played(at);
    expect(at.me.riding?.leads).toBe(true);
  });

  it('acts first at the number of whoever leads it', () => {
    const { battle, me, mount } = riding(edition, 15);
    rollInitiative(battle, battle.fighters, [], seededDraw(5));
    expect(mount.initiative).toBeLessThan(me.initiative);
    expect(me.initiative - mount.initiative).toBeLessThan(1);
  });

  it('fights a whole fight out from horseback', () => {
    const at = riding(edition, 15);
    at.foe.hp = 30;
    const beats = fightOut(at.battle, seededDraw(11));
    expect(beats.length).toBeGreaterThan(5);
  });
});
