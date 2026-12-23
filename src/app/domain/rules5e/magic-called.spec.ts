import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Beat } from '@axe/domain/rules5e/battle';
import { RARITIES } from '@axe/domain/rules5e/gear-kit';
import { heldThingsOf } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { CALLING_GEAR, CALLING_GEMS, CALLING_THINGS, spellOfItem } from '@axe/domain/rules5e/magic-called';
import { gearOf, gearRefusal, magicItemOf, potionsOf, withGear } from '@axe/domain/rules5e/magic-items';
import { type Creature, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rulesShelf, seededDraw } from '@axe/testing/rules5e-fights';

const hero = (role: AdventurerRole, level = 3, edition: RulesEdition = '5.2.1'): Creature =>
  adventurerOf(role, level, edition);
const NEAR = 5 * 20 + 6;

/** A fight one with something on begins, a foe well away, and what comes of using the thing beside them. */
function called(worn: string[], pouch: Record<string, number>, key: string, edition: RulesEdition = '5.2.1') {
  const battle = battleOf(
    [
      ['me', withGear(hero('fighter', 5, edition), worn, edition), 5, 5],
      ['foe', dummy(), 15, 15],
    ],
    { edition, pouch }
  );
  const me = fighterIn(battle, 'me');
  me.grip = heldThingsOf(me);
  const isSeveral = handUsesOf(battle, me).find((use) => use.key === key)?.asks === 'places';
  const beats = doByHand(battle, me, { key, ...(isSeveral ? { points: [NEAR] } : { at: NEAR }) }, seededDraw(1)) ?? [];
  const summons = beats.filter((beat): beat is Extract<Beat, { is: 'summon' }> => beat.is === 'summon');
  const come = battle.fighters.filter(({ calledBy }) => calledBy === 'me');
  return { battle, me, summons, come };
}

describe('the things that call a creature up', () => {
  it('call one the books of each edition have, as a spell only they cast', () => {
    expect(CALLING_THINGS).toEqual([...Object.keys(CALLING_GEMS), ...Object.keys(CALLING_GEAR)]);
    for (const edition of RULES_EDITIONS) {
      const { monster, spellOf } = rulesShelf(edition);
      for (const id of CALLING_THINGS) {
        const spell = spellOfItem(id, edition)!;
        expect(spell, id).toMatchObject({ id, kind: 'summon', cast: 'action', level: 0 });
        expect(spellOf(id), id).toEqual(spell);
        for (const called of spell.summon!.ways.flatMap(({ ids }) => ids ?? []))
          expect(monster(called).id).toBe(called);
        expect(magicItemOf(id), id).toMatchObject({ base: id });
      }
      expect(spellOf('fireball')).toMatchObject({ id: 'fireball', level: 3 });
      expect(spellOf('nothing-known')).toBeUndefined();
    }
    expect(spellOfItem('fireball', '5.2.1')).toBeUndefined();
    expect(spellOfItem('toString', '5.2.1')).toBeUndefined();
  });

  it('has a staff become a snake that fights beside whoever threw it, one at a time', () => {
    const key = 'action/spell/staff-of-the-python/0';
    const { battle, me, summons, come } = called(['staff-of-the-python'], {}, key);
    expect(summons).toEqual([
      expect.objectContaining({ who: 'me', spell: 'staff-of-the-python', called: { id: 'giant-constrictor-snake' } }),
    ]);
    expect(come.map(({ side, creature, effects }) => [side, creature.id, effects])).toEqual([
      ['party', 'giant-constrictor-snake', [{ name: 'staff-of-the-python', from: 'me', binds: true }]],
    ]);
    expect(me.used).toEqual({ 'staff-of-the-python': 1 });
    me.spent.action = false;
    expect(handUsesOf(battle, me).find((use) => use.key === key)).toMatchObject({ isReady: false });
  });

  it('has a gem out of the pouch broken by anybody, gone with it, and its elemental stay an hour', () => {
    const key = 'action/pouch/elemental-gem-of-fire';
    const newer = called([], { 'elemental-gem-of-fire': 1 }, key);
    expect(newer.come.map(({ creature, effects }) => [creature.id, effects])).toEqual([
      ['fire-elemental', [{ name: 'elemental-gem-of-fire', from: 'me', binds: true, turns: 600 }]],
    ]);
    expect([newer.battle.pouch, newer.me.spent.action]).toEqual([{}, true]);
    const older = called([], { 'elemental-gem-of-fire': 1 }, key, '5.1');
    expect(older.come.map(({ creature, effects }) => [creature.id, effects])).toEqual([
      [
        'fire-elemental',
        [{ name: 'elemental-gem-of-fire', from: 'me', binds: true, held: true, turns: 600, turnsOn: true }],
      ],
    ]);
    expect(potionsOf('uncommon', '5.2.1')).toEqual(expect.arrayContaining(Object.keys(CALLING_GEMS)));
    expect(magicItemOf('elemental-gem-of-fire')).toMatchObject({ sort: 'potion', thrown: true });
  });

  it('calls as many as each edition has it, right after whoever called in the newer', () => {
    const key = 'action/spell/silver-horn-of-valhalla/0';
    const newer = called(['silver-horn-of-valhalla'], {}, key);
    expect(newer.come.map(({ creature }) => creature.id)).toEqual(['berserker', 'berserker']);
    expect(new Set(newer.summons.map(({ initiative }) => initiative))).toEqual(new Set([newer.me.initiative - 0.05]));
    expect(called(['silver-horn-of-valhalla'], {}, key, '5.1').come).toHaveLength(7);
    const lions = (many: number) =>
      called(['figurine-of-the-golden-lions'], {}, `action/spell/figurine-of-the-golden-lions/0*${many}`).come;
    expect(lions(1).map(({ creature }) => creature.id)).toEqual(['lion']);
    expect(lions(2).map(({ creature }) => creature.id)).toEqual(['lion', 'lion']);
    const djinni = called(['ring-of-djinni-summoning'], {}, 'action/spell/ring-of-djinni-summoning/0');
    expect(djinni.come[0].effects).toEqual([expect.objectContaining({ held: true, turns: 600 })]);
  });

  it('is any good to whom an edition has it be', () => {
    const refusal = (role: AdventurerRole, id: string, edition: RulesEdition) =>
      gearRefusal(hero(role, 5, edition), [], id, edition);
    expect(refusal('fighter', 'staff-of-the-python', '5.2.1')).toBeNull();
    expect(refusal('fighter', 'staff-of-the-python', '5.1')).toBe('unsuited');
    expect(refusal('cleric', 'staff-of-the-python', '5.1')).toBeNull();
    expect(refusal('wizard', 'brass-horn-of-valhalla', '5.2.1')).toBe('unsuited');
    expect(refusal('rogue', 'brass-horn-of-valhalla', '5.2.1')).toBeNull();
    expect(refusal('rogue', 'iron-horn-of-valhalla', '5.2.1')).toBe('unsuited');
    expect(refusal('wizard', 'bronze-horn-of-valhalla', '5.2.1')).toBe('unsuited');
    expect(refusal('cleric', 'bronze-horn-of-valhalla', '5.2.1')).toBeNull();
    expect(withGear(hero('fighter', 5, '5.1'), ['staff-of-the-python'], '5.1')).toEqual(hero('fighter', 5, '5.1'));
    const found = RARITIES.flatMap((rarity) => gearOf(rarity, '5.1', [hero('fighter', 5, '5.1')]));
    expect(found).not.toContain('staff-of-the-python');
    expect(found).toContain('figurine-of-the-onyx-dog');
  });
});
