import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn, winnerOf } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { takeStep } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { doByHand, HAND_UNHOLD, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { die, hurt } from '@axe/domain/rules5e/harm';
import { GO_BACK, GO_HOME, POSSESS } from '@axe/domain/rules5e/jar-bodies';
import { isInJar, isSoulInJar, jarIdOf, jarOf, leftBodyOf, mayEnter } from '@axe/domain/rules5e/magic-jar';
import { isPossessed } from '@axe/domain/rules5e/possessing';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { thingIn } from '@axe/domain/rules5e/struck-things';
import { tendingOf } from '@axe/domain/rules5e/tending-aside';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { GridType } from '@axe/domain/tabletop/grid-type';
import {
  battleOf,
  casterOf,
  dummy,
  fighterIn,
  fightOut,
  rolls,
  rulesShelf,
  seededDraw,
} from '@axe/testing/rules5e-fights';
import { castJar, flits, housed, type Jarred, jarred } from '@axe/testing/rules5e-jars';
import { HIT, ONE, TWENTY } from '@axe/testing/rules5e-met';

const EDITIONS = ['5.1', '5.2.1'] as const;

function dealt(battle: Battle, target: Fighter, amount: number): Beat[] {
  const harm = [{ type: 'fire', amount, thrown: { dice: '', faces: [], total: amount } }] as never;
  return hurt(battle, target, harm, { by: 'friend', name: 'x' }, rolls());
}

/** A ground whose corners are farther from each other than a soul goes, and the cells of two of those. */
const wide = { ground: openGround(30, 30) };
const HERE = 0;
const FAR_OFF = 29 * 30 + 29;

/** The names of what somebody is told its hand may do. */
function handed(battle: Battle, who: Fighter): string[] {
  battle.turn = who.id;
  return handUsesOf(battle, who)
    .filter(({ isReady }) => isReady)
    .map(({ key }) => key);
}

describe.each(EDITIONS)('what becomes of a soul out of its body, by the rules of %s', (edition) => {
  describe('as the spell ends', () => {
    it('is in its own body again where the container is broken, and so is the soul of whose body it was in', () => {
      const { battle, soul, foe, left } = housed(edition);
      soul.hp = 9;
      jarOf(battle, soul)!.jar!.hp = 0;
      const beats = settleStanding(battle, rolls());
      expect(beats).toContainEqual({ is: 'soul', who: 'soul', does: 'breaks' });
      expect([soul.dead, soul.outside, soul.hp, soul.at]).toEqual([undefined, undefined, 41, left.at]);
      expect([foe.dead, foe.gone, foe.hp, isInJar(foe)]).toEqual([undefined, undefined, 9, false]);
      expect(battle.standing).toEqual([]);
    });

    it('dies where its body is dead or farther off than a hundred feet', () => {
      const far = jarred(edition, wide);
      far.left.at = FAR_OFF;
      far.soul.at = HERE;
      jarOf(far.battle, far.soul)!.jar!.hp = 0;
      expect(settleStanding(far.battle, rolls())).toContainEqual({ is: 'dead', who: 'soul' });
      const dead = jarred(edition);
      die(dead.battle, dead.left, rolls());
      jarOf(dead.battle, dead.soul)!.jar!.hp = 0;
      expect(settleStanding(dead.battle, rolls())).toContainEqual({ is: 'dead', who: 'soul' });
      expect([far.soul.dead, dead.soul.dead]).toEqual([true, true]);
    });

    it('is the death of one whose own body is too far off from the container it is in', () => {
      const { battle, soul, foe } = housed(edition, wide);
      soul.at = FAR_OFF;
      foe.at = HERE;
      jarOf(battle, soul)!.jar!.hp = 0;
      settleStanding(battle, rolls());
      expect(foe.dead).toBe(true);
    });

    it('is the death of a foe whose own body lies fallen, as it would be of any foe', () => {
      const { battle, soul, foe } = housed(edition);
      dealt(battle, soul, 30);
      expect([soul.hp, foe.dead]).toEqual([0, undefined]);
      jarOf(battle, soul)!.jar!.hp = 0;
      settleStanding(battle, rolls());
      expect([foe.dead, soul.dead, soul.hp]).toEqual([true, undefined, 41]);
    });

    it('leaves no container behind that nobody is to come back to', () => {
      const { battle, soul } = jarred(edition);
      const jar = jarOf(battle, soul)!;
      flits(battle, soul, GO_HOME, []);
      battle.standing.push(jar);
      settleStanding(battle, rolls());
      expect(battle.standing).toEqual([]);
    });

    it('comes of a spell that dispels magic, on the container, on the body left behind or on the body it is in', () => {
      for (const on of ['jar', 'left', 'soul'] as const) {
        const at = housed(edition, { friend: casterOf({ 'dispel-magic': 6 }) });
        const target = on === 'jar' ? jarIdOf('soul') : on === 'left' ? at.left.id : 'soul';
        const { battle, friend, soul } = at;
        battle.turn = 'friend';
        friend.spent = freshTurn();
        const use = usesOf(battle, friend, 'action').find(({ cast }) => cast?.spell.id === 'dispel-magic');
        perform(battle, friend, use!, { targets: [target] }, rolls(TWENTY, TWENTY));
        settleStanding(battle, rolls());
        expect([on, soul.outside]).toEqual([on, undefined]);
      }
    });
  });

  describe('as a body dies', () => {
    it('takes the one it was of with it, and the soul in it back to the container on a save of charisma', () => {
      const { battle, soul, foe } = housed(edition);
      const harm = [{ type: 'fire', amount: 99, thrown: { dice: '', faces: [], total: 99 } }] as never;
      const beats = hurt(battle, soul, harm, { by: 'friend', name: 'x' }, rolls(TWENTY));
      expect(beats).toContainEqual({ is: 'dead', who: 'foe' });
      expect(beats).toContainEqual({ is: 'soul', who: 'soul', does: 'returns' });
      expect([foe.dead, foe.at, soul.dead, isSoulInJar(soul), soul.at]).toEqual([
        true,
        5 * 20 + 8,
        undefined,
        true,
        5 * 20 + 5,
      ]);
    });

    it('is the death of the soul in it where that fails the save, or where the container is too far off', () => {
      const failed = housed(edition);
      die(failed.battle, failed.soul, rolls(ONE));
      const far = housed(edition, wide);
      far.soul.at = FAR_OFF;
      far.foe.at = HERE;
      die(far.battle, far.soul, rolls(TWENTY));
      for (const { battle, soul, foe } of [failed, far]) {
        expect([foe.dead, soul.dead, soul.outside, jarOf(battle, soul)]).toEqual([true, true, undefined, undefined]);
      }
    });

    it('goes on dying as anybody of its side does first', () => {
      const { battle, soul, foe } = housed(edition);
      dealt(battle, soul, 30);
      expect([soul.hp, soul.dead, foe.dead]).toEqual([0, undefined, undefined]);
      beginTurn(battle, soul, rolls(ONE));
      expect(foe.dead).toBeUndefined();
      beginTurn(battle, soul, rolls(ONE, TWENTY));
      expect([foe.dead, isSoulInJar(soul)]).toEqual([true, true]);
    });
  });

  describe('on its turns', () => {
    it('is there in the container for its own turn alone, and does nothing there but go out of it', () => {
      const { battle, soul } = jarred(edition);
      beginTurn(battle, soul, rolls());
      expect(soul.gone).toBeUndefined();
      expect(handed(battle, soul)).toEqual([`action/deed/${POSSESS}`, `action/deed/${GO_HOME}`]);
      expect(handReach(battle, soul).cells).toEqual([]);
      expect(doByHand(battle, soul, { key: 'action/plain/dodge' }, rolls())).toBeNull();
      endTurn(battle, soul, rolls());
      expect(soul.gone).toBe(true);
    });

    it('may let go of what it concentrates on there', () => {
      const { battle, soul } = jarred(edition);
      beginTurn(battle, soul, rolls());
      soul.holding = 'bless';
      expect(handed(battle, soul)).toContain(HAND_UNHOLD);
    });

    it('may be turned on anybody it sees near enough who is a humanoid, of whatever side', () => {
      const { battle, soul } = jarred(edition, { foe: { type: 'beast' } });
      beginTurn(battle, soul, rolls());
      const { key } = handUsesOf(battle, soul).find(({ name }) => name === POSSESS)!;
      expect(prospectsOf(battle, soul, key, handReach(battle, soul)).map(({ who }) => who)).toEqual(['friend']);
    });

    it('does nothing in the body of another to one warded from possession', () => {
      for (const ward of ['protection-from-evil-and-good', 'magic-circle']) {
        const { battle, soul, foe } = jarred(edition);
        foe.effects.push({ name: ward, from: 'friend' });
        flits(battle, soul, POSSESS, ['foe'], ONE);
        expect(isSoulInJar(soul)).toBe(true);
      }
    });

    it('does nothing either to one who stands in a circle of magic, whatever that is drawn against', () => {
      const { battle, soul, foe } = jarred(edition);
      const { jar: _, ...left } = jarOf(battle, soul)!;
      battle.standing.push({ ...left, spell: 'magic-circle', from: 'friend', cells: [foe.at], kinds: ['undead'] });
      flits(battle, soul, POSSESS, ['foe'], ONE);
      expect(isSoulInJar(soul)).toBe(true);
    });

    it('does nothing to one another has the use of the body of already', () => {
      const { battle, soul, foe } = jarred(edition);
      foe.effects.push({ name: 'Possession', from: 'friend', rides: true });
      expect([isPossessed(foe), mayEnter(battle, soul, foe)]).toEqual([true, false]);
    });

    it('does nothing to one whose soul is in a body not its own', () => {
      const { battle, soul, friend } = housed(edition);
      expect([mayEnter(battle, friend, soul), mayEnter(battle, soul, friend)]).toEqual([false, true]);
    });

    it('goes no farther than a hundred feet from the container, there or back', () => {
      const { battle, soul, foe } = housed(edition, wide);
      soul.at = FAR_OFF;
      foe.at = HERE;
      beginTurn(battle, soul, rolls());
      expect(handed(battle, soul)).not.toContain(`action/deed/${GO_BACK}`);
    });

    it('goes home out of the container to a body that is alive and no farther off than that alone', () => {
      const { battle, soul, left } = jarred(edition, wide);
      const isOffered = (): boolean => {
        beginTurn(battle, soul, rolls());
        return handed(battle, soul).includes(`action/deed/${GO_HOME}`);
      };
      expect(isOffered()).toBe(true);
      const { at } = left;
      left.at = FAR_OFF;
      expect(isOffered()).toBe(false);
      Object.assign(left, { at, dead: true, hp: 0 });
      expect(isOffered()).toBe(false);
    });

    it('acts in the body it is in, and the one whose body that is does nothing', () => {
      const { battle, soul, foe, friend } = housed(edition);
      beginTurn(battle, soul, rolls());
      friend.side = 'foes';
      friend.at = soul.at + 1;
      const beats = doByHand(battle, soul, { key: 'action/blow/Club', targets: ['friend'] }, rolls(HIT));
      expect(beats?.some(({ is }) => is === 'hurt')).toBe(true);
      beginTurn(battle, foe, rolls());
      expect([usesOf(battle, foe, 'action'), foe.gone, takeStep(battle, foe, rolls())]).toEqual([[], true, null]);
    });
  });

  describe('by itself', () => {
    it('goes into the body of a foe, and home where none of them is a humanoid', () => {
      const one = jarred(edition);
      beginTurn(one.battle, one.soul, rolls());
      takeStep(one.battle, one.soul, rolls(ONE));
      expect(one.soul.outside?.host).toBe('foe');
      const other = jarred(edition, { foe: { type: 'beast' } });
      beginTurn(other.battle, other.soul, rolls());
      takeStep(other.battle, other.soul, rolls());
      expect(other.soul.outside).toBeUndefined();
    });

    it('goes home out of the container once the fight is over, unless its body lies fallen', () => {
      const { battle, soul, left } = jarred(edition);
      expect(tendingOf(battle, soul)).toEqual({ key: `action/deed/${GO_HOME}` });
      left.hp = 0;
      expect(tendingOf(battle, soul)).toBeNull();
      const at = housed(edition);
      expect(tendingOf(at.battle, at.soul)?.key).not.toBe(`action/deed/${GO_BACK}`);
    });

    it('goes back into the container out of a body that is about to die', () => {
      const { battle, soul } = housed(edition, { friend: { type: 'beast' } });
      const foe = fighterIn(battle, 'friend');
      foe.side = 'foes';
      soul.hp = 7;
      beginTurn(battle, soul, rolls());
      takeStep(battle, soul, rolls());
      expect(isSoulInJar(soul)).toBe(true);
    });

    /** What the soul does in a fight fought out by itself, by the seed of it, and whether that came to its end. */
    const fought = (seed: number): { went: string[]; isOver: boolean } => {
      const wizard = adventurerOf('wizard', 11, edition, { spells: rulesShelf(edition).spells, seed: `${seed}` });
      const bandit = rulesShelf(edition).monster('bandit');
      const battle = battleOf(
        [
          ['m', casterOf({ 'magic-jar': 6 }, { hp: wizard.hp, scores: wizard.scores }), 5, 5],
          ['fighter', dummy({ hp: 60 }), 6, 5],
          ...[8, 9, 10, 11].map((col) => [`foe${col}`, bandit, col, 5] as const),
        ],
        { edition }
      );
      castJar(battle, fighterIn(battle, 'm'));
      const beats = fightOut(battle, seededDraw(seed), 60);
      const went = beats.flatMap((beat) => (beat.is === 'soul' ? [beat.does] : []));
      return { went, isOver: winnerOf(battle) !== null };
    };

    it.each([2, 3, 4])('sees a fight through to its end in the body of one of those, by seed %i', (seed) => {
      const { went, isOver } = fought(seed);
      expect([went.includes('takes'), isOver]).toEqual([true, true]);
    });

    it('sees one through to its end home again where all of them hold out', () => {
      const { went, isOver } = fought(1);
      expect([went.includes('takes'), went.includes('home'), isOver]).toEqual([false, true, true]);
    });
  });

  it('keeps its side in a fight in the container, as long as it has a body to go to', () => {
    const { battle, soul, foe, friend, left } = jarred(edition);
    friend.dead = true;
    friend.hp = 0;
    expect(winnerOf(battle)).toBeNull();
    left.hp = 0;
    expect(winnerOf(battle)).toBeNull();
    foe.inured = [{ name: POSSESS, by: soul.id }];
    expect(winnerOf(battle)).toBe('foes');
  });

  it('has won where the last of its foes is in the container for it', () => {
    const { battle } = housed(edition);
    expect(winnerOf(battle)).toBe('party');
  });

  it.each([GridType.NONE, GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'goes a hundred feet and no farther out of the container over the cells of a board of any grid, %i',
    (type) => {
      const open = openGround(30, 30);
      const ground = { ...open, grid: { ...open.grid, type } };
      const inReach = (col: number): string[] => {
        const { battle, soul } = jarred(edition, { ground, foeAt: [col, 5], friend: { type: 'beast' } });
        beginTurn(battle, soul, rolls());
        const { key } = handUsesOf(battle, soul).find(({ name }) => name === POSSESS)!;
        return prospectsOf(battle, soul, key, handReach(battle, soul)).map(({ who }) => who);
      };
      expect([inReach(25), inReach(26)]).toEqual([['foe'], []]);
    }
  );

  it('is struck as a thing where it stands, whose end is that of the spell', () => {
    const { battle, soul, foe }: Jarred = jarred(edition);
    foe.at = soul.at + 1;
    const id = jarIdOf('soul');
    expect(thingIn(battle, id)).toMatchObject({ hp: 5, ac: 13, of: 'soul', isPlain: false });
    battle.turn = 'foe';
    foe.spent = freshTurn();
    const club = usesOf(battle, foe, 'action').find(({ action }) => action.name === 'Club')!;
    const beats = perform(battle, foe, club, { targets: [id] }, rolls(HIT, [6, 6]));
    beats.push(...settleStanding(battle, rolls()));
    expect(beats).toContainEqual({ is: 'soul', who: 'soul', does: 'breaks' });
    expect([soul.outside, soul.gone]).toEqual([undefined, undefined]);
  });

  it('leaves the body with nobody in it unable to act where all magic is stilled, and the soul where it is', () => {
    const { battle, soul, left, friend } = jarred(edition, { friend: casterOf({ 'antimagic-field': 8 }) });
    battle.turn = 'friend';
    friend.spent = freshTurn();
    const use = usesOf(battle, friend, 'action').find(({ cast }) => cast?.spell.id === 'antimagic-field');
    perform(battle, friend, use!, {}, rolls());
    settleStanding(battle, rolls());
    expect([left.stilled, hasCondition(left, 'incapacitated'), isSoulInJar(soul)]).toEqual([true, true, true]);
  });

  it('is not cast by one whose soul is out of its body already', () => {
    const { battle, soul } = housed(edition);
    const key = asideUsesOf(battle, soul).find(({ name, isReady }) => isReady && name === 'magic-jar')?.key;
    expect(key && doAside(battle, soul, { key }, rolls())).toBeFalsy();
    expect(leftBodyOf(battle, soul)).toBeDefined();
  });
});
