import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { takeStep } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { FIRST_AID } from '@axe/domain/rules5e/deed-names';
import { aidOddsOf, giveAid, isDying, mayAid } from '@axe/domain/rules5e/first-aid';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, hurt } from '@axe/domain/rules5e/harm';
import { isKnockedOut } from '@axe/domain/rules5e/knocked-out';
import { OUT_COLD } from '@axe/domain/rules5e/knocking-out';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { facing, handDoes, offered } from '@axe/testing/rules5e-adventurers';
import { dummy, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const KEY = 'action/plain/aid';

function overFallen(edition: RulesEdition): { battle: Battle; me: Fighter; foe: Fighter; friend: Fighter } {
  const faced = facing(dummy({ hp: 30, skills: { medicine: 4 } }), edition);
  const { battle, friend } = faced;
  hurt(battle, friend, [{ type: 'slashing', amount: friend.hp }], { by: 'foe', name: 'Sword' }, rolls());
  return faced;
}

const checksOf = (beats: readonly Beat[]): unknown[] =>
  beats.flatMap((beat) => (beat.is === 'save' ? [[beat.who, beat.ability, beat.dc, beat.made, beat.check]] : []));

describe.each(EDITIONS)('seeing to somebody that lies dying, %s', (edition) => {
  it('takes an action, and a check of medicine against 10', () => {
    const { battle, me, friend } = overFallen(edition);
    expect([isDying(friend), mayAid(battle, me, friend)]).toEqual([true, true]);
    const beats = handDoes(battle, me, FIRST_AID, { targets: ['friend'] }, rolls([6, 20]));
    expect(checksOf(beats)).toEqual([['me', 'wis', 10, true, true]]);
    expect(beats.at(-1)).toEqual({ is: 'steady', who: 'friend' });
    expect([friend.steady, friend.saved, friend.failed, friend.hp]).toEqual([true, undefined, undefined, 0]);
    expect(me.spent.action).toBe(true);
    expect(mayAid(battle, me, friend)).toBe(false);
  });

  it('comes to nothing where the check falls short', () => {
    const { battle, me, friend } = overFallen(edition);
    friend.failed = 1;
    const beats = handDoes(battle, me, FIRST_AID, { targets: ['friend'] }, rolls([5, 20]));
    expect(checksOf(beats)).toEqual([['me', 'wis', 10, false, true]]);
    expect([friend.steady, friend.failed]).toEqual([undefined, 1]);
  });

  it('takes no check with what sees to it for sure', () => {
    const { battle, me, friend } = overFallen(edition);
    expect(giveAid(battle, me, friend, rolls([1, 20]), { isSure: true })).toEqual([{ is: 'steady', who: 'friend' }]);
  });

  it('is offered with nobody to do it to where nobody beside one lies dying, and says how likely it is', () => {
    const { battle, me, friend, foe } = overFallen(edition);
    const [use] = offered(battle, me, FIRST_AID);
    expect(use).toMatchObject({ key: KEY, asks: 'ally', isReady: true });
    expect(aidOddsOf(battle, me).chance).toBeCloseTo(0.75);
    friend.at += 5;
    expect(handUsesOf(battle, me).filter(({ key, isReady }) => key === KEY && isReady)).toEqual([]);
    hurt(battle, foe, [{ type: 'slashing', amount: foe.hp }], { by: 'me', name: 'Sword' }, rolls());
    expect(mayAid(battle, me, foe)).toBe(false);
  });

  it('is what one left to itself does for a friend a step from death, before a blow that does little', () => {
    const { battle, me, friend } = overFallen(edition);
    friend.failed = 2;
    beginTurn(battle, me, rolls());
    const beats = takeStep(battle, me, rolls([15, 20])) ?? [];
    expect(beats).toContainEqual({ is: 'steady', who: 'friend' });
  });

  it('begins the count of death saves over from nothing once whoever was seen to is harmed again', () => {
    const { battle, me, friend } = overFallen(edition);
    friend.failed = 2;
    giveAid(battle, me, friend, rolls([20, 20]));
    const beats = hurt(battle, friend, [{ type: 'fire', amount: 3 }], { by: 'foe', name: 'Fire' }, rolls());
    expect([friend.failed, friend.steady, isDying(friend)]).toEqual([1, undefined, true]);
    expect(beats).toContainEqual({ is: 'deathSave', who: 'friend', saved: 0, failed: 1, made: false });
  });
});

describe('bringing round somebody that was knocked out', () => {
  const knockedOut = (): { battle: Battle; me: Fighter; friend: Fighter } => {
    const faced = facing(dummy({ hp: 30, skills: { medicine: 4 } }));
    faced.friend.hp = 1;
    bring(faced.battle, faced.friend, OUT_COLD.given, { name: OUT_COLD.name, by: 'foe' });
    return faced;
  };

  it('ends what keeps it down where the check is made', () => {
    const { battle, me, friend } = knockedOut();
    expect([isKnockedOut(friend), hasCondition(friend, 'prone'), isDying(friend)]).toEqual([true, true, false]);
    giveAid(battle, me, friend, rolls([2, 20]));
    expect(isKnockedOut(friend)).toBe(true);
    giveAid(battle, me, friend, rolls([12, 20]));
    expect([isKnockedOut(friend), hasCondition(friend, 'unconscious'), isUp(friend)]).toEqual([false, false, true]);
    expect(friend.hp).toBe(1);
  });

  it('is nothing for what only keeps the dying from death', () => {
    const { battle, me, friend } = knockedOut();
    expect(giveAid(battle, me, friend, rolls([20, 20]), { isSure: true })).toEqual([]);
    expect(isKnockedOut(friend)).toBe(true);
  });
});
