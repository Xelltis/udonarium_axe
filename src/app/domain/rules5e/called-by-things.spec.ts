import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { countLeft, heldThingsOf } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { getOn, mayLead } from '@axe/domain/rules5e/riding';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { battleOf, dummy, fighterIn, rolls, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const NEAR = 5 * 20 + 6;

/** One with something that calls somebody up has used it, a foe well away. */
function having(id: string, edition: RulesEdition, draw: Draw = seededDraw(3), role: AdventurerRole = 'fighter') {
  const { spells } = rulesShelf(edition);
  const own = withGear(adventurerOf(role, 9, edition, { spells, seed: 'calls' }), [id], edition);
  const battle = battleOf(
    [
      ['me', own, 5, 5],
      ['foe', dummy({ hp: 500 }), 15, 15],
    ],
    { edition }
  );
  const me = fighterIn(battle, 'me');
  me.grip = [];
  const { asks } = handUsesOf(battle, me).find(({ key }) => key === `action/spell/${id}/0`) ?? {};
  const aim = asks === 'places' ? { points: [NEAR] } : { at: NEAR };
  const beats = doByHand(battle, me, { key: `action/spell/${id}/0`, ...aim }, draw) ?? [];
  const come = battle.fighters.filter(({ called }) => called !== undefined);
  return { battle, me, foe: fighterIn(battle, 'foe'), beats, come };
}

const sendings = (battle: Battle, me: Fighter): string[] =>
  handUsesOf(battle, me)
    .filter(({ key, isReady }) => isReady && key.includes('Dismiss the Effect'))
    .map(({ key }) => key);
const isThere = (one: Fighter): boolean => !one.dead;

describe.each(EDITIONS)('what is called up, sent away before its time, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';

  it('goes back to being a staff with a bonus action', () => {
    const { battle, me, come } = having('staff-of-the-python', edition, undefined, 'druid');
    const [key] = sendings(battle, me);
    expect(key).toMatch(/^bonus\//);
    const staff = heldThingsOf(me)[0];
    expect(countLeft(battle, me, staff)).toBe(0);
    doByHand(battle, me, { key, targets: [come[0].id] }, rolls());
    expect([isThere(come[0]), battle.gearCame]).toEqual([false, undefined]);
    expect(battle.dropped).toEqual([{ who: 'me', name: staff, at: come[0].at }]);
  });

  it('is a figurine again with an action, for one who touches it alone', () => {
    const { battle, me, come } = having('figurine-of-the-bronze-griffon', edition);
    me.spent.action = false;
    expect(mayLead(come[0], me)).toBe(true);
    me.at = come[0].at - 3;
    expect(sendings(battle, me)).toEqual([]);
    me.at = come[0].at - 1;
    const [key] = sendings(battle, me);
    expect(key).toMatch(/^action\//);
    doByHand(battle, me, { key, targets: [come[0].id] }, rolls());
    expect(isThere(come[0])).toBe(false);
  });

  it('lets an elemental be sent off by the newer book, and by the older turns on whoever lets it go', () => {
    const { battle, me, come } = having('stone-of-controlling-earth-elementals', edition);
    expect(sendings(battle, me).map((key) => key.split('/')[0])).toEqual(isOlder ? [] : ['bonus']);
    expect(come[0].effects.some(({ turnsOn }) => turnsOn === true)).toBe(isOlder);
    expect(come[0].follows).toBe(isOlder ? undefined : true);
  });
});

describe.each(EDITIONS)('a horn of Valhalla, by the %s rules', (edition) => {
  it('has those it calls attack whoever blows it with no right to', () => {
    const sidesOf = (role: AdventurerRole) =>
      new Set(having('iron-horn-of-valhalla', edition, undefined, role).come.map(({ side }) => side));
    expect([[...sidesOf('fighter')], [...sidesOf('wizard')]]).toEqual([['party'], ['foes']]);
    const { come, beats } = having('iron-horn-of-valhalla', edition, undefined, 'wizard');
    expect(come.every(({ calledBy, effects }) => calledBy === undefined && effects[0].binds === true)).toBe(true);
    expect(beats.filter(({ is }) => is === 'turnOn')).toHaveLength(come.length);
  });
});

describe.each(EDITIONS)('the figurines that are more than their beasts, by the %s rules', (edition) => {
  const isOlder = edition === '5.1';
  const STEED = 'figurine-of-the-obsidian-steed';

  it('make a dog that is clever, speaks, and sees what others do not', () => {
    const { come } = having('figurine-of-the-onyx-dog', edition);
    const [dog] = come;
    expect([dog.creature.scores[3], dog.creature.tongues]).toEqual([8, ['Common']]);
    expect(dog.creature.senses).toMatchObject(isOlder ? { darkvision: 60 } : { blindsight: 60 });
    const seesUnseen = dog.creature.traits?.some(({ boon }) => boon?.seesInvisible === 60);
    expect(seesUnseen ?? false).toBe(isOlder);
  });

  it('make a steed that only defends itself, and heeds nobody one time in ten', () => {
    const mild = having(STEED, edition, () => 0.105);
    expect(mild.come[0].effects.some(({ boon }) => boon?.unruly)).toBe(false);
    expect(mayLead(mild.come[0], mild.me)).toBe(true);
    mild.me.spent.action = false;
    mild.me.at = mild.come[0].at - 1;
    expect(sendings(mild.battle, mild.me)).toHaveLength(1);
    const wild = having(STEED, edition, () => 0.095);
    expect(wild.beats).toContainEqual({ is: 'unruly', who: wild.come[0].id });
    wild.me.spent.action = false;
    wild.me.at = wild.come[0].at - 1;
    expect([sendings(wild.battle, wild.me), mayLead(wild.come[0], wild.me)]).toEqual([[], false]);
  });

  it('has such a steed take whoever gets on it off with it', () => {
    const { battle, me, come } = having(STEED, edition, () => 0.095);
    me.at = come[0].at - 1;
    const beats: Beat[] = getOn(battle, me, come[0], true, rolls());
    expect(beats.some(({ is }) => is === 'mounts')).toBe(true);
    expect([me.gone !== undefined, isThere(come[0]), me.riding]).toEqual([true, false, undefined]);
  });
});
