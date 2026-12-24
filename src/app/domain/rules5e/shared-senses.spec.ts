import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn, hasCondition } from '@axe/domain/rules5e/battle';
import { ETHEREAL, GROUND } from '@axe/domain/rules5e/battle-ground';
import { modeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { takeStep } from '@axe/domain/rules5e/choose';
import { canSee } from '@axe/domain/rules5e/conditions';
import {
  doByHand,
  handReach,
  type HandUse,
  handUsesOf,
  prospectsOf,
  takenBy,
  throughOf,
} from '@axe/domain/rules5e/hand';
import { hears } from '@axe/domain/rules5e/hushed';
import type { Creature, RulesEdition, SpellKnown } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { handDoes, heroOf, knowing, offered, warlockWith } from '@axe/testing/rules5e-adventurers';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const GAZE = 'Gaze of Two Minds';
const cell = (col: number, row: number): number => row * COLS + col;

/** A warlock beside a friend, with a wall across the board a way behind them and a foe on their side of it. */
function gazing(edition: RulesEdition = '5.2.1', spells: SpellKnown[] = [], friend: Partial<Creature> = {}): Battle {
  const me = knowing(warlockWith(GAZE, 5, edition), spells, { '3': 2 });
  const battle = battleOf(
    [
      ['me', me, 9, 5],
      ['friend', dummy({ type: 'humanoid', ...friend }), 8, 5],
      ['foe', dummy({ hp: 200, ac: 5 }), 4, 5],
    ],
    { edition }
  );
  for (let row = 0; row < COLS; row++) battle.ground.cells[cell(15, row)] |= GROUND.solid | GROUND.opaque;
  beginTurn(battle, fighterIn(battle, 'me'), rolls());
  return battle;
}

/** Has the warlock touch its friend, and stand behind the wall after, where it sees neither of the others itself. */
function behindTheWall(battle: Battle): Fighter {
  const me = fighterIn(battle, 'me');
  handDoes(battle, me, GAZE, { targets: ['friend'] });
  me.at = cell(17, 5);
  return me;
}

const nextTurn = (battle: Battle): void => {
  for (const id of ['me', 'friend', 'foe']) {
    endTurn(battle, fighterIn(battle, id), rolls());
    const next = { me: 'friend', friend: 'foe', foe: 'me' }[id]!;
    beginTurn(battle, fighterIn(battle, next), rolls());
  }
};
const spellOf = (battle: Battle, me: Fighter, spell: string): HandUse =>
  handUsesOf(battle, me).find((use) => use.name === spell && use.isReady)!;

describe('perceiving through the senses of another', () => {
  it('has a warlock see and hear what the one it touched does, till the end of its next turn or as long as it keeps at it', () => {
    const battle = gazing();
    const me = behindTheWall(battle);
    const foe = fighterIn(battle, 'foe');
    expect(me.spent.bonus).toBe(true);
    expect(canSee(battle, me, foe)).toBe(true);
    me.effects = me.effects.filter(({ name }) => name !== GAZE);
    expect(canSee(battle, me, foe)).toBe(false);

    const kept = gazing();
    const one = behindTheWall(kept);
    nextTurn(kept);
    expect(canSee(kept, one, fighterIn(kept, 'foe'))).toBe(true);
    handDoes(kept, one, `${GAZE} (Extend)`);
    nextTurn(kept);
    expect(canSee(kept, one, fighterIn(kept, 'foe'))).toBe(true);
    nextTurn(kept);
    expect(canSee(kept, one, fighterIn(kept, 'foe'))).toBe(false);
    expect(offered(kept, one, `${GAZE} (Extend)`).some(({ isReady }) => isReady)).toBe(false);
  });

  it('is by the special senses of that one, and by none while it is unconscious', () => {
    const battle = gazing('5.2.1', [], { senses: { blindsight: 60 } });
    const me = behindTheWall(battle);
    const foe = fighterIn(battle, 'foe');
    foe.effects.push({ name: 'x', from: 'foe', condition: 'invisible' });
    expect(canSee(battle, me, foe)).toBe(true);
    fighterIn(battle, 'friend').effects.push({ name: 'x', from: 'foe', condition: 'unconscious' });
    expect(canSee(battle, me, foe)).toBe(false);
  });

  it('goes on no longer than both are on one plane', () => {
    const battle = gazing();
    const me = behindTheWall(battle);
    nextTurn(battle);
    const isKept = (): boolean => offered(battle, me, `${GAZE} (Extend)`).some(({ isReady }) => isReady);
    expect(isKept()).toBe(true);
    fighterIn(battle, 'friend').within = ETHEREAL;
    expect(isKept()).toBe(false);
  });

  it('takes an action and a humanoid by the older rules, and leaves its warlock blind and deaf to what is about it', () => {
    const battle = gazing('5.1');
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
    handDoes(battle, me, GAZE, { targets: ['friend'] });
    expect(me.spent.action).toBe(true);
    expect([hasCondition(me, 'blinded'), hasCondition(me, 'deafened')]).toEqual([true, true]);
    expect([canSee(battle, me, foe), hears(battle, me, foe)]).toEqual([true, true]);
    expect(modeOfBlow(battle, me, foe, { far: false, long: false })).toBe('disadvantage');
    expect(modeOfBlow(battle, foe, me, { far: false, long: false })).toBe('advantage');

    const beast = gazing('5.1', [], { type: 'beast' });
    const use = offered(beast, fighterIn(beast, 'me'), GAZE)[0];
    expect(prospectsOf(beast, fighterIn(beast, 'me'), use.key, handReach(beast, fighterIn(beast, 'me')))).toEqual([]);
  });
});

describe('casting from the space of the one it perceives through', () => {
  const BLAST: SpellKnown[] = [{ spell: 'eldritch-blast' }];

  it('is chosen for a spell, turned on whom that one has in reach, and leaves the caster where it is', () => {
    const battle = gazing('5.2.1', BLAST);
    const me = behindTheWall(battle);
    const { key } = spellOf(battle, me, 'eldritch-blast');
    const from = throughOf(battle, me, key)!;
    expect(from).toMatchObject({ who: 'friend', isOn: false });
    const reach = handReach(battle, me);
    expect(prospectsOf(battle, me, key, reach).map(({ who }) => who)).not.toContain('foe');
    expect(prospectsOf(battle, me, from.key, reach)).toMatchObject([{ who: 'foe', from: me.at, feet: 0 }]);
    expect(throughOf(battle, me, from.key)).toMatchObject({ isOn: true, key });
    const beats = doByHand(
      battle,
      me,
      { key: from.key, targets: ['foe', 'foe'] },
      rolls([15, 20], [10, 10], [15, 20], [10, 10])
    )!;
    expect(beats.find(({ is }) => is === 'use')).toMatchObject({ through: 'friend' });
    expect(dealtTo(beats, 'foe')).not.toEqual([]);
    expect(me.at).toBe(cell(17, 5));
    expect(me.body).toBeUndefined();
  });

  it('is not to be done more than 60 feet from that one, nor by the older rules', () => {
    const battle = gazing('5.2.1', BLAST);
    const me = behindTheWall(battle);
    fighterIn(battle, 'friend').at = cell(4, 5);
    const { key } = spellOf(battle, me, 'eldritch-blast');
    expect(throughOf(battle, me, key)).toBeNull();
    const older = gazing('5.1', BLAST);
    const it = fighterIn(older, 'me');
    handDoes(older, it, GAZE, { targets: ['friend'] });
    it.spent.action = undefined;
    expect(throughOf(older, it, spellOf(older, it, 'eldritch-blast').key)).toBeNull();
  });

  it('spreads an area from there, which takes in the caster where it really stands', () => {
    const battle = gazing('5.2.1', [{ spell: 'burning-hands' }]);
    const me = fighterIn(battle, 'me');
    handDoes(battle, me, GAZE, { targets: ['friend'] });
    const from = throughOf(battle, me, spellOf(battle, me, 'burning-hands').key)!;
    const caught = (at: number): string[] => takenBy(battle, me, from.key, at)!.caught.map(({ who }) => who);
    expect(caught(cell(9, 5))).toEqual(['me']);
    expect(caught(cell(7, 5))).toEqual([]);
    fighterIn(battle, 'foe').at = cell(6, 5);
    expect(caught(cell(7, 5))).toEqual(['foe']);
  });

  it('has a spell that takes its caster off somewhere set out from there, and leaves the caster where it came to', () => {
    const battle = gazing('5.2.1', [{ spell: 'misty-step' }]);
    const me = behindTheWall(battle);
    me.spent.bonus = undefined;
    const from = throughOf(battle, me, spellOf(battle, me, 'misty-step').key)!;
    expect(doByHand(battle, me, { key: from.key, at: cell(3, 5) }, rolls())).not.toBeNull();
    expect([me.at, me.body]).toEqual([cell(3, 5), undefined]);
  });

  it('is broken off by those who see the caster where it really stands, and not by those who see the other', () => {
    const counters = knowing(heroOf('wizard', 9), [{ spell: 'counterspell' }], { '3': 3 });
    const isCountered = (col: number): boolean => {
      const battle = gazing('5.2.1', [{ spell: 'fireball' }]);
      const me = behindTheWall(battle);
      const other = { ...fighterIn(battle, 'foe'), id: 'foe2', creature: counters, at: cell(col, 7), used: {} };
      battle.fighters.push({ ...other, effects: [], spent: freshTurn() });
      const from = throughOf(battle, me, spellOf(battle, me, 'fireball').key)!;
      const twos = rolls(...Array.from({ length: 9 }, () => [2, 20] as const));
      const beats = doByHand(battle, me, { key: from.key, at: cell(3, 5) }, twos)!;
      return beats.some((beat) => beat.is === 'use' && beat.spell === 'counterspell');
    };
    expect([isCountered(18), isCountered(6)]).toEqual([true, false]);
  });

  it('is what a warlock left to itself does at a foe that only a friend beside it sees', () => {
    const battle = gazing('5.2.1', BLAST);
    const me = fighterIn(battle, 'me');
    me.creature = { ...me.creature, speed: { walk: 0 } };
    me.at = cell(9, 4);
    fighterIn(battle, 'friend').at = cell(10, 5);
    fighterIn(battle, 'foe').at = cell(11, 2);
    for (let row = 0; row < COLS; row++)
      if (row !== 5) battle.ground.cells[cell(10, row)] = GROUND.solid | GROUND.opaque;
    const done: Beat[] = [];
    for (let nth = 0; nth < 4; nth++) {
      const draws = rolls(...Array.from({ length: 9 }, () => [15, 20] as const));
      done.push(...(takeStep(battle, me, draws) ?? []));
    }
    expect(done.filter(({ is }) => is === 'use')).toMatchObject([
      { name: GAZE, targets: ['friend'] },
      { spell: 'eldritch-blast', through: 'friend', targets: ['foe'] },
    ]);
  });
});
