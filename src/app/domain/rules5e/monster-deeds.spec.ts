import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { castAhead, castsOf } from '@axe/domain/rules5e/blows';
import { armourOf, slipsBy } from '@axe/domain/rules5e/conditions';
import { dragOf, strikesTwoHanded } from '@axe/domain/rules5e/grappling';
import { heal, inflict } from '@axe/domain/rules5e/harm';
import type { ActionStep, Creature, CreatureAction, HitEffect, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { groundAfter, type Snare } from '@axe/domain/rules5e/snares';
import { isRooted } from '@axe/domain/rules5e/swallowing';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, doesTo, HIT, type Met, met, ONE, TWENTY, under, useOf } from '@axe/testing/rules5e-met';

const doingOf = (edition: RulesEdition, id: string, name: string): Record<string, unknown> => {
  const { actions = [], bonus = [], traits = [], legendary = [] } = rulesShelf(edition).monster(id);
  const found = [...actions, ...bonus, ...traits, ...legendary].find((one) => one.name === name);
  return (found ?? expect.fail(`no ${name} of ${id}`)) as unknown as Record<string, unknown>;
};
const lays = (at: Met, target: Fighter, effect: HitEffect, name = 'x'): Beat[] =>
  inflict(at.battle, at.foe, target, effect, { name, by: at.foe.id }, {}, rolls());
const turnOf = ({ battle }: Met, one: Fighter, ...dice: (readonly [number, number])[]): Beat[] => {
  const draw = rolls(...dice);
  return [...beginTurn(battle, one, draw), ...endTurn(battle, one, draw)];
};

describe('blows that deal by how those they strike fare', () => {
  it('has a hawk tear the more at one that is bloodied, and not for being so itself', () => {
    const dealt = (over: { hawk?: number; foe?: number }): number => {
      const at = met('5.2.1', 'blood-hawk');
      if (over.hawk) at.foe.hp = over.hawk;
      if (over.foe) at.a.hp = over.foe;
      return dealtTo(does(at, 'Beak', HIT, HIT, [4, 8]), 'a')['piercing'];
    };
    const [plain, itself, other] = [dealt({}), dealt({ hawk: 1 }), dealt({ foe: 250 })];
    expect([itself, other > plain]).toEqual([plain, true]);
  });

  it('has a chimera bite the harder where it had the better of it', () => {
    const bite = (isPressed: boolean): number => {
      const at = met('5.2.1', 'chimera');
      if (isPressed) at.a.effects.push({ name: 'x', from: 'foe', condition: 'restrained' });
      return dealtTo(does(at, 'Bite', HIT, HIT), 'a')['piercing'];
    };
    expect(bite(true)).toBeGreaterThan(bite(false) + 5);
  });

  it('has a doppelganger slam at an advantage in the first round alone', () => {
    const mode = (round: number): string | undefined => {
      const at = met('5.2.1', 'doppelganger');
      at.battle.round = round;
      const beat = does(at, 'Slam', HIT, HIT).find((one) => one.is === 'attack');
      return beat?.is === 'attack' ? beat.roll.mode : undefined;
    };
    expect([mode(1), mode(2)]).toEqual(['advantage', 'plain']);
  });

  it('has an oni in the shape of a person strike with a smaller glaive', () => {
    const cut = (shift?: string): number => {
      const at = met('5.1', 'oni');
      at.foe.shift = shift;
      if (shift) at.foe.creature = { ...at.foe.creature, size: shift === 'giant' ? 'large' : 'medium' };
      return dealtTo(does(at, 'Glaive', HIT, [10, 10], [10, 10]), 'a')['slashing'];
    };
    expect([cut(), cut('humanoid'), cut('giant')]).toEqual([24, 14, 24]);
  });
});

describe('a save repeated at the end of the next turn', () => {
  it('is not asked at the end of the turn it was brought on in, but of the one after', () => {
    for (const id of ['basilisk', 'medusa']) {
      const at = met('5.1', id);
      at.battle.turn = 'a';
      const { fail, worse } = doingOf('5.1', id, 'Petrifying Gaze') as { fail: HitEffect; worse: HitEffect };
      inflict(at.battle, at.foe, at.a, fail, { name: 'g', by: 'foe', save: { ability: 'con', dc: 12 } }, {}, rolls(), {
        worse,
      });
      endTurn(at.battle, at.a, rolls(ONE));
      expect(under(at.a), id).toEqual(['restrained']);
      at.battle.turn = 'a';
      endTurn(at.battle, at.a, rolls(ONE));
      expect(under(at.a), id).toEqual(['petrified']);
    }
  });

  it('is asked at the end of the coming turn where it was brought on in the turn of another', () => {
    const at = met('5.2.1', 'medusa');
    at.battle.turn = 'foe';
    does(at, 'Petrifying Gaze', ONE, ONE);
    expect(under(at.a)).toEqual(['restrained']);
    at.battle.turn = 'a';
    endTurn(at.battle, at.a, rolls(TWENTY));
    expect(under(at.a)).toEqual([]);
  });
});

describe('pushes and pulls of up to so many feet', () => {
  it('lets whoever has the hand of a creature choose how far, and not at all', () => {
    const feet = (pick: string): number => {
      const { battle } = askedThrough(
        () => {
          const made = battleOf([
            ['a', rulesShelf('5.2.1').monster('fire-giant'), 4, 4],
            ['foe', dummy({ hp: 500 }), 10, 4],
          ]);
          return made;
        },
        (made, draw) =>
          lays({ battle: made, foe: fighterIn(made, 'a') } as Met, fighterIn(made, 'foe'), { pushes: { feet: 15 } }) &&
          draw,
        rolls(),
        [pick]
      );
      return ((fighterIn(battle, 'foe').at % 20) - 10) * 5;
    };
    expect([feet('push-15'), feet('push-5'), feet('')]).toEqual([15, 5, 0]);
  });

  it('is asked of nobody for what always goes all the way, and pulls toward whoever does it', () => {
    const at = met('5.2.1', 'balor');
    at.a.at -= 5;
    const before = at.a.at;
    lays(at, at.a, { pushes: { feet: -25 } });
    expect(at.a.at).toBe(before + 5);
  });

  it('moves none larger than it says', () => {
    for (const [size, feet] of [
      ['large', 10],
      ['huge', 0],
    ] as const) {
      const at = met('5.2.1', 'fire-giant', { size });
      at.a.at -= 3;
      const before = at.a.at;
      lays(at, at.a, { pushes: { feet: 10, noLarger: 'large' } });
      expect([size, (before - at.a.at) * 5]).toEqual([size, feet]);
    }
  });

  it('is done all the way by one left to itself, but not to one a friend of its stands beside, unless down a pit', () => {
    const feet = (beside: boolean, pit?: number): number => {
      const ground = openGround(20, 20);
      const snares: Snare[] = pit ? [{ id: 'p', kind: 'pit', cells: [pit], tier: 0, sprung: 1, known: true }] : [];
      const battle = battleOf(
        [
          ['foe', dummy({ hp: 500 }), 4, 4],
          ['foe2', dummy({ hp: 500 }), beside ? 5 : 15, beside ? 5 : 15],
          ['a', dummy({ hp: 500 }), 5, 4],
        ],
        { ground: groundAfter(ground, snares) }
      );
      battle.snares = snares;
      const [foe, a] = ['foe', 'a'].map((id) => fighterIn(battle, id));
      const before = a.at;
      lays({ battle, foe } as Met, a, { pushes: { feet: 15 } });
      return (a.at - before) * 5;
    };
    expect([feet(false), feet(true), feet(true, 4 * 20 + 7)]).toEqual([15, 0, 10]);
  });

  it('is written so for every deed whose words say up to', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const told = rulesShelf(edition).monsters.flatMap(({ id, actions = [], bonus = [], legendary = [] }) =>
        [...actions, ...bonus, ...legendary]
          .filter(({ text }) => /\b(?:push|pull)\w*\b[^.]{0,60}\bup to \d+ feet/i.test(text))
          .filter((one) => !JSON.stringify(one).includes('"pushes"'))
          .map(({ name }) => `${id} ${name}`)
      );
      expect(told, edition).toEqual([]);
    }
  });
});

describe('what a creature dies of and leaves behind', () => {
  it('has a mouther take up one its bite kills, so that no body is left', () => {
    for (const [edition, name] of [
      ['5.1', 'Bites'],
      ['5.2.1', 'Bite'],
    ] as const) {
      const bitten = (hp: number): { beats: Beat[]; one: Fighter } => {
        const mouther = rulesShelf(edition).monster('gibbering-mouther');
        const battle = battleOf(
          [
            ['foe', dummy({ hp }), 7, 5],
            ['a', mouther, 8, 5],
          ],
          { edition }
        );
        for (const one of battle.fighters) one.stirred = true;
        const [one, by] = battle.fighters;
        return { beats: doesTo({ battle, foe: by, a: one, friend: one }, one, name, HIT), one };
      };
      const [killed, alive] = [bitten(1), bitten(500)];
      expect([killed.one.dead, killed.one.dust, alive.one.dust], edition).toEqual([true, true, undefined]);
      expect(killed.beats, edition).toContainEqual({ is: 'absorbs', who: 'a', target: 'foe' });
      expect(
        alive.beats.some((beat) => beat.is === 'absorbs'),
        edition
      ).toBe(false);
    }
  });

  it('has one a mummy strikes down turn to dust by the newer rules', () => {
    for (const id of ['mummy', 'mummy-lord']) {
      const at = met('5.2.1', id, { hp: 1 });
      does(at, 'Rotting Fist', HIT);
      expect([at.a.dead, at.a.dust], id).toEqual([true, true]);
    }
  });
});

describe('armour class as a creature is', () => {
  it('has an ankheg easier to hit while it lies prone by the older rules', () => {
    const at = met('5.1', 'ankheg');
    expect(armourOf(at.foe)).toBe(14);
    at.foe.effects.push({ name: 'prone', from: 'foe', condition: 'prone' });
    expect(armourOf(at.foe)).toBe(11);
    const newer = met('5.2.1', 'ankheg');
    newer.foe.effects.push({ name: 'prone', from: 'foe', condition: 'prone' });
    expect(armourOf(newer.foe)).toBe(14);
  });

  it('has a mage as the book tells it while its armour of magic lies on it, and no longer', () => {
    for (const [id, bare, told] of [
      ['mage', 12, 15],
      ['archmage', 14, 17],
    ] as const) {
      const at = met('5.2.1', id);
      expect(armourOf(at.foe), id).toBe(bare);
      castAhead(at.battle, at.foe, rolls());
      expect(armourOf(at.foe), id).toBe(told);
      at.foe.effects = at.foe.effects.filter(({ name }) => name !== 'mage-armor');
      expect(armourOf(at.foe), id).toBe(bare);
    }
  });
});

describe('what gets a creature out of harm', () => {
  it('is no help to an assassin that is incapacitated by the newer rules', () => {
    const taken = (edition: RulesEdition, isStunned: boolean): number => {
      const at = met(edition, 'fire-elemental', { hp: 100, ...evasive });
      if (isStunned) at.a.effects.push({ name: 'x', from: 'foe', condition: 'incapacitated' });
      at.foe.creature = { ...at.foe.creature, actions: [blast] };
      return 100 - (does(at, 'Blast', TWENTY) && at.a.hp);
    };
    const evasive: Partial<Creature> = { traits: [{ name: 'Evasion', text: '', does: 'evasion' }] };
    const blast: CreatureAction = {
      kind: 'save',
      name: 'Blast',
      text: '',
      save: 'dex',
      dc: 5,
      half: true,
      range: 30,
      targets: 1,
      fail: { damage: [{ dice: '20', type: 'fire' }] },
    };
    expect([taken('5.2.1', false), taken('5.2.1', true), taken('5.1', true)]).toEqual([0, 10, 0]);
  });

  it('is flying by only for one that flies', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const at = met(edition, 'flying-snake');
      expect(slipsBy(at.foe)).toBe(true);
      at.foe.effects.push({ name: 'prone', from: 'foe', condition: 'prone' });
      expect(slipsBy(at.foe)).toBe(false);
      at.foe.effects = [];
      at.foe.creature = { ...at.foe.creature, speed: { walk: 30 } };
      expect(slipsBy(at.foe)).toBe(false);
    }
  });
});

describe('who is held, and by what', () => {
  it('has one in the jaws of a tarrasque teleport nowhere by the newer rules', () => {
    const at = met('5.2.1', 'tarrasque');
    does(at, 'Bite', HIT);
    expect([under(at.a), isRooted(at.a)]).toEqual([['grappled', 'restrained'], true]);
    const older = met('5.1', 'tarrasque');
    does(older, 'Bite', HIT);
    expect(isRooted(older.a)).toBe(false);
  });

  it('has a mimic hold on with its pseudopod only while it is a thing, by the older rules', () => {
    const held = (shift?: string): string[] => {
      const at = met('5.1', 'mimic');
      at.foe.shift = shift;
      does(at, 'Pseudopod', HIT);
      return under(at.a);
    };
    expect([held('thing'), held()]).toEqual([['grappled'], []]);
  });

  it('has a bugbear drag along whom it holds at no cost', () => {
    const cost = (id: string): object => {
      const at = met('5.2.1', id);
      at.a.effects.push({ name: 'x', from: 'foe', condition: 'grappled', escape: 12 });
      return dragOf(at.battle, at.foe)(at.foe.at + 3);
    };
    expect([cost('bugbear-warrior'), cost('bugbear-stalker')]).toEqual([
      { times: 1, more: 0 },
      { times: 1, more: 0 },
    ]);
    expect(cost('ogre')).toEqual({ times: 1, more: 1 });
  });

  it('has a gorgon trample only one that lies prone', () => {
    const at = met('5.2.1', 'gorgon');
    expect(does(at, 'Trample', ONE).filter((beat) => beat.is === 'save')).toEqual([]);
    at.a.effects.push({ name: 'x', from: 'foe', condition: 'prone' });
    expect(does(at, 'Trample', ONE).filter((beat) => beat.is === 'save')).toHaveLength(1);
  });

  it('has a rug share what it is dealt with the one it smothers', () => {
    const { hit } = doingOf('5.2.1', 'animated-rug-of-smothering', 'Smother (Grapple)') as { hit: HitEffect };
    const at = met('5.2.1', 'animated-rug-of-smothering');
    lays(at, at.a, hit, 'Smother');
    const before = at.a.hp;
    const rug = at.foe.hp;
    inflict(
      at.battle,
      at.friend,
      at.foe,
      { damage: [{ dice: '10', type: 'force' }] },
      { name: 'y', by: 'friend' },
      {},
      rolls()
    );
    expect([rug - at.foe.hp, before - at.a.hp]).toEqual([5, 5]);
  });
});

describe('what ends of itself', () => {
  it('ends the likenesses of a cloaker as it starts or ends its turn in bright light', () => {
    const { spells } = doingOf('5.2.1', 'cloaker', 'Phantasms') as { spells: { as: { gives: object } }[] };
    const veiled = (isLit: boolean): Met => {
      const at = met('5.2.1', 'cloaker');
      if (!isLit) at.battle.ground = { ...at.battle.ground, isLit: () => 'dark' } as never;
      at.foe.effects.push({ name: 'mirror-image', from: 'foe', boon: spells[0].as.gives });
      return at;
    };
    const began = veiled(true);
    beginTurn(began.battle, began.foe, rolls());
    const ended = veiled(true);
    endTurn(ended.battle, ended.foe, rolls());
    const others = veiled(true);
    turnOf(others, others.a);
    expect([began, ended, others].map(({ foe }) => foe.effects.length)).toEqual([0, 0, 1]);
  });

  it('closes a wound of hell by the healing of a spell, and of nothing else, by the newer rules', () => {
    const festering = (edition: RulesEdition, name: string): number => {
      const at = met(edition, 'bearded-devil');
      at.a.effects.push({
        name: 'w',
        from: 'foe',
        festers: { damage: [], healed: edition === '5.1' ? true : 'spell' },
      });
      heal(at.battle, at.a, 5, name);
      return at.a.effects.length;
    };
    expect([festering('5.2.1', 'cure-wounds'), festering('5.2.1', 'Potion of Healing')]).toEqual([0, 1]);
    expect(festering('5.1', 'Potion of Healing')).toBe(0);
    for (const [id, name, part] of [
      ['bearded-devil', 'Infernal Glaive', 'then'],
      ['horned-devil', 'Infernal Tail', 'fail'],
    ] as const) {
      expect(JSON.stringify(doingOf('5.2.1', id, name)[part]), id).toContain('"healed":"spell"');
    }
  });

  it('is one fire that burns one, whichever flame it caught', () => {
    const at = met('5.1', 'fire-elemental');
    const { entering } = doingOf('5.1', 'fire-elemental', 'Fire Form') as { entering: HitEffect };
    does(at, 'Touch', HIT);
    lays(at, at.a, entering, 'Fire Form');
    expect(at.a.effects.filter(({ festers }) => festers)).toHaveLength(1);
  });
});

describe('what a creature may do, and how often', () => {
  it('has a manticore throw no more than the spikes it has till it rests', () => {
    const at = met('5.1', 'manticore');
    at.foe.used['Tail Spike'] = 24;
    at.foe.at += 6;
    expect(does(at, 'Multiattack')).toBeDefined();
    expect(useOf(at, 'Tail Spike')).toBeUndefined();
  });

  it('strikes with both hands on a sword by the way that draws no other for the left', () => {
    for (const id of ['veteran', 'half-red-dragon-veteran']) {
      const at = met('5.1', id);
      const ways = usesOf(at.battle, at.foe, 'action').filter(({ action }) => action.name === 'Multiattack');
      const steps = ways.map((use) => use.steps as readonly ActionStep[]);
      expect(steps.map((way) => way.map(({ times, of }) => `${times} ${of.join()}`))).toEqual([
        ['2 Longsword', '1 Shortsword'],
        ['2 Longsword'],
      ]);
      doesWay(at, 1);
      expect(strikesTwoHanded(at.battle, at.foe), id).toBe(true);
      doesWay(at, 0);
      expect(strikesTwoHanded(at.battle, at.foe), id).toBe(false);
    }
  });

  it('has those whose two blows are of one of two kinds strike both of the one', () => {
    for (const [id, near, far] of [
      ['warrior-veteran', 'Greatsword', 'Heavy Crossbow'],
      ['bugbear-stalker', 'Morningstar', 'Javelin'],
      ['oni', 'Claw', 'Nightmare Ray'],
    ]) {
      const { steps, or } = doingOf('5.2.1', id, 'Multiattack') as { steps: ActionStep[]; or: ActionStep[][] };
      expect([steps, ...or], id).toEqual([[{ times: 2, of: [near] }], [{ times: 2, of: [far] }]]);
    }
  });

  it('has a hag go to another plane by itself, and send nobody there', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const at = met(edition, 'night-hag');
      at.foe.side = 'party';
      const ways = castsOf(at.battle, at.foe, 'action').filter(({ cast }) => cast?.spell.id === 'plane-shift');
      expect(
        ways.map(({ cast }) => cast?.way),
        edition
      ).toEqual(['go']);
      const beats = doesPlain(at, ways[0]);
      expect(
        beats.filter((beat) => beat.is === 'works'),
        edition
      ).toMatchObject([{ wrought: { is: 'left', many: 0 } }]);
      expect([at.foe.gone, at.a.gone], edition).toEqual([true, undefined]);
    }
  });

  it('has a djinni and an efreeti call up an elemental of their own kind alone', () => {
    for (const [id, kind] of [
      ['djinni', 'air-elemental'],
      ['efreeti', 'fire-elemental'],
    ]) {
      const { spells } = doingOf('5.1', id, 'Innate Spellcasting') as { spells: { spell: string; as?: object }[] };
      expect(spells.find(({ spell }) => spell === 'conjure-elemental')?.as, id).toMatchObject({
        summon: { ways: [{ count: 1, ids: [kind] }] },
      });
    }
  });

  it('has a kraken spread its ink under water alone by the newer rules', () => {
    const at = met('5.2.1', 'kraken');
    expect(useOf(at, 'Toxic Ink', 'legendary')).toBeUndefined();
    expect(doingOf('5.2.1', 'kraken', 'Toxic Ink')['onward']).toEqual({ move: 1 });
  });
});

function doesWay(at: Met, way: number): void {
  at.foe.spent = { ...at.foe.spent, action: false, bonus: false, pending: undefined };
  const use = usesOf(at.battle, at.foe, 'action').filter(({ action }) => action.name === 'Multiattack')[way];
  doesPlain(at, use);
}
function doesPlain(at: Met, use: Parameters<typeof perform>[2]): Beat[] {
  return perform(at.battle, at.foe, use, {}, rolls());
}
