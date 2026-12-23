import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { feetBetween, openGround } from '@axe/domain/rules5e/battle-ground';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { type ClassPicks, optionsAt } from '@axe/domain/rules5e/class-choices';
import { isProofAgainst } from '@axe/domain/rules5e/conditions';
import { coverFrom } from '@axe/domain/rules5e/cover';
import { cellsToPutAt, doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { hurt, inflict } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { leaveShapesToRest } from '@axe/domain/rules5e/rest-choices';
import { restLong } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition, SaveAction, SpellKnown, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { shapeInto } from '@axe/domain/rules5e/shapes';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { sendOffAtRest } from '@axe/domain/rules5e/summons';
import { usesOf } from '@axe/domain/rules5e/uses';
import { KNOWN_FORMS, wildShapeOf } from '@axe/domain/rules5e/wild-shapes';
import { askedBy, type Faced, facing, handDoes, heroOf, knowing, offered } from '@axe/testing/rules5e-adventurers';
import { battleOf, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const STRIKING: ClassPicks = { 'elemental-fury': 'primal-strike' };

function modOf({ scores }: Creature, at: number): number {
  return Math.floor((scores[at] - 10) / 2);
}

function castsOf(me: Creature, name = 'Spellcasting'): SpellKnown[] {
  return me.actions?.find((one): one is SpellsAction => one.kind === 'spells' && one.name === name)?.spells ?? [];
}

function harmTo(beats: readonly Beat[], who: string): Record<string, number> {
  const all: Record<string, number> = {};
  for (const one of beats) {
    if (one.is !== 'hurt' || one.who !== who) continue;
    for (const { type, amount } of one.parts) all[type] = (all[type] ?? 0) + amount;
  }
  return all;
}

describe('a druid', () => {
  it('knows more of magic and nature and one cantrip more as a magician, and wears light armour', () => {
    const warden = heroOf('druid', 6);
    const magician = heroOf('druid', 6, '5.2.1', { 'primal-order': 'magician' });
    const wise = modOf(magician, 4);
    expect(magician.skills?.['arcana']).toBe((warden.skills?.['arcana'] ?? 0) + wise);
    expect(magician.skills?.['nature']).toBe(modOf(magician, 3) + wise);
    expect([warden.ac, magician.ac]).toEqual([16 + Math.min(2, modOf(warden, 1)), 14 + modOf(magician, 1)]);
    const cantrips = (one: Creature): number => castsOf(one).filter(({ slot, of }) => !slot && of === 'druid').length;
    expect(cantrips(magician)).toBe(cantrips(warden) + 1);
  });

  it('adds its wisdom to the cantrips of its calling, and to no others', () => {
    const dealt = (picks: ClassPicks, of?: string): number => {
      const me = knowing(heroOf('druid', 7, '5.2.1', picks), [{ spell: 'poison-spray', ...(of ? { of } : {}) }]);
      const { battle, me: caster } = facing(me);
      caster.used['Heroic Inspiration'] = 1;
      const thrown = rolls([19, 20], [19, 20], [3, 12], [4, 12]);
      return harmTo(handDoes(battle, caster, 'poison-spray', { targets: ['foe'] }, thrown), 'foe')['poison'];
    };
    expect(dealt({}, 'druid')).toBe(7 + modOf(heroOf('druid', 7), 4));
    expect(dealt({})).toBe(7);
    expect(dealt(STRIKING, 'druid')).toBe(7);
  });

  it.each([
    [7, 5],
    [15, 10],
  ])('lends its blows of level %i the element worst for whom they hit, once a turn', (level, more) => {
    const { battle, me } = facing(heroOf('druid', level, '5.2.1', STRIKING), '5.2.1', {
      resists: ['cold', 'fire', 'lightning'],
    });
    const strikes = (): Record<string, number> =>
      harmTo(handDoes(battle, me, 'Scimitar', { targets: ['foe'] }, rolls([15, 20], [3, 6], [5, 8], [5, 8])), 'foe');
    expect(Object.keys(strikes()).sort()).toEqual(['slashing', 'thunder']);
    me.spent = { ...freshTurn(), blessed: me.spent.blessed };
    expect(strikes()['thunder']).toBeUndefined();
    me.spent = freshTurn();
    expect(strikes()['thunder']).toBe(more);
  });

  it('has the spells of the land it is at home in, and resists what that is hard with', () => {
    const at = (land: string, level: number): Creature =>
      heroOf('druid', level, '5.2.1', { 'circle-of-the-land': land });
    const spells = (one: Creature): string[] => castsOf(one).map(({ spell }) => spell);
    expect(spells(at('arid', 5))).toEqual(expect.arrayContaining(['blur', 'burning-hands', 'fire-bolt', 'fireball']));
    expect(spells(at('arid', 5))).not.toContain('blight');
    expect(spells(at('polar', 9))).toEqual(
      expect.arrayContaining(['fog-cloud', 'hold-person', 'ray-of-frost', 'sleet-storm', 'ice-storm', 'cone-of-cold'])
    );
    expect(castsOf(at('tropical', 7)).find(({ spell }) => spell === 'acid-splash')).toMatchObject({ of: 'druid' });
    const resisted = ['temperate', 'arid', 'polar', 'tropical'].map((land) => at(land, 10).resists);
    expect(resisted).toEqual([['lightning'], ['fire'], ['cold'], ['poison']]);
    expect(at('polar', 10).traits?.filter(({ name }) => name === "Nature's Ward")).toHaveLength(1);
  });

  it('reaches further with its cantrips from its fifteenth level on, but for those it has to stand close for', () => {
    const cantrips = (level: number, picks: ClassPicks = {}): SpellKnown[] =>
      castsOf(heroOf('druid', level, '5.2.1', { 'circle-of-the-land': 'arid', ...picks }));
    const reachOf = (known: readonly SpellKnown[]) => known.find(({ spell }) => spell === 'fire-bolt')?.as?.range;
    expect(reachOf(cantrips(15))).toBe(420);
    expect(reachOf(cantrips(14))).toBeUndefined();
    expect(reachOf(cantrips(15, STRIKING))).toBeUndefined();
    const mind = cantrips(15).find(({ spell }) => spell === 'minor-illusion');
    expect(mind?.as?.range).toBeUndefined();
  });

  it('calls up a fey familiar with a use of its shape, that goes as it finishes a long rest', () => {
    const { battle, me, friend } = facing(heroOf('druid', 2));
    const beats = handDoes(battle, me, 'find-familiar', { at: 7 * 20 + 7 }, rolls(), ({ slot }) => slot === undefined);
    expect(me.used['Wild Shape']).toBe(1);
    expect(me.spent.action).toBe(true);
    const [familiar] = battle.fighters.filter(({ calledBy }) => calledBy === 'me');
    expect(familiar).toMatchObject({ creature: { type: 'fey' }, called: { type: 'fey' }, familiar: true });
    expect(beats.some(({ is }) => is === 'summon')).toBe(true);
    expect(sendOffAtRest(battle, [friend])).toEqual([]);
    expect(familiar.dead).toBeFalsy();
    expect(sendOffAtRest(battle, [me]).length).toBeGreaterThan(0);
    expect(familiar.dead).toBe(true);
  });

  it('calls it up with a slot as well', () => {
    const { battle, me } = facing(heroOf('druid', 2));
    handDoes(battle, me, 'find-familiar', { at: 7 * 20 + 7 }, rolls(), ({ slot }) => slot === 1);
    expect(me.used['Wild Shape']).toBeUndefined();
    expect(me.used['slot:1']).toBe(1);
    expect(battle.fighters.filter(({ calledBy }) => calledBy === 'me')).toHaveLength(1);
  });

  it('casts one spell of its circle without a slot, once till it has rested long', () => {
    const { battle, me } = facing(heroOf('druid', 6));
    const freely = (): number =>
      offered(battle, me, 'lightning-bolt').filter(({ slot, isReady }) => slot === undefined && isReady).length;
    expect(freely()).toBe(1);
    handDoes(battle, me, 'lightning-bolt', { at: 5 * 20 + 6 }, rolls(), ({ slot }) => slot === undefined);
    me.spent = freshTurn();
    expect(freely()).toBe(0);
    expect(offered(battle, me, 'misty-step').some(({ slot, isReady }) => slot === undefined && isReady)).toBe(false);
    restLong(me, '5.2.1');
    expect(freely()).toBe(1);
  });

  it('gives hit points back to one it chooses among those its thorns are among', () => {
    const { battle, me, foe, friend } = facing(heroOf('druid', 10), '5.2.1', {}, { hp: 60 });
    friend.hp = 5;
    const aid = me.creature.actions?.find((one): one is SaveAction => one.name === "Land's Aid");
    expect(aid).toMatchObject({ mends: '3d6', fail: { damage: [{ dice: '3d6' }] } });
    const order = { at: 5 * 20 + 5, spared: ['me', 'friend'] };
    const about = askedBy(battle, () => handDoes(battle, me, "Land's Aid", order));
    expect(about).toMatchObject({ who: 'me', about: { is: 'gives', name: "Land's Aid" } });
    expect(about.options.map(({ id }) => id).sort()).toEqual(['friend', 'me']);
    const again = facing(heroOf('druid', 10), '5.2.1', {}, { hp: 60 });
    again.friend.hp = 5;
    const beats = handDoes(again.battle, again.me, "Land's Aid", order);
    expect(again.friend.hp).toBeGreaterThanOrEqual(8);
    expect(beats.filter(({ is }) => is === 'heal')).toHaveLength(1);
    expect(again.foe.hp).toBeLessThan(foe.maxHp);
  });

  it('is charmed and frightened by neither elementals nor fey by the older rules, and by others as ever', () => {
    const by = (type: Creature['type'], level = 10): boolean[] => {
      const { battle, me } = facing(heroOf('druid', level, '5.1'), '5.1', { type });
      const proof = (condition: 'charmed' | 'frightened' | 'stunned', who: Fighter = me): boolean =>
        isProofAgainst(battle, who, condition, 'foe');
      return [proof('charmed'), proof('frightened'), proof('stunned')];
    };
    expect(by('fey')).toEqual([true, true, false]);
    expect(by('elemental')).toEqual([true, true, false]);
    expect(by('humanoid')).toEqual([false, false, false]);
    expect(by('fey', 9)).toEqual([false, false, false]);
  });
});

/** A druid with room about it for the shape of a horse, its foe and its friend a few steps off. */
function roomy(me: Creature, edition: RulesEdition = '5.2.1'): Faced {
  const faced = facing(me, edition);
  faced.foe.at += 3;
  faced.friend.at -= 3;
  return faced;
}

/** Has a druid take the shape of a beast it chooses. */
function takesShape(battle: Battle, me: Fighter, form: string): Beat[] {
  return handDoes(battle, me, wildShapeOf(me.creature.cr), {}, rolls(), ({ way }) => way === form);
}

function shapesOf(battle: Battle, me: Fighter): string[] {
  return offered(battle, me, wildShapeOf(me.creature.cr)).map(({ way = '' }) => way);
}

describe('the shape of a beast a druid takes', () => {
  it('is one of those it knows by the newer rules, as strong as its level lets it be, none that flies before the eighth', () => {
    const { monsters } = rulesShelf('5.2.1');
    const beasts = monsters.filter(({ type, cr }) => type === 'beast' && cr <= 1);
    for (const level of [2, 3, 4, 7, 8, 20]) {
      const most = level < 4 ? 0.25 : level < 8 ? 0.5 : 1;
      const open = beasts.filter(({ cr, speed }) => cr <= most && (level >= 8 || !speed.fly)).map(({ id }) => id);
      expect([...optionsAt(KNOWN_FORMS[0], level)].sort(), `${level}`).toEqual([...open].sort());
    }
    const known = (level: number, picks: ClassPicks = {}): string[] => {
      const { battle, me } = roomy(heroOf('druid', level, '5.2.1', picks));
      return [...shapesOf(battle, me)].sort();
    };
    expect(known(2)).toEqual(['rat', 'riding-horse', 'spider', 'wolf']);
    expect([known(4).length, known(8).length]).toEqual([6, 8]);
    expect(known(2, { 'known-form-1': 'panther', 'known-form-2': 'black-bear' })).toEqual([
      'panther',
      'riding-horse',
      'spider',
      'wolf',
    ]);
    expect(known(8, { 'known-form-1': 'owl', 'known-form-2': 'owl' })).toHaveLength(7);
  });

  it('is any beast by the older rules that its level lets it be, and that neither flies nor swims before it may', () => {
    const { monsters } = rulesShelf('5.1');
    const beasts = monsters.filter(({ type, swarm }) => type === 'beast' && !swarm);
    const open = (most: number, not: ('fly' | 'swim')[]): string[] =>
      beasts.filter(({ cr, speed }) => cr <= most && not.every((one) => !speed[one])).map(({ id }) => id);
    const may = (level: number): string[] => {
      const { battle, me } = roomy(heroOf('druid', level, '5.1'), '5.1');
      return [...shapesOf(battle, me)].sort();
    };
    expect(may(3)).toEqual([...open(0.25, ['fly', 'swim'])].sort());
    expect(may(7)).toEqual([...open(0.5, ['fly'])].sort());
    expect(may(8)).toEqual([...open(1, [])].sort());
    expect(may(8)).toContain('giant-eagle');
  });

  it('lasts half its level in hours, and is left for another or with a bonus action', () => {
    for (const edition of ['5.2.1', '5.1'] as const) {
      const { battle, me } = roomy(heroOf('druid', 7, edition), edition);
      expect(offered(battle, me, 'Leave Wild Shape')).toEqual([]);
      takesShape(battle, me, 'wolf');
      expect(me.effects.find(({ shapes }) => shapes)?.turns, edition).toBe(3 * 600);
      me.spent = freshTurn();
      takesShape(battle, me, 'rat');
      expect([me.form?.id, me.effects.filter(({ shapes }) => shapes).length]).toEqual(['rat', 1]);
      me.spent = freshTurn();
      handDoes(battle, me, 'Leave Wild Shape');
      expect([me.form, me.creature.id, me.spent.bonus, me.spent.action]).toEqual([undefined, 'druid', true, undefined]);
    }
  });

  it('has its own hit points by the newer rules, and as many over them as its level, which may go and it stay', () => {
    const { battle, me } = roomy(heroOf('druid', 6));
    const { hp, maxHp } = me;
    takesShape(battle, me, 'wolf');
    expect([me.hp, me.maxHp, me.tempHp, me.creature.ac]).toEqual([hp, maxHp, 6, 12]);
    hurt(battle, me, [{ amount: 9, type: 'fire' }], { name: 'x', by: 'foe' }, rolls());
    expect([me.hp, me.tempHp, me.form?.id]).toEqual([hp - 3, 0, 'wolf']);
    inflict(
      battle,
      battle.fighters[1],
      me,
      { conditions: [{ is: 'incapacitated' }] },
      { name: 'x', by: 'foe' },
      {},
      rolls()
    );
    expect(me.form).toBeUndefined();
  });

  it('has the hit points of the beast by the older rules, with what is dealt past them its own, and stays till it is unconscious', () => {
    const { battle, me } = roomy(heroOf('druid', 6, '5.1'), '5.1');
    const { hp } = me;
    takesShape(battle, me, 'wolf');
    expect([me.form?.hp, me.tempHp]).toEqual([11, 0]);
    hurt(battle, me, [{ amount: 14, type: 'fire' }], { name: 'x', by: 'foe' }, rolls());
    expect([me.hp, me.form]).toEqual([hp - 3, undefined]);
    me.spent = freshTurn();
    takesShape(battle, me, 'wolf');
    const lay = (is: 'incapacitated' | 'unconscious') =>
      inflict(battle, battle.fighters[1], me, { conditions: [{ is }] }, { name: is, by: 'foe' }, {}, rolls());
    lay('incapacitated');
    expect(me.form?.id).toBe('wolf');
    lay('unconscious');
    expect(me.form).toBeUndefined();
  });

  it('keeps its mind, what its calling gives it and what it is practised at, at the better bonus of the two', () => {
    const druid = heroOf('druid', 18);
    const { battle, me } = roomy(druid);
    takesShape(battle, me, 'wolf');
    const { monster } = rulesShelf('5.2.1');
    const wolf = monster('wolf');
    const shape = me.creature;
    expect(shape.scores).toEqual([...wolf.scores.slice(0, 3), ...druid.scores.slice(3)]);
    expect([shape.type, shape.hitDice, shape.speed.walk]).toEqual(['humanoid', druid.hitDice, 40]);
    expect(shape.skills?.['arcana']).toBe(druid.skills?.['arcana']);
    expect(shape.skills?.['perception']).toBe(Math.max(5, druid.skills?.['perception'] ?? 0));
    expect(shape.skills?.['stealth']).toBe(4);
    expect(shape.saves).toEqual([...wolf.saves.slice(0, 3), ...druid.saves.slice(3)]);
    expect(isProofAgainst(battle, me, 'poisoned', 'foe')).toBe(true);
    expect(shape.resists).toEqual(['lightning']);
    const has = (name: string): boolean => shape.traits?.some((one) => one.name === name) === true;
    expect(['Pack Tactics', 'Archdruid', "Nature's Ward", 'Gnomish Cunning'].map(has)).toEqual([
      true,
      false,
      true,
      false,
    ]);
    expect(offered(battle, me, "Land's Aid")).toHaveLength(1);
    expect(offered(battle, me, 'Scimitar')).toEqual([]);
  });

  it('does what the beast does better than it at the bonus of the beast', () => {
    const druid = heroOf('druid', 6);
    const clumsy: Creature = { ...druid, skills: { ...druid.skills, perception: 1 }, saves: [-5, -5, -5, -5, -5, -5] };
    const { battle, me } = roomy(clumsy);
    takesShape(battle, me, 'wolf');
    const wolf = rulesShelf('5.2.1').monster('wolf');
    expect(me.creature.skills?.['perception']).toBe(wolf.skills?.['perception']);
    expect(me.creature.saves).toEqual(wolf.saves);
  });

  it('is laid aside as it lies down to rest, but not one a spell of another holds it in', () => {
    const { battle, me, friend } = roomy(heroOf('druid', 6));
    takesShape(battle, me, 'wolf');
    shapeInto(friend, rulesShelf('5.2.1').monster('rat'), { name: 'polymorph', by: 'foe', turns: 600 }, '5.2.1');
    leaveShapesToRest(battle, battle.fighters);
    expect([me.form, friend.form?.id]).toEqual([undefined, 'rat']);
  });

  it('is no better at anything for what it wears, which does nothing in the shape', () => {
    const plain = heroOf('druid', 6);
    const cloaked = withGear(plain, ['cloak-of-protection'], '5.2.1');
    expect(cloaked.saves).not.toEqual(plain.saves);
    const shapeOf = (one: Creature): Creature => {
      const { battle, me } = roomy(one);
      takesShape(battle, me, 'wolf');
      return me.creature;
    };
    expect(shapeOf(cloaked).saves).toEqual(shapeOf(plain).saves);
    expect(shapeOf(cloaked).ac).toBe(rulesShelf('5.2.1').monster('wolf').ac);
  });

  it('keeps what its people give it too by the older rules, but not the sight of its own eyes', () => {
    const { battle, me } = roomy(heroOf('druid', 5, '5.1'), '5.1');
    takesShape(battle, me, 'riding-horse');
    expect(me.creature.type).toBe('beast');
    expect(me.creature.traits?.some(({ does }) => does === 'gnomeCunning')).toBe(true);
    expect(me.creature.senses?.darkvision).toBeUndefined();
  });

  it('strikes with the elements in the shape of a beast', () => {
    const { battle, me } = facing(heroOf('druid', 8, '5.2.1', STRIKING));
    takesShape(battle, me, 'wolf');
    me.used['Heroic Inspiration'] = 1;
    const beats = handDoes(battle, me, 'Bite', { targets: ['foe'] }, rolls([15, 20], [3, 6], [5, 8]));
    expect(harmTo(beats, 'foe')).toEqual({ piercing: 5, cold: 5 });
  });

  it('does nothing with what it had about it, which has gone into the shape', () => {
    const { battle, me } = roomy(heroOf('druid', 6));
    battle.pouch = { 'potion-of-healing': 1 };
    expect(offered(battle, me, 'potion-of-healing').some(({ isReady }) => isReady)).toBe(true);
    takesShape(battle, me, 'wolf');
    me.spent = freshTurn();
    expect(offered(battle, me, 'potion-of-healing').some(({ isReady }) => isReady)).toBe(false);
  });

  it('casts nothing in it, though what it has cast goes on and it holds what it held', () => {
    const { battle, me, foe } = roomy(knowing(heroOf('druid', 9), [{ spell: 'moonbeam', slot: 2 }], { '2': 3 }));
    handDoes(battle, me, 'moonbeam', { at: foe.at }, rolls());
    me.spent = freshTurn();
    takesShape(battle, me, 'wolf');
    me.spent = freshTurn();
    battle.round++;
    expect([me.holding, battle.standing.length]).toEqual(['moonbeam', 1]);
    const ready = handUsesOf(battle, me).filter(({ isReady, name }) => isReady && name === 'moonbeam');
    expect(ready.map(({ key }) => key)).toEqual([expect.stringContaining('/standing/')]);
  });

  it('is what an adventurer left to itself takes once it has no slots left', () => {
    const { battle, me } = roomy(heroOf('druid', 8));
    const worth = (): number =>
      Math.max(
        ...usesOf(battle, me, 'bonus')
          .filter(({ cast }) => cast?.spell.kind === 'shape')
          .map((use) => bestAim(battle, me, use, temperOf(me)).worth)
      );
    expect(worth()).toBe(0);
    me.used = { 'slot:1': 9, 'slot:2': 9, 'slot:3': 9, 'slot:4': 9 };
    expect(worth()).toBeGreaterThan(0);
  });
});

describe('the spells a druid casts in the shape of a beast', () => {
  const casts = (level: number, edition: RulesEdition, form = 'wolf'): string[] => {
    const known = [
      { spell: 'faerie-fire', slot: 1, of: 'druid' },
      { spell: 'thunderwave', slot: 1 },
      { spell: 'barkskin', slot: 2, of: 'druid' },
      { spell: 'heroes-feast', slot: 6, of: 'druid' },
      { spell: 'stoneskin', slot: 4, of: 'druid' },
    ];
    const { battle, me } = roomy(knowing(heroOf('druid', level, edition), known, { '1': 1, '2': 1, '4': 1 }), edition);
    takesShape(battle, me, form);
    me.spent = freshTurn();
    const names = handUsesOf(battle, me).flatMap(({ isReady, name }) => (isReady ? [name] : []));
    return known.flatMap(({ spell }) => (names.includes(spell) ? [spell] : []));
  };

  it('are none before its eighteenth level', () => {
    expect([casts(17, '5.2.1'), casts(17, '5.1')]).toEqual([[], []]);
  });

  it('are all but those with a costly component by the newer rules', () => {
    expect(casts(18, '5.2.1')).toEqual(['faerie-fire', 'thunderwave', 'barkskin']);
  });

  it('are those of a druid that take no component by the older, or none of any cost at its twentieth level', () => {
    expect(casts(18, '5.1')).toEqual(['faerie-fire']);
    expect(casts(20, '5.1')).toEqual(['faerie-fire', 'barkskin']);
  });
});

describe('the trees a druid of the newer rules raises', () => {
  const GROVE = "Nature's Sanctuary";
  const cellAt = (col: number, row: number): number => row * 20 + col;

  function grown(level = 14) {
    const at = facing(heroOf('druid', level, '5.2.1', { 'circle-of-the-land': 'polar' }));
    at.friend.creature = { ...at.friend.creature, resists: [] };
    return at;
  }

  it('hide it and those of its side by half, who resist what its land has it resist, as long as they are among them', () => {
    const { battle, me, foe, friend } = grown();
    const beats = handDoes(battle, me, 'natures-sanctuary-cold', { at: cellAt(5, 5) }, rolls());
    expect([me.used['Wild Shape'], me.spent.action]).toEqual([1, true]);
    expect(beats.some((one) => one.is === 'use' && one.name === GROVE)).toBe(true);
    expect([me, friend, foe].map((one) => coverFrom(battle, foe, one))).toEqual([2, 2, 0]);
    const coldTo = (one: Fighter): number => {
      const before = one.hp;
      hurt(battle, one, [{ type: 'cold', amount: 10 }], { name: 'Breath', by: foe.id }, rolls());
      return before - one.hp;
    };
    expect([coldTo(friend), coldTo(me), coldTo(foe)]).toEqual([5, 5, 10]);
    friend.at = cellAt(10, 5);
    settleStanding(battle, rolls());
    expect(coverFrom(battle, foe, friend)).toBe(0);
  });

  it('are moved with a bonus action sixty feet at most, and no further from it than a hundred and twenty', () => {
    const { battle, me, friend } = grown();
    handDoes(battle, me, 'natures-sanctuary-cold', { at: cellAt(19, 19) }, rolls());
    const [{ key }] = offered(battle, me, 'natures-sanctuary-cold').filter(({ as }) => as === 'bonus');
    const cells = cellsToPutAt(battle, me, key);
    expect(cells.length).toBeGreaterThan(0);
    const [grove] = battle.standing;
    const middle = { at: cellAt(19, 19), span: 1 };
    expect(Math.max(...cells.map((at) => feetBetween(battle.ground.grid, middle, { at, span: 1 })))).toBe(60);
    me.at = cellAt(0, 0);
    expect(
      cellsToPutAt(battle, me, key).every((at) => feetBetween(battle.ground.grid, me, { at, span: 1 }) <= 120)
    ).toBe(true);
    expect(cellsToPutAt(battle, me, key).length).toBeLessThan(cells.length + 1);
    me.at = cellAt(5, 5);
    friend.at = cellAt(12, 12);
    doByHand(battle, me, { key, at: cellAt(12, 12) }, rolls());
    expect(grove.centre).toBe(cellAt(12, 12));
    expect([coverFrom(battle, undefined, friend), me.spent.bonus]).toEqual([2, true]);
  });

  it('are kept within a hundred and twenty feet of it as they are moved, on ground that goes on beyond that', () => {
    const made = heroOf('druid', 14, '5.2.1', { 'circle-of-the-land': 'polar' });
    const battle = battleOf([['me', made, 0, 0]], { ground: openGround(40, 3) });
    const me = fighterIn(battle, 'me');
    handDoes(battle, me, 'natures-sanctuary-cold', { at: 20 }, rolls());
    const [{ key }] = offered(battle, me, 'natures-sanctuary-cold').filter(({ as }) => as === 'bonus');
    expect(Math.max(...cellsToPutAt(battle, me, key).map((at) => at % 40))).toBe(24);
    me.at = 4;
    expect(Math.max(...cellsToPutAt(battle, me, key).map((at) => at % 40))).toBe(28);
  });

  it('go once it is incapacitated, and are none before the fourteenth level', () => {
    const { battle, me, foe } = grown();
    handDoes(battle, me, 'natures-sanctuary-cold', { at: cellAt(5, 5) }, rolls());
    const from = { name: 'Gaze', by: foe.id };
    inflict(battle, foe, me, { conditions: [{ is: 'stunned', until: 'targetEnd' }] }, from, {}, rolls());
    settleStanding(battle, rolls());
    expect([battle.standing, coverFrom(battle, foe, me)]).toEqual([[], 0]);
    const younger = grown(13);
    expect(offered(younger.battle, younger.me, 'natures-sanctuary-cold')).toEqual([]);
  });

  it('are raised by one left to itself where most of its side is, and not again over the same', () => {
    const { battle, me } = grown();
    const [use] = usesOf(battle, me, 'action').filter(({ cast }) => cast?.spell.id === 'natures-sanctuary-cold');
    const { worth, aim } = bestAim(battle, me, use, temperOf(me));
    expect(worth).toBeGreaterThan(0);
    handDoes(battle, me, 'natures-sanctuary-cold', { at: aim.at }, rolls());
    expect(['me', 'friend'].map((id) => coverFrom(battle, undefined, fighterIn(battle, id)))).toEqual([2, 2]);
    expect(bestAim(battle, me, use, temperOf(me)).worth).toBe(0);
  });
});
