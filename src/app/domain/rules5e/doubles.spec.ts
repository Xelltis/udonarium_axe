import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { takeStep } from '@axe/domain/rules5e/choose';
import { canSee, hasCondition, seesToStrike, speedOf } from '@axe/domain/rules5e/conditions';
import {
  doubleDeeds,
  doubleIdOf,
  doubleOf,
  isTakenIn,
  SEE_BY_DOUBLE,
  SEE_FOR_ONESELF,
} from '@axe/domain/rules5e/doubles';
import { bring, hurt } from '@axe/domain/rules5e/harm';
import { hears } from '@axe/domain/rules5e/hushed';
import { settleImages, toStudy } from '@axe/domain/rules5e/mere-images';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { eyesOf, isWatched } from '@axe/domain/rules5e/spell-eyes';
import { shiftReachOf } from '@axe/domain/rules5e/standing-spells';
import { thingIn, thingsAbout } from '@axe/domain/rules5e/struck-things';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const at = (col: number, row: number): number => row * 20 + col;
const HARDY = { hp: 200 };
const HIT = [15, 20] as const;

type Placed = readonly [id: string, creature: Creature, col: number, row: number];

/** One that has made a double of itself where it stands, with whoever else is there. */
function misled(
  edition: RulesEdition,
  others: readonly Placed[] = [],
  over: Partial<Creature> = {},
  ground?: BattleGround
) {
  const battle = battleOf([['me', casterOf({ mislead: 5 }, { ...HARDY, ...over }), 5, 5], ...others], {
    edition,
    ...(ground ? { ground } : {}),
  });
  const me = fighterIn(battle, 'me');
  const use = usesOf(battle, me, 'action').find(({ cast }) => cast?.spell.id === 'mislead')!;
  perform(battle, me, use, {}, rolls());
  me.spent = freshTurn();
  return { battle, me, made: doubleOf(battle, 'me')! };
}

function sends(battle: Battle, me: Fighter): Use | undefined {
  return usesOf(battle, me, 'action').find(({ action }) => action.kind === 'shift');
}

function turnsTo(battle: Battle, me: Fighter, name: string): Beat[] {
  const use = usesOf(battle, me, 'bonus').find(({ action }) => action.name === name);
  if (!use) throw new Error(`no ${name}`);
  return perform(battle, me, use, {}, rolls());
}

/** Has a foe take its turn by itself, and tells whom or what it struck at in it. */
function plays(battle: Battle, id: string, ...dice: (readonly [number, number])[]): string[] {
  const foe = fighterIn(battle, id);
  battle.turn = id;
  beginTurn(battle, foe, rolls());
  const draw = rolls(...dice);
  const struck: string[] = [];
  for (let step = takeStep(battle, foe, draw), nth = 0; step && nth < 20; step = takeStep(battle, foe, draw), nth++)
    struck.push(...step.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : [])));
  return struck;
}

/** Open ground with a wall down a column of it. */
function walled(col: number): BattleGround {
  const ground = openGround(20, 20);
  for (let row = 0; row < 20; row++) ground.cells[at(col, row)] = GROUND.solid | GROUND.opaque;
  return ground;
}

describe.each(EDITIONS)('one that misleads by %s', (edition) => {
  it('goes unseen and leaves a double where it stands', () => {
    const { battle, me, made } = misled(edition);
    expect(hasCondition(me, 'invisible')).toBe(true);
    expect([made.centre, made.cells, made.double?.span]).toEqual([at(5, 5), [at(5, 5)], 1]);
    me.at = at(9, 9);
    expect(doubleOf(battle, 'me')?.centre).toBe(at(5, 5));
  });

  it('is seen as it strikes, with the double there still', () => {
    const { battle, me } = misled(edition, [['foe', dummy(HARDY), 6, 5]]);
    const club = usesOf(battle, me, 'action').find(({ action }) => action.name === 'Club')!;
    perform(battle, me, club, { targets: ['foe'] }, rolls(HIT));
    expect(hasCondition(me, 'invisible')).toBe(false);
    expect([me.holding, doubleOf(battle, 'me')?.centre]).toEqual(['mislead', at(5, 5)]);
  });

  it('sends the double twice as far as it goes itself with its action, wherever it is', () => {
    const { battle, me, made } = misled(edition);
    me.at = at(0, 19);
    const { cells } = shiftReachOf(battle, made);
    expect([cells.includes(at(17, 5)), cells.includes(at(18, 5))]).toEqual([true, false]);
    const use = sends(battle, me)!;
    expect(use.action).toMatchObject({ distance: 60 });
    const beats = perform(battle, me, use, { at: at(17, 5) }, rolls());
    expect(beats).toContainEqual({ is: 'shift', who: 'me', spell: 'mislead', feet: 60 });
    expect([made.centre, made.cells, me.at]).toEqual([at(17, 5), [at(17, 5)], at(0, 19)]);
    expect(sends(battle, me)).toBeUndefined();
  });

  it('sends it round what is solid, through creatures, and nowhere while it cannot move', () => {
    const { battle, me, made } = misled(edition, [['foe', dummy(HARDY), 6, 5]], {}, walled(10));
    const { cells } = shiftReachOf(battle, made);
    expect([cells.includes(at(9, 5)), cells.includes(at(10, 5)), cells.includes(at(11, 5))]).toEqual([
      true,
      false,
      false,
    ]);
    bring(battle, me, { is: 'grappled' }, { name: 'x', by: 'foe' });
    expect(speedOf(battle, me)).toBe(0);
    expect(shiftReachOf(battle, made).cells).toEqual([]);
  });

  it('sends it as far over a gap as over the floor, for it has no weight', () => {
    const ground = openGround(20, 20);
    for (let row = 0; row < 20; row++) ground.cells[at(8, row)] = GROUND.gap;
    const { battle, made } = misled(edition, [], {}, ground);
    expect(shiftReachOf(battle, made).cells).toContain(at(17, 5));
  });

  it('has a double as large as it is', () => {
    const { battle, me, made } = misled(edition, [], { size: 'large' });
    expect([...made.cells!].sort((a, b) => a - b)).toEqual([at(5, 5), at(6, 5), at(5, 6), at(6, 6)]);
    expect(shiftReachOf(battle, made).cells).not.toContain(at(19, 5));
    perform(battle, me, sends(battle, me)!, { at: at(8, 5) }, rolls());
    expect([...made.cells!].sort((a, b) => a - b)).toEqual([at(8, 5), at(9, 5), at(8, 6), at(9, 6)]);
  });

  it('has no double any more once it lets go of the spell', () => {
    const { battle, me } = misled(edition);
    if (edition === '5.1') turnsTo(battle, me, SEE_BY_DOUBLE);
    endSpell(battle, 'me', 'mislead');
    expect([doubleOf(battle, 'me'), me.effects]).toEqual([undefined, []]);
  });

  it('is gone for by the double where a foe takes that for it, till a blow goes through that', () => {
    const { battle, me, made } = misled(edition, [['foe', dummy(HARDY), 8, 5]]);
    me.at = at(0, 19);
    expect(plays(battle, 'foe', HIT)).toEqual([doubleIdOf('me')]);
    expect([made.madeOut, me.hp]).toEqual([['foe'], 200]);
    expect(fighterIn(battle, 'foe').at).not.toBe(made.centre);
    expect(plays(battle, 'foe')).toEqual([]);
  });

  it('is taken for the double still by one that missed it', () => {
    const { battle, me, made } = misled(edition, [['foe', dummy(HARDY), 6, 5]]);
    me.at = at(0, 19);
    expect(plays(battle, 'foe', [2, 20])).toEqual([doubleIdOf('me')]);
    expect(made.madeOut).toBeUndefined();
  });

  it('is gone for by somebody nearer before the double', () => {
    const near: Placed[] = [
      ['foe', dummy(HARDY), 10, 5],
      ['friend', dummy(HARDY), 11, 5],
    ];
    const { battle, me } = misled(edition, near);
    me.at = at(0, 19);
    expect(plays(battle, 'foe', HIT)).toEqual(['friend']);
  });

  it('takes in nobody that sees it where it is', () => {
    const { battle, me } = misled(edition, [['foe', dummy(HARDY), 6, 5]]);
    me.at = at(7, 5);
    me.effects = me.effects.filter(({ boon }) => !boon?.conditions?.includes('invisible'));
    expect(plays(battle, 'foe', HIT)).toEqual(['me']);
  });

  it('takes in nobody of its own side, nor a foe the double is out of sight of', () => {
    const { battle, me } = misled(
      edition,
      [
        ['foe', dummy(HARDY), 8, 5],
        ['foe2', dummy(HARDY), 15, 5],
        ['friend', dummy(HARDY), 8, 6],
      ],
      {},
      walled(12)
    );
    me.at = at(0, 19);
    const [foe, foe2, friend] = ['foe', 'foe2', 'friend'].map((id) => fighterIn(battle, id));
    expect([foe, foe2, friend].map((one) => canSee(battle, one, me))).toEqual([false, false, false]);
    expect([foe, foe2, friend].map((one) => isTakenIn(battle, one, me))).toEqual([true, false, false]);
  });

  it('is not struck at unseen by one with only a bonus action left that takes the double for it', () => {
    const nip = dummy().actions![0];
    const { battle, me } = misled(edition, [['foe', dummy({ ...HARDY, bonus: [nip] }), 8, 5]]);
    me.at = at(9, 5);
    const foe = fighterIn(battle, 'foe');
    battle.turn = 'foe';
    const strikesUnseen = (): boolean => {
      foe.spent = { ...freshTurn(), action: true };
      return takeStep(battle, foe, rolls(HIT))?.some(({ is }) => is === 'attack') ?? false;
    };
    expect(strikesUnseen()).toBe(false);
    doubleOf(battle, 'me')!.madeOut = ['foe'];
    expect(strikesUnseen()).toBe(true);
  });

  it('is made out by true sight, and by one that comes into the double', () => {
    const { battle, made } = misled(edition, [
      ['foe', dummy({ ...HARDY, senses: { truesight: 30 } }), 10, 5],
      ['foe2', dummy(HARDY), 9, 5],
    ]);
    expect(made.madeOut).toEqual(['foe']);
    fighterIn(battle, 'foe2').at = made.centre!;
    settleImages(battle);
    expect(made.madeOut).toEqual(['foe', 'foe2']);
  });

  it('is looked into by no check, hides nothing behind the double, and offers it to nobody as a thing', () => {
    const { battle } = misled(edition, [
      ['foe', dummy(HARDY), 7, 5],
      ['friend', dummy(HARDY), 3, 5],
    ]);
    const foe = fighterIn(battle, 'foe');
    expect(toStudy(battle, foe)).toBeUndefined();
    expect(canSee(battle, foe, fighterIn(battle, 'friend'))).toBe(true);
    expect(thingsAbout(battle)).toEqual([]);
    expect(thingIn(battle, doubleIdOf('me'))).toMatchObject({ ac: 12, of: 'me' });
  });

  it('has the double come to no harm by what a blow deals', () => {
    const { battle, made } = misled(edition, [['foe', dummy(HARDY), 6, 5]]);
    const struck = thingIn(battle, doubleIdOf('me'))!;
    expect(struck.hp).toBe(1);
    expect(plays(battle, 'foe', HIT)).toEqual([doubleIdOf('me')]);
    expect(thingIn(battle, doubleIdOf('me'))).toEqual(struck);
    expect(battle.standing).toContain(made);
  });
});

describe('the senses of a double', () => {
  /** One behind a wall from a foe its double is on the far side with. */
  function parted(edition: RulesEdition) {
    const all = misled(edition, [['foe', dummy(HARDY), 15, 5]], { senses: { darkvision: 60 } }, walled(10));
    all.made.centre = at(12, 5);
    all.made.cells = [at(12, 5)];
    return { ...all, foe: fighterIn(all.battle, 'foe') };
  }

  it('are its caster’s besides their own by the newer rules, with nothing to turn to', () => {
    const { battle, me, foe } = parted('5.2.1');
    expect([canSee(battle, me, foe), hasCondition(me, 'blinded')]).toEqual([true, false]);
    expect(doubleDeeds(battle, me)).toEqual([]);
    expect(eyesOf(battle)).toMatchObject([{ at: at(12, 5), eye: { dark: 60 } }]);
    expect(isWatched(battle, foe)).toBe(true);
  });

  it('are turned to with a bonus action by the older rules, its caster blind and deaf meanwhile', () => {
    const { battle, me, foe, made } = parted('5.1');
    expect([canSee(battle, me, foe), eyesOf(battle)]).toEqual([false, []]);
    turnsTo(battle, me, SEE_BY_DOUBLE);
    expect(me.spent.bonus).toBe(true);
    expect([canSee(battle, me, foe), hasCondition(me, 'blinded'), hasCondition(me, 'deafened')]).toEqual([
      true,
      true,
      true,
    ]);
    expect([seesToStrike(battle, me, foe, foe), isWatched(battle, foe)]).toEqual([false, true]);
    me.spent = freshTurn();
    turnsTo(battle, me, SEE_FOR_ONESELF);
    expect([canSee(battle, me, foe), hasCondition(me, 'blinded'), hasCondition(me, 'deafened')]).toEqual([
      false,
      false,
      false,
    ]);
    expect([made.double?.senses, made.eye, hasCondition(me, 'invisible')]).toEqual([false, undefined, true]);
  });

  it('leave what else blinds its caster as it is', () => {
    const { battle, me } = parted('5.1');
    bring(battle, me, { is: 'blinded' }, { name: 'Dust', by: 'foe' });
    turnsTo(battle, me, SEE_BY_DOUBLE);
    expect(canSee(battle, me, fighterIn(battle, 'foe'))).toBe(true);
    me.spent = freshTurn();
    turnsTo(battle, me, SEE_FOR_ONESELF);
    expect(hasCondition(me, 'blinded')).toBe(true);
  });

  it('hear what is about it where its caster is deaf', () => {
    const { battle, me, foe } = parted('5.2.1');
    bring(battle, me, { is: 'deafened' }, { name: 'Din', by: 'foe' });
    expect(hears(battle, me, foe)).toBe(true);
    endSpell(battle, 'me', 'mislead');
    expect(hears(battle, me, foe)).toBe(false);
  });

  it('are of no use to anybody else', () => {
    const { battle, foe } = parted('5.2.1');
    const friend = structuredClone(foe);
    Object.assign(friend, { id: 'friend', side: 'party', at: at(2, 2) });
    battle.fighters.push(friend);
    expect(canSee(battle, friend, foe)).toBe(false);
  });
});

describe('the invisibility of one that misleads', () => {
  it.each([
    ['5.1', true],
    ['5.2.1', false],
  ] as const)('goes on or not as something of its deals harm, %s', (edition, goesOn) => {
    const { battle, me } = misled(edition, [['foe', dummy(HARDY), 6, 5]]);
    const { gives } = rulesShelf(edition).spellOf('mislead')!;
    expect(gives?.endsOnAct?.includes('harms' as never)).toBe(!goesOn);
    hurt(battle, fighterIn(battle, 'foe'), [{ type: 'fire', amount: 3 }], { by: 'me', name: 'Brand' }, rolls());
    expect(hasCondition(me, 'invisible')).toBe(goesOn);
  });
});
