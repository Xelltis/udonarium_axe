import { AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { spellLeft } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { isWeaponBlow } from '@axe/domain/rules5e/blows';
import { bestAim, outlookOf, temperOf } from '@axe/domain/rules5e/choose';
import { canSee, hasCondition, stopHolding } from '@axe/domain/rules5e/conditions';
import type { AttackAction, Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { stageOn } from '@axe/domain/rules5e/spell-stages';
import { shootingStopped, slowingFor } from '@axe/domain/rules5e/standing-spells';
import { tieIdOf } from '@axe/domain/rules5e/struck-things';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { sectionIdOf } from '@axe/domain/rules5e/wall-sections';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, met, ONE } from '@axe/testing/rules5e-met';

const EDITIONS: readonly RulesEdition[] = ['5.2.1', '5.1'];
const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;
const STORM = 'storm-of-vengeance';
const TEN_ONES = Array.from({ length: 10 }, () => [1, 6] as const);

type Placed = readonly [string, Creature, number, number];

/** One who casts the spells given, each from a slot of its own level, with many hit points. */
function casterOf(spells: readonly { spell: string; slot: number }[]): Creature {
  const slots: Record<number, number> = {};
  for (const { slot } of spells) slots[slot] = (slots[slot] ?? 0) + 1;
  return dummy({
    hp: 200,
    actions: [
      ...dummy().actions!,
      { kind: 'spells', name: 'Spellcasting', text: '', dc: 15, bonus: 7, spells: [...spells], slots },
    ],
  });
}

const DRUID: Placed = ['me', casterOf([{ spell: STORM, slot: 9 }]), 2, 10];
const FOE: Placed = ['foe', dummy({ hp: 200 }), 12, 10];
const FRIEND: Placed = ['friend', dummy({ hp: 200 }), 3, 10];

/** Has one cast a spell, aimed as given. */
function cast(battle: Battle, who: string, spell: string, aim: object, draw: Draw = rolls()): Beat[] {
  const caster = fighterIn(battle, who);
  battle.turn = who;
  const use = usesOf(battle, caster, 'action').find((one) => one.cast?.spell.id === spell);
  if (!use) throw new Error(`no ${spell}`);
  return perform(battle, caster, use, aim, draw);
}

/** A storm `me` casts over the middle of the board, with those given about it. */
function stormFight(edition: RulesEdition, others: readonly Placed[] = [FOE, FRIEND], draw: Draw = rolls()) {
  const battle = battleOf([DRUID, ...others], { edition, ground: openGround(COLS, COLS) });
  const beats = cast(battle, 'me', STORM, { at: cell(10, 10) }, draw);
  return { battle, beats, me: fighterIn(battle, 'me') };
}

/** Ends the caster's turn and starts its next, with the draws given as that starts. */
function nextTurn(battle: Battle, draw: Draw = rolls()): Beat[] {
  const me = fighterIn(battle, 'me');
  endTurn(battle, me, rolls());
  battle.round++;
  return beginTurn(battle, me, draw);
}

/**
 * What casting a storm is worth to its caster, as the board stands with so many foes and friends under it, the storm
 * the one given where one is.
 */
function worthWith(edition: RulesEdition, foes: number, friends: number, storm?: Spell): number {
  const others: Placed[] = [
    ...Array.from({ length: foes }, (_, at): Placed => [`foe${at}`, dummy({ hp: 200 }), 12 + at, 12]),
    ...Array.from({ length: friends }, (_, at): Placed => [`friend${at}`, dummy({ hp: 200 }), 3 + at, 12]),
  ];
  const battle = battleOf([DRUID, ...others], { edition, ground: openGround(COLS, COLS) });
  const books = battle.spellOf;
  if (storm) battle.spellOf = (id) => (id === STORM ? storm : books(id));
  const me: Fighter = fighterIn(battle, 'me');
  battle.turn = 'me';
  const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === STORM);
  return use ? bestAim(battle, me, use, temperOf(me)).worth : Number.NaN;
}

/** What each of some was dealt, by the kinds of harm. */
const dealtEach = (beats: readonly Beat[], ids: readonly string[]) => ids.map((id) => dealtTo(beats, id));

const stormOf = (battle: Battle) => battle.standing.find((one) => one.spell === STORM);

/** One that all but always makes a dexterity save. */
const SAVER: Placed = ['foeSaver', dummy({ hp: 200, saves: [0, 20, 0, 0, 0, 0] }), 13, 12];

/** Five foes with nothing to tell them apart. */
const NORMALS: Placed[] = Array.from({ length: 5 }, (_, at): Placed => [
  `foe${at + 1}`,
  dummy({ hp: 200 }),
  14 + at,
  12,
]);

/**
 * What the bolts of a storm's third turn deal those given and the caster and its friend, by who they are: the first
 * of those the bolts strike makes its save, the rest of them roll middling.
 */
function boltsOn(edition: RulesEdition, foes: readonly Placed[]): Record<string, Record<string, number>> {
  const { battle } = stormFight(edition, [...foes, FRIEND]);
  nextTurn(battle);
  const bolts = nextTurn(battle, rolls(...TEN_ONES, [20, 20]));
  expect(bolts).toContainEqual({ is: 'stage', who: 'me', spell: STORM, turn: 3 });
  return Object.fromEntries([...foes.map(([id]) => id), 'me', 'friend'].map((id) => [id, dealtTo(bolts, id)]));
}

/**
 * A storm about to call its bolts, over two foes near a wall of ice of theirs, one more of them and a friend, with
 * whoever plays its caster picking those named, where some are.
 */
function boltsPicked(edition: RulesEdition, picks?: readonly string[]): { battle: Battle; me: Fighter } {
  const builder = casterOf([{ spell: 'wall-of-ice', slot: 6 }]);
  const battle = battleOf(
    [
      DRUID,
      ['foe1', builder, 12, 10],
      ['foe2', dummy({ hp: 200 }), 14, 10],
      ['foeHid', dummy({ hp: 200 }), 16, 10],
      FRIEND,
    ],
    { edition, ground: openGround(COLS, COLS) }
  );
  cast(battle, 'foe1', 'wall-of-ice', { wall: { points: [cell(6, 5), cell(15, 5)] } });
  cast(battle, 'me', STORM, { at: cell(10, 10) });
  nextTurn(battle);
  const me = fighterIn(battle, 'me');
  endTurn(battle, me, rolls());
  battle.round++;
  if (picks) {
    const keys = picks.map((pick, nth) => ({ key: `${nth}/bolts/me/me//Storm of Vengeance`, pick }));
    battle.asking = askingWith(() => false, keys);
  }
  return { battle, me };
}

describe('the storm of vengeance', () => {
  it.each(EDITIONS)(
    'asks everyone under it as it appears, its caster too, for thunder and deafness on a failure alone, %s',
    (edition) => {
      const { battle, beats, me } = stormFight(
        edition,
        [FOE, FRIEND],
        rolls([3, 6], [4, 6], [20, 20], [1, 20], [20, 20])
      );
      const foe = fighterIn(battle, 'foe');
      expect(beats.filter((beat) => beat.is === 'save').map((beat) => beat.is === 'save' && beat.who)).toEqual([
        'me',
        'foe',
        'friend',
      ]);
      expect(dealtEach(beats, ['me', 'foe', 'friend'])).toEqual([{}, { thunder: 7 }, {}]);
      const deaf = foe.effects.find((one) => one.condition === 'deafened');
      expect(deaf && { until: deaf.until, turns: deaf.turns, held: deaf.held === true }).toEqual(
        edition === '5.1' ? { until: 'minute', turns: 50, held: false } : { until: 'spell', turns: 10, held: true }
      );
      stopHolding(battle, me);
      expect(hasCondition(foe, 'deafened')).toBe(edition === '5.1');
    }
  );

  it.each(EDITIONS)(
    "rains acid on all under it and the walls in it as its caster's second turn starts, and hail on them alone on the fourth, %s",
    (edition) => {
      const builder: Placed = ['friend', casterOf([{ spell: 'wall-of-ice', slot: 6 }]), 3, 10];
      const battle = battleOf([DRUID, FOE, builder], { edition, ground: openGround(COLS, COLS) });
      cast(battle, 'friend', 'wall-of-ice', { wall: { points: [cell(6, 5), cell(15, 5)] } });
      cast(battle, 'me', STORM, { at: cell(10, 10) });
      const dice: (readonly [number, number])[] =
        edition === '5.1'
          ? [[1, 6]]
          : [
              [1, 6],
              [2, 6],
              [3, 6],
              [4, 6],
            ];
      const acid = nextTurn(battle, rolls(...dice, [20, 20], [20, 20]));
      expect(acid).toContainEqual({ is: 'stage', who: 'me', spell: STORM, turn: 2 });
      const each = edition === '5.1' ? { acid: 1 } : { acid: 10 };
      expect(dealtEach(acid, ['me', 'foe', 'friend'])).toEqual([each, each, each]);
      expect(acid.filter((beat) => beat.is === 'struck').length).toBeGreaterThan(0);
      const bolts = nextTurn(battle);
      expect(bolts.some((beat) => beat.is === 'struck')).toBe(false);
      const hail = nextTurn(battle, rolls([2, 6], [5, 6]));
      expect(hail).toContainEqual({ is: 'stage', who: 'me', spell: STORM, turn: 4 });
      expect(dealtEach(hail, ['me', 'foe', 'friend'])).toEqual([
        { bludgeoning: 7 },
        { bludgeoning: 7 },
        { bludgeoning: 7 },
      ]);
      expect(hail.some((beat) => beat.is === 'struck')).toBe(false);
    }
  );

  it.each(EDITIONS)(
    'calls six bolts on its third turn at the foes it is reckoned to harm the most, one nearly down the last, %s',
    (edition) => {
      const dealt = boltsOn(edition, [['foeLow', dummy({ hp: 25 }), 12, 12], SAVER, ...NORMALS]);
      expect(dealt).toEqual({
        foeLow: {},
        foeSaver: { lightning: 5 },
        foe1: { lightning: 5 },
        ...Object.fromEntries(['foe2', 'foe3', 'foe4', 'foe5'].map((id) => [id, { lightning: 10 }])),
        me: {},
        friend: {},
      });
    }
  );

  it.each(EDITIONS)(
    'strikes with them whom and what whoever plays its caster picks, one after another, %s',
    (edition) => {
      const { battle, me } = boltsPicked(edition, ['friend', sectionIdOf('wall-of-ice', 1, 0), 'foe2', PASS]);
      const bolts = beginTurn(battle, me, rolls());
      expect(bolts.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []))).toEqual(['friend', 'foe2']);
      expect(bolts.flatMap((beat) => (beat.is === 'struck' ? [beat.who] : []))).toEqual([
        sectionIdOf('wall-of-ice', 1, 0),
      ]);
    }
  );

  it('offers them anybody its caster knows to be there and anything, six at the most and none of them twice', () => {
    const picks = ['foe1', 'foe2', 'friend', 'me', sectionIdOf('wall-of-ice', 1, 0)];
    const offered = (some: readonly string[]) => {
      const { battle, me } = boltsPicked('5.2.1', some);
      fighterIn(battle, 'foeHid').hidden = 20;
      try {
        beginTurn(battle, me, rolls());
      } catch (error) {
        if (error instanceof AskedNow) return error.asked;
        throw error;
      }
      return undefined;
    };
    const first = offered([])!;
    expect(first.about).toMatchObject({ is: 'bolts', left: 6 });
    const ids = first.options.map(({ id }) => id);
    expect(ids).toEqual(expect.arrayContaining(picks));
    expect([ids.includes('foeHid'), new Set(ids).size]).toEqual([false, ids.length]);
    const later = offered(picks)!;
    expect(later.about).toMatchObject({ left: 1 });
    expect(later.options.some(({ id }) => picks.includes(id))).toBe(false);
    expect(offered([...picks, later.options[0].id])).toBeUndefined();
  });

  it('strikes by itself what is left of them at what its foes put up, once those are struck', () => {
    const { battle, me } = boltsPicked('5.2.1');
    const bolts = beginTurn(battle, me, rolls());
    expect(new Set(bolts.flatMap((beat) => (beat.is === 'save' ? [beat.who] : [])))).toEqual(
      new Set(['foe1', 'foe2', 'foeHid'])
    );
    expect(bolts.filter(({ is }) => is === 'struck')).toHaveLength(3);
  });

  it('strikes by itself at what holds a friend fast, and leaves what holds a foe', () => {
    const spider = met('5.2.1', 'giant-spider');
    does(spider, 'Web', ONE);
    const [web] = spider.a.effects;
    const { battle, me } = stormFight('5.2.1');
    const [foe, friend] = ['foe', 'friend'].map((id) => fighterIn(battle, id));
    nextTurn(battle);
    for (const one of [foe, friend]) one.effects.push(web);
    endTurn(battle, me, rolls());
    battle.round++;
    const struck = beginTurn(battle, me, rolls()).flatMap((beat) => (beat.is === 'struck' ? [beat.who] : []));
    expect(struck).toEqual([tieIdOf('friend', web)]);
  });

  it.each(EDITIONS)('leaves a foe that is sure to dodge its bolts for one they would harm more, %s', (edition) => {
    const mid: Placed = ['foeMid', dummy({ hp: edition === '5.1' ? 35 : 45 }), 12, 12];
    const dealt = boltsOn(edition, [SAVER, mid, ...NORMALS]);
    expect(dealt).toEqual({
      foeSaver: {},
      foeMid: { lightning: 10 },
      foe1: { lightning: 5 },
      ...Object.fromEntries(['foe2', 'foe3', 'foe4', 'foe5'].map((id) => [id, { lightning: 10 }])),
      me: {},
      friend: {},
    });
  });

  it.each(EDITIONS)(
    'makes its area difficult, heavily obscured, windy and shut to weapons shot from its fifth turn, cold on each to its tenth, %s',
    (edition) => {
      const { battle, me } = stormFight(edition);
      const foe = fighterIn(battle, 'foe');
      battle.standing.push({
        spell: 'cloudkill',
        from: 'foe',
        cells: [cell(17, 17)],
        centre: cell(17, 17),
        level: 5,
        dc: 13,
        bonus: 0,
        plus: 0,
        turns: 10,
      });
      const bow: AttackAction = {
        kind: 'attack',
        name: 'Longbow',
        text: '',
        to: 'ranged',
        bonus: 4,
        range: [150, 600],
        weapon: true,
        hit: { damage: [{ dice: '1d8', type: 'piercing' }] },
      };
      const friend = fighterIn(battle, 'friend');
      const look = () => ({
        club: outlookOf(battle, friend, { ...(dummy().actions![0] as AttackAction), weapon: true }, me).reaches,
        difficult: slowingFor(battle, foe)(foe.at, foe.at + 1).difficult,
        sees: canSee(battle, me, foe),
        bow: outlookOf(battle, foe, bow, me).reaches,
        held: outlookOf(battle, foe, { ...bow, weapon: undefined, plus: 2 }, me).reaches,
        flame: outlookOf(battle, foe, { ...bow, weapon: undefined }, me).reaches,
        cloud: battle.standing.some((one) => one.spell === 'cloudkill'),
      });
      for (let turn = 2; turn <= 4; turn++) nextTurn(battle);
      expect(look()).toEqual({
        club: true,
        difficult: false,
        sees: true,
        bow: true,
        held: true,
        flame: true,
        cloud: true,
      });
      const gusts = nextTurn(battle);
      expect(look()).toEqual({
        club: true,
        difficult: true,
        sees: false,
        bow: false,
        held: false,
        flame: true,
        cloud: false,
      });
      expect(dealtTo(gusts, 'foe')).toEqual({ cold: 4 });
      for (let turn = 6; turn <= 10; turn++) expect(dealtTo(nextTurn(battle), 'foe')).toEqual({ cold: 4 });
      expect(dealtTo(nextTurn(battle), 'foe')).toEqual({});
      expect(stormOf(battle)).toBeUndefined();
    }
  );

  it.each(EDITIONS)('stops shots across its area too, and none where it lies nowhere between them, %s', (edition) => {
    const { battle } = stormFight(edition);
    const storm = stormOf(battle)!;
    storm.stage = 5;
    storm.cells = [cell(10, 10)];
    const me = fighterIn(battle, 'me');
    const foe = fighterIn(battle, 'foe');
    const bow: AttackAction = {
      kind: 'attack',
      name: 'Bow',
      text: '',
      to: 'ranged',
      bonus: 4,
      range: [150, 600],
      weapon: true,
    };
    expect(outlookOf(battle, foe, bow, me).reaches).toBe(false);
    foe.at = cell(12, 3);
    expect(outlookOf(battle, foe, bow, me).reaches).toBe(true);
    storm.cells = [foe.at];
    expect(outlookOf(battle, foe, bow, me).reaches).toBe(false);
    storm.cells = [me.at];
    expect(outlookOf(battle, foe, bow, me).reaches).toBe(false);
  });

  it.each(EDITIONS)(
    'stops the shots of one any part of whose space lies under it, the line between them clear of it, %s',
    (edition) => {
      const giant: Placed = ['foe', dummy({ hp: 200, size: 'large' }), 12, 3];
      const { battle, me } = stormFight(edition, [giant]);
      const storm = stormOf(battle)!;
      const foe = fighterIn(battle, 'foe');
      storm.stage = 5;
      storm.cells = [cell(13, 3)];
      expect([shootingStopped(battle, foe, me), shootingStopped(battle, me, foe)]).toEqual([true, true]);
      storm.cells = [cell(17, 17)];
      expect([shootingStopped(battle, foe, me), shootingStopped(battle, me, foe)]).toEqual([false, false]);
    }
  );

  it.each(EDITIONS)(
    'shakes those holding spells under it from its fifth turn, in the older book alone, %s',
    (edition) => {
      const { battle, me } = stormFight(edition);
      const friend = fighterIn(battle, 'friend');
      for (let turn = 2; turn <= 4; turn++) nextTurn(battle);
      friend.holding = 'bless';
      const beats = nextTurn(battle, rolls([1, 6], [20, 20], [20, 20], [20, 20], [1, 20]));
      expect([me.holding, friend.holding]).toEqual([STORM, edition === '5.1' ? undefined : 'bless']);
      expect(beats.some((beat) => beat.is === 'lose' && beat.who === 'friend')).toBe(edition === '5.1');
    }
  );

  it.each(EDITIONS)('passes over those under it who are dead or gone from the world, %s', (edition) => {
    const gone: Placed = ['foeGone', dummy({ hp: 200 }), 11, 12];
    const dead: Placed = ['foeDead', dummy({ hp: 200 }), 16, 10];
    const { battle } = stormFight(edition, [gone, dead, FOE, ...NORMALS]);
    const fallen = fighterIn(battle, 'foeDead');
    fallen.hp = 0;
    fallen.dead = true;
    fighterIn(battle, 'foeGone').gone = true;
    const acid = nextTurn(battle);
    expect(acid).toContainEqual({ is: 'stage', who: 'me', spell: STORM, turn: 2 });
    expect(dealtEach(acid, ['foeDead', 'foeGone'])).toEqual([{}, {}]);
    const bolts = nextTurn(battle);
    expect(['foe', ...NORMALS.map(([id]) => id)].map((id) => dealtTo(bolts, id).lightning > 0)).toEqual(
      Array.from({ length: 6 }, () => true)
    );
  });

  it('does nothing more on a turn of one its caster let go of as another of its spells came on before it, 5.1', () => {
    const { battle, me } = stormFight('5.1');
    const storm = stormOf(battle)!;
    storm.stage = 4;
    battle.standing.push({ ...storm });
    const beats = nextTurn(battle, rolls([1, 6], [20, 20], [1, 20]));
    expect(beats.filter((beat) => beat.is === 'stage')).toHaveLength(1);
    expect([me.holding, battle.standing.length]).toEqual([undefined, 0]);
  });

  it('does nothing on the turns between those it does something on', () => {
    const storm = rulesShelf('5.2.1').spellOf(STORM)!;
    const gapped: Spell = { ...storm, stages: [{ turn: 3, fail: {} }] };
    expect([2, 3, 4].map((turn) => stageOn(gapped, turn) !== undefined)).toEqual([false, true, false]);
  });

  it.each(EDITIONS)('is all its book says of its area only from the turn that settles it, %s', (edition) => {
    const { battle } = stormFight(edition);
    const storm = stormOf(battle)!;
    const settled = () => {
      const left = spellLeft(battle.spellOf, storm);
      return [left?.slows, left?.obscures, left?.wind, left?.noShooting];
    };
    expect(settled()).toEqual([undefined, undefined, undefined, undefined]);
    beginTurn(battle, fighterIn(battle, 'foe'), rolls());
    expect(storm.stage).toBeUndefined();
    storm.stage = 4;
    expect(settled()).toEqual([undefined, undefined, undefined, undefined]);
    storm.stage = 5;
    expect(settled()).toEqual([true, 'heavy', true, true]);
  });

  it.each(EDITIONS)(
    'is worth casting to a caster for the bolts it calls on foes later, though as it appears it harms more friends, %s',
    (edition) => {
      expect([worthWith(edition, 3, 2) > 0, worthWith(edition, 1, 5) < 0]).toEqual([true, true]);
      const gain = (foes: number) => worthWith(edition, foes, 0) - worthWith(edition, foes - 1, 0);
      expect(gain(7)).toBeLessThan(gain(6) * 0.75);
    }
  );

  it.each(EDITIONS)(
    'is reckoned for what it does on its later turns, and not as an area asking again besides, %s',
    (edition) => {
      const storm = rulesShelf(edition).spellOf(STORM)!;
      const harmless = { ...storm, stages: storm.stages!.map((one) => ({ ...one, fail: {} })) };
      const once = { ...storm, stages: undefined, stays: undefined };
      expect(worthWith(edition, 3, 0, harmless)).toBeCloseTo(worthWith(edition, 3, 0, once));
    }
  );
});

describe('the shots of weapons', () => {
  it.each([
    ['5.1', 'stone-giant', 'Rock', true],
    ['5.1', 'barbed-devil', 'Hurl Flame', false],
    ['5.2.1', 'stone-giant', 'Boulder', false],
    ['5.2.1', 'scout', 'Longbow', true],
    ['5.2.1', 'frost-giant', 'Great Bow', true],
  ] as const)('are told apart as the %s book tells them, %s: %s', (edition, id, name, shot) => {
    const monster = rulesShelf(edition).monsters.find((one) => one.id === id);
    const blow = monster?.actions?.find((one): one is AttackAction => one.kind === 'attack' && one.name === name);
    expect(blow && isWeaponBlow(blow)).toBe(shot);
  });
});
