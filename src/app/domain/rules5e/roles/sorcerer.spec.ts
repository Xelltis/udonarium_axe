import type { Beat } from '@axe/domain/rules5e/battle';
import { slotsOfLevelLeft } from '@axe/domain/rules5e/blows';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import type { AttackAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { usesLeftOf } from '@axe/domain/rules5e/stores';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { askedBy, type Faced, facing, handDoes, heroOf, knowing, offered } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';

const POINTS = 'Sorcery Points';
/** What the sorcerer of the tests knows: two of its calling, and one out of the list of another. */
const KNOWN = [
  { spell: 'fire-bolt', of: 'sorcerer' },
  { spell: 'burning-hands', slot: 1, of: 'sorcerer' },
  { spell: 'sacred-flame' },
];

const BRAND: AttackAction = {
  kind: 'attack',
  name: 'Brand',
  text: '',
  to: 'melee',
  bonus: 5,
  reach: 5,
  hit: { damage: [{ dice: '1d6', type: 'fire' }] },
};

/** A sorcerer of a level as its turn has begun, a foe before it. */
function sorcerer(edition: RulesEdition, level: number, slots: Record<string, number> = { 1: 4 }): Faced {
  const at = facing(knowing(heroOf('sorcerer', level, edition), KNOWN, slots), edition);
  beginTurn(at.battle, at.me, rolls());
  return at;
}

const castOf = ({ battle, me }: Faced, spell: string) =>
  usesOf(battle, me, 'action').find(({ cast }) => cast?.spell.id === spell)?.cast;

const ready = ({ battle, me }: Faced, name: string): boolean =>
  offered(battle, me, name).some(({ isReady }) => isReady);

const turnOver = (at: Faced): void => void beginTurn(at.battle, at.me, rolls());

const burns = (at: Faced, draw: Draw): Beat[] => handDoes(at.battle, at.me, 'burning-hands', { at: at.foe.at }, draw);

describe('Innate Sorcery', () => {
  it('makes the spells of its calling harder to resist and surer to hit for a minute, and no others', () => {
    const at = sorcerer('5.2.1', 1);
    const before = castOf(at, 'burning-hands')?.dc ?? 0;
    handDoes(at.battle, at.me, 'Innate Sorcery');
    expect(castOf(at, 'burning-hands')?.dc).toBe(before + 1);
    expect(castOf(at, 'sacred-flame')?.dc).toBe(before);
    const beats = handDoes(at.battle, at.me, 'fire-bolt', { targets: ['foe'] }, rolls([2, 20], [19, 20], [3, 10]));
    expect(beats.some((one) => one.is === 'attack' && one.hit)).toBe(true);
    expect(at.me.effects.find(({ name }) => name === 'Innate Sorcery')).toMatchObject({ turns: 10 });
  });

  it('is there twice, and once more for two points each time from level 7', () => {
    const at = sorcerer('5.2.1', 7);
    expect(ready(at, 'Sorcery Incarnate')).toBe(false);
    at.me.used['Innate Sorcery'] = 2;
    expect([ready(at, 'Innate Sorcery'), ready(at, 'Sorcery Incarnate')]).toEqual([false, true]);
    handDoes(at.battle, at.me, 'Sorcery Incarnate');
    expect([usesLeftOf(at.me, POINTS), ready(at, 'Innate Sorcery')]).toEqual([5, true]);
    expect(at.me.spent.bonus ?? false).toBe(false);
  });
});

describe('Font of Magic', () => {
  it('turns a slot into as many points as its level, no more than the sorcerer may have', () => {
    const at = sorcerer('5.2.1', 5, { 1: 4, 3: 2 });
    expect(ready(at, 'Font of Magic (Points)')).toBe(false);
    at.me.used[POINTS] = 5;
    handDoes(at.battle, at.me, 'Font of Magic (Points)', {}, rolls(), ({ slot }) => slot === 3);
    expect([usesLeftOf(at.me, POINTS), slotsOfLevelLeft(at.me, 3)]).toEqual([3, 1]);
    expect(at.me.spent.bonus ?? false).toBe(false);
  });

  it('takes the bonus action for it by the older rules', () => {
    const at = sorcerer('5.1', 5);
    at.me.used[POINTS] = 5;
    handDoes(at.battle, at.me, 'Font of Magic (Points)');
    expect(at.me.spent.bonus).toBe(true);
  });

  it('turns points into a slot that a long rest takes away', () => {
    const at = sorcerer('5.2.1', 5, { 1: 4, 2: 3, 3: 2 });
    handDoes(at.battle, at.me, 'Font of Magic (Spell Slot)', {}, rolls(), ({ slot }) => slot === 3);
    expect([usesLeftOf(at.me, POINTS), slotsOfLevelLeft(at.me, 3), at.me.spent.bonus]).toEqual([0, 3, true]);
    restLong(at.me, '5.2.1');
    expect([usesLeftOf(at.me, POINTS), slotsOfLevelLeft(at.me, 3)]).toEqual([5, 2]);
  });

  it.each<[RulesEdition, number, number[]]>([
    ['5.2.1', 2, [1]],
    ['5.2.1', 6, [1, 2, 3]],
    ['5.2.1', 9, [1, 2, 3, 4, 5]],
    ['5.1', 6, [1, 2, 3, 4]],
    ['5.1', 7, [1, 2, 3, 4, 5]],
  ])('makes by %s at level %i the slots that its points and its level let it', (edition, level, slots) => {
    const at = facing(heroOf('sorcerer', level, edition), edition);
    beginTurn(at.battle, at.me, rolls());
    const made = usesOf(at.battle, at.me, 'bonus').filter(({ action }) => action.name === 'Font of Magic (Spell Slot)');
    expect(made.map(({ trade }) => trade?.slot)).toEqual(slots);
    handDoes(at.battle, at.me, 'Font of Magic (Spell Slot)', {}, rolls(), ({ slot }) => slot === slots.at(-1));
    expect(usesOf(at.battle, at.me, 'action').some(({ cast }) => cast?.slot === slots.at(-1))).toBe(true);
  });
});

describe('Sorcerous Restoration', () => {
  it('gives back at a short rest half the level in points, once a day', () => {
    const at = sorcerer('5.2.1', 7);
    at.me.used[POINTS] = 7;
    restShort(at.me, rolls());
    expect(usesLeftOf(at.me, POINTS)).toBe(3);
    restShort(at.me, rolls());
    expect(usesLeftOf(at.me, POINTS)).toBe(3);
  });

  it('is kept for later where hardly a point is spent', () => {
    const at = sorcerer('5.2.1', 10);
    at.me.used[POINTS] = 1;
    restShort(at.me, rolls());
    expect([usesLeftOf(at.me, POINTS), at.me.used['Sorcerous Restoration'] ?? 0]).toEqual([9, 0]);
  });

  it('gives four points back at every short rest at level 20 by the older rules', () => {
    const at = sorcerer('5.1', 20);
    at.me.used[POINTS] = 10;
    restShort(at.me, rolls());
    restShort(at.me, rolls());
    expect(usesLeftOf(at.me, POINTS)).toBe(18);
  });
});

describe('the wings of a sorcerer', () => {
  it('last an hour by the newer rules, are put away for nothing, and come back for three points', () => {
    const at = sorcerer('5.2.1', 14);
    expect(ready(at, 'Dragon Wings (Sorcery Points)')).toBe(false);
    handDoes(at.battle, at.me, 'Dragon Wings');
    expect(speedOf(at.battle, at.me)).toBe(60);
    handDoes(at.battle, at.me, 'Dismiss Dragon Wings');
    expect(speedOf(at.battle, at.me)).toBe(30);
    handDoes(at.battle, at.me, 'Dragon Wings (Sorcery Points)');
    turnOver(at);
    expect([usesLeftOf(at.me, POINTS), ready(at, 'Dragon Wings')]).toEqual([11, true]);
  });

  it('come and go with a bonus action by the older rules, as often as it likes', () => {
    const at = sorcerer('5.1', 14);
    expect(at.me.creature.speed.fly).toBeUndefined();
    handDoes(at.battle, at.me, 'Dragon Wings');
    expect([at.me.effects.some(({ boon }) => boon?.fly === 'speed'), at.me.spent.bonus]).toEqual([true, true]);
    turnOver(at);
    handDoes(at.battle, at.me, 'Dismiss Dragon Wings');
    expect([at.me.effects.some(({ boon }) => boon?.fly), at.me.spent.bonus]).toEqual([false, true]);
    turnOver(at);
    expect(ready(at, 'Dragon Wings')).toBe(true);
  });
});

describe('Elemental Affinity by the older rules', () => {
  it('is asked about as the sorcerer casts what deals fire', () => {
    const at = sorcerer('5.1', 6);
    const { about, options } = askedBy(at.battle, () => burns(at, rolls([1, 6], [1, 6], [1, 6], [10, 20])));
    expect(about).toEqual({ is: 'casts', who: 'me', name: 'Burning Hands', level: 1 });
    expect(options).toEqual([{ id: 'Elemental Affinity', name: 'Elemental Affinity', left: 6 }]);
  });

  it('is bought for a point against a foe that deals fire, and lasts an hour', () => {
    const at = facing(knowing(heroOf('sorcerer', 6, '5.1'), KNOWN, { 1: 4 }), '5.1', {
      actions: [BRAND],
    });
    beginTurn(at.battle, at.me, rolls());
    burns(at, rolls([4, 6], [4, 6], [4, 6], [10, 20]));
    const gained = at.me.effects.find(({ name }) => name === 'Elemental Affinity');
    expect(gained).toMatchObject({ until: 'hour', boon: { resists: ['fire'] } });
    expect(at.me.used[POINTS]).toBe(1);
    turnOver(at);
    burns(at, rolls([4, 6], [4, 6], [4, 6], [10, 20]));
    expect(at.me.used[POINTS]).toBe(1);
  });

  it('is not there for a spell that deals no fire', () => {
    const at = facing(knowing(heroOf('sorcerer', 6, '5.1'), KNOWN, { 1: 4 }), '5.1', { actions: [BRAND] });
    beginTurn(at.battle, at.me, rolls());
    handDoes(at.battle, at.me, 'sacred-flame', { targets: ['foe'] }, rolls([10, 20], [5, 8], [5, 8]));
    expect(at.me.used[POINTS] ?? 0).toBe(0);
  });

  it('is left alone by itself against one that deals none', () => {
    const at = sorcerer('5.1', 6);
    burns(at, rolls([4, 6], [4, 6], [4, 6], [10, 20]));
    expect(at.me.used[POINTS] ?? 0).toBe(0);
  });
});
