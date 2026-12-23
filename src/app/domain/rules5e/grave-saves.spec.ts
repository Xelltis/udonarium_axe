import { broughtOn, conditionsBrought, isGraveFor } from '@axe/domain/rules5e/grave-saves';
import type { Creature, HitEffect, RulesEdition, SaveAsked } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const RESISTS = { name: 'Legendary Resistance', text: '', does: 'legendaryResistance' as const, perDay: 3 };

/** A foe with a hundred hit points that has nothing of its own but what is given. */
const one = (over: Partial<Creature> = {}) => fighterIn(battleOf([['foe', dummy({ hp: 100, ...over }), 5, 5]]), 'foe');

/** A mage who casts a spell some way at a foe that fails its save, and how often that foe had it made all the same. */
function resisted(edition: RulesEdition, spell: string, foe: Partial<Creature>, way?: string): number {
  const battle = battleOf(
    [
      ['mage', casterOf({ [spell]: rulesShelf(edition).spellOf(spell)!.level }), 4, 5],
      ['foe', dummy({ hp: 200, traits: [RESISTS], ...foe }), 5, 5],
    ],
    { edition }
  );
  battle.leisure = true;
  const [mage, target] = battle.fighters;
  const use = usesOf(battle, mage, 'action').find(
    ({ cast }) => cast?.spell.id === spell && (way === undefined || cast.way === way)
  )!;
  const isStruck = use.cast?.spell.kind === 'attack';
  const dice = [...(isStruck ? [[19, 20] as const] : []), [1, 20] as const];
  perform(battle, mage, use, { targets: ['foe'], at: target.at }, rolls(...dice));
  return target.used['Legendary Resistance'] ?? 0;
}

describe('a save that is grave to fail', () => {
  const failing = (fail: HitEffect, more: Partial<SaveAsked> = {}) => [{ fail, ...more }];

  it('is one that takes somebody out of the fight, or makes an end of it', () => {
    const effects: HitEffect[] = [
      { gone: true },
      { away: true },
      { dies: true },
      { drops: true },
      { possesses: true },
      { gives: { addled: true } },
      { gives: { compelled: true } },
      { gives: { obeys: 'leave' } },
      { gives: { obeys: 'desist' } },
      { gives: { worded: true } },
      { killsOfChallenge: 1 },
    ];
    expect(effects.map((fail) => isGraveFor(one(), failing(fail)))).toEqual(effects.map(() => true));
    expect(isGraveFor(one({ cr: 2 }), failing({ killsOfChallenge: 1 }))).toBe(false);
    expect(isGraveFor(one(), failing({ gives: { obeys: 'halt' } }))).toBe(false);
    expect(isGraveFor(one(), failing({ push: 10, conditions: [{ is: 'prone' }], gives: { rolls: '-1d4' } }))).toBe(
      false
    );
  });

  it('is one that keeps a caster alone from its spells', () => {
    const fail: HitEffect = { gives: { noSpells: true } };
    expect([one(), one(casterOf({ bane: 1 }))].map((who) => isGraveFor(who, failing(fail)))).toEqual([false, true]);
  });

  it('goes by the hit points left to one, and by what it does to such a creature and to one of its size', () => {
    const crippling: HitEffect = { conditions: [{ is: 'stunned' }] };
    const word: HitEffect = { conditions: [{ is: 'deafened' }], atMost: { hp: 30, effect: crippling } };
    const hurt = Object.assign(one(), { hp: 30 });
    expect([isGraveFor(one(), failing(word)), isGraveFor(hurt, failing(word))]).toEqual([false, true]);
    const kinds: HitEffect = { kindsMore: { kinds: ['fiend'], effect: { away: true } } };
    expect([one(), one({ type: 'fiend' })].map((who) => isGraveFor(who, failing(kinds)))).toEqual([false, true]);
    const sizes: HitEffect = { sizedMore: { noLarger: 'medium', effect: crippling } };
    expect([one({ size: 'huge' }), one()].map((who) => isGraveFor(who, failing(sizes)))).toEqual([false, true]);
  });

  it('looks to what comes of it later, by failing again or as its whole time is over', () => {
    const later: Partial<SaveAsked>[] = [
      { worse: { conditions: [{ is: 'unconscious' }] } },
      { hold: { save: 'con', at: 'end', tally: 3, fails: { conditions: [{ is: 'petrified' }] } } },
      { full: { away: true } },
    ];
    for (const more of later) expect(isGraveFor(one(), failing({}, more))).toBe(true);
    expect(isGraveFor(one(), failing({}))).toBe(false);
  });

  it('is one that deals a good part of the hit points one has left', () => {
    const fail: HitEffect = { damage: [{ dice: '10d4', type: 'fire' }] };
    const more: HitEffect = {
      damage: [{ dice: '1d1', type: 'fire' }],
      kindsMore: { kinds: ['humanoid'], effect: fail },
    };
    expect([100, 101].map((hp) => isGraveFor(Object.assign(one(), { hp }), failing(fail)))).toEqual([true, false]);
    expect(isGraveFor(one(), failing(more))).toBe(true);
  });

  it('is made by whoever may choose to: sent to another plane, driven mad, or shut away', () => {
    expect(resisted('5.1', 'plane-shift', {}, 'banish')).toBe(1);
    for (const edition of EDITIONS) {
      expect(resisted(edition, 'confusion', {})).toBe(1);
      expect(resisted(edition, 'imprisonment', {})).toBe(1);
      expect(resisted(edition, 'bane', {})).toBe(0);
    }
  });
});

describe('what a save is against', () => {
  it('counts the conditions it brings by how the one who rolls it is, and each once', () => {
    const word: HitEffect = {
      conditions: [{ is: 'deafened' }],
      atMost: { hp: 30, effect: { conditions: [{ is: 'stunned' }, { is: 'deafened' }] } },
    };
    const hurt = Object.assign(one(), { hp: 30 });
    const brings = [one(), hurt].map((who) => conditionsBrought(broughtOn(who, [{ fail: word, worse: word }])));
    expect(brings).toEqual([['deafened'], ['stunned', 'deafened']]);
  });

  it('leaves out what a disease or a curse brings in its turn', () => {
    expect(
      conditionsBrought([
        { conditions: [{ is: 'poisoned' }, { is: 'blinded', while: 'ailing' }] },
        { gives: { ails: 'curse', conditions: ['paralyzed'] } },
        { gives: { conditions: ['charmed'] } },
        undefined,
      ])
    ).toEqual(['poisoned', 'charmed']);
  });

  it('is rolled twice by one hard to stun, where a word heard by one so hurt would stun it', () => {
    const modes = [31, 30].map((hp) => {
      const battle = battleOf(
        [
          ['mage', casterOf({ 'divine-word': 7 }), 4, 5],
          ['foe', dummy({ hp }), 5, 5],
        ],
        { edition: '5.1' }
      );
      const [mage, foe] = battle.fighters;
      foe.effects.push({ name: 'x', from: 'foe', boon: { savesWellAgainst: ['stunned'] } });
      const use = usesOf(battle, mage, 'bonus').find(({ cast }) => cast?.spell.id === 'divine-word')!;
      const beats = perform(battle, mage, use, { targets: ['foe'] }, rolls());
      return beats.flatMap((beat) => (beat.is === 'save' ? [beat.roll.mode] : []));
    });
    expect(modes).toEqual([['plain'], ['advantage']]);
  });
});
