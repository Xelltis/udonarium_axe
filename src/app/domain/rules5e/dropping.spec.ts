import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { takeStep } from '@axe/domain/rules5e/choose';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { dropHeld, pickUp, pickUpsOf, worthFetching } from '@axe/domain/rules5e/dropped-weapons';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, hurt } from '@axe/domain/rules5e/harm';
import { glowsOf } from '@axe/domain/rules5e/light-sources';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const BLADE = 'flame-blade';

/** Somebody with a mace and a dagger, and a bite of its own. */
const armed = () =>
  dummy({
    hp: 200,
    actions: ['Mace', 'Dagger', 'Bite'].map((name) => ({
      kind: 'attack' as const,
      name,
      text: '',
      to: 'melee' as const,
      bonus: 4,
      reach: 5,
      hit: { damage: [{ dice: name === 'Bite' ? '1d4' : '1d6+2', type: 'bludgeoning' as const }] },
    })),
  });

/** A caster beside an armed foe. */
function fight(edition: RulesEdition, spells: Record<string, number> = {}) {
  const battle = battleOf(
    [
      ['me', casterOf(spells, { hp: 200 }), 5, 5],
      ['foe', armed(), 6, 5],
    ],
    { edition }
  );
  for (const one of battle.fighters) one.reacted = true;
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

const dropped = (beats: readonly Beat[] | null, who: string) =>
  (beats ?? []).flatMap((beat) => (beat.is === 'disarmed' && beat.who === who ? [beat.name] : []));
const keys = (battle: Battle, who: Fighter) => handUsesOf(battle, who).map(({ key }) => key);

/** Casts a spell of one’s own of a second slot, and begins its next turn. */
function wield(battle: Battle, me: Fighter) {
  expect(doByHand(battle, me, { key: `bonus/spell/${BLADE}/2` }, rolls())).not.toBeNull();
  beginTurn(battle, me, rolls());
}

describe.each(EDITIONS)('letting go of what one holds (%s)', (edition) => {
  it('is done by whoever the fear spell takes hold of, and by nobody who saves', () => {
    for (const face of [1, 20]) {
      const { battle, me, foe } = fight(edition, { fear: 3 });
      const beats = doByHand(battle, me, { key: 'action/spell/fear/3', at: foe.at }, rolls([face, 20]));
      expect(dropped(beats, 'foe').sort()).toEqual(face === 1 ? ['Dagger', 'Mace'] : []);
      expect((battle.dropped ?? []).map(({ at }) => at)).toEqual(face === 1 ? [foe.at, foe.at] : []);
    }
  });

  it('is done by one put to sleep, and by one brought down, but by none who is only stunned', () => {
    const { battle, foe } = fight(edition);
    expect(dropped(bring(battle, foe, { is: 'stunned' }, { name: 'x', by: 'me' }), 'foe')).toEqual([]);
    const beats = bring(battle, foe, { is: 'unconscious' }, { name: 'y', by: 'me' });
    expect(dropped(beats, 'foe').sort()).toEqual(['Dagger', 'Mace']);
    const { battle: other, me } = fight(edition);
    me.creature = armed();
    me.hp = 3;
    expect(
      dropped(hurt(other, me, [{ type: 'fire', amount: 5 }], { name: 'x', by: 'foe' }, rolls()), 'me').sort()
    ).toEqual(['Dagger', 'Mace']);
  });

  it('leaves one to take up again one of the things in a turn', () => {
    const { battle, foe } = fight(edition);
    bring(battle, foe, { is: 'unconscious' }, { name: 'y', by: 'me' });
    dropEffects(foe, () => true);
    battle.turn = foe.id;
    beginTurn(battle, foe, rolls());
    expect(pickUpsOf(battle, foe)).toHaveLength(2);
    pickUp(battle, foe, 'Mace');
    expect(pickUpsOf(battle, foe)).toEqual([]);
  });

  it('has the blade of fire vanish, that is evoked again with a bonus action', () => {
    const { battle, me } = fight(edition, { [BLADE]: 2 });
    wield(battle, me);
    const lights = () => glowsOf(battle).length;
    expect([keys(battle, me).includes(`action/standing/${BLADE}`), lights()]).toEqual([true, 1]);
    expect(keys(battle, me)).not.toContain(`bonus/deed/${BLADE}`);
    expect(dropHeld(battle, me)).toContainEqual({ is: 'disarmed', who: 'me', name: BLADE, at: me.at, gone: true });
    expect(dropHeld(battle, me)).toEqual([]);
    expect([keys(battle, me).includes(`action/standing/${BLADE}`), lights()]).toEqual([false, 0]);
    expect((battle.dropped ?? []).map(({ name }) => name)).not.toContain(BLADE);
    expect(handUsesOf(battle, me).find(({ key }) => key === `bonus/deed/${BLADE}`)).toMatchObject({
      sort: 'spell',
      name: BLADE,
      evokes: true,
      asks: 'nothing',
    });
    const beats = doByHand(battle, me, { key: `bonus/deed/${BLADE}` }, rolls());
    expect(beats?.filter(({ is }) => is === 'use')).toMatchObject([{ who: 'me', name: BLADE, as: 'bonus' }]);
    expect([keys(battle, me).includes(`action/standing/${BLADE}`), lights()]).toEqual([true, 1]);
    expect([me.spent.action, me.spent.bonus]).toEqual([undefined, true]);
  });

  it('is of its own things alone, and of none of its spells but those that are in its hand', () => {
    const { battle, me, foe } = fight(edition, { [BLADE]: 2, 'spiritual-weapon': 2 });
    foe.creature = casterOf({ [BLADE]: 2 });
    wield(battle, me);
    const [mine] = battle.standing;
    battle.standing.push({ ...mine, from: 'foe' }, { ...mine, spell: 'spiritual-weapon', at: 0 });
    const gone = () => battle.standing.map(({ letGo }) => letGo === true);
    dropHeld(battle, me);
    expect(gone()).toEqual([true, false, false]);
    expect(keys(battle, me)).toContain(`bonus/deed/${BLADE}`);
    dropHeld(battle, foe);
    doByHand(battle, me, { key: `bonus/deed/${BLADE}` }, rolls());
    expect(gone()).toEqual([false, true, false]);
    me.spent = freshTurn();
    expect(keys(battle, me)).not.toContain(`bonus/deed/${BLADE}`);
  });

  it('has one who plays for itself take the blade in hand before it strikes', () => {
    const { battle, me } = fight(edition, { [BLADE]: 2 });
    const done: Beat[] = [];
    for (let step = takeStep(battle, me, rolls()); step; step = takeStep(battle, me, rolls())) done.push(...step);
    expect(done.filter(({ is }) => is === 'use' || is === 'attack').map((beat) => 'as' in beat && beat.as)).toEqual([
      'bonus',
      'action',
      false,
    ]);
  });

  it('is made good by one who plays for itself, before it strikes', () => {
    const { battle, me } = fight(edition, { [BLADE]: 2 });
    me.creature = { ...me.creature, actions: me.creature.actions?.filter(({ kind }) => kind === 'spells') };
    wield(battle, me);
    dropHeld(battle, me);
    const done: Beat[] = [];
    for (let step = takeStep(battle, me, rolls()); step; step = takeStep(battle, me, rolls())) done.push(...step);
    expect(done.filter(({ is }) => is === 'use')).toMatchObject([
      { name: BLADE, as: 'bonus' },
      { name: 'Flame Blade', as: 'action' },
    ]);
  });
});

describe('a weapon in a pit', () => {
  /** An armed foe over an open pit, or down in it. */
  function overPit(up: number | undefined) {
    const { battle, foe } = fight('5.2.1');
    const cells = battle.ground.cells.slice();
    cells[foe.at] |= GROUND.gap;
    battle.ground = { ...battle.ground, cells };
    foe.up = up;
    return { battle, foe, beats: dropHeld(battle, foe) };
  }

  it('is out of the grasp of one who hovers over it, and within that of one down there with it', () => {
    const above = overPit(10);
    expect(above.beats).toMatchObject([{ lost: true }, { lost: true }]);
    expect([pickUpsOf(above.battle, above.foe), worthFetching(above.battle, above.foe)]).toEqual([[], undefined]);
    const below = overPit(-10);
    expect(below.beats.some((beat) => 'lost' in beat)).toBe(false);
    expect(pickUpsOf(below.battle, below.foe)).toHaveLength(2);
    expect(worthFetching(below.battle, below.foe)).toBeDefined();
    below.foe.at -= 1;
    expect(worthFetching(below.battle, below.foe)).toBeUndefined();
  });
});
