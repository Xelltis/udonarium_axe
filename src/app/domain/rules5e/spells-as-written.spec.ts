import { rollCastingCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND } from '@axe/domain/rules5e/battle-ground';
import { modeOfBlow, rangeOfBlow, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { attackOfSpell } from '@axe/domain/rules5e/blows';
import { bestAim, leapsFrom, outlookOf, saveOutlook, temperOf } from '@axe/domain/rules5e/choose';
import { canSee, checkModeOf, feetLeft, isHeldBack, saveBonusOf, stopHolding } from '@axe/domain/rules5e/conditions';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { fleeInFear } from '@axe/domain/rules5e/fleeing';
import { doByHand } from '@axe/domain/rules5e/hand';
import { averageHarm, grant, heal, partsOf } from '@axe/domain/rules5e/harm';
import { rollToHide } from '@axe/domain/rules5e/hiding';
import type {
  AttackAction,
  BoonGiven,
  ConditionName,
  Creature,
  CreatureAction,
  HitEffect,
  RulesEdition,
  SaveAction,
  SaveAsked,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { alikeOdds } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { breakLoose } from '@axe/domain/rules5e/uses';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

/** One who casts the spells given, with charisma for a modifier of 3, and slots of every level. */
function caster(edition: RulesEdition, ...ids: string[]): Creature {
  const spells: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'cha',
    dc: 13,
    bonus: 5,
    spells: ids.map((spell) => ({ spell, slot: rulesShelf(edition).spellOf(spell)!.level })),
    slots: Object.fromEntries(Array.from({ length: 9 }, (_, at) => [at + 1, 4])),
  };
  return dummy({ scores: [10, 10, 10, 10, 10, 16], actions: [...dummy().actions!, spells] });
}

/** A fight of one who casts against a foe next to it and another beyond that. */
function fight(edition: RulesEdition, ids: readonly string[], foe: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['me', caster(edition, ...ids), 5, 5],
      ['foe', dummy({ hp: 200, ...foe }), 6, 5],
      ['foe2', dummy({ hp: 200, ...foe }), 7, 5],
    ],
    { edition }
  );
  const [me, first, second] = ['me', 'foe', 'foe2'].map((id) => fighterIn(battle, id));
  return { battle, me, foe: first, other: second };
}

/** Casts a spell by hand at a level and at those named, with the dice given and middling ones after them. */
function cast(
  battle: Battle,
  who: Fighter,
  spell: string,
  level: number,
  targets: string[],
  ...faces: [number, number][]
) {
  const [id, way] = spell.split(':');
  const { cast: as } = rulesShelf(battle.edition).spellOf(id)!;
  const key = `${as}/spell/${id}/${level}${way ? `/${way}` : ''}`;
  return doByHand(battle, who, { key, targets }, rolls(...faces));
}

/** The attack rolls of a ranged spell, at a disadvantage beside a foe, that both come up 15. */
const NEAR: [number, number][] = [
  [15, 20],
  [15, 20],
];

/** Strikes once more with what a spell left standing, with the caster's bonus action. */
function strikeAgain(battle: Battle, who: Fighter, spell: string, target: string, ...faces: [number, number][]) {
  return doByHand(battle, who, { key: `bonus/standing/${spell}`, targets: [target] }, rolls(...faces));
}

/** Readies the caster's next turn, a round on. */
function nextRound(battle: Battle, who: Fighter): void {
  battle.round += 1;
  who.spent = { feet: 0, dashed: 0, walks: 0 };
}

const times = (count: number, face: [number, number]): [number, number][] => Array.from({ length: count }, () => face);

/** A fight of one who casts far from two foes side by side, for a spell that takes in an area about them. */
function farFight(edition: RulesEdition, spell: string) {
  const battle = battleOf(
    [
      ['me', caster(edition, spell), 2, 2],
      ['foe', dummy({ hp: 200 }), 12, 12],
      ['foe2', dummy({ hp: 200 }), 13, 12],
    ],
    { edition }
  );
  const [me, first, second] = ['me', 'foe', 'foe2'].map((id) => fighterIn(battle, id));
  return { battle, me, foe: first, other: second };
}

/** Casts a spell by hand at its own level, on the cell of the first foe, with the dice given and middling ones after. */
function castAt(battle: Battle, who: Fighter, spell: string, ...faces: [number, number][]) {
  const { cast: as, level } = rulesShelf(battle.edition).spellOf(spell)!;
  const at = fighterIn(battle, 'foe').at;
  return doByHand(battle, who, { key: `${as}/spell/${spell}/${level}`, at }, rolls(...faces));
}

/** A rapier struck with dexterity, by one whose strength and dexterity are told apart by its attack bonus. */
const RAPIER: AttackAction = {
  kind: 'attack',
  name: 'Rapier',
  text: '',
  to: 'melee',
  bonus: 5,
  reach: 5,
  hit: { damage: [{ dice: '1d8+3', type: 'piercing' }] },
};

/** A foe that strikes with its club by strength and with its rapier by dexterity. */
const STRONG_AND_QUICK: Partial<Creature> = {
  scores: [14, 16, 10, 10, 10, 10],
  actions: [...dummy().actions!, RAPIER],
};

/** What a foe deals the caster with a blow of its, named, on a turn of its own. */
function blowAt(battle: Battle, who: Fighter, name: string, ...faces: [number, number][]) {
  battle.turn = who.id;
  who.spent = { feet: 0, dashed: 0, walks: 0 };
  return dealtTo(doByHand(battle, who, { key: `action/blow/${name}`, targets: ['me'] }, rolls(...faces)) ?? [], 'me');
}

const conditionsOf = (who: Fighter): string[] => who.effects.flatMap(({ condition }) => (condition ? [condition] : []));

/** Where those in a fight of fear stand, by their ids: the caster, the foe it frightens, and others where given. */
type FearPlaces = Partial<Record<'me' | 'foe' | 'friend' | 'foe2', readonly [number, number]>>;

/** What those in a fight of fear other than the caster are unlike a dummy in, by their ids. */
type FearKinds = Partial<Record<'foe' | 'friend' | 'foe2', Partial<Creature>>>;

/**
 * A fight of one who casts fear, and grease, at a foe two cells off unless placed elsewhere, as given, and of a friend
 * of the caster's and another foe where placed; the foe fails its save.
 */
function fearFight(edition: RulesEdition, places: FearPlaces = {}, kinds: FearKinds = {}) {
  const at: FearPlaces = { me: [2, 5], foe: [4, 5], ...places };
  const battle = battleOf(
    [
      ['me', caster(edition, 'fear', 'grease'), ...at.me!],
      ...(['foe', 'friend', 'foe2'] as const).flatMap((id) =>
        at[id] ? [[id, dummy({ hp: 200, ...kinds[id] }), ...at[id]] as const] : []
      ),
    ],
    { edition }
  );
  const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
  castAt(battle, me, 'fear', [1, 20]);
  return { battle, me, foe };
}

/** Where those in a fight of chromatic orb stand, by their ids. */
type OrbPlaces = Partial<Record<'me' | 'foe' | 'foe2' | 'foe3', readonly [number, number]>>;

/**
 * A fight of one who hurls chromatic orb from off the row of three foes, each 20 feet on from the one before, the
 * first 40 feet off it, unless placed elsewhere, as given; each foe of a kind as given.
 */
function orbFight(
  edition: RulesEdition,
  places: OrbPlaces = {},
  kinds: Partial<Record<string, Partial<Creature>>> = {}
) {
  const at: OrbPlaces = { me: [10, 13], foe: [10, 5], foe2: [14, 5], foe3: [18, 5], ...places };
  const battle = battleOf(
    [
      ['me', caster(edition, 'chromatic-orb'), ...at.me!],
      ...(['foe', 'foe2', 'foe3'] as const).map((id) => [id, dummy({ hp: 200, ...kinds[id] }), ...at[id]!] as const),
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me') };
}

/** Hurls chromatic orb at a level at those named in turn, the first struck and the rest to leap to, with the dice given. */
function orb(battle: Battle, who: Fighter, level: number, targets: string[], ...faces: [number, number][]) {
  const use = usesOf(battle, who, 'action').find(
    (one) => one.cast?.spell.id === 'chromatic-orb' && one.cast.level === level
  )!;
  return perform(battle, who, use, { targets }, rolls(...faces));
}

/** The dice of a roll of chromatic orb's damage at the first level: three of them, alike or not. */
const ALIKE: [number, number][] = [
  [3, 8],
  [3, 8],
  [5, 8],
];
const APART: [number, number][] = [
  [1, 8],
  [2, 8],
  [4, 8],
];

/** Who the orb leapt to, in turn. */
const leapsIn = (beats: readonly { is: string; who?: string }[]) =>
  beats.filter((beat) => beat.is === 'leap').map((beat) => beat.who);

/** Raises walls of stone on the cells of the board that are so, the board made anew. */
function wallWhere(battle: Battle, is: (col: number, row: number) => boolean): void {
  const { grid } = battle.ground;
  const cells = battle.ground.cells.slice();
  for (let cell = 0; cell < cells.length; cell++) {
    if (is(cell % grid.cols, Math.floor(cell / grid.cols))) cells[cell] = GROUND.solid | GROUND.opaque;
  }
  battle.ground = { grid, cells };
}

describe('the spells as each book has them', () => {
  it('rolls another d8 for each eight sorcerous energy comes up, no more than the modifier it is cast with', () => {
    const { battle, me } = fight('5.2.1', ['sorcerous-burst']);
    expect(dealtTo(cast(battle, me, 'sorcerous-burst:acid', 0, ['foe'], ...NEAR, ...times(5, [8, 8]))!, 'foe')).toEqual(
      {
        acid: 32,
      }
    );
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    expect(dealtTo(cast(battle, me, 'sorcerous-burst:acid', 0, ['foe'], ...NEAR, [7, 8], [8, 8])!, 'foe')).toEqual({
      acid: 7,
    });
  });

  it('deals sorcerous energy of the kind it is cast as, and weighs the dice that may burst', () => {
    const { battle, me, foe } = fight('5.2.1', ['sorcerous-burst'], { vulnerable: ['psychic'] });
    expect(dealtTo(cast(battle, me, 'sorcerous-burst:psychic', 0, ['foe'], ...NEAR, [8, 8], [2, 8])!, 'foe')).toEqual({
      psychic: 20,
    });
    const effect: HitEffect = rulesShelf('5.2.1').spellOf('sorcerous-burst')!.hit!;
    expect(averageHarm(battle, effect, me, foe, { bursts: 3 })).toBeCloseTo((4.5 + 4.5 / 7) * 2);
    expect(averageHarm(battle, effect, me, foe, {})).toBeCloseTo(9);
    expect(averageHarm(battle, effect, me, foe, { bursts: 3, crit: true })).toBeCloseTo((9 + 9 / 7) * 2);
  });

  it('weighs the sorcerous energy of one who casts with a modifier at more, for the dice that may burst', () => {
    const worthOf = (charisma: number) => {
      const { battle, me } = fight('5.2.1', ['sorcerous-burst']);
      me.creature = { ...me.creature, scores: [10, 10, 10, 10, 10, charisma] };
      const use = usesOf(battle, me, 'action').find(({ cast }) => cast?.spell.id === 'sorcerous-burst')!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    expect(worthOf(16) / worthOf(10)).toBeCloseTo((4.5 + 4.5 / 7) / 4.5);
  });

  it('has the arcane sword strike again with the bonus action of the turn it was cast on, by the older rules', () => {
    const { battle, me } = fight('5.1', ['arcane-sword']);
    expect(dealtTo(cast(battle, me, 'arcane-sword', 7, ['foe'], [15, 20], ...times(3, [5, 10]))!, 'foe')).toEqual({
      force: 15,
    });
    expect(dealtTo(strikeAgain(battle, me, 'arcane-sword', 'foe2', [15, 20], ...times(3, [4, 10]))!, 'foe2')).toEqual({
      force: 12,
    });
    expect(strikeAgain(battle, me, 'arcane-sword', 'foe2', [15, 20])).toBeNull();
  });

  it('has the arcane sword deal the modifier with it and strike again only on later turns, by the newer rules', () => {
    const { battle, me } = fight('5.2.1', ['arcane-sword']);
    expect(dealtTo(cast(battle, me, 'arcane-sword', 7, ['foe'], [15, 20], ...times(4, [6, 12]))!, 'foe')).toEqual({
      force: 27,
    });
    expect(strikeAgain(battle, me, 'arcane-sword', 'foe2', [15, 20])).toBeNull();
    nextRound(battle, me);
    expect(dealtTo(strikeAgain(battle, me, 'arcane-sword', 'foe2', [15, 20], ...times(4, [5, 12]))!, 'foe2')).toEqual({
      force: 23,
    });
  });

  it('has the conjured fey frighten whom it hurts, harder out of a higher slot, and strike again on later turns', () => {
    const { battle, me, foe, other } = fight('5.2.1', ['conjure-fey']);
    expect(dealtTo(cast(battle, me, 'conjure-fey', 7, ['foe'], [15, 20], ...times(4, [6, 12]))!, 'foe')).toEqual({
      psychic: 27,
    });
    expect(conditionsOf(foe)).toEqual(['frightened']);
    expect(strikeAgain(battle, me, 'conjure-fey', 'foe2', [15, 20])).toBeNull();
    nextRound(battle, me);
    expect(dealtTo(strikeAgain(battle, me, 'conjure-fey', 'foe2', [15, 20], ...times(4, [1, 12]))!, 'foe2')).toEqual({
      psychic: 7,
    });
    expect(conditionsOf(other)).toEqual(['frightened']);
  });

  it.each([
    ['5.1', 'charm-person'],
    ['5.2.1', 'charm-person'],
    ['5.2.1', 'charm-monster'],
    ['5.1', 'banishment'],
    ['5.2.1', 'banishment'],
  ] as const)('takes one more target for each slot above its own, by the rules of %s, %s', (edition, spell) => {
    const { battle, me } = fight(edition, [spell]);
    const level = rulesShelf(edition).spellOf(spell)!.level;
    expect(cast(battle, me, spell, level, ['foe', 'foe2'])).toBeNull();
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    expect(cast(battle, me, spell, level + 1, ['foe', 'foe2'])).not.toBeNull();
  });

  describe('banishing', () => {
    /** Banishes the foe of a kind, held by its caster for the turns given or let go of after them. */
    function banish(edition: RulesEdition, type: CreatureType, turns: number, letGo = false) {
      const { battle, me, foe } = fight(edition, ['banishment'], { type });
      const beats = [...(cast(battle, me, 'banishment', 4, ['foe'], [1, 20]) ?? [])];
      for (let turn = 0; turn < turns; turn++) beats.push(...endTurn(battle, me, rolls()));
      if (letGo) beats.push(...stopHolding(battle, me));
      const told = beats.filter(({ is }) => is === 'gone' || is === 'back' || is === 'away').map(({ is }) => is);
      return { foe, told, holding: me.holding };
    }

    it.each([
      ['5.1', 'fiend'],
      ['5.1', 'aberration'],
      ['5.2.1', 'aberration'],
      ['5.2.1', 'celestial'],
      ['5.2.1', 'elemental'],
      ['5.2.1', 'fey'],
    ] as const)(
      'leaves one of another plane away for good where held its whole time, by the rules of %s, a %s',
      (edition, type) => {
        const { foe, told, holding } = banish(edition, type, 12);
        expect([told, foe.gone, holding]).toEqual([['gone', 'away'], true, undefined]);
        expect(foe.effects.filter(({ name }) => name === 'gone')).toEqual([{ name: 'gone', from: 'me' }]);
      }
    );

    it.each([
      ['5.1', 'humanoid'],
      ['5.2.1', 'humanoid'],
    ] as const)('brings back one of this plane as it runs out, by the rules of %s, a %s', (edition, type) => {
      const { foe, told } = banish(edition, type, 12);
      expect([told, foe.gone]).toEqual([['gone', 'back'], undefined]);
    });

    it.each(['5.1', '5.2.1'] as const)(
      'brings back a fiend let go of before its time, by the rules of %s',
      (edition) => {
        const { foe, told } = banish(edition, 'fiend', 5, true);
        expect([told, foe.gone]).toEqual([['gone', 'back'], undefined]);
      }
    );
  });

  it('frightens by the older rules, harming by the killer only at the end of each turn the save is failed, till made', () => {
    const { battle, me, foe } = fight('5.1', ['phantasmal-killer']);
    expect(dealtTo(cast(battle, me, 'phantasmal-killer', 5, ['foe'])!, 'foe')).toEqual({});
    expect(conditionsOf(foe)).toEqual(['frightened']);
    const failed = endTurn(battle, foe, rolls([5, 20], ...times(5, [3, 10])));
    expect(dealtTo(failed, 'foe')).toEqual({ psychic: 15 });
    expect(failed.find((beat) => beat.is === 'hurt')).toMatchObject({ who: 'foe', by: 'me' });
    expect([conditionsOf(foe), me.holding]).toEqual([['frightened'], 'phantasmal-killer']);
    expect(dealtTo(endTurn(battle, foe, rolls([15, 20])), 'foe')).toEqual({});
    expect([conditionsOf(foe), me.holding]).toEqual([[], undefined]);
  });

  it('harms at once by the newer rules, and lays disadvantage on checks and attacks till the killer ends', () => {
    const { battle, me, foe } = fight('5.2.1', ['phantasmal-killer']);
    expect(dealtTo(cast(battle, me, 'phantasmal-killer', 4, ['foe'])!, 'foe')).toEqual({ psychic: 24 });
    expect(checkModeOf(battle, foe, 'int')).toBe('disadvantage');
    expect(dealtTo(endTurn(battle, foe, rolls([5, 20])), 'foe')).toEqual({ psychic: 24 });
    expect(checkModeOf(battle, foe, 'int')).toBe('disadvantage');
    endTurn(battle, foe, rolls([15, 20]));
    expect([checkModeOf(battle, foe, 'int'), me.holding]).toEqual(['plain', undefined]);
  });

  it('harms by half one who makes the first save by the newer rules, and the killer ends', () => {
    const { battle, me, foe } = fight('5.2.1', ['phantasmal-killer']);
    const made = cast(battle, me, 'phantasmal-killer', 4, ['foe'], ...times(4, [6, 10]), [15, 20])!;
    expect([dealtTo(made, 'foe'), checkModeOf(battle, foe, 'int')]).toEqual([{ psychic: 12 }, 'plain']);
    endTurn(battle, me, rolls());
    expect(me.holding).toBeUndefined();
  });

  it.each([
    ['5.1', {}, { psychic: 24 }],
    ['5.2.1', { psychic: 60 }, { psychic: 30 }],
  ] as const)(
    'frightens each in the weird by the rules of %s, freeing each by its own save',
    (edition, cast, again) => {
      const { battle, me, foe, other } = farFight(edition, 'weird');
      expect(dealtTo(castAt(battle, me, 'weird')!, 'foe')).toEqual(cast);
      expect([conditionsOf(foe), conditionsOf(other)]).toEqual([['frightened'], ['frightened']]);
      expect(dealtTo(endTurn(battle, foe, rolls([5, 20])), 'foe')).toEqual(again);
      endTurn(battle, foe, rolls([15, 20]));
      expect([conditionsOf(foe), conditionsOf(other), me.holding]).toEqual([[], ['frightened'], 'weird']);
    }
  );

  it('looks forward to the harm a save made again brings the first time it is failed', () => {
    const { battle, me, foe } = fight('5.1', ['phantasmal-killer']);
    const spell = rulesShelf('5.1').spellOf('phantasmal-killer')!;
    const asked: SaveAsked = { ...spell, save: 'wis', dc: 13 };
    const against = { name: spell.id, by: 'me', spell: true };
    expect(saveOutlook(battle, me, asked, foe, 13, against).harm).toBeCloseTo(0.6 * 0.6 * 22);
    const counted = { save: 'wis', at: 'end', fails: asked.hold!.fails } as const;
    expect(saveOutlook(battle, me, { ...asked, hold: counted }, foe, 13, against).harm).toBe(0);
  });

  it('halves by the older rules the harm of the blows struck with strength by one the ray hits, till it saves', () => {
    const { battle, me, foe } = fight('5.1', ['ray-of-enfeeblement'], STRONG_AND_QUICK);
    cast(battle, me, 'ray-of-enfeeblement', 2, ['foe'], ...NEAR);
    expect(blowAt(battle, foe, 'Club', [15, 20], [4, 6])).toEqual({ bludgeoning: 3 });
    expect(blowAt(battle, foe, 'Rapier', [15, 20], [4, 8])).toEqual({ piercing: 7 });
    endTurn(battle, foe, rolls([15, 20]));
    expect(blowAt(battle, foe, 'Club', [15, 20], [4, 6])).toEqual({ bludgeoning: 6 });
  });

  it('halves no attack of a spell by one the ray hits, though its bonus is what strength would give', () => {
    const { battle, me } = fight('5.1', ['fire-bolt']);
    me.creature = { ...me.creature, scores: [16, 10, 10, 10, 10, 16] };
    me.effects.push({ name: 'ray-of-enfeeblement', from: 'foe', boon: { weak: true } });
    expect(dealtTo(cast(battle, me, 'fire-bolt', 0, ['foe'], ...NEAR, [6, 10])!, 'foe')).toEqual({ fire: 6 });
  });

  it('lays disadvantage on tests of strength by the newer rules, and takes a d8 off each roll of harm, till it saves', () => {
    const { battle, me, foe } = fight('5.2.1', ['ray-of-enfeeblement'], STRONG_AND_QUICK);
    cast(battle, me, 'ray-of-enfeeblement', 2, ['foe']);
    const against = { name: 'test', by: 'me' };
    expect([saveOddsOf(battle, foe, 'str', against).mode, saveOddsOf(battle, foe, 'dex', against).mode]).toEqual([
      'disadvantage',
      'plain',
    ]);
    expect([checkModeOf(battle, foe, 'str'), checkModeOf(battle, foe, 'dex')]).toEqual(['disadvantage', 'plain']);
    const club = foe.creature.actions!.find((one): one is AttackAction => one.name === 'Club')!;
    expect(averageHarm(battle, club.hit!, foe, me, {})).toBeCloseTo(1);
    expect(averageHarm(battle, { damage: [{ dice: '1d4', type: 'piercing' }] }, foe, me, {})).toBe(0);
    const odds = outlookOf(battle, foe, club, me).chance;
    expect(blowAt(battle, foe, 'Club', [15, 20], [15, 20], [5, 8], [4, 6])).toEqual({ bludgeoning: 1 });
    expect(blowAt(battle, foe, 'Rapier', [15, 20], [2, 8], [4, 8])).toEqual({ piercing: 5 });
    expect(blowAt(battle, foe, 'Club', [15, 20], [15, 20], [8, 8], [1, 6])).toEqual({ bludgeoning: 0 });
    endTurn(battle, foe, rolls([15, 20]));
    expect(checkModeOf(battle, foe, 'str')).toBe('plain');
    expect(outlookOf(battle, foe, club, me).chance).toBeGreaterThan(odds);
  });

  it('makes the next attack of one who saves against the ray the worse, by the newer rules', () => {
    const { battle, me, foe } = fight('5.2.1', ['ray-of-enfeeblement'], STRONG_AND_QUICK);
    cast(battle, me, 'ray-of-enfeeblement', 2, ['foe'], [15, 20]);
    const club = foe.creature.actions!.find((one): one is AttackAction => one.name === 'Club')!;
    const mode = () => modeOfBlow(battle, foe, me, rangeOfBlow(club, 5)!, { action: club });
    expect(mode()).toBe('disadvantage');
    expect(blowAt(battle, foe, 'Club', [15, 20], [15, 20], [4, 6])).toEqual({ bludgeoning: 6 });
    expect(mode()).toBe('plain');
  });

  it('takes what one weakened takes off a roll of harm thrown once for all it deals to off each alike', () => {
    const { battle, me } = fight('5.2.1', ['burning-hands']);
    me.effects.push({ name: 'ray-of-enfeeblement', from: 'foe', boon: { harmLess: '1d8' } });
    const beats = castAt(battle, me, 'burning-hands', ...times(3, [6, 6]), [1, 20], [2, 8], [1, 20]);
    expect([dealtTo(beats!, 'foe'), dealtTo(beats!, 'foe2')]).toEqual([{ fire: 16 }, { fire: 16 }]);
  });

  it('throws nothing to take off harm for what deals no harm', () => {
    const { battle, me, foe } = fight('5.2.1', []);
    me.effects.push({ name: 'ray-of-enfeeblement', from: 'foe', boon: { harmLess: '1d8' } });
    let thrown = 0;
    const draw = () => (thrown++, 0.5);
    expect(partsOf(battle, { conditions: [{ is: 'prone' }] }, me, foe, {}, draw, () => 'fire')).toEqual([]);
    expect(thrown).toBe(0);
  });

  it('weighs making the tests of a target the worse, or its harm the less, above taking a d4 off its rolls', () => {
    const worthOf = (gives: BoonGiven) => {
      const sap: SaveAction = { kind: 'save', name: 'Sap', text: '', save: 'con', dc: 13, range: 30, fail: { gives } };
      const battle = battleOf([
        ['me', dummy({ actions: [sap] }), 5, 5],
        ['foe', dummy({ hp: 200 }), 6, 5],
      ]);
      const me = fighterIn(battle, 'me');
      const use = usesOf(battle, me, 'action').find(({ action }) => action.name === 'Sap')!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    const cursed = worthOf({ rolls: '-1d4' });
    expect(worthOf({ testsBadly: ['str'] })).toBeGreaterThan(cursed);
    expect(worthOf({ harmLess: '1d8' })).toBeGreaterThan(cursed);
  });

  it.each(['5.1', '5.2.1'] as const)('has one frightened by fear dash away by the straightest way (%s)', (edition) => {
    const { battle, me, foe } = fearFight(edition);
    expect(conditionsOf(foe)).toEqual(['frightened']);
    const beats = beginTurn(battle, foe, rolls());
    expect(beats.filter((beat) => beat.is === 'flee')).toEqual([{ is: 'flee', who: 'foe', from: 'me', name: 'fear' }]);
    expect(beats.filter((beat) => beat.is === 'use')).toMatchObject([{ who: 'foe', name: 'Dash', as: 'action' }]);
    expect([foe.at, feetBetween(battle.ground.grid, foe, me), feetLeft(battle, foe)]).toEqual([5 * 20 + 16, 70, 0]);
  });

  it('has one who flees go round the reach of an enemy rather than draw a blow from it', () => {
    const { battle, me, foe } = fearFight('5.2.1', { friend: [10, 5] });
    const beats = beginTurn(battle, foe, rolls());
    expect(beats.filter((beat) => beat.is === 'attack')).toEqual([]);
    expect(feetBetween(battle.ground.grid, foe, me)).toBe(70);
    expect(feetBetween(battle.ground.grid, foe, fighterIn(battle, 'friend'))).toBeGreaterThan(5);
  });

  it('leaves one frightened by fear its turn where it has nowhere to go', () => {
    const { battle, foe } = fearFight('5.2.1');
    foe.effects.push({ name: 'web', from: 'me', condition: 'restrained', escape: 13 });
    expect(beginTurn(battle, foe, rolls()).filter((beat) => beat.is === 'use')).toEqual([]);
    expect([foe.at, foe.spent.action]).toEqual([5 * 20 + 4, undefined]);
  });

  it('has one frightened by fear that cannot act walk away no farther than its speed, and dash with no action spent', () => {
    const { battle, me, foe } = fearFight('5.2.1');
    foe.effects.push({ name: 'stun', from: 'me', condition: 'incapacitated' });
    expect(beginTurn(battle, foe, rolls()).filter((beat) => beat.is === 'use')).toEqual([]);
    expect(feetBetween(battle.ground.grid, foe, me)).toBe(40);
    foe.effects = foe.effects.filter((one) => one.name !== 'stun');
    foe.spent = { feet: 0, dashed: 0, walks: 0, action: true };
    fleeInFear(battle, foe, rolls());
    expect(feetBetween(battle.ground.grid, foe, me)).toBe(70);
  });

  it('has one who flees take the safe end of a passage over a farther place past the caster, its feet all spent', () => {
    const { battle, foe } = fearFight('5.2.1', { me: [12, 5], foe: [14, 5] });
    wallWhere(battle, (col, row) => col >= 13 && (row === 4 || row === 6));
    beginTurn(battle, foe, rolls());
    expect([foe.at, feetLeft(battle, foe)]).toEqual([5 * 20 + 19, 0]);
  });

  it('has one who flees stop on a cell nobody stands on', () => {
    const { battle, me, foe } = fearFight('5.2.1', { foe2: [16, 5] });
    beginTurn(battle, foe, rolls());
    expect(feetBetween(battle.ground.grid, foe, me)).toBe(70);
  });

  it('has one who flees keep out of a spell an enemy left, and off where it would bring more enemies on', () => {
    const straight = 5 * 20 + 16;
    const roused = fearFight('5.2.1');
    roused.battle.rouses = (_, cell) => cell === straight;
    beginTurn(roused.battle, roused.foe, rolls());
    expect([roused.foe.at === straight, feetBetween(roused.battle.ground.grid, roused.foe, roused.me)]).toEqual([
      false,
      70,
    ]);
    const clouded = fearFight('5.2.1', {}, { foe: { speed: { walk: 15 } } });
    clouded.me.spent = { feet: 0, dashed: 0, walks: 0 };
    doByHand(clouded.battle, clouded.me, { key: 'action/spell/grease/1', at: 5 * 20 + 10 }, rolls([20, 20]));
    beginTurn(clouded.battle, clouded.foe, rolls());
    expect(clouded.battle.standing[0].cells).toContain(5 * 20 + 10);
    expect(clouded.battle.standing[0].cells).not.toContain(clouded.foe.at);
    expect(feetBetween(clouded.battle.ground.grid, clouded.foe, clouded.me)).toBe(40);
  });

  it('has one who flees keep back from a gap where going through would draw a blow, though it ends the nearer', () => {
    const { battle, me, foe } = fearFight('5.2.1', { me: [2, 10], foe: [4, 10], friend: [9, 9] });
    wallWhere(battle, (col, row) => col === 8 && row !== 10);
    expect(beginTurn(battle, foe, rolls()).filter((beat) => beat.is === 'attack')).toEqual([]);
    expect([foe.at % 20 < 8, feetBetween(battle.ground.grid, foe, me)]).toEqual([true, 50]);
  });

  it('has one who flees end out of the reach of an enemy however long it is, unless the enemy cannot act', () => {
    const longClub: AttackAction = { ...(dummy().actions?.[0] as AttackAction), reach: 10 };
    const fled = (stunned: boolean) => {
      const { battle, me, foe } = fearFight('5.2.1', { friend: [18, 5] }, { friend: { actions: [longClub] } });
      const friend = fighterIn(battle, 'friend');
      if (stunned) friend.effects.push({ name: 'stun', from: 'me', condition: 'incapacitated' });
      beginTurn(battle, foe, rolls());
      const { grid } = battle.ground;
      return [foe.at === 5 * 20 + 16, feetBetween(grid, foe, me), feetBetween(grid, foe, friend) > 10];
    };
    expect(fled(false)).toEqual([false, 70, true]);
    expect(fled(true)).toEqual([true, 70, false]);
  });

  it('leaves one frightened by fear its turn where it is shut in with nowhere farther from the caster to go', () => {
    const { battle, foe } = fearFight('5.2.1');
    wallWhere(battle, (col, row) => Math.max(Math.abs(col - 2), Math.abs(row - 5)) === 3);
    expect(beginTurn(battle, foe, rolls()).filter((beat) => beat.is === 'use')).toEqual([]);
    expect(foe.at).toBe(5 * 20 + 4);
  });

  it('has one frightened by a caster gone from the fight flee no more, and save as it is out of sight', () => {
    const { battle, me, foe } = fearFight('5.2.1');
    me.gone = true;
    expect(beginTurn(battle, foe, rolls()).filter((beat) => beat.is === 'use')).toEqual([]);
    expect(endTurn(battle, foe, rolls([20, 20])).filter((beat) => beat.is === 'save')).toMatchObject([{ made: true }]);
  });

  it.each(['5.1', '5.2.1'] as const)('has fear saved against only where the caster is out of sight (%s)', (edition) => {
    const { battle, foe } = fearFight(edition);
    const saves = (beats: ReturnType<typeof endTurn>) => beats.filter((beat) => beat.is === 'save');
    expect(saves(endTurn(battle, foe, rolls([20, 20])))).toEqual([]);
    expect(conditionsOf(foe)).toEqual(['frightened']);
    wallWhere(battle, (col) => col === 3);
    expect(saves(endTurn(battle, foe, rolls([20, 20])))).toMatchObject([{ who: 'foe', ability: 'wis', made: true }]);
    expect(conditionsOf(foe)).toEqual([]);
  });

  it('weighs frightening a target into fleeing above frightening it alone', () => {
    const worthOf = (conditions: HitEffect['conditions']) => {
      const scare: SaveAction = {
        kind: 'save',
        name: 'Scare',
        text: '',
        save: 'wis',
        dc: 13,
        range: 30,
        fail: { conditions },
      };
      const battle = battleOf([
        ['me', dummy({ actions: [scare] }), 5, 5],
        ['foe', dummy({ hp: 200 }), 6, 5],
      ]);
      const me = fighterIn(battle, 'me');
      const use = usesOf(battle, me, 'action').find(({ action }) => action.name === 'Scare')!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    expect(worthOf([{ is: 'frightened', flees: true }])).toBeGreaterThan(worthOf([{ is: 'frightened' }]));
  });

  it.each(['5.1', '5.2.1'] as const)(
    'has one hit by chill touch regain no hit points, though they may be raised with its maximum (%s)',
    (edition) => {
      const { battle, me, foe } = fight(edition, ['chill-touch']);
      cast(battle, me, 'chill-touch', 0, ['foe']);
      const hp = foe.hp;
      expect(hp).toBeLessThan(200);
      expect(heal(battle, foe, 10, 'cure-wounds', 'me')).toEqual([{ is: 'unhealed', who: 'foe', name: 'chill-touch' }]);
      expect(foe.hp).toBe(hp);
      grant(battle, foe, { hp: 5 }, { name: 'aid', by: 'me' }, rolls());
      expect([foe.hp, foe.maxHp]).toEqual([hp + 5, 205]);
    }
  );

  it('tells nothing of hit points kept from one hit by chill touch that is given none, is gone or is dead', () => {
    const { battle, me, foe } = fight('5.2.1', ['chill-touch']);
    cast(battle, me, 'chill-touch', 0, ['foe']);
    expect(heal(battle, foe, 0, 'cure-wounds', 'me')).toEqual([]);
    foe.gone = true;
    expect(heal(battle, foe, 10, 'cure-wounds', 'me')).toEqual([]);
    foe.gone = false;
    foe.dead = true;
    expect(heal(battle, foe, 10, 'cure-wounds', 'me')).toEqual([]);
  });

  it.each([
    ['5.1', [true, false, false]],
    ['5.2.1', [true, true, false]],
  ] as const)(
    'has chill touch keep hit points from one till the next turn of the caster starts, or ends by the newer book (%s)',
    (edition, held) => {
      const { battle, me, foe } = fight(edition, ['chill-touch']);
      cast(battle, me, 'chill-touch', 0, ['foe']);
      const unhealed = () => foe.effects.some((one) => one.boon?.unhealed);
      endTurn(battle, me, rolls());
      const ended = unhealed();
      beginTurn(battle, me, rolls());
      const begun = unhealed();
      endTurn(battle, me, rolls());
      expect([ended, begun, unhealed()]).toEqual(held);
    }
  );

  it('has an undead hit by chill touch strike the caster alone at a disadvantage till its next turn ends, by the older book', () => {
    const battle = battleOf(
      [
        ['me', caster('5.1', 'chill-touch'), 5, 5],
        ['friend', dummy(), 5, 6],
        ['foe', dummy({ hp: 200, type: 'undead' }), 6, 5],
      ],
      { edition: '5.1' }
    );
    const [me, friend, foe] = ['me', 'friend', 'foe'].map((id) => fighterIn(battle, id));
    cast(battle, me, 'chill-touch', 0, ['foe']);
    const club = foe.creature.actions!.find((one): one is AttackAction => one.name === 'Club')!;
    const modeAt = (target: Fighter) => modeOfBlow(battle, foe, target, rangeOfBlow(club, 5)!, { action: club });
    expect([modeAt(me), modeAt(friend), foe.effects.some((one) => one.boon?.unhealed)]).toEqual([
      'disadvantage',
      'plain',
      true,
    ]);
    endTurn(battle, me, rolls());
    beginTurn(battle, me, rolls());
    expect([modeAt(me), foe.effects.some((one) => one.boon?.unhealed)]).toEqual(['disadvantage', false]);
    endTurn(battle, me, rolls());
    expect(modeAt(me)).toBe('plain');
  });

  it.each([
    ['5.1', 'humanoid'],
    ['5.2.1', 'undead'],
  ] as const)(
    'leaves the blows of one hit by chill touch as they were but for an undead by the older book (%s, %s)',
    (edition, type) => {
      const { battle, me, foe } = fight(edition, ['chill-touch'], { type });
      cast(battle, me, 'chill-touch', 0, ['foe']);
      const club = foe.creature.actions!.find((one): one is AttackAction => one.name === 'Club')!;
      expect(modeOfBlow(battle, foe, me, rangeOfBlow(club, 5)!, { action: club })).toBe('plain');
    }
  );

  it('weighs chill touch the more at an undead by the older book, for what it lays on one of that kind besides', () => {
    const worthAt = (edition: RulesEdition, type: Creature['type']) => {
      const { battle, me } = fight(edition, ['chill-touch'], { type });
      const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === 'chill-touch')!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    expect(worthAt('5.1', 'undead')).toBeGreaterThan(worthAt('5.1', 'humanoid'));
    expect(worthAt('5.2.1', 'undead')).toBe(worthAt('5.2.1', 'humanoid'));
  });

  it('heals none who can regain no hit points, as the one who heals weighs it', () => {
    const mend: CreatureAction = { kind: 'heal', name: 'Mend', text: '', dice: '2d8', on: 'others' };
    const worthOf = (unhealed: boolean) => {
      const battle = battleOf([
        ['me', dummy({ actions: [mend] }), 5, 5],
        ['friend', dummy(), 5, 6],
        ['foe', dummy(), 15, 15],
      ]);
      const [me, friend] = ['me', 'friend'].map((id) => fighterIn(battle, id));
      friend.hp = 2;
      if (unhealed) friend.effects.push({ name: 'chill-touch', from: 'foe', boon: { unhealed: true } });
      const use = usesOf(battle, me, 'action').find(({ action }) => action.name === 'Mend')!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    expect([worthOf(false) > 0, worthOf(true) > 0]).toEqual([true, false]);
  });

  it('leaps chromatic orb on where two of its dice come up alike, of the kind it was, by the newer book', () => {
    const { battle, me } = orbFight('5.2.1', {}, { foe2: { vulnerable: ['cold'] } });
    const beats = orb(battle, me, 1, ['foe', 'foe2'], [15, 20], ...ALIKE, [15, 20], ...APART);
    expect(beats.filter((beat) => beat.is === 'leap')).toEqual([
      { is: 'leap', who: 'foe2', from: 'foe', name: 'chromatic-orb' },
    ]);
    expect(beats.filter((beat) => beat.is === 'hurt' && beat.who === 'foe2')).toMatchObject([
      { amount: 7, parts: [{ type: 'acid', amount: 7 }] },
    ]);
  });

  it.each([
    ['5.2.1', [15, 20], APART],
    ['5.2.1', [1, 20], ALIKE],
  ] as const)(
    'leaps chromatic orb on from no miss, nor without two of its dice alike (%s, %j)',
    (edition, attack, dice) => {
      const { battle, me } = orbFight(edition);
      const beats = orb(battle, me, 1, ['foe', 'foe2'], [...attack], ...dice, [15, 20], ...ALIKE);
      expect([leapsIn(beats), fighterIn(battle, 'foe2').hp]).toEqual([[], 200]);
    }
  );

  it('leaps chromatic orb on as many times as the level it is cast at, at none it went at before', () => {
    const once = orbFight('5.2.1');
    expect(
      leapsIn(orb(once.battle, once.me, 1, ['foe', 'foe2', 'foe3'], [15, 20], ...ALIKE, [15, 20], ...ALIKE))
    ).toEqual(['foe2']);
    const twice = orbFight('5.2.1');
    const four = (face: number): [number, number][] => [
      [face, 8],
      [face, 8],
      [5, 8],
      [6, 8],
    ];
    const hurled = orb(
      twice.battle,
      twice.me,
      2,
      ['foe', 'foe2', 'foe3'],
      [15, 20],
      ...four(1),
      [15, 20],
      ...four(2),
      [15, 20],
      ...four(3)
    );
    expect(leapsIn(hurled)).toEqual(['foe2', 'foe3']);
    const back = orbFight('5.2.1');
    expect(
      leapsIn(orb(back.battle, back.me, 2, ['foe', 'foe2', 'foe'], [15, 20], ...four(1), [15, 20], ...four(2)))
    ).toEqual(['foe2']);
  });

  it('leaps chromatic orb on to the first chosen within 30 feet of whom it struck, in its line and still to be fought', () => {
    const far = orbFight('5.2.1');
    expect(
      leapsIn(orb(far.battle, far.me, 1, ['foe', 'foe3', 'foe2'], [15, 20], ...ALIKE, [15, 20], ...APART))
    ).toEqual(['foe2']);
    const walled = orbFight('5.2.1');
    wallWhere(walled.battle, (col, row) => col === 12 && row === 5);
    expect(leapsIn(orb(walled.battle, walled.me, 1, ['foe', 'foe2'], [15, 20], ...ALIKE))).toEqual([]);
    for (const out of ['dead', 'gone'] as const) {
      const { battle, me } = orbFight('5.2.1', { foe3: [10, 9] });
      fighterIn(battle, 'foe2')[out] = true;
      expect(leapsIn(orb(battle, me, 1, ['foe', 'foe2', 'foe3'], [15, 20], ...ALIKE, [15, 20], ...APART))).toEqual([
        'foe3',
      ]);
    }
  });

  it('strikes with chromatic orb leaping on past the cover there is from whom it leaps from', () => {
    const { battle, me } = orbFight('5.2.1');
    const { grid } = battle.ground;
    const cells = battle.ground.cells.slice();
    cells[5 * grid.cols + 12] = GROUND.solid | GROUND.barred;
    battle.ground = { grid, cells };
    const beats = orb(battle, me, 1, ['foe', 'foe2'], [15, 20], ...ALIKE, [8, 20], ...APART);
    expect(beats.filter((beat) => beat.is === 'attack' && beat.target === 'foe2')).toMatchObject([
      { hit: false, ac: 17 },
    ]);
  });

  it('counts no dice of another kind dealt with chromatic orb among those that may come up alike', () => {
    const { battle, me } = orbFight('5.2.1');
    fighterIn(battle, 'foe').effects.push({
      name: 'hex',
      from: 'me',
      boon: { marked: [{ dice: '1d6', type: 'necrotic' }] },
    });
    const beats = orb(battle, me, 1, ['foe', 'foe2'], [15, 20], ...APART, [4, 6], [15, 20]);
    expect(beats.filter((beat) => beat.is === 'hurt' && beat.who === 'foe')).toMatchObject([{ amount: 11 }]);
    expect(leapsIn(beats)).toEqual([]);
  });

  it('counts no dice taken off the damage of chromatic orb among those that may come up alike', () => {
    const { battle, me } = orbFight('5.2.1');
    me.effects.push({ name: 'ray-of-enfeeblement', from: 'foe', boon: { harmLess: '1d8' } });
    expect(leapsIn(orb(battle, me, 1, ['foe', 'foe2'], [15, 20], [3, 8], [3, 8], [1, 8], [5, 8], [15, 20]))).toEqual(
      []
    );
  });

  it('weighs chromatic orb the more by how likely it is to leap on to the best foe near whom it strikes, the rest after', () => {
    const lookAt = (places: OrbPlaces) => {
      const { battle, me } = orbFight('5.2.1', places);
      const use = usesOf(battle, me, 'action').find(
        (one) => one.cast?.spell.id === 'chromatic-orb' && one.cast.level === 1
      )!;
      return { battle, me, cast: use.cast!, looked: bestAim(battle, me, use, temperOf(me)) };
    };
    const near = lookAt({ foe3: [6, 5] });
    const apart = lookAt({ foe: [2, 13], foe2: [10, 5], foe3: [18, 13] });
    const first = fighterIn(near.battle, near.looked.aim.targets![0]);
    const leaps = leapsFrom(near.battle, near.me, near.cast, first);
    const [best] = leaps.filter((one) => one.near);
    const blow = attackOfSpell(near.me, near.cast, feetBetween(near.battle.ground.grid, near.me, first));
    const { chance } = outlookOf(near.battle, near.me, blow, first);
    expect(near.looked.worth).toBeCloseTo(apart.looked.worth + chance * alikeOdds('3d8') * best.worth);
    expect(near.looked.aim.targets?.slice(1)).toEqual(leaps.map(({ who }) => who.id));
  });

  it('has chromatic orb leap on to foes in line of whom it strikes, out of the line of its caster, but none it charms', () => {
    const { battle, me } = orbFight('5.2.1');
    wallWhere(battle, (col, row) => row === 9 && col >= 11);
    me.effects.push({ name: 'charm', from: 'foe3', condition: 'charmed' });
    const use = usesOf(battle, me, 'action').find(
      (one) => one.cast?.spell.id === 'chromatic-orb' && one.cast.level === 1
    )!;
    expect(bestAim(battle, me, use, temperOf(me)).aim.targets).toEqual(['foe', 'foe2']);
  });

  it('has chromatic orb cast by hand leap on as the one casting it would choose', () => {
    const { battle, me } = orbFight('5.2.1', { foe3: [10, 9] }, { foe2: { ac: 30 } });
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    const beats = doByHand(
      battle,
      me,
      { key: 'action/spell/chromatic-orb/1/acid', targets: ['foe'] },
      rolls([15, 20], ...ALIKE, [15, 20])
    );
    expect(leapsIn(beats ?? [])).toEqual(['foe3']);
  });

  it.each([
    ['feeblemind', '5.1', [-7, -8]],
    ['befuddlement', '5.2.1', [0, 0]],
  ] as const)(
    'has one who fails the save against %s cast no spells, with its mind at 1 by the older book (%s)',
    (spell, edition, saves) => {
      const mind = caster(edition, 'fire-bolt');
      const { battle, me, foe } = fight(edition, [spell], { actions: mind.actions, scores: [10, 10, 10, 14, 10, 16] });
      const bolts = () => usesOf(battle, foe, 'action').filter((use) => use.cast?.spell.id === 'fire-bolt').length;
      expect(bolts()).toBeGreaterThan(0);
      cast(battle, me, spell, 8, ['foe']);
      expect([bolts(), saveBonusOf(foe, 'int'), saveBonusOf(foe, 'cha')]).toEqual([0, ...saves]);
    }
  );

  /** A fight of one who casts the spells given beside a friend, and a foe beyond them who casts those given it. */
  function friendly(edition: RulesEdition, ours: readonly string[], theirs: readonly string[] = []) {
    const battle = battleOf(
      [
        ['me', caster(edition, ...ours), 5, 5],
        ['friend', dummy({ hp: 200 }), 6, 5],
        ['foe', caster(edition, ...theirs), 7, 5],
      ],
      { edition }
    );
    const [me, friend, foe] = ['me', 'friend', 'foe'].map((id) => fighterIn(battle, id));
    return { battle, me, friend, foe };
  }

  it.each([
    ['feeblemind', '5.1', 'greater-restoration:charmed', true],
    ['feeblemind', '5.1', 'heal', true],
    ['feeblemind', '5.1', 'lesser-restoration:poisoned', false],
    ['befuddlement', '5.2.1', 'greater-restoration:charmed', true],
    ['befuddlement', '5.2.1', 'heal', true],
    ['irresistible-dance', '5.2.1', 'heal', false],
    ['irresistible-dance', '5.2.1', 'power-word-heal', true],
    ['irresistible-dance', '5.2.1', 'lesser-restoration:poisoned', false],
    ['irresistible-dance', '5.1', 'heal', false],
  ] as const)('has what %s lays on one (%s) ended by %s cast on it: %s', (spell, edition, cure, ends) => {
    const [id] = cure.split(':');
    const { battle, me, friend, foe } = friendly(edition, [id], [spell]);
    battle.turn = 'foe';
    cast(battle, foe, spell, rulesShelf(edition).spellOf(spell)!.level, ['friend']);
    expect(friend.effects.some((one) => one.name === spell)).toBe(true);
    battle.turn = 'me';
    expect(cast(battle, me, cure, rulesShelf(edition).spellOf(id)!.level, ['friend'])).not.toBeNull();
    expect(friend.effects.some((one) => one.name === spell)).toBe(!ends);
  });

  it.each([
    ['heal', '5.1', ['poisoned', 'charmed', 'frightened', 'paralyzed', 'stunned']],
    ['mass-heal', '5.1', ['poisoned', 'charmed', 'frightened', 'paralyzed', 'stunned']],
    ['heal', '5.2.1', ['charmed', 'frightened', 'paralyzed', 'stunned']],
    ['mass-heal', '5.2.1', ['charmed', 'frightened', 'paralyzed', 'stunned']],
    ['power-word-heal', '5.2.1', ['blinded', 'deafened']],
  ] as const)('has %s end the conditions it ends on one it is cast on (%s)', (spell, edition, kept) => {
    const { battle, me, friend } = friendly(edition, [spell]);
    const all = ['blinded', 'deafened', 'poisoned', 'charmed', 'frightened', 'paralyzed', 'stunned'] as const;
    friend.effects.push(...all.map((condition) => ({ name: 'curse', from: 'foe', condition })));
    expect(cast(battle, me, spell, rulesShelf(edition).spellOf(spell)!.level, ['friend'])).not.toBeNull();
    expect(friend.effects.map((one) => one.condition)).toEqual(kept);
  });

  it('weighs feeblemind the more at one who casts spells, and greater restoration and heal at a friend it is on', () => {
    const worthAt = (foe: Partial<Creature>) => {
      const { battle, me } = fight('5.1', ['feeblemind'], foe);
      const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === 'feeblemind')!;
      return bestAim(battle, me, use, temperOf(me)).worth;
    };
    expect(worthAt({ actions: caster('5.1', 'fire-bolt').actions })).toBeGreaterThan(worthAt({}) + 5);
    const cureOf = (cure: string, feeble: boolean) => {
      const battle = battleOf(
        [
          ['me', caster('5.1', cure), 5, 5],
          ['friend', { ...caster('5.1', 'fire-bolt'), hp: 100 }, 6, 5],
          ['foe', dummy({ hp: 200 }), 15, 5],
        ],
        { edition: '5.1' }
      );
      const [me, friend] = ['me', 'friend'].map((id) => fighterIn(battle, id));
      if (feeble) {
        const gives: BoonGiven = { noSpells: true, until: 'cured', curedBy: ['greater-restoration', 'heal'] };
        grant(battle, friend, gives, { name: 'feeblemind', by: 'foe' }, rolls());
      }
      const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === cure)!;
      return bestAim(battle, me, use, temperOf(me));
    };
    for (const cure of ['greater-restoration', 'heal']) {
      expect(cureOf(cure, false).worth).toBeLessThanOrEqual(0);
      expect(cureOf(cure, true)).toMatchObject({ worth: expect.any(Number), aim: { targets: ['friend'] } });
      expect(cureOf(cure, true).worth).toBeGreaterThan(5);
    }
  });

  it('weighs a spell that cures by how much of a friend the condition it ends takes out of the fight', () => {
    const cureOf = (blinded: boolean) => {
      const battle = battleOf(
        [
          ['me', caster('5.1', 'lesser-restoration'), 5, 5],
          ['friend', dummy({ hp: 100 }), 6, 5],
          ['foe', dummy({ hp: 200 }), 15, 5],
        ],
        { edition: '5.1' }
      );
      const [me, friend] = ['me', 'friend'].map((id) => fighterIn(battle, id));
      if (blinded) friend.effects.push({ name: 'blindness-deafness', from: 'foe', condition: 'blinded' });
      const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === 'lesser-restoration')!;
      return bestAim(battle, me, use, temperOf(me));
    };
    expect(cureOf(false).worth).toBeLessThanOrEqual(0);
    expect(cureOf(true)).toMatchObject({ aim: { targets: ['friend'] } });
    expect(cureOf(true).worth).toBeGreaterThan(5);
  });

  it.each([
    ['5.1', null],
    ['5.2.1', { psychic: 2 }],
  ] as const)(
    'takes hold with vicious mockery of one that cannot hear only where the book asks no hearing (%s)',
    (edition, dealt) => {
      const { battle, me, foe } = fight(edition, ['vicious-mockery']);
      foe.effects.push({ name: 'curse', from: 'foe2', condition: 'deafened' });
      const beats = cast(battle, me, 'vicious-mockery', 0, ['foe'], [2, 6], [1, 20]);
      expect(beats && dealtTo(beats, 'foe')).toEqual(dealt);
    }
  );

  it.each(['5.1', '5.2.1'] as const)(
    'has one that fails against vicious mockery make its next attack at a disadvantage, till its turn ends (%s)',
    (edition) => {
      const { battle, me, foe } = fight(edition, ['vicious-mockery']);
      const club = foe.creature.actions!.find((one): one is AttackAction => one.name === 'Club')!;
      const mode = () => modeOfBlow(battle, foe, me, rangeOfBlow(club, 5)!, { action: club });
      cast(battle, me, 'vicious-mockery', 0, ['foe'], [1, 20]);
      expect(mode()).toBe('disadvantage');
      expect(blowAt(battle, foe, 'Club', [15, 20], [15, 20], [4, 6])).toEqual({ bludgeoning: 6 });
      expect(mode()).toBe('plain');
      battle.turn = 'me';
      cast(battle, me, 'vicious-mockery', 0, ['foe'], [1, 20]);
      endTurn(battle, foe, rolls());
      expect(mode()).toBe('plain');
    }
  );

  it.each([
    ['blinded', false],
    ['deafened', false],
    [undefined, true],
  ] as const)(
    'charms a beast by animal friendship only where it can see and hear the caster (%s)',
    (condition, charmed) => {
      const { battle, me, foe } = fight('5.1', ['animal-friendship'], {
        type: 'beast',
        scores: [10, 10, 10, 3, 10, 10],
      });
      if (condition) foe.effects.push({ name: 'curse', from: 'foe2', condition });
      cast(battle, me, 'animal-friendship', 1, ['foe'], [1, 20]);
      expect(conditionsOf(foe).includes('charmed')).toBe(charmed);
    }
  );

  it('has one who fails the save against feeblemind keep its weapons, its feet and what it drinks', () => {
    const { battle, me, foe } = fight('5.1', ['feeblemind']);
    const before = usesOf(battle, foe, 'action').map((use) => use.action.name);
    cast(battle, me, 'feeblemind', 8, ['foe']);
    expect(usesOf(battle, foe, 'action').map((use) => use.action.name)).toEqual(before);
  });

  it('has one whose tests of strength are the worse break loose by acrobatics where that does the better', () => {
    const escapeBy = (scores: Creature['scores'], worse: boolean) => {
      const { battle, foe } = fight('5.2.1', [], { scores });
      foe.effects.push({ name: 'web', from: 'me', condition: 'restrained', escape: 13 });
      if (worse) foe.effects.push({ name: 'ray', from: 'me', boon: { testsBadly: ['str'] } });
      const beat = breakLoose(battle, foe, rolls([1, 20])).find((one) => one.is === 'save');
      return beat?.is === 'save' ? [beat.ability, beat.roll.mode] : [];
    };
    const strong: Creature['scores'] = [18, 12, 10, 10, 10, 10];
    expect(escapeBy(strong, false)).toEqual(['str', 'plain']);
    expect(escapeBy(strong, true)).toEqual(['dex', 'plain']);
    expect(escapeBy([14, 14, 10, 10, 10, 10], false)).toEqual(['str', 'plain']);
    expect(escapeBy([24, 12, 10, 10, 10, 10], true)).toEqual(['str', 'disadvantage']);
  });

  it('rolls the checks of an ability the worse, hiding by dexterity and casting by what the caster casts with', () => {
    const { battle, me } = fight('5.2.1', []);
    const modes = () => [rollToHide(battle, me, rolls()).mode, rollCastingCheck(battle, me, 3, 15, 'x', rolls()).beat];
    me.effects.push({ name: 'ray', from: 'foe', boon: { testsBadly: ['dex', 'cha'] } });
    const [hiding, casting] = modes();
    expect([hiding, casting]).toEqual(['disadvantage', expect.objectContaining({ ability: 'cha' })]);
    expect(casting).toMatchObject({ roll: { mode: 'disadvantage' } });
    me.effects = [{ name: 'ray', from: 'foe', boon: { testsBadly: ['str'] } }];
    expect(modes()).toEqual(['plain', expect.objectContaining({ roll: expect.objectContaining({ mode: 'plain' }) })]);
  });
});

describe('the kinds of creature a spell leaves be, or deals with otherwise', () => {
  /** A fight of one who casts the spells given, a friend of the kind given beside it, and a foe of the kind given. */
  function kindsFight(
    edition: RulesEdition,
    ids: readonly string[],
    friend: Partial<Creature>,
    foe: Partial<Creature>
  ) {
    const battle = battleOf(
      [
        ['me', caster(edition, ...ids), 5, 5],
        ['friend', dummy({ hp: 30, ...friend }), 6, 5],
        ['foe', dummy({ hp: 200, ...foe }), 7, 5],
      ],
      { edition }
    );
    const [me, ally, them] = ['me', 'friend', 'foe'].map((id) => fighterIn(battle, id));
    return { battle, me, friend: ally, foe: them };
  }

  /** Casts a spell by hand at its own level at those named, with the dice given and middling ones after them. */
  function castOwn(battle: Battle, who: Fighter, spell: string, targets: string[], ...faces: [number, number][]) {
    return cast(battle, who, spell, rulesShelf(battle.edition).spellOf(spell)!.level, targets, ...faces);
  }

  it.each([
    ['5.1', false],
    ['5.2.1', true],
  ] as const)('heals an undead friend by cure wounds only where the book lets it (%s)', (edition, heals) => {
    const { battle, me, friend } = kindsFight(edition, ['cure-wounds'], { type: 'undead' }, {});
    friend.hp = 10;
    const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === 'cure-wounds')!;
    expect(bestAim(battle, me, use, temperOf(me)).worth > 0).toBe(heals);
    castOwn(battle, me, 'cure-wounds', ['friend']);
    expect(friend.hp > 10).toBe(heals);
  });

  it.each([
    ['5.1', false],
    ['5.2.1', true],
  ] as const)('steadies a dying construct by spare the dying only where the book lets it (%s)', (edition, steadies) => {
    const { battle, me, friend } = kindsFight(edition, ['spare-the-dying'], { type: 'construct' }, {});
    friend.hp = 0;
    castOwn(battle, me, 'spare-the-dying', ['friend']);
    expect(friend.steady === true).toBe(steadies);
  });

  it.each<[RulesEdition, string, CreatureType, number, ConditionName, boolean]>([
    ['5.1', 'animal-friendship', 'beast', 3, 'charmed', true],
    ['5.1', 'animal-friendship', 'beast', 4, 'charmed', false],
    ['5.1', 'hideous-laughter', 'humanoid', 5, 'incapacitated', true],
    ['5.1', 'hideous-laughter', 'humanoid', 4, 'incapacitated', false],
    ['5.2.1', 'animal-friendship', 'beast', 20, 'charmed', true],
    ['5.2.1', 'hideous-laughter', 'humanoid', 1, 'incapacitated', true],
  ])(
    'has %s %s take hold of a %s of Intelligence %i only as its book lets it',
    (edition, spell, type, int, condition, takes) => {
      const { battle, me, foe } = kindsFight(edition, [spell], {}, { type, scores: [10, 10, 10, int, 10, 10] });
      castOwn(battle, me, spell, ['foe'], [1, 20]);
      expect(hasCondition(foe, condition)).toBe(takes);
    }
  );

  it.each([
    ['5.1', false],
    ['5.2.1', true],
  ] as const)('holds an undead by hold monster only where the book lets it (%s)', (edition, holds) => {
    const { battle, me, foe } = kindsFight(edition, ['hold-monster'], {}, { type: 'undead' });
    castOwn(battle, me, 'hold-monster', ['foe'], [1, 20]);
    expect(hasCondition(foe, 'paralyzed')).toBe(holds);
  });

  it.each<[RulesEdition, CreatureType, [number, number][], Record<string, number>]>([
    [
      '5.1',
      'plant',
      [
        [20, 20],
        [1, 20],
      ],
      { necrotic: 64 },
    ],
    [
      '5.1',
      'plant',
      [
        [20, 20],
        [20, 20],
      ],
      { necrotic: 32 },
    ],
    ['5.1', 'beast', [[1, 20]], { necrotic: 40 }],
    ['5.2.1', 'plant', [[20, 20]], { necrotic: 40 }],
    ['5.2.1', 'beast', [[20, 20]], { necrotic: 20 }],
  ])('blights a plant as each book has it (%s, %s)', (edition, type, saves, dealt) => {
    const { battle, me } = kindsFight(edition, ['blight'], {}, { type });
    const beats = castOwn(battle, me, 'blight', ['foe'], ...times(8, [5, 8]), ...saves);
    expect(dealtTo(beats ?? [], 'foe')).toEqual(dealt);
  });

  it.each<[RulesEdition, Partial<Creature>, string]>([
    ['5.1', { type: 'construct' }, 'disadvantage'],
    ['5.1', { type: 'elemental', tags: rulesShelf('5.1').monster('gargoyle').tags }, 'disadvantage'],
    ['5.1', { type: 'elemental' }, 'plain'],
    ['5.2.1', { type: 'construct' }, 'disadvantage'],
    ['5.2.1', { type: 'elemental', tags: ['inorganic'] }, 'plain'],
  ])('has one of stone or metal save against shatter as each book has it (%s, %o)', (edition, foe, mode) => {
    const { battle, me } = kindsFight(edition, ['shatter'], {}, foe);
    const beats = castAt(battle, me, 'shatter');
    expect(beats?.find((beat) => beat.is === 'save' && beat.who === 'foe')).toMatchObject({ roll: { mode } });
  });

  it.each<[RulesEdition, Partial<Creature>, boolean[]]>([
    ['5.1', { immune: ['poison'] }, [false, true]],
    ['5.1', { conditionImmune: ['poisoned'] }, [false, true]],
    ['5.2.1', { conditionImmune: ['poisoned'] }, [false, false]],
  ])(
    'costs one in a stinking cloud what its turn would have, but not one the poison does not touch (%s)',
    (edition, proof, kept) => {
      const { battle, me, friend, foe } = kindsFight(edition, ['stinking-cloud'], {}, proof);
      castAt(battle, me, 'stinking-cloud');
      const left = (one: Fighter) => [
        one.spent.action !== true && !isHeldBack(one, 'action'),
        one.spent.bonus !== true && !isHeldBack(one, 'bonus'),
      ];
      beginTurn(battle, foe, rolls([1, 20]));
      const spared = left(foe);
      beginTurn(battle, friend, rolls([1, 20]));
      expect([...spared, ...left(friend)]).toEqual([true, true, ...kept]);
    }
  );
});

describe("the spells that take hold of those of their caster's choice in their area", () => {
  it.each([
    ['5.1', ['friend', 'foe']],
    ['5.2.1', ['foe']],
  ] as const)(
    'puts to sleep by the rules of %s whom it should of a friend and a foe in its sphere',
    (edition, asleep) => {
      const battle = battleOf(
        [
          ['me', caster(edition, 'sleep'), 2, 2],
          ['friend', dummy({ hp: 5 }), 10, 10],
          ['foe', dummy({ hp: 5 }), 11, 10],
        ],
        { edition }
      );
      castAt(battle, fighterIn(battle, 'me'), 'sleep', [1, 20], [1, 20]);
      expect(
        ['friend', 'foe'].filter((id) => {
          const one = fighterIn(battle, id);
          return hasCondition(one, 'unconscious') || hasCondition(one, 'incapacitated');
        })
      ).toEqual(asleep);
    }
  );
});

describe('a spike into the mind', () => {
  it.each([
    ['hidden', (foe: Fighter) => (foe.hidden = 30)],
    ['invisible', (foe: Fighter) => foe.effects.push({ name: 'Invisibility', from: 'foe', condition: 'invisible' })],
  ])('has the caster know where one who failed it is, %s, while the spell lasts, and nobody else', (_, unseen) => {
    const { battle, me, foe, other } = fight('5.2.1', ['mind-spike']);
    other.side = 'party';
    cast(battle, me, 'mind-spike', 2, ['foe'], [1, 20]);
    unseen(foe);
    expect([canSee(battle, me, foe), canSee(battle, other, foe), me.holding]).toEqual([true, false, 'mind-spike']);
    stopHolding(battle, me);
    expect(canSee(battle, me, foe)).toBe(false);
  });

  it('knows nothing of one who makes the save, which takes half its harm', () => {
    const { battle, me, foe } = fight('5.2.1', ['mind-spike']);
    cast(battle, me, 'mind-spike', 2, ['foe'], [5, 8], [5, 8], [5, 8], [20, 20]);
    foe.hidden = 30;
    expect([canSee(battle, me, foe), foe.hp]).toEqual([false, 200 - 7]);
  });
});
