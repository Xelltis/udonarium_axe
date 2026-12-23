import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const RING = 'ring-of-spell-turning';
const HIGH = [19, 20] as const;
const LOW = [2, 20] as const;

/** A caster and somebody with a ring that turns spells, near enough for any of them. */
function facing(edition: RulesEdition, spells: Record<string, number>, worn: string[] = [RING], tags: string[] = []) {
  const battle: Battle = battleOf(
    [
      ['foe', casterOf(spells, { hp: 200 }), 5, 5],
      ['wearer', withGear(dummy({ hp: 200, tags }), worn, edition), 8, 5],
      ['friend', dummy({ hp: 200 }), 8, 8],
    ],
    { edition }
  );
  return { battle, caster: fighterIn(battle, 'foe'), wearer: fighterIn(battle, 'wearer') };
}

const holds = (one: Fighter, condition: string): boolean => one.effects.some((each) => each.condition === condition);
const lostBy = ({ hp }: Fighter): number => 200 - hp;
const turnedIn = (beats: readonly Beat[]) =>
  beats.flatMap((beat) => (beat.is === 'unmoved' ? [beat.turned ?? null] : []));

describe('a ring that turns spells back, by the 5.1 rules', () => {
  it('has a spell aimed at its wearer alone go at whoever cast it on a 20, and on no other face', () => {
    const cast = (face: number) => {
      const at = facing('5.1', { harm: 6 });
      const faces = Array.from({ length: 14 }, () => [3, 6] as const);
      const order = { key: 'action/spell/harm/6', targets: ['wearer'] };
      const beats = doByHand(at.battle, at.caster, order, rolls(...faces, [face, 20], LOW, LOW, LOW)) ?? [];
      return { turned: turnedIn(beats), lost: [at.wearer, at.caster].map(lostBy), reacted: at.wearer.reacted ?? false };
    };
    expect(cast(20)).toEqual({ turned: [{ by: RING, to: 'foe' }], lost: [0, 42], reacted: false });
    expect(cast(19)).toEqual({ turned: [], lost: [21, 0], reacted: false });
    expect(cast(3)).toEqual({ turned: [], lost: [42, 0], reacted: false });
  });

  it('does nothing about one of an area, nor about one above the seventh level', () => {
    const { battle, caster, wearer } = facing('5.1', { fireball: 3 });
    const beats =
      doByHand(battle, caster, { key: 'action/spell/fireball/3', at: 5 * 20 + 8 }, rolls([20, 20], [20, 20])) ?? [];
    expect(turnedIn(beats)).toEqual([]);
    expect(wearer.maxHp - wearer.hp).toBeGreaterThan(0);
    const high = facing('5.1', { 'dominate-monster': 8 });
    const all = doByHand(
      high.battle,
      high.caster,
      { key: 'action/spell/dominate-monster/8', targets: ['wearer'] },
      rolls([20, 20], [20, 20])
    );
    expect(turnedIn(all ?? [])).toEqual([]);
  });
});

describe('a ring that turns spells back, by the 5.2.1 rules', () => {
  it('has a spell its wearer saves against do nothing, half harm neither, and turns one aimed at it alone back', () => {
    const area = facing('5.2.1', { fireball: 3 });
    const beats = doByHand(area.battle, area.caster, { key: 'action/spell/fireball/3', at: 5 * 20 + 8 }, () => 0.93);
    expect(turnedIn(beats ?? [])).toEqual([null]);
    expect([area.wearer, fighterIn(area.battle, 'friend')].map(lostBy)).toEqual([0, 24]);
    expect(area.wearer.reacted ?? false).toBe(false);
    const alone = facing('5.2.1', { harm: 6 });
    const sent = doByHand(alone.battle, alone.caster, { key: 'action/spell/harm/6', targets: ['wearer'] }, () => 0.93);
    expect(turnedIn(sent ?? [])).toEqual([{ by: RING, to: 'foe' }]);
    expect([alone.wearer.reacted, lostBy(alone.wearer), lostBy(alone.caster) > 0]).toEqual([true, 0, true]);
  });

  it('turns none back with no reaction left, and does nothing where the save fails', () => {
    const spent = facing('5.2.1', { 'hold-person': 2 });
    spent.wearer.reacted = true;
    const order = { key: 'action/spell/hold-person/2', targets: ['wearer'] };
    const beats = doByHand(spent.battle, spent.caster, order, rolls(HIGH, HIGH)) ?? [];
    expect([turnedIn(beats), holds(spent.caster, 'paralyzed')]).toEqual([[null], false]);
    const failed = facing('5.2.1', { 'hold-person': 2 });
    doByHand(failed.battle, failed.caster, order, rolls(LOW, LOW));
    expect(holds(failed.wearer, 'paralyzed')).toBe(true);
  });

  it('turns back a sphere of force and a shape as well, which ask but one save', () => {
    const shaped = facing('5.2.1', { polymorph: 4 });
    const [bear] = handUsesOf(shaped.battle, shaped.caster).filter(({ key }) => /polymorph.4/.test(key));
    const order = { key: bear.key, targets: ['wearer'] };
    const beats = doByHand(shaped.battle, shaped.caster, order, rolls(HIGH, HIGH, LOW));
    expect(turnedIn(beats ?? [])).toEqual([{ by: RING, to: 'foe' }]);
    expect([shaped.wearer.form, shaped.caster.form !== undefined]).toEqual([undefined, true]);
  });
});

describe.each(EDITIONS)('what helps against spells alone, by the %s rules', (edition) => {
  const modes = (worn: string[]): string[] => {
    const { battle, wearer } = facing(edition, {}, worn, ['shield']);
    return [{ spell: true, alone: true }, { spell: true, alone: false }, { magic: true }].map(
      (against) => saveOddsOf(battle, wearer, 'wis', { name: 'x', by: 'foe', ...against }).mode
    );
  };

  it('is no help against magic that is no spell, and helps against an area as its book has it', () => {
    expect(modes([RING])).toEqual(['advantage', edition === '5.1' ? 'plain' : 'advantage', 'plain']);
    expect(modes(['mantle-of-spell-resistance'])).toEqual(['advantage', 'advantage', 'plain']);
    expect(modes(['spellguard-shield'])).toEqual(['advantage', 'advantage', 'advantage']);
  });
});
