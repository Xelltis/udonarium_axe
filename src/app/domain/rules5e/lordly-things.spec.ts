import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, freshTurn } from '@axe/domain/rules5e/battle';
import { gripOf } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { takesAs } from '@axe/domain/rules5e/harm';
import { heldOff } from '@axe/domain/rules5e/kept-off';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const HIT = [15, 20] as const;

const hero = (gear: string[], edition: RulesEdition, role: AdventurerRole = 'fighter'): Creature => {
  const { spells } = rulesShelf(edition);
  return withGear(
    adventurerOf(role, 9, edition, { spells, seed: 'lordly', clothes: { shield: false } }),
    gear,
    edition
  );
};

function fight(gear: string[], edition: RulesEdition, foe: Partial<Creature> = {}, at = 6) {
  const battle: Battle = battleOf(
    [
      ['me', hero(gear, edition), 5, 5],
      ['foe', dummy({ hp: 300, ac: 5, ...foe }), at, 5],
      ['friend', dummy({ hp: 300 }), 4, 5],
    ],
    { edition }
  );
  const [me, other, friend] = ['me', 'foe', 'friend'].map((id) => fighterIn(battle, id));
  return { battle, me, foe: other, friend };
}

function keyOf(battle: Battle, me: Fighter, name: RegExp): string {
  battle.turn = me.id;
  const all = handUsesOf(battle, me);
  const found = all.find(({ key, isReady }) => isReady && name.test(key)) ?? all.find(({ key }) => name.test(key));
  if (!found) throw new Error(`no ${name}: ${all.map(({ key }) => key).join(' ')}`);
  return found.key;
}

function does(
  battle: Battle,
  who: Fighter,
  name: RegExp,
  on: string[] | number,
  ...dice: Parameters<typeof rolls>
): Beat[] {
  battle.turn = who.id;
  who.spent = freshTurn();
  const key = keyOf(battle, who, name);
  const aim = typeof on === 'number' ? { targets: [], at: on } : { targets: on };
  const beats = doByHand(battle, who, { key, ...aim }, rolls(...dice));
  if (!beats) throw new Error(`${key} cannot be done`);
  return beats;
}

describe.each(EDITIONS)('a rod of lordly might, by the %s rules', (edition) => {
  const ROD = 'rod-of-lordly-might';
  const HELD = `${ROD}, Mace`;
  const readyBlows = (battle: Battle, me: Fighter): string[] => {
    battle.turn = me.id;
    me.spent = freshTurn();
    const blows = handUsesOf(battle, me).filter(({ key, isReady }) => isReady && key.includes(`blow/${ROD}`));
    return [...new Set(blows.map(({ name }) => name))];
  };

  it('is a mace at first, and what each of its buttons makes of it, all of them one thing in the hand', () => {
    const { battle, me } = fight([ROD], edition);
    me.grip = [HELD];
    expect(readyBlows(battle, me)).toEqual([HELD]);
    does(battle, me, /:form\/\d+\/axe/, []);
    expect([readyBlows(battle, me), gripOf(battle, me)]).toEqual([[`${ROD}, Battleaxe`], [HELD]]);
    does(battle, me, /:form\/\d+\/blade/, []);
    expect(readyBlows(battle, me)).toEqual([`${ROD}, Longsword`]);
    expect(boonsOf(me).some(({ sheds }) => sheds && 'bright' in sheds && sheds.bright === 40)).toBe(true);
    does(battle, me, /:form\/\d+\/north/, []);
    expect(readyBlows(battle, me)).toEqual([HELD]);
  });

  it('strikes the better for its magic but as the blade of fire, which burns', () => {
    const { creature } = fight([ROD], edition).me;
    const blow = (as: string) =>
      creature.actions!.find((one): one is AttackAction => one.kind === 'attack' && one.name === `${ROD}, ${as}`)!;
    expect([blow('Mace').bonus - blow('Longsword').bonus, blow('Spear').bonus - blow('Longsword').bonus]).toEqual([
      3, 3,
    ]);
    expect(blow('Longsword').hit?.damage?.at(-1)).toEqual({ dice: '2d6', type: 'fire' });
  });

  it('drains whom it hits once a day, half of what it takes going to whoever holds it', () => {
    const { battle, me, foe } = fight([ROD], edition);
    me.grip = [HELD];
    me.hp = 10;
    does(battle, me, new RegExp(`blow/${HELD}`), ['foe'], HIT, [1, 6]);
    const before = foe.hp;
    const key = keyOf(battle, me, /:drain/);
    doByHand(battle, me, { key, targets: ['foe'] }, rolls([6, 6], [6, 6], [6, 6], [6, 6], [1, 20]));
    expect([before - foe.hp, me.hp, me.used[`${ROD}:drain`]]).toEqual([24, 22, 1]);
  });

  it('frightens everybody its holder sees near them once a day', () => {
    const { battle, me, foe, friend } = fight([ROD], edition);
    me.grip = [HELD];
    does(battle, me, /:terrify/, [], [1, 20], [1, 20]);
    const isAfraid = (one: Fighter): boolean => one.effects.some(({ condition }) => condition === 'frightened');
    expect([isAfraid(foe), isAfraid(friend), me.used[`${ROD}:terrify`]]).toEqual([true, true, 1]);
  });
});

describe('a cube of force', () => {
  const CUBE = 'cube-of-force';
  const bow: AttackAction = {
    kind: 'attack',
    name: 'Shortbow',
    text: '',
    to: 'ranged',
    range: [80, 320],
    bonus: 20,
    hit: { damage: [{ dice: '10', type: 'piercing' }] },
  };
  const claw: AttackAction = { ...bow, name: 'Claw', to: 'melee', range: undefined, reach: 5 };
  const pressed = (face: string, foe: Partial<Creature> = {}, at = 8) => {
    const met = fight([CUBE], '5.1', { actions: [bow, claw], ...foe }, at);
    does(met.battle, met.me, new RegExp(`${CUBE}:${face}`), []);
    met.battle.turn = 'foe';
    met.foe.spent = freshTurn();
    return met;
  };
  const reaches = (battle: Battle, name: string): boolean => {
    const foe = fighterIn(battle, 'foe');
    const beats = doByHand(battle, foe, { key: `action/blow/${name}`, targets: ['me'] }, rolls(HIT, [1, 4]));
    return beats?.some((beat) => beat.is === 'attack') === true;
  };

  it('casts spells out of its charges by the newer rules', () => {
    const { battle, me } = fight([CUBE], '5.2.1');
    battle.turn = 'me';
    const spells = handUsesOf(battle, me).filter(({ key }) => key.includes(CUBE));
    const names = [...new Set(spells.map(({ name }) => name))].sort();
    expect(names).toEqual(['mage-armor', 'private-sanctum', 'resilient-sphere', 'tiny-hut', 'wall-of-force']);
  });

  it('keeps out what each face of it is for, for the charges that takes', () => {
    expect(pressed('matter').me.used[CUBE]).toBe(2);
    expect(reaches(pressed('matter').battle, 'Shortbow')).toBe(false);
    expect(reaches(pressed('life').battle, 'Shortbow')).toBe(true);
    expect(reaches(pressed('all').battle, 'Shortbow')).toBe(false);
  });

  it('lets nobody living over its edge where it stops what lives, nor comes over them', () => {
    const { battle, me, foe } = pressed('life');
    const [at] = [me.at];
    expect(heldOff(battle, foe)(at + 2, at + 1)).toBe(true);
    expect(heldOff(battle, me)(at + 1, at + 2)).toBe(true);
    const undead = pressed('life', { type: 'undead' });
    expect(heldOff(undead.battle, undead.foe)(at + 2, at + 1)).toBe(false);
  });

  it('does what the last face pressed does alone, and is down as its charges run out', () => {
    const { battle, me, foe } = pressed('life', {
      actions: [
        { kind: 'spells', name: 'Spellcasting', text: '', dc: 15, bonus: 7, spells: [{ spell: 'disintegrate' }] },
      ],
    });
    does(battle, me, new RegExp(`${CUBE}:gas`), []);
    settleStanding(battle, rolls());
    expect(battle.standing.map(({ spell }) => spell)).toEqual([`${CUBE}:gas`]);
    me.used[CUBE] = 30;
    me.hp = 500;
    const beats = does(battle, foe, /disintegrate/, ['me']);
    expect(beats).toContainEqual({ is: 'wearsAway', who: 'me', name: CUBE, count: expect.any(Number), isOver: true });
    expect(battle.standing).toEqual([]);
  });
});

describe.each(EDITIONS)('a helm of brilliance, by the %s rules', (edition) => {
  const HELM = 'helm-of-brilliance';

  it('takes a gem for each spell, and does nothing by gems it has none of', () => {
    const { battle, me } = fight([HELM], edition, {}, 12);
    const isWarded = (): boolean => takesAs(me, 'fire', true, { battle }) === 0.5;
    expect(isWarded()).toBe(true);
    does(battle, me, /daylight.*point/, me.at + 2);
    expect(me.used[`${HELM}:opals`]).toBe(1);
    me.used[`${HELM}:rubies`] = 20;
    expect(isWarded()).toBe(false);
  });

  it('sets a weapon alight', () => {
    const { battle, me } = fight([HELM], edition);
    me.grip = ['Longsword'];
    does(battle, me, /:flames/, []);
    expect(me.effects.find(({ boon }) => boon?.arms)?.boon?.arms?.adds).toEqual([{ dice: '1d6', type: 'fire' }]);
  });

  it('burns the undead that start their turns near it, and lights up for them', () => {
    const { battle, me, foe } = fight([HELM], edition, { type: 'undead' }, 9);
    settleStanding(battle, rolls());
    expect(me.effects.some(({ name }) => name === `${HELM}:light`)).toBe(true);
    battle.turn = 'foe';
    const beats = beginTurn(battle, foe, rolls([4, 6]));
    expect(dealtTo(beats, 'foe')).toEqual({ radiant: 4 });
  });

  it('goes up in beams of light on a 1, as its wearer is burnt by a spell', () => {
    const { battle, me, foe, friend } = fight([HELM], edition, {
      actions: [
        { kind: 'spells', name: 'Spellcasting', text: '', dc: 25, bonus: 7, spells: [{ spell: 'burning-hands' }] },
      ],
    });
    const [theirs, ours] = [foe.hp, friend.hp];
    const beats = does(battle, foe, /burning-hands/, me.at, [1, 6], [1, 6], [1, 6], [1, 20], [1, 20], [1, 20], [1, 20]);
    expect(beats).toContainEqual({ is: 'flares', who: 'me', name: HELM, face: 1, count: 100 });
    expect([theirs - foe.hp, ours - friend.hp >= 100]).toEqual([100, true]);
    expect(me.creature.gear).toEqual([]);
  });
});

describe('a periapt of health, by the older rules', () => {
  it('keeps diseases off whoever wears it, and those they have from doing anything', () => {
    const { battle, me } = fight(['periapt-of-health'], '5.1');
    me.effects.push({ name: 'Rot', from: 'foe', until: 'cured', ails: 'disease', boon: { attacksBadly: true } });
    settleStanding(battle, rolls());
    expect([me.effects.length, me.suspended?.length]).toEqual([0, 1]);
    me.creature = { ...me.creature, traits: [], gear: [] };
    settleStanding(battle, rolls());
    expect([me.effects.length, me.suspended?.length ?? 0]).toEqual([1, 0]);
  });
});
