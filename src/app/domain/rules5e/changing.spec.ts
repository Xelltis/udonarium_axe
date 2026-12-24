import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import type { Use } from '@axe/domain/rules5e/blows';
import { cannotChangeAt, revert } from '@axe/domain/rules5e/changing';
import { boonsAbout, dropEffects, isHeldBack, speedOf } from '@axe/domain/rules5e/conditions';
import { hurt } from '@axe/domain/rules5e/harm';
import { ownShapeOf, trulyOf } from '@axe/domain/rules5e/own-shapes';
import type { Creature, DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { formsFor } from '@axe/domain/rules5e/shapes';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;

/** A monster of the books with somebody a good way off. */
function alone(edition: RulesEdition, monster: string, over: Partial<Creature> = {}): Battle {
  const battle = battleOf(
    [
      ['foe', { ...rulesShelf(edition).monster(monster), ...over }, 5, 5],
      ['a', dummy({ hp: 200 }), 12, 5],
    ],
    { edition }
  );
  battle.turn = 'foe';
  return battle;
}

/** Everything the monster may do now, its action and its bonus action its own again. */
function mayDo(battle: Battle): Use[] {
  const foe = fighterIn(battle, 'foe');
  foe.spent = freshTurn();
  return (['action', 'bonus'] as const).flatMap((as) => usesOf(battle, foe, as));
}

const isChange = ({ action }: Use): boolean => action.kind === 'changes';
/** The names of what the monster may do now, but for what anybody may. */
const deeds = (battle: Battle): string[] =>
  mayDo(battle)
    .filter((use) => !isChange(use) && !use.action.anybodys)
    .map(({ action }) => action.name);
/** The shapes the monster may change into now. */
const shapes = (battle: Battle): string[] => mayDo(battle).flatMap(({ into }) => into ?? []);

/** Has the monster change into a shape, by the id of that. */
function changed(battle: Battle, into: string): Beat[] {
  const use = mayDo(battle).find((one) => one.into === into);
  if (!use) throw new Error(`no ${into}`);
  return perform(battle, fighterIn(battle, 'foe'), use, {}, rolls());
}

function struck(battle: Battle, amount: number, type: DamageKind, from: object = {}): Fighter {
  const foe = fighterIn(battle, 'foe');
  const thrown = { dice: '', faces: [], total: amount };
  hurt(battle, foe, [{ type, amount, thrown }] as never, { by: 'a', name: 'x', ...from }, rolls());
  return foe;
}

describe('a creature with shapes of its own', () => {
  it('is met in the shape it fights in, with the numbers and as large as it is there', () => {
    const of = (edition: RulesEdition, monster: string): (string | number | undefined)[] => {
      const { shift, creature, span } = fighterIn(alone(edition, monster), 'foe');
      return [shift, creature.ac, creature.speed.walk, span];
    };
    expect(of('5.1', 'werebear')).toEqual(['hybrid', 11, 40, 2]);
    expect(of('5.1', 'werewolf')).toEqual(['hybrid', 12, 30, 1]);
    expect(of('5.2.1', 'werewolf')).toEqual(['hybrid', 15, 30, 2]);
    expect(of('5.1', 'mimic')).toEqual(['thing', 12, 15, 1]);
    expect(of('5.1', 'vampire')).toEqual([undefined, 16, 30, 1]);
  });

  it('changes into another by its action in the older rules, and a lycanthrope by its bonus action in the newer', () => {
    const paid = (edition: RulesEdition): (boolean | undefined)[] => {
      const battle = alone(edition, 'werewolf');
      const beats = changed(battle, 'wolf');
      expect(beats).toContainEqual({ is: 'changes', who: 'foe', into: 'wolf', span: 1 });
      const { action, bonus } = fighterIn(battle, 'foe').spent;
      return [action, bonus];
    };
    expect(paid('5.1')).toEqual([true, undefined]);
    expect(paid('5.2.1')).toEqual([undefined, true]);
  });

  it('does in a shape what the books give it there alone', () => {
    const battle = alone('5.1', 'werewolf');
    fighterIn(battle, 'a').at = fighterIn(battle, 'foe').at + 1;
    expect(deeds(battle)).toEqual(['Multiattack', 'Bite', 'Claws']);
    changed(battle, 'wolf');
    expect(deeds(battle)).toEqual(['Bite']);
    changed(battle, 'true');
    expect(deeds(battle)).toEqual(expect.arrayContaining(['Multiattack', expect.stringContaining('Spear')]));
    expect(deeds(battle).filter((name) => ['Bite', 'Claws'].includes(name))).toEqual([]);
  });

  it('may change into any of its shapes but the one it is in', () => {
    const battle = alone('5.1', 'quasit');
    expect(shapes(battle)).toEqual(['bat', 'centipede', 'toad']);
    changed(battle, 'bat');
    expect(shapes(battle)).toEqual(['true', 'centipede', 'toad']);
    expect(fighterIn(battle, 'foe').creature.speed).toEqual({ walk: 10, fly: 40 });
    changed(battle, 'true');
    expect(fighterIn(battle, 'foe').creature).toEqual(rulesShelf('5.1').monster('quasit'));
  });

  it('may change into none it has no room to be as large as', () => {
    const battle = alone('5.1', 'werebear');
    changed(battle, 'true');
    const foe = fighterIn(battle, 'foe');
    for (let row = 0; row < 20; row++) for (let col = 0; col < 20; col++) battle.ground.cells[row * 20 + col] = 0;
    battle.ground.cells[foe.at] = battle.ground.cells[battle.ground.cells.length - 1] = 1;
    expect(shapes(battle)).toEqual([]);
  });

  it('lets go of whom it cannot hold in the shape it takes, and of nobody else', () => {
    const holding = (edition: RulesEdition, monster: string, name: string, into: string): string[] => {
      const battle = alone(edition, monster);
      const [foe, a] = [fighterIn(battle, 'foe'), fighterIn(battle, 'a')];
      a.at = foe.at + 1;
      a.effects.push({ name, from: 'foe', condition: 'grappled', escape: 18 });
      changed(battle, into);
      return a.effects.map(({ condition }) => condition!);
    };
    expect(holding('5.2.1', 'vampire', 'Grave Strike', 'mist')).toEqual([]);
    expect(holding('5.2.1', 'vampire', 'Grave Strike', 'bat')).toEqual([]);
    expect(holding('5.1', 'vampire', 'Unarmed Strike (Grapple)', 'mist')).toEqual([]);
    expect(holding('5.1', 'imp', 'Grapple', 'raven')).toEqual(['grappled']);
  });

  it('is what it truly is again once it dies', () => {
    const battle = alone('5.1', 'werebear');
    const foe = struck(battle, 500, 'fire');
    expect([foe.dead, foe.shift, foe.span, foe.creature.ac]).toEqual([true, undefined, 1, 10]);
  });

  it('is kept in its true shape by a moonbeam till it leaves that', () => {
    for (const edition of EDITIONS) {
      const battle = alone(edition, 'werewolf');
      const foe = fighterIn(battle, 'foe');
      revert(battle, foe);
      foe.effects.push({ name: 'moonbeam', from: 'a', until: 'leaves', keepsShape: true });
      expect(shapes(battle), edition).toEqual([]);
      dropEffects(foe, () => true);
      expect(shapes(battle), edition).toEqual(['hybrid', 'wolf']);
    }
  });

  it('is seen for what it is in a field that stills magic where it changes by magic, and in its shape again out of it', () => {
    const battle = alone('5.1', 'oni');
    changed(battle, 'small-humanoid');
    const foe = fighterIn(battle, 'foe');
    expect(foe.span).toBe(1);
    battle.standing.push({ spell: 'antimagic-field', from: 'a', cells: [foe.at], centre: foe.at, level: 8 } as never);
    perform(battle, fighterIn(battle, 'a'), usesOf(battle, fighterIn(battle, 'a'), 'action')[0], {}, rolls());
    expect([foe.stilled, foe.creature.size, foe.shift]).toEqual([true, 'large', 'small-humanoid']);
  });
});

describe('a spell that turns somebody into another creature', () => {
  it('has no effect on a shapechanger by the older rules, and has on any by the newer', () => {
    const turned = (edition: RulesEdition, spell: string): boolean => {
      const battle = alone(edition, 'werewolf');
      const asked = rulesShelf(edition).spellOf(spell)!.shape!;
      return formsFor(battle, fighterIn(battle, 'a'), asked, fighterIn(battle, 'foe')).length > 0;
    };
    for (const spell of ['polymorph', 'true-polymorph']) {
      expect(turned('5.1', spell), spell).toBe(false);
      expect(turned('5.2.1', spell), spell).toBe(true);
    }
  });

  it('leaves one with shapes of its own in its true one as it ends', () => {
    const battle = battleOf(
      [
        ['foe', rulesShelf('5.2.1').monster('werewolf'), 5, 5],
        ['a', casterOf({ polymorph: 4 }), 8, 5],
      ],
      { edition: '5.2.1' }
    );
    const [caster, foe] = [fighterIn(battle, 'a'), fighterIn(battle, 'foe')];
    const use = usesOf(battle, caster, 'action').find(({ cast }) => cast?.spell.id === 'polymorph')!;
    perform(battle, caster, use, { targets: ['foe'] }, rolls([1, 20], [1, 20]));
    expect([foe.creature.type, foe.creature.shifts]).toEqual(['monstrosity', undefined]);
    expect(foe.creature.id).not.toBe('werewolf');

    const beats = dropEffects(foe, ({ shapes: isShape }) => isShape === true);

    expect([foe.creature.id, foe.shift, foe.span]).toEqual(['werewolf', undefined, 1]);
    expect(beats).toContainEqual({ is: 'changes', who: 'foe', into: 'true', span: 1, quiet: true });
  });
});

describe('a vampire', () => {
  it('may do nothing as mist but change back, and goes where air does', () => {
    for (const edition of EDITIONS) {
      const battle = alone(edition, 'vampire');
      const foe = fighterIn(battle, 'foe');
      changed(battle, 'mist');
      expect(mayDo(battle).every(isChange), edition).toBe(true);
      expect(shapes(battle), edition).toEqual(['true', 'bat']);
      expect([isHeldBack(foe, 'action'), ownShapeOf(foe)?.id], edition).toEqual([true, 'mist']);
      expect(
        boonsAbout(battle, foe).some(({ flows }) => flows),
        edition
      ).toBe(true);
    }
  });

  it('is harmed as mist by nothing without magic but sunlight in the older rules, and half by all else in the newer', () => {
    const taken = (edition: RulesEdition, type: DamageKind, from: object = {}): number => {
      const battle = alone(edition, 'vampire');
      changed(battle, 'mist');
      const foe = struck(battle, 40, type, from);
      return foe.maxHp - foe.hp;
    };
    expect(taken('5.1', 'fire')).toBe(0);
    expect(taken('5.1', 'slashing')).toBe(0);
    expect(taken('5.1', 'fire', { magical: true })).toBe(40);
    expect(taken('5.1', 'radiant', { sunlit: true })).toBe(40);
    expect(taken('5.2.1', 'fire', { magical: true })).toBe(20);
    expect(taken('5.2.1', 'radiant', { sunlit: true })).toBe(40);
  });

  it('cannot change in sunlight, nor in water that runs', () => {
    for (const edition of EDITIONS) {
      const battle = alone(edition, 'vampire');
      const [foe, caster] = [fighterIn(battle, 'foe'), fighterIn(battle, 'a')];
      expect(cannotChangeAt(battle, foe), edition).toBe(false);
      const { ground } = battle;
      battle.ground = { ...ground, waters: new Map([[foe.at, 5]]), running: new Set([foe.at]) };
      expect([cannotChangeAt(battle, foe), shapes(battle)], edition).toEqual([true, []]);
      battle.ground = ground;
      caster.creature = casterOf({ sunbeam: 6 });
      caster.at = foe.at + 3;
      const use = usesOf(battle, caster, 'action').find(({ cast }) => cast?.spell.id === 'sunbeam')!;
      perform(battle, caster, use, { at: caster.at + 4 }, rolls());
      expect([cannotChangeAt(battle, foe), shapes(battle)], edition).toEqual([true, []]);
    }
  });

  it('flies as a bat, and strikes with nothing as one but its bite', () => {
    const battle = alone('5.1', 'vampire');
    const foe = fighterIn(battle, 'foe');
    changed(battle, 'bat');
    expect([foe.creature.size, foe.creature.speed]).toEqual(['tiny', { walk: 5, fly: 30 }]);
    expect(speedOf(battle, foe)).toBe(30);
    expect(deeds(battle)).toEqual(['Bite', 'Charm', 'Children of the Night']);
  });
});

describe('a creature that changes into others of the books', () => {
  it('has the hit points it had, and by the older rules what the books leave it', () => {
    const battle = alone('5.1', 'couatl');
    const foe = fighterIn(battle, 'foe');
    foe.hp = 40;
    changed(battle, 'brown-bear');
    expect([foe.hp, foe.maxHp, foe.creature.size]).toEqual([40, 97, 'large']);
    expect(foe.creature.ac).toBe(rulesShelf('5.1').monster('brown-bear').ac);
    expect(foe.creature.scores.slice(3)).toEqual(rulesShelf('5.1').monster('couatl').scores.slice(3));
    expect(foe.creature.traits?.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['Magic Weapons', 'Keen Smell'])
    );
    expect(foe.creature.immune).toEqual(rulesShelf('5.1').monster('couatl').immune);
    changed(battle, 'true');
    expect(foe.creature.id).toBe('couatl');
  });

  it('keeps what lets it make a save it failed, and the change itself, where it is a dragon of the older rules', () => {
    const battle = alone('5.1', 'adult-gold-dragon');
    changed(battle, 'brown-bear');
    const { traits = [], actions = [], legendary } = fighterIn(battle, 'foe').creature;
    expect(traits.map(({ name }) => name)).toEqual(['Keen Smell', 'Legendary Resistance']);
    expect(actions.map(({ name }) => name)).toEqual(['Multiattack', 'Bite', 'Claws', 'Change Shape']);
    expect(legendary).toBeUndefined();
  });

  it('is none stronger than itself, the strongest first, and of the kinds the books name alone', () => {
    const battle = alone('5.1', 'deva');
    const forms = shapes(battle).map((id) => rulesShelf('5.1').monster(id));
    expect(forms.length).toBeGreaterThan(20);
    expect(forms.every(({ cr, type }) => cr <= 10 && ['beast', 'humanoid'].includes(type))).toBe(true);
    const crs = forms.map(({ cr }) => cr);
    expect(crs).toEqual([...crs].sort((a, b) => b - a));
  });

  it('casts what the newer rules have it change by, holding to nothing, with its own hit points', () => {
    const battle = alone('5.2.1', 'adult-gold-dragon');
    const foe = fighterIn(battle, 'foe');
    const use = mayDo(battle).find(({ cast }) => cast?.spell.id === 'shapechange' && cast.way === 'commoner')!;
    perform(battle, foe, use, {}, rolls());
    expect([foe.creature.id, foe.holding, foe.hp]).toEqual(['commoner', undefined, foe.maxHp]);
    expect(foe.maxHp).toBe(
      trulyOf(foe).hp === foe.maxHp ? foe.maxHp : rulesShelf('5.2.1').monster('adult-gold-dragon').hp
    );
  });
});
