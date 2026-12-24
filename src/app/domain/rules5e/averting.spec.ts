import { askingWith, PASS } from '@axe/domain/rules5e/asking';
import { LOOKS_AGAIN, LOOKS_AWAY } from '@axe/domain/rules5e/averting';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canSee, LOSES_TURN } from '@axe/domain/rules5e/conditions';
import { doByHand, HAND_LOOK, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const GAZING = ['medusa', 'basilisk'] as const;

/** Somebody beside a creature whose look is a danger, in the older book. */
function before(id: string, over: Partial<Creature> = {}, more: Parameters<typeof battleOf>[0] = []) {
  const battle = battleOf(
    [['me', dummy({ hp: 200, ...over }), 5, 5], ['foe', { ...rulesShelf('5.1').monster(id), hp: 200 }, 6, 5], ...more],
    { edition: '5.1' }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

/** Has somebody asked whether to look away begin a turn, answering that way. */
function begins(battle: Battle, me: Fighter, foe: string, name: string, isAway: boolean, ...dice: [number, number][]) {
  const is = name === 'Horrific Appearance' ? 'appears' : 'gazes';
  const key = ['0', is, me.id, foe, '', name].join('/');
  battle.asking = askingWith(({ side }) => side !== 'party', [{ key, pick: isAway ? LOOKS_AWAY : PASS }]);
  return beginTurn(battle, me, rolls(...dice));
}

const saves = (beats: readonly Beat[] | null): string[] =>
  (beats ?? []).flatMap((beat) => (beat.is === 'save' ? [beat.name] : []));
const uses = (beats: readonly Beat[] | null): string[] =>
  (beats ?? []).flatMap((beat) => (beat.is === 'use' ? [beat.name] : []));
const modeAt = (battle: Battle, who: Fighter, key: string, target: string): string[] =>
  (doByHand(battle, who, { key, targets: [target] }, rolls()) ?? []).flatMap((beat) =>
    beat.is === 'attack' && beat.roll ? [beat.roll.mode] : []
  );

describe('looking away from a gaze', () => {
  it.each(GAZING)('spares one the save, and the sight of a %s till its next turn', (id) => {
    const { battle, me, foe } = before(id);
    const beats = begins(battle, me, 'foe', 'Petrifying Gaze', true);
    expect([saves(beats), uses(beats)]).toEqual([[], [LOOKS_AWAY]]);
    expect([canSee(battle, me, foe), canSee(battle, foe, me)]).toEqual([false, true]);
    expect(modeAt(battle, me, 'action/blow/Club', 'foe')).toEqual(['disadvantage']);
    const again = begins(battle, me, 'foe', 'Petrifying Gaze', false, [20, 20]);
    expect(saves(again)).toEqual(['Petrifying Gaze']);
    expect(canSee(battle, me, foe)).toBe(true);
  });

  it('is what one chooses not to do that is asked the save then', () => {
    const { battle, me, foe } = before('medusa');
    expect(saves(begins(battle, me, 'foe', 'Petrifying Gaze', false, [20, 20]))).toEqual(['Petrifying Gaze']);
    expect(canSee(battle, me, foe)).toBe(true);
  });

  it('hides nobody else from it', () => {
    const { battle, me } = before('medusa', {}, [['foe2', dummy({ hp: 50 }), 5, 6]]);
    begins(battle, me, 'foe', 'Petrifying Gaze', true);
    expect(canSee(battle, me, fighterIn(battle, 'foe2'))).toBe(true);
    expect(modeAt(battle, me, 'action/blow/Club', 'foe2')).toEqual(['plain']);
  });

  it('is out of the question for one that is surprised, or whose robe is full of eyes', () => {
    const { battle, me } = before('medusa');
    me.effects.push({ name: LOSES_TURN, from: 'me' });
    expect(saves(begins(battle, me, 'foe', 'Petrifying Gaze', true, [20, 20]))).toEqual(['Petrifying Gaze']);
    const eyed = before('medusa', withGear(dummy({ hp: 200 }), ['robe-of-eyes'], '5.1'));
    expect(saves(begins(eyed.battle, eyed.me, 'foe', 'Petrifying Gaze', true, [20, 20]))).toEqual(['Petrifying Gaze']);
  });

  it('may be done with before that, at the save at once', () => {
    const { battle, me, foe } = before('medusa');
    const looks = () => handUsesOf(battle, me).some(({ key }) => key === HAND_LOOK);
    expect([looks(), doByHand(battle, me, { key: HAND_LOOK }, rolls())]).toEqual([false, null]);
    begins(battle, me, 'foe', 'Petrifying Gaze', true);
    battle.asking = undefined;
    expect(looks()).toBe(true);
    const beats = doByHand(battle, me, { key: HAND_LOOK }, rolls([20, 20]));
    expect([uses(beats), saves(beats)]).toEqual([[LOOKS_AGAIN], ['Petrifying Gaze']]);
    expect([looks(), canSee(battle, me, foe), me.spent.action]).toEqual([false, true, undefined]);
    begins(battle, me, 'foe', 'Petrifying Gaze', true);
    battle.asking = undefined;
    foe.at += 9;
    expect(saves(doByHand(battle, me, { key: HAND_LOOK }, rolls()))).toEqual([]);
  });

  it('is of no use against what takes no looking at', () => {
    const { battle, me } = before('ghast');
    battle.asking = askingWith(({ side }) => side !== 'party', []);
    expect(saves(beginTurn(battle, me, rolls([20, 20])))).toEqual(['Stench']);
  });

  it('is what one left to itself does that is likely to fail', () => {
    const away = [0, 5, 9].map((con) => {
      const { battle, me } = before('medusa', { saves: [0, 0, con, 0, 0, 0] });
      return uses(beginTurn(battle, me, rolls([20, 20]))).includes(LOOKS_AWAY);
    });
    expect(away).toEqual([true, true, false]);
  });
});

describe('looking away from a face too horrible to look at', () => {
  it('has one strike the worse at it alone, and see it as before', () => {
    const { battle, me, foe } = before('sea-hag', {}, [['foe2', dummy({ hp: 50 }), 5, 6]]);
    const beats = begins(battle, me, 'foe', 'Horrific Appearance', true);
    expect([saves(beats), uses(beats), canSee(battle, me, foe)]).toEqual([[], [LOOKS_AWAY], true]);
    expect(handUsesOf(battle, me).some(({ key }) => key === HAND_LOOK)).toBe(false);
    expect(modeAt(battle, me, 'action/blow/Club', 'foe')).toEqual(['disadvantage']);
    me.spent.action = undefined;
    expect(modeAt(battle, me, 'action/blow/Club', 'foe2')).toEqual(['plain']);
  });
});
