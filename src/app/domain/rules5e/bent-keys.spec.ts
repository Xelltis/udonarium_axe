import { bentKeyOf, isSameBent, readBentKey } from '@axe/domain/rules5e/bent-keys';
import { bendsOf, doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { BendWay } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { type Faced, facing, heroOf, knowing } from '@axe/testing/rules5e-adventurers';
import { BENDING_POOL, bendsBy } from '@axe/testing/rules5e-bending';
import { dealtTo, rolls } from '@axe/testing/rules5e-fights';

const POINTS = BENDING_POOL;
const BURNING = 'action/spell/burning-hands/1';

/** A sorcerer that has learnt some ways to bend a spell, at the start of its turn. */
function sorcerer(...ways: BendWay[]): Faced {
  const me = knowing(
    bendsBy(heroOf('sorcerer', 5), ...ways),
    [
      { spell: 'burning-hands', slot: 1, of: 'sorcerer' },
      { spell: 'fire-bolt', of: 'sorcerer' },
    ],
    { 1: 4 }
  );
  const at = facing(me);
  beginTurn(at.battle, at.me, rolls());
  return at;
}

const bends = ({ battle, me }: Faced, key: string) =>
  bendsOf(battle, me, key).map(({ way, turned, isOn, uses }) => [turned?.to ?? way, isOn, uses]);

describe('the key of a use whose spell is bent', () => {
  it('has the ways in the one order, and is read back', () => {
    const key = bentKeyOf(BURNING, ['transmuted:fire:cold', 'quickened']);
    expect(key).toBe(bentKeyOf(BURNING, ['quickened', 'transmuted:fire:cold']));
    expect(readBentKey(key)).toEqual({ base: BURNING, ids: expect.arrayContaining(['quickened']) as string[] });
    expect(bentKeyOf(BURNING, [])).toBe(BURNING);
  });

  it('is of the same spell as one bent otherwise, but not as one that takes another part of the turn', () => {
    expect(isSameBent(BURNING, bentKeyOf(BURNING, ['distant']))).toBe(true);
    expect(isSameBent(BURNING, 'bonus/spell/burning-hands/1~quickened')).toBe(false);
    expect(isSameBent(BURNING, 'action/spell/burning-hands/2')).toBe(false);
  });
});

describe('a hand that bends a spell', () => {
  it('has every way there is to bend one laid out, what it takes with it, and those chosen as they are', () => {
    const at = sorcerer('quickened', 'transmuted');
    expect(bends(at, BURNING)).toEqual(
      expect.arrayContaining([
        ['cold', false, 1],
        ['acid', false, 1],
      ])
    );
    const quick = handUsesOf(at.battle, at.me).find(({ key }) => key.endsWith('~quickened'));
    expect(quick).toMatchObject({ as: 'bonus', name: 'burning-hands', isReady: true });
    expect(bends(at, quick!.key)).toContainEqual(['quickened', true, 2]);
  });

  it('casts it bent, and pays for that', () => {
    const at = sorcerer('transmuted', 'quickened');
    const key = bentKeyOf(BURNING, ['transmuted:fire:cold']);
    const beats = doByHand(at.battle, at.me, { key, at: at.foe.at }, rolls());
    expect(beats?.flatMap((one) => (one.is === 'bends' ? [one.name] : []))).toEqual(['Transmuted Spell']);
    expect(Object.keys(dealtTo(beats ?? [], 'foe'))).toEqual(['cold']);
    expect(at.me.used[POINTS]).toBe(1);
  });

  it('cannot bend it in a way it has not learnt, nor with no points left', () => {
    const at = sorcerer('transmuted', 'quickened');
    expect(doByHand(at.battle, at.me, { key: bentKeyOf(BURNING, ['distant']), at: at.foe.at }, rolls())).toBeNull();
    at.me.used[POINTS] = 5;
    expect(bends(at, BURNING)).toEqual([]);
    const cold = bentKeyOf(BURNING, ['transmuted:fire:cold']);
    expect(doByHand(at.battle, at.me, { key: cold, at: at.foe.at }, rolls())).toBeNull();
  });
});
