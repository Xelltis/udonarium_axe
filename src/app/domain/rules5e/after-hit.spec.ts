import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { hitFor, strike } from '@axe/domain/rules5e/blows';
import { takeStep } from '@axe/domain/rules5e/choose';
import { doByHand, HAND_LET_HIT_GO, HAND_WALK, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import type { AttackAction, Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { breakLoose, doPlain, mayFree, wayOutOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const CLUB: AttackAction = { ...(dummy().actions![0] as AttackAction), weapon: true };
const SLING: AttackAction = {
  kind: 'attack',
  name: 'Sling',
  text: '',
  to: 'ranged',
  bonus: 4,
  range: [30, 120],
  weapon: true,
  hit: { damage: [{ dice: '1d4', type: 'bludgeoning' }] },
};
const SLAM: AttackAction = { ...(dummy().actions![0] as AttackAction), name: 'Slam' };
const FIST: AttackAction = {
  kind: 'attack',
  name: 'Unarmed Strike',
  text: '',
  to: 'melee',
  bonus: 4,
  reach: 5,
  hit: { damage: [{ dice: '1d4', type: 'bludgeoning' }] },
};

/** One who strikes with a club, a sling or a fist, and casts the spells given out of the slots given. */
function smiter(edition: RulesEdition, ids: readonly string[], slots = 4): Creature {
  const spells: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'cha',
    dc: 13,
    bonus: 5,
    spells: ids.map((spell) => ({ spell, slot: rulesShelf(edition).spellOf(spell)!.level })),
    slots: Object.fromEntries(Array.from({ length: 9 }, (_, at) => [at + 1, at === 0 ? slots : 4])),
  };
  return dummy({ scores: [10, 10, 10, 10, 10, 16], actions: [CLUB, SLING, FIST, SLAM, spells] });
}

/** A fight of one who smites beside a friend, against a foe next to it and another two cells beyond that one. */
function fight(ids: readonly string[], foe: Partial<Creature> = {}, edition: RulesEdition = '5.2.1') {
  const battle = battleOf(
    [
      ['me', smiter(edition, ids), 5, 5],
      ['foe', dummy({ hp: 200, ...foe }), 6, 5],
      ['foe2', dummy({ hp: 200 }), 8, 5],
      ['friend', dummy({ hp: 200 }), 4, 5],
    ],
    { edition }
  );
  const [me, enemy, other, friend] = ['me', 'foe', 'foe2', 'friend'].map((id) => fighterIn(battle, id));
  return { battle, me, foe: enemy, other, friend };
}

/** Has one strike the first foe with a blow, the face given coming up on the d20, and answers what it dealt there. */
function blow(battle: Battle, who: Fighter, name = 'Club', face = 15): Record<string, number> {
  who.spent.action = false;
  return dealtTo(
    doByHand(battle, who, { key: `action/blow/${name}`, targets: ['foe'] }, rolls([face, 20])) ?? [],
    'foe'
  );
}

/** Has one cast a spell cast after a hit by hand, out of a slot of the level given. */
function smite(battle: Battle, who: Fighter, spell: string, level: number, draw = rolls()): Beat[] | null {
  return doByHand(battle, who, { key: `bonus/spell/${spell}/${level}` }, draw);
}

const saveOf = (beats: readonly Beat[] | null): Beat | undefined => beats?.find((beat) => beat.is === 'save');
/** Ensnaring strike as it holds one, which one within reach of them may free them of. */
const HELD: EffectOn = {
  name: 'ensnaring-strike',
  from: 'foe',
  condition: 'restrained',
  until: 'spell',
  escape: 13,
  escapes: { by: 'str', skilled: true, others: 'reach', ends: 'spell' },
};
const effectsOf = (who: Fighter, spell: string): EffectOn[] => who.effects.filter((one) => one.name === spell);

describe('the spells of the newer rules cast immediately after a hit', () => {
  it('adds a divine smite cast after a hit from near, armed or unarmed, to the blow by the level of its slot', () => {
    const { battle, me, foe } = fight(['divine-smite']);
    expect(smite(battle, me, 'divine-smite', 1)).toBeNull();
    expect(blow(battle, me, 'Club', 2)).toEqual({});
    expect(smite(battle, me, 'divine-smite', 1)).toBeNull();
    foe.at += 4;
    expect(blow(battle, me, 'Sling')).toEqual({ bludgeoning: 3 });
    expect(smite(battle, me, 'divine-smite', 1)).toBeNull();
    foe.at -= 4;
    expect(blow(battle, me)).toEqual({ bludgeoning: 6 });
    expect(dealtTo(smite(battle, me, 'divine-smite', 2) ?? [], 'foe')).toEqual({ radiant: 15 });
    expect([me.used, me.spent.bonus, me.effects]).toEqual([{ 'slot:2': 1 }, true, []]);
    expect([me.spent.hit?.done, smite(battle, me, 'divine-smite', 1)]).toEqual([['divine-smite'], null]);
    me.spent = freshTurn();
    expect(blow(battle, me, 'Unarmed Strike')).toEqual({ bludgeoning: 3 });
    expect(dealtTo(smite(battle, me, 'divine-smite', 1) ?? [], 'foe')).toEqual({ radiant: 10 });
  });

  it('leaves no hit to smite after a spell struck, a blow that missed after one that hit, nor out of its turn', () => {
    const { battle, me, foe } = fight(['divine-smite', 'fire-bolt']);
    const bolt = doByHand(battle, me, { key: 'action/spell/fire-bolt/0', targets: ['foe'] }, rolls([15, 20]));
    expect(bolt?.find((beat) => beat.is === 'attack')).toMatchObject({ hit: true });
    expect(smite(battle, me, 'divine-smite', 1)).toBeNull();
    me.spent = freshTurn();
    const club = me.creature.actions![0] as AttackAction;
    strike(battle, me, club, foe, rolls([15, 20]));
    expect(hitFor(battle, me, { by: 'melee' })).toBeDefined();
    strike(battle, me, club, foe, rolls([2, 20]));
    expect(hitFor(battle, me, { by: 'melee' })).toBeUndefined();
    strike(battle, me, club, foe, rolls([15, 20]));
    battle.turn = 'foe';
    expect(hitFor(battle, me, { by: 'melee' })).toBeUndefined();
  });

  it('leaves no hit to smite after a blow struck with neither a weapon nor an unarmed strike', () => {
    const { battle, me } = fight(['divine-smite']);
    expect(blow(battle, me, 'Slam')).toEqual({ bludgeoning: 6 });
    expect([me.spent.hit?.armed, smite(battle, me, 'divine-smite', 1)]).toEqual([undefined, null]);
  });

  it('has no smite cast after a blow that brought its foe down for good', () => {
    const { battle, me, foe } = fight(['divine-smite'], { hp: 1 });
    blow(battle, me);
    expect([foe.dead, smite(battle, me, 'divine-smite', 1)]).toEqual([true, null]);
  });

  it('doubles all the dice of a smite after a critical hit, and adds what it deals more to the undead', () => {
    const { battle, me } = fight(['divine-smite'], { type: 'undead' });
    expect(blow(battle, me, 'Club', 20)).toEqual({ bludgeoning: 10 });
    expect(dealtTo(smite(battle, me, 'divine-smite', 1) ?? [], 'foe')).toEqual({ radiant: 30 });
  });

  it('lets a hit go as the one who struck it does anything else, and as its turn ends', () => {
    const { battle, me } = fight(['divine-smite']);
    blow(battle, me);
    const struck = { target: 'foe', crit: false, name: 'Club', melee: true, armed: true, harmed: true, in: 'me' };
    expect(hitFor(battle, me, { by: 'melee' })).toEqual(struck);
    expect(hitFor(battle, me, { by: 'weapon', creature: true })).toEqual(struck);
    expect(doByHand(battle, me, { key: 'bonus/spell/divine-smite/1', to: me.at + 20 }, rolls())).toBeNull();
    expect(hitFor(battle, me, { by: 'melee' })).toBeDefined();
    expect(doByHand(battle, me, { key: 'action/blow/Club', targets: ['foe2'] }, rolls())).toBeNull();
    expect(hitFor(battle, me, { by: 'melee' })).toBeDefined();
    expect(doByHand(battle, me, { key: HAND_WALK, to: me.at + 20 }, rolls())).not.toBeNull();
    expect([hitFor(battle, me, { by: 'melee' }), smite(battle, me, 'divine-smite', 1)]).toEqual([undefined, null]);
    blow(battle, me);
    expect(doByHand(battle, me, { key: HAND_LET_HIT_GO }, rolls())).toEqual([]);
    expect([hitFor(battle, me, { by: 'melee' }), doByHand(battle, me, { key: HAND_LET_HIT_GO }, rolls())]).toEqual([
      undefined,
      null,
    ]);
    blow(battle, me);
    endTurn(battle, me, rolls());
    beginTurn(battle, me, rolls());
    expect(hitFor(battle, me, { by: 'melee' })).toBeUndefined();
  });

  it('holds a spell against a smite and the blow it follows as one damage, with the save made for the blow', () => {
    const { battle, me, foe } = fight(['divine-smite']);
    foe.holding = 'bless';
    me.spent.action = false;
    const struck = doByHand(
      battle,
      me,
      { key: 'action/blow/Club', targets: ['foe'] },
      rolls([15, 20], [4, 6], [10, 20])
    );
    expect([dealtTo(struck ?? [], 'foe'), saveOf(struck)]).toMatchObject([{ bludgeoning: 6 }, { dc: 10, made: true }]);
    const low = smite(battle, me, 'divine-smite', 1, rolls([5, 8], [5, 8], [1, 20]));
    expect(saveOf(low)).toMatchObject({ who: 'foe', name: 'bless', dc: 10, roll: { total: 10 }, made: true });
    expect(foe.holding).toBe('bless');
    me.spent = freshTurn();
    blow(battle, me);
    const high = smite(battle, me, 'divine-smite', 3, rolls([5, 8], [5, 8], [5, 8], [5, 8], [20, 20]));
    expect(saveOf(high)).toMatchObject({ who: 'foe', name: 'bless', dc: 13, roll: { total: 11 }, made: false });
    expect(foe.holding).toBeUndefined();
  });

  it('has searing smite burn whom it hit as each of its turns begins until a save made ends it, all of it grown by its slot', () => {
    const { battle, me, foe } = fight(['searing-smite']);
    blow(battle, me);
    expect(dealtTo(smite(battle, me, 'searing-smite', 2) ?? [], 'foe')).toEqual({ fire: 8 });
    expect(me.holding).toBeUndefined();
    battle.turn = 'foe';
    const failed = beginTurn(battle, foe, rolls([4, 6], [4, 6], [2, 20]));
    expect(dealtTo(failed, 'foe')).toEqual({ fire: 8 });
    expect(saveOf(failed)).toMatchObject({ who: 'foe', name: 'searing-smite', ability: 'con', dc: 13, made: false });
    endTurn(battle, foe, rolls());
    const made = beginTurn(battle, foe, rolls([4, 6], [4, 6], [19, 20]));
    expect(dealtTo(made, 'foe')).toEqual({ fire: 8 });
    expect(effectsOf(foe, 'searing-smite')).toEqual([]);
    endTurn(battle, foe, rolls());
    expect(dealtTo(beginTurn(battle, foe, rolls()), 'foe')).toEqual({});
  });

  it('has ensnaring strike cast after a hit with any weapon hold a creature that fails its save, the large with advantage', () => {
    const { battle, me, foe } = fight(['ensnaring-strike']);
    expect(blow(battle, me, 'Unarmed Strike')).toEqual({ bludgeoning: 3 });
    expect(smite(battle, me, 'ensnaring-strike', 1)).toBeNull();
    foe.at += 4;
    expect(blow(battle, me, 'Sling')).toEqual({ bludgeoning: 3 });
    const caught = smite(battle, me, 'ensnaring-strike', 1, rolls([2, 20]));
    expect(saveOf(caught)).toMatchObject({ who: 'foe', ability: 'str', dc: 13, roll: { mode: 'plain' }, made: false });
    expect(foe.effects.find((one) => one.condition === 'restrained')).toMatchObject({
      name: 'ensnaring-strike',
      escape: 13,
      escapes: { by: 'str', skilled: true, others: 'reach', ends: 'spell' },
    });
    expect(me.holding).toBe('ensnaring-strike');
    const big = fight(['ensnaring-strike'], { size: 'large' });
    blow(big.battle, big.me);
    const missed = smite(big.battle, big.me, 'ensnaring-strike', 1, rolls([2, 20], [19, 20]));
    expect(saveOf(missed)).toMatchObject({ roll: { mode: 'advantage', total: 19 }, made: true });
    expect([big.foe.effects, big.me.holding]).toEqual([[], undefined]);
  });

  it('has ensnaring strike pierce whom it holds as each of its turns begins, grown by its slot', () => {
    const { battle, me, foe } = fight(['ensnaring-strike']);
    blow(battle, me);
    smite(battle, me, 'ensnaring-strike', 2, rolls([2, 20]));
    battle.turn = 'foe';
    expect(dealtTo(beginTurn(battle, foe, rolls()), 'foe')).toEqual({ piercing: 8 });
    endTurn(battle, foe, rolls());
    foe.effects = foe.effects.filter((one) => one.condition !== 'restrained');
    expect(dealtTo(beginTurn(battle, foe, rolls()), 'foe')).toEqual({});
  });

  it('lets one held by ensnaring strike, or one within reach of it, break it by a Strength (Athletics) check that ends it', () => {
    const { battle, me, foe, other } = fight(['ensnaring-strike']);
    blow(battle, me);
    smite(battle, me, 'ensnaring-strike', 1, rolls([2, 20]));
    expect([mayFree(battle, other, foe), mayFree(battle, foe, foe)]).toEqual([false, false]);
    battle.turn = 'foe2';
    expect(doPlain(battle, other, 'free', 'action', rolls([20, 20]), 'foe').map(({ is }) => is)).toEqual(['use']);
    other.spent = freshTurn();
    other.at = foe.at + 1;
    expect(mayFree(battle, other, foe)).toBe(true);
    battle.turn = 'foe2';
    const missed = doPlain(battle, other, 'free', 'action', rolls([5, 20]), 'foe');
    expect(saveOf(missed)).toMatchObject({
      who: 'foe2',
      name: 'ensnaring-strike',
      ability: 'str',
      dc: 13,
      made: false,
      check: true,
    });
    expect(me.holding).toBe('ensnaring-strike');
    other.spent = freshTurn();
    const freed = doPlain(battle, other, 'free', 'action', rolls([18, 20]), 'foe');
    expect(saveOf(freed)).toMatchObject({ who: 'foe2', made: true });
    expect([me.holding, foe.effects]).toEqual([undefined, []]);
    battle.turn = 'me';
    me.spent = freshTurn();
    blow(battle, me);
    smite(battle, me, 'ensnaring-strike', 1, rolls([2, 20]));
    battle.turn = 'foe';
    expect(saveOf(breakLoose(battle, foe, rolls([13, 20])))).toMatchObject({ who: 'foe', ability: 'str', made: true });
    expect([me.holding, foe.effects]).toEqual([undefined, []]);
  });

  it('ends phantasmal killer at once on a save made against it', () => {
    const { battle, me } = fight(['phantasmal-killer']);
    const tens = [5, 10] as const;
    const cast = (face: number) =>
      doByHand(
        battle,
        me,
        { key: 'action/spell/phantasmal-killer/4', targets: ['foe'] },
        rolls(...[tens, tens, tens, tens], [face, 20])
      );
    expect(saveOf(cast(19))).toMatchObject({ who: 'foe', name: 'phantasmal-killer', made: true });
    expect(me.holding).toBeUndefined();
    me.spent = freshTurn();
    expect(saveOf(cast(2))).toMatchObject({ made: false });
    expect(me.holding).toBe('phantasmal-killer');
  });
});

describe('breaking out of what holds one', () => {
  it('reads how one breaks out of what each spell holds it with, as the words of each book say', () => {
    const escapes = (edition: RulesEdition, spell: string) =>
      rulesShelf(edition).spellOf(spell)!.fail?.conditions?.[0].escapes;
    expect(['web', 'entangle', 'black-tentacles'].map((one) => escapes('5.1', one))).toEqual([
      { by: 'str', skilled: false },
      { by: 'str', skilled: false },
      { by: 'either', skilled: false },
    ]);
    expect(['web', 'entangle', 'black-tentacles'].map((one) => escapes('5.2.1', one))).toEqual([
      { by: 'str', skilled: true },
      { by: 'str', skilled: true },
      { by: 'str', skilled: true },
    ]);
  });

  it('checks the way out the words allow that it does the best at, and athletics or acrobatics out of a grapple', () => {
    const skills = { athletics: 6, acrobatics: 7 };
    const battle = battleOf([['a', dummy({ scores: [12, 16, 10, 10, 10, 10], skills }), 1, 1]]);
    const one = fighterIn(battle, 'a');
    const ways = [
      {},
      { escapes: { by: 'str', skilled: true } },
      { escapes: { by: 'str', skilled: false } },
      { escapes: { by: 'either', skilled: false } },
      { sticks: true },
    ] as const;
    expect(ways.map((hold) => wayOutOf(battle, one, hold, true))).toEqual([
      { ability: 'dex', skill: 'acrobatics' },
      { ability: 'str', skill: 'athletics' },
      { ability: 'str' },
      { ability: 'dex' },
      { ability: 'dex', skill: 'acrobatics', worse: 1 },
    ]);
  });

  it('offers a hand the freeing of a friend within reach, with the check it is made by, its DC and its odds', () => {
    const { battle, me, foe, friend } = fight([]);
    const FREE = 'action/plain/free';
    const offered = () => handUsesOf(battle, me).find(({ key }) => key === FREE);
    expect(offered()).toBeUndefined();
    foe.effects = [HELD];
    expect(offered()).toBeUndefined();
    foe.effects = [];
    friend.effects = [{ ...HELD, escapes: { by: 'str', skilled: true } }];
    expect(offered()).toBeUndefined();
    friend.effects = [HELD];
    friend.at -= 2;
    expect(offered()).toBeUndefined();
    friend.at += 2;
    expect(offered()).toMatchObject({ name: 'Free', sort: 'plain', asks: 'ally' });
    expect(prospectsOf(battle, me, FREE, handReach(battle, me))).toEqual([
      {
        who: 'friend',
        from: me.at,
        feet: 0,
        isDaring: false,
        is: 'frees',
        chance: 0.4,
        amount: 0,
        times: 1,
        check: { ability: 'str', skill: 'athletics', dc: 13 },
      },
    ]);
    me.creature = { ...me.creature, skills: { athletics: 5 } };
    expect(prospectsOf(battle, me, FREE, handReach(battle, me))[0].chance).toBe(0.65);
    const beats = doByHand(battle, me, { key: FREE, targets: ['friend'] }, rolls([18, 20])) ?? [];
    expect(beats.map(({ is }) => is)).toEqual(['use', 'save', 'condition']);
    expect([saveOf(beats), friend.effects]).toMatchObject([{ who: 'me', made: true, check: true }, []]);
  });

  it('lets none but the one held break out of what holds it where the words do not say others may', () => {
    const { battle, foe, other } = fight([]);
    foe.effects.push({
      name: 'web',
      from: 'me',
      condition: 'restrained',
      escape: 13,
      escapes: { by: 'str', skilled: true },
    });
    other.at = foe.at + 1;
    expect(mayFree(battle, other, foe)).toBe(false);
    expect(doPlain(battle, other, 'free', 'action', rolls([20, 20]), 'foe').map(({ is }) => is)).toEqual(['use']);
    expect(effectsOf(foe, 'web')).toHaveLength(1);
  });
});

describe('what one who chooses for itself makes of a hit and of a friend held', () => {
  it('smites right after a hit from near where the slot is worth it, and lets a hit from far go', () => {
    const { battle, me, foe } = fight(['divine-smite']);
    const { at } = me;
    foe.at += 4;
    blow(battle, me, 'Sling');
    takeStep(battle, me, rolls());
    expect([me.used, me.spent.hit]).toEqual([{}, undefined]);
    [foe.at, me.at] = [foe.at - 4, at];
    me.spent = freshTurn();
    blow(battle, me);
    const beats = takeStep(battle, me, rolls()) ?? [];
    expect(dealtTo(beats, 'foe').radiant).toBeGreaterThan(0);
    takeStep(battle, me, rolls());
    expect([me.spent.hit, Object.keys(me.used)]).toEqual([undefined, ['slot:9']]);
    const proof = fight(['divine-smite'], { immune: ['radiant'] });
    blow(proof.battle, proof.me);
    takeStep(proof.battle, proof.me, rolls());
    expect(proof.me.used).toEqual({});
    const older = fight(['divine-smite'], {}, '5.1');
    older.me.spent.bonus = true;
    blow(older.battle, older.me);
    expect(dealtTo(takeStep(older.battle, older.me, rolls()) ?? [], 'foe').radiant).toBeGreaterThan(0);
  });

  it('frees a friend held where another may free it, before striking where that is worth more', () => {
    const { battle, me, friend } = fight([]);
    const held = (escapes: EffectOn['escapes']): EffectOn => ({
      name: 'ensnaring-strike',
      from: 'foe',
      condition: 'restrained',
      until: 'spell',
      escape: 13,
      escapes,
    });
    friend.effects.push(held({ by: 'str', skilled: true }));
    expect(dealtTo(takeStep(battle, me, rolls([15, 20])) ?? [], 'foe')).toEqual({ bludgeoning: 6 });
    friend.effects = [held({ by: 'str', skilled: true, others: 'reach', ends: 'spell' })];
    me.spent = freshTurn();
    const beats = takeStep(battle, me, rolls([18, 20])) ?? [];
    expect(beats[0]).toMatchObject({ is: 'use', who: 'me', name: 'Free', targets: ['friend'] });
    expect(friend.effects).toEqual([]);
  });

  it('strikes rather than freeing a friend out of its reach, past all hope of the check, or with its action spent', () => {
    const { battle, me, friend } = fight([]);
    const struck = () => dealtTo(takeStep(battle, me, rolls([15, 20])) ?? [], 'foe');
    friend.effects = [HELD];
    friend.at -= 2;
    expect(struck()).toEqual({ bludgeoning: 6 });
    friend.at += 2;
    friend.effects = [{ ...HELD, escape: 40 }];
    me.spent = freshTurn();
    expect(struck()).toEqual({ bludgeoning: 6 });
    friend.effects = [HELD];
    me.spent = { ...freshTurn(), action: true, pending: [{ times: 1, of: ['Club'] }] };
    expect(struck()).toEqual({ bludgeoning: 6 });
    expect(friend.effects).toEqual([HELD]);
  });

  it('frees first the friend that what holds them burns as each of their turns begins', () => {
    const battle = battleOf([
      ['me', smiter('5.2.1', []), 5, 5],
      ['foe', dummy({ hp: 200 }), 6, 5],
      ['cold', dummy({ hp: 200 }), 4, 5],
      ['burnt', dummy({ hp: 200 }), 5, 4],
    ]);
    const [me, cold, burnt] = ['me', 'cold', 'burnt'].map((id) => fighterIn(battle, id));
    cold.effects = [HELD];
    burnt.effects = [{ ...HELD, burns: { damage: [{ dice: '1d6', type: 'piercing' }] } }];
    expect(takeStep(battle, me, rolls([18, 20]))?.[0]).toMatchObject({ is: 'use', name: 'Free', targets: ['burnt'] });
  });
});
