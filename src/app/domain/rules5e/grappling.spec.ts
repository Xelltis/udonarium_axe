import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, GROUND } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { bareHanded, GRAPPLE, SHOVE, TOPPLE, UNARMED } from '@axe/domain/rules5e/grappling';
import { doByHand, HAND_DRAG, HAND_RELEASE, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { groundAfter } from '@axe/domain/rules5e/snares';
import { blowInPassing } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const OLDER: RulesEdition = '5.1';
const NEWER: RulesEdition = '5.2.1';
const BOTH = [OLDER, NEWER] as const;
const GRAB = 'action/deed/Grapple';
const PUSH = 'action/deed/Shove (Push)';
const DOWN = 'action/deed/Shove (Prone)';
const FIST = 'action/blow/Unarmed Strike';

type Placed = Parameters<typeof battleOf>[0][number];

function fight(edition: RulesEdition, me: Creature, foe: Creature = dummy(), more: Placed[] = []): Battle {
  return battleOf([['me', me, 5, 5], ['foe1', foe, 6, 5], ...more], { edition });
}

/** The keys of what a hand may have somebody do now. */
function readyFor(battle: Battle, who: Fighter): string[] {
  return handUsesOf(battle, who).flatMap(({ key, isReady }) => (isReady ? [key] : []));
}

/** The names of what was struck with or done, in the order of it. */
function named(beats: readonly Beat[] | null): string[] {
  return (beats ?? []).flatMap((beat) => (beat.is === 'use' || beat.is === 'attack' ? [beat.name] : []));
}

function saves(beats: readonly Beat[] | null): Extract<Beat, { is: 'save' }>[] {
  return (beats ?? []).flatMap((beat) => (beat.is === 'save' ? [beat] : []));
}

/** Has one take hold of another, whose check or save comes up a one, the contest first by the older rules. */
function grab(battle: Battle, who: Fighter, whom = 'foe1'): Beat[] | null {
  const dice = battle.edition === OLDER ? rolls([20, 20], [1, 20]) : rolls([1, 20]);
  return doByHand(battle, who, { key: GRAB, targets: [whom] }, dice);
}

function role(name: AdventurerRole, level: number, edition: RulesEdition): Creature {
  return adventurerOf(name, level, edition, {});
}

describe('what anybody may do with no weapon', () => {
  it.each(BOTH)('is offered to everybody in their turn (%s)', (edition) => {
    const battle = fight(edition, dummy());
    const me = fighterIn(battle, 'me');
    expect(readyFor(battle, me)).toEqual(expect.arrayContaining([FIST, GRAB, PUSH, DOWN]));
    const of = Object.fromEntries(handUsesOf(battle, me).map((use) => [use.key, use]));
    expect(of[GRAB]).toMatchObject({ sort: 'plain', asks: 'anyone', most: 1, name: GRAPPLE });
    expect(of[FIST]).toMatchObject({ sort: 'plain', asks: 'foe', name: UNARMED });
  });

  it('is nothing for a swarm', () => {
    const battle = fight(NEWER, rulesShelf(NEWER).monster('swarm-of-rats'));
    expect(bareHanded(battle, fighterIn(battle, 'me'))).toEqual([]);
  });

  it('strikes for one and the strength of whoever strikes, never for less than nothing', () => {
    const strong = { ...dummy(), scores: [16, 10, 10, 10, 10, 10] } as Creature;
    const weak = { ...dummy(), scores: [6, 10, 10, 10, 10, 10] } as Creature;
    const dealt = [strong, weak].map((creature) => {
      const battle = fight(NEWER, creature);
      const beats = doByHand(battle, fighterIn(battle, 'me'), { key: FIST, targets: ['foe1'] }, rolls([20, 19]));
      return dealtTo(beats ?? [], 'foe1');
    });
    expect(dealt).toEqual([{ bludgeoning: 4 }, { bludgeoning: 0 }]);
  });

  it('has only its hands to take hold of somebody with, though it may shove without them', () => {
    const battle = fight(NEWER, rulesShelf(NEWER).monster('wolf'));
    const names = bareHanded(battle, fighterIn(battle, 'me')).map(({ name }) => name);
    expect(names).toEqual([UNARMED, SHOVE, TOPPLE]);
  });
});

describe('taking hold of somebody', () => {
  it('asks a save of strength or dexterity by the newer rules, whichever the one asked does better at', () => {
    const strong = { ...dummy(), scores: [16, 10, 10, 10, 10, 10] } as Creature;
    const abilities = [
      [3, 0],
      [0, 3],
    ].map(([str, dex]) => {
      const battle = fight(NEWER, strong, { ...dummy(), saves: [str, dex, 0, 0, 0, 0] });
      const [save] = saves(grab(battle, fighterIn(battle, 'me')));
      expect(fighterIn(battle, 'foe1').effects).toEqual([
        expect.objectContaining({ name: GRAPPLE, condition: 'grappled', from: 'me', escape: 13 }),
      ]);
      expect(save).toMatchObject({ who: 'foe1', dc: 13, made: false });
      return save.ability;
    });
    expect(abilities).toEqual(['str', 'dex']);
  });

  it('is a contest of athletics with athletics or acrobatics by the older rules', () => {
    const wrestler = { ...dummy(), skills: { athletics: 5 } };
    const nimble = { ...dummy(), skills: { acrobatics: 4 } };
    const outcomes = [9, 10, 11].map((face) => {
      const battle = fight(OLDER, wrestler, nimble);
      const order = { key: GRAB, targets: ['foe1'] };
      const [save] = saves(doByHand(battle, fighterIn(battle, 'me'), order, rolls([face, 20], [11, 20])));
      expect(save).toMatchObject({ who: 'foe1', ability: 'dex', dc: face + 5, contest: { by: 'me' } });
      expect(save.roll.total).toBe(15);
      return hasCondition(fighterIn(battle, 'foe1'), 'grappled');
    });
    expect(outcomes).toEqual([false, false, true]);
  });

  it('is done to nobody more than a size larger, to nobody held already, and never to oneself', () => {
    const canGrab = (foe: Creature): string[] => {
      const battle = fight(NEWER, dummy(), foe);
      const me = fighterIn(battle, 'me');
      return prospectsOf(battle, me, GRAB, handReach(battle, me)).map(({ who }) => who);
    };
    expect(canGrab({ ...dummy(), size: 'large' })).toEqual(['foe1']);
    expect(canGrab({ ...dummy(), size: 'huge' })).toEqual([]);
    const battle = fight(NEWER, dummy());
    const me = fighterIn(battle, 'me');
    grab(battle, me);
    me.spent = freshTurn();
    expect(prospectsOf(battle, me, GRAB, handReach(battle, me))).toEqual([]);
  });

  it.each(BOTH)('takes hold of a friend without a roll (%s)', (edition) => {
    const battle = fight(edition, dummy(), dummy(), [['pal', dummy(), 5, 6]]);
    const pal = fighterIn(battle, 'pal');
    const beats = doByHand(battle, fighterIn(battle, 'me'), { key: GRAB, targets: ['pal'] }, rolls());
    expect(saves(beats)).toEqual([]);
    expect(hasCondition(pal, 'grappled')).toBe(true);
  });

  it.each(BOTH)('takes the place of one attack of the Attack action, and not of a Multiattack (%s)', (edition) => {
    const battle = fight(edition, role('fighter', 5, edition));
    const me = fighterIn(battle, 'me');
    grab(battle, me);
    expect(me.spent.pending).toEqual([expect.objectContaining({ times: 1 })]);
    expect(readyFor(battle, me)).toEqual(expect.arrayContaining([PUSH, DOWN]));
    doByHand(battle, me, { key: DOWN, targets: ['foe1'] }, rolls());
    expect(me.spent.pending).toBeUndefined();
    expect(readyFor(battle, me)).not.toContain(DOWN);
    const beast = fight(edition, rulesShelf(edition).monster('owlbear'));
    const owlbear = fighterIn(beast, 'me');
    doByHand(beast, owlbear, { key: PUSH, targets: ['foe1'] }, rolls());
    expect(owlbear.spent.pending).toBeUndefined();
  });

  it('takes the place of an unarmed strike of a bonus action by the newer rules alone', () => {
    const bonus = BOTH.map((edition) => {
      const battle = fight(edition, role('monk', 5, edition));
      const keys = readyFor(battle, fighterIn(battle, 'me'));
      return keys.filter((key) => key.startsWith('bonus/') && key.endsWith('Grapple'));
    });
    expect(bonus).toEqual([[], ['bonus/deed/Grapple']]);
  });

  it('goes by the dexterity of a monk by the newer rules', () => {
    const battle = fight(NEWER, role('monk', 1, NEWER));
    const me = fighterIn(battle, 'me');
    const grapple = bareHanded(battle, me).find(({ name }) => name === GRAPPLE);
    expect(grapple).toMatchObject({ dc: 8 + 2 + Math.floor((me.creature.scores[1] - 10) / 2) });
    expect(me.creature.scores[1]).toBeGreaterThan(me.creature.scores[0]);
  });
});

describe('the hands it takes', () => {
  const armed = (names: string[], tags: string[] = []): Creature => {
    const [club] = dummy().actions ?? [];
    return { ...dummy(), tags, actions: names.map((name) => ({ ...club, name })) as Creature['actions'] };
  };
  const blows = (battle: Battle, me: Fighter): string[] => {
    me.spent = freshTurn();
    return readyFor(battle, me).filter((key) => key.startsWith('action/blow/'));
  };
  const stows = (beats: Beat[] | null): Beat[] => (beats ?? []).filter(({ is }) => is === 'stow');

  it('leaves a weapon in one hand to be struck with, and none that takes both', () => {
    const battle = fight(NEWER, armed(['Longsword', 'Greatsword', 'Longbow']));
    const me = fighterIn(battle, 'me');
    expect(stows(grab(battle, me))).toEqual([]);
    expect(blows(battle, me)).toEqual(expect.arrayContaining(['action/blow/Longsword', FIST]));
    expect(blows(battle, me)).not.toContain('action/blow/Greatsword');
    expect(blows(battle, me)).not.toContain('action/blow/Longbow');
  });

  it('has one with a shield put the weapon away first, to be taken in hand again once nobody is held', () => {
    const battle = fight(NEWER, armed(['Longsword'], ['shield']));
    const me = fighterIn(battle, 'me');
    expect(stows(grab(battle, me))).toEqual([{ is: 'stow', who: 'me' }]);
    expect(me.stowed).toBe(true);
    expect(blows(battle, me)).toEqual([FIST]);
    doByHand(battle, me, { key: `${HAND_RELEASE}/foe1` }, rolls());
    expect(blows(battle, me)).toContain('action/blow/Longsword');
    const struck = doByHand(battle, me, { key: 'action/blow/Longsword', targets: ['foe1'] }, rolls());
    expect(stows(struck)).toEqual([{ is: 'stow', who: 'me', draws: true }]);
    expect(me.stowed).toBeUndefined();
  });

  it('is out of the question by the older rules once something was handled in the turn', () => {
    const offers = BOTH.map((edition) => {
      const battle = fight(edition, armed(['Longsword'], ['shield']));
      const me = fighterIn(battle, 'me');
      me.spent.handled = true;
      return readyFor(battle, me).includes(GRAB);
    });
    expect(offers).toEqual([false, true]);
  });

  it('holds two at the most, and with both hands full casts nothing that takes gestures', () => {
    const { spellOf } = rulesShelf(NEWER);
    const mage = adventurerOf('wizard', 1, NEWER, { spells: ['fire-bolt'].map((id) => spellOf(id)!) });
    const battle = fight(NEWER, { ...mage, actions: mage.actions?.filter(({ kind }) => kind === 'spells') }, dummy(), [
      ['foe2', dummy(), 5, 6],
      ['foe3', dummy(), 4, 5],
    ]);
    const me = fighterIn(battle, 'me');
    const casts = (): boolean => readyFor(battle, me).some((key) => key.startsWith('action/spell/fire-bolt'));
    grab(battle, me);
    me.spent = freshTurn();
    expect(casts()).toBe(true);
    grab(battle, me, 'foe2');
    me.spent = freshTurn();
    expect(casts()).toBe(false);
    expect(readyFor(battle, me)).not.toContain(GRAB);
  });

  it('strikes with both hands on a weapon that lets one, but with a shield, with somebody held or a second weapon', () => {
    const { monster } = rulesShelf(OLDER);
    const most = (creature: Creature, holds = false): number => {
      const battle = fight(OLDER, creature);
      const me = fighterIn(battle, 'me');
      if (holds) grab(battle, me);
      me.spent = freshTurn();
      const order = { key: 'action/blow/Spear', targets: ['foe1'] };
      return dealtTo(doByHand(battle, me, order, rolls([19, 20], [6, 6], [8, 8])) ?? [], 'foe1')['piercing'];
    };
    const tribal = monster('tribal-warrior');
    expect([most(tribal), most(tribal, true)]).toEqual([9, 7]);
    expect(most({ ...tribal, tags: [...(tribal.tags ?? []), 'shield'] })).toBe(7);
    const [spear] = tribal.actions ?? [];
    const both = {
      kind: 'multi',
      name: 'Multiattack',
      text: '',
      steps: ['Spear', 'Club'].map((name) => ({ times: 1, of: [name] })),
    };
    const [club] = dummy().actions ?? [];
    expect(most({ ...tribal, actions: [both, spear, club] as Creature['actions'] })).toBe(7);
  });

  it('strikes at whoever leaves its reach with what it has in hand, or its fist', () => {
    const battle = fight(NEWER, armed(['Longbow']), dummy());
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe1')];
    me.creature = { ...me.creature, actions: [] };
    expect(blowInPassing(battle, me, foe)?.name).toBe(UNARMED);
    me.creature = { ...armed(['Greatsword']), scores: [10, 10, 10, 10, 10, 10] };
    expect(blowInPassing(battle, me, foe)?.name).toBe('Greatsword');
    grab(battle, me);
    expect(blowInPassing(battle, me, foe)?.name).toBe(UNARMED);
    me.creature = { ...me.creature, scores: [6, 10, 10, 10, 10, 10] };
    expect(blowInPassing(battle, me, foe)).toBeUndefined();
  });
});

describe('going on with somebody held', () => {
  const walk = (battle: Battle, me: Fighter, col: number): Beat[] | null =>
    doByHand(battle, me, { key: 'walk', to: 5 * battle.ground.grid.cols + col }, rolls());
  const held = (edition: RulesEdition, me: Creature = dummy(), foe: Creature = dummy()): [Battle, Fighter, Fighter] => {
    const battle = fight(edition, me, foe);
    grab(battle, fighterIn(battle, 'me'));
    return [battle, fighterIn(battle, 'me'), fighterIn(battle, 'foe1')];
  };

  it.each([
    [OLDER, 'medium', 40],
    [NEWER, 'medium', 40],
    [OLDER, 'tiny', 20],
    [NEWER, 'tiny', 20],
  ] as const)('drags whom it holds along, at a cost by their size (%s, %s)', (edition, size, feet) => {
    const [battle, me, foe] = held(edition, { ...dummy(), speed: { walk: 60 } }, { ...dummy(), size });
    const beats = walk(battle, me, 1);
    expect(me.spent.feet).toBe(feet);
    expect(hasCondition(foe, 'grappled')).toBe(true);
    expect(feetBetween(battle.ground.grid, me, foe)).toBe(FEET_A_CELL);
    expect(beats?.filter((beat) => beat.is === 'walk').map(({ who, how }) => [who, how])).toEqual([
      ['me', 'walk'],
      ['foe1', 'along'],
    ]);
    expect(beats?.some((beat) => beat.is === 'attack')).toBe(false);
  });

  it('halves the speed however many are held by the older rules, and costs the more for each by the newer', () => {
    const feet = BOTH.map((edition) => {
      const battle = fight(edition, { ...dummy(), speed: { walk: 60 } }, dummy(), [['foe2', dummy(), 6, 6]]);
      const me = fighterIn(battle, 'me');
      grab(battle, me);
      me.spent = freshTurn();
      grab(battle, me, 'foe2');
      walk(battle, me, 3);
      return me.spent.feet;
    });
    expect(feet).toEqual([20, 30]);
  });

  it('goes only as far as that takes it', () => {
    const [battle, me] = held(NEWER);
    const farthest = Math.max(...handReach(battle, me).cells.map((cell) => handReach(battle, me).feetTo(cell)));
    expect(farthest).toBe(30);
    expect(handReach(battle, me).cells).toContain(5 * battle.ground.grid.cols + 2);
    expect(handReach(battle, me).cells).not.toContain(5 * battle.ground.grid.cols + 1);
  });

  it('may go on without them, which ends the hold once out of reach', () => {
    const [battle, me, foe] = held(NEWER);
    const drags = (): string[] => handUsesOf(battle, me).flatMap(({ key, name }) => (key === HAND_DRAG ? [name] : []));
    expect(drags()).toEqual(['Leave Behind']);
    expect(doByHand(battle, me, { key: HAND_DRAG }, rolls())).toEqual([]);
    expect(drags()).toEqual(['Drag Along']);
    const beats = walk(battle, me, 3);
    expect(beats?.filter((beat) => beat.is === 'attack')).toEqual([expect.objectContaining({ who: 'foe1' })]);
    expect(me.spent.feet).toBe(10);
    expect(hasCondition(foe, 'grappled')).toBe(false);
    expect(drags()).toEqual([]);
    expect(doByHand(battle, me, { key: HAND_DRAG }, rolls())).toBeNull();
  });

  it('lets go of them at no cost whenever it likes', () => {
    const [battle, me, foe] = held(NEWER);
    const { spent } = me;
    const uses = handUsesOf(battle, me).filter(({ sort }) => sort === 'release');
    expect(uses).toEqual([expect.objectContaining({ key: `${HAND_RELEASE}/foe1`, name: 'foe1', isFree: true })]);
    const beats = doByHand(battle, me, { key: `${HAND_RELEASE}/foe1` }, rolls());
    expect(beats).toEqual([{ is: 'condition', who: 'foe1', name: GRAPPLE, condition: 'grappled', on: false }]);
    expect(me.spent).toEqual(spent);
    expect(hasCondition(foe, 'grappled')).toBe(false);
    expect(doByHand(battle, me, { key: `${HAND_RELEASE}/foe1` }, rolls())).toBeNull();
  });

  it('drags them into what a spell left lying', () => {
    const far: Placed = ['pal', dummy(), 15, 15];
    const battle = fight(OLDER, { ...dummy(), speed: { walk: 60 } }, dummy(), [far]);
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe1')];
    grab(battle, me);
    const { cols } = battle.ground.grid;
    const left = { from: 'pal', centre: 5 * cols + 5, level: 2, dc: 13, bonus: 5, plus: 0, turns: 10 };
    battle.standing.push({ ...left, spell: 'spike-growth', cells: [4, 5, 6].map((row) => row * cols + 5) });
    const beats = doByHand(battle, me, { key: 'walk', to: 5 * cols + 4 }, rolls());
    expect(foe.at).toBe(5 * cols + 5);
    expect(dealtTo(beats ?? [], 'foe1')['piercing']).toBeGreaterThan(0);
  });
});

describe('getting out of a grapple', () => {
  it('is a contest with whoever holds on by the older rules, which a tie does not win', () => {
    const outcomes = [10, 11, 12].map((face) => {
      const battle = fight(OLDER, { ...dummy(), skills: { athletics: 3 } });
      const foe = fighterIn(battle, 'foe1');
      grab(battle, fighterIn(battle, 'me'));
      battle.turn = 'foe1';
      foe.spent = freshTurn();
      const beats = doByHand(battle, foe, { key: 'action/plain/escape' }, rolls([8, 20], [face, 20]));
      expect(saves(beats)[0]).toMatchObject({ who: 'foe1', dc: 11, check: true, contest: { by: 'me' } });
      return hasCondition(foe, 'grappled');
    });
    expect(outcomes).toEqual([true, true, false]);
  });

  it('is a check against the difficulty by the newer rules, which a tie wins', () => {
    const outcomes = [9, 10].map((face) => {
      const battle = fight(NEWER, dummy());
      const foe = fighterIn(battle, 'foe1');
      grab(battle, fighterIn(battle, 'me'));
      battle.turn = 'foe1';
      foe.spent = freshTurn();
      const beats = doByHand(battle, foe, { key: 'action/plain/escape' }, rolls([face, 20]));
      expect(saves(beats)[0]).not.toHaveProperty('contest');
      return hasCondition(foe, 'grappled');
    });
    expect(outcomes).toEqual([true, false]);
  });
});

describe('shoving somebody', () => {
  it.each(BOTH)('pushes them five feet away, or knocks them down (%s)', (edition) => {
    const dice = () => (edition === OLDER ? rolls([20, 20], [1, 20]) : rolls([1, 20]));
    const pushed = fight(edition, dummy());
    doByHand(pushed, fighterIn(pushed, 'me'), { key: PUSH, targets: ['foe1'] }, dice());
    expect(fighterIn(pushed, 'foe1').at % pushed.ground.grid.cols).toBe(7);
    expect(fighterIn(pushed, 'foe1').effects).toEqual([]);
    const down = fight(edition, dummy());
    doByHand(down, fighterIn(down, 'me'), { key: DOWN, targets: ['foe1'] }, dice());
    expect(hasCondition(fighterIn(down, 'foe1'), 'prone')).toBe(true);
    expect(fighterIn(down, 'foe1').at % down.ground.grid.cols).toBe(6);
  });
});

describe('one that plays for itself with somebody held', () => {
  it('strikes with what it has rather than bare hands, but for a shove into a pit', () => {
    const did = [false, true].map((hasPit) => {
      const battle = fight(NEWER, dummy(), dummy({ hp: 60 }));
      const at = 5 * battle.ground.grid.cols + 7;
      if (hasPit) {
        battle.snares = [{ id: 'p', kind: 'pit', cells: [at], tier: 1, sprung: 1, known: true }];
        battle.ground = groundAfter(battle.ground, battle.snares);
      }
      return named(takeStep(battle, fighterIn(battle, 'me'), rolls()));
    });
    expect(did).toEqual([['Club'], [SHOVE]]);
  });

  it('pushes nobody about for nothing, however little it can do to them', () => {
    const did = [false, true].flatMap((hasPit) =>
      [false, true].map((isBacked) => {
        const battle = fight(NEWER, dummy(), dummy({ hp: 60, ac: 40 }));
        const { cols } = battle.ground.grid;
        if (hasPit) battle.snares = [{ id: 'p', kind: 'pit', cells: [0], tier: 1, sprung: 1, known: true }];
        if (isBacked) battle.ground.cells[5 * cols + 7] |= GROUND.solid;
        return named(takeStep(battle, fighterIn(battle, 'me'), rolls())).filter((name) => name !== 'Club');
      })
    );
    expect(did.flat().filter((name) => [GRAPPLE, TOPPLE].includes(name))).toEqual([]);
    expect(did.flat()).not.toContain(SHOVE);
  });

  /** What one does that its foe is as good as proof against, with what a spell left behind that one, and a friend by it. */
  function doesTo(
    foe: Partial<Creature>,
    {
      left,
      by = 'me',
      from = 7,
      friend,
      isDown,
    }: { left?: string; by?: string; from?: number; friend?: boolean; isDown?: boolean }
  ): string[] {
    const more: Placed[] = friend ? [['pal', dummy({ hp: 60 }), 6, 4]] : [];
    const battle = fight(NEWER, dummy(), dummy({ hp: 60, ac: 40, ...foe }), more);
    const { cols } = battle.ground.grid;
    if (left) {
      const cells = Array.from({ length: 10 - from }, (_, at) => 5 * cols + from + at);
      const kept = { centre: 5 * cols + 8, level: 2, dc: 13, bonus: 5, plus: 3, turns: 90, round: 0 };
      battle.standing.push({ ...kept, spell: left, from: by, cells });
    }
    if (isDown) fighterIn(battle, 'foe1').effects.push({ name: 'x', from: 'me', condition: 'prone' });
    return named(takeStep(battle, fighterIn(battle, 'me'), rolls()));
  }

  it('shoves somebody into what a spell of its side left, and not into what one of theirs did', () => {
    expect(doesTo({}, { left: 'spike-growth' })).toEqual([SHOVE]);
    expect(doesTo({}, { left: 'spike-growth', by: 'foe1' })).not.toContain(SHOVE);
  });

  it('shoves nobody who is in that already, nor into silence but one that casts spells', () => {
    expect(doesTo({}, { left: 'spike-growth', from: 6 })).not.toContain(SHOVE);
    const casts = casterOf({ 'fire-bolt': 0 }).actions;
    expect([{}, { actions: casts }].map((foe) => doesTo(foe, { left: 'silence' }).includes(SHOVE))).toEqual([
      false,
      true,
    ]);
  });

  it('has somebody lie down where a friend is beside them to strike them there, and for nobody else', () => {
    expect(doesTo({}, { friend: true })).toEqual([TOPPLE]);
    expect(doesTo({}, {})).not.toContain(TOPPLE);
    expect(doesTo({ conditionImmune: ['prone'] }, { friend: true })).not.toContain(TOPPLE);
    expect(doesTo({}, { friend: true, isDown: true })).not.toContain(TOPPLE);
  });

  it('strikes with its fist where it has nothing to strike with at hand', () => {
    const battle = fight(NEWER, { ...dummy(), actions: [] });
    const used = named(takeStep(battle, fighterIn(battle, 'me'), rolls()));
    expect(used).toEqual([UNARMED]);
  });

  it('leaves behind those that are down, and those it can do nothing for while it drags them', () => {
    const battle = battleOf(
      [
        ['foe1', dummy(), 5, 5],
        ['a', dummy(), 6, 5],
        ['b', dummy(), 1, 5],
      ],
      { edition: NEWER }
    );
    const [foe, a, b] = ['foe1', 'a', 'b'].map((id) => fighterIn(battle, id));
    grab(battle, foe, 'a');
    foe.spent = freshTurn();
    a.hp = 0;
    a.effects = a.effects.map((one) => ({ ...one }));
    takeStep(battle, foe, rolls());
    expect(foe.spent.leaves).toBe(true);
    expect(feetBetween(battle.ground.grid, foe, b)).toBe(FEET_A_CELL);
  });
});
