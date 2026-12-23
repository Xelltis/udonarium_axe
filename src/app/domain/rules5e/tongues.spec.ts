import { ADVENTURER_ROLES, type AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { shapeInto } from '@axe/domain/rules5e/shapes';
import { ALL_TONGUES, sharesTongue, TONGUES, tonguesOf } from '@axe/domain/rules5e/tongues';
import { choicesFor, heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

/** Two, each with the languages told. */
function two(mine: string[] | undefined, theirs: string[] | undefined) {
  const battle = battleOf([
    ['me', dummy({ tongues: mine }), 5, 5],
    ['foe', dummy({ tongues: theirs }), 6, 5],
  ]);
  return [fighterIn(battle, 'me'), fighterIn(battle, 'foe')] as const;
}

describe('the languages one understands', () => {
  it('let two understand one another by one both know, or by any where one knows them all', () => {
    const talk = (mine: string[] | undefined, theirs: string[] | undefined) => sharesTongue(...two(mine, theirs));
    expect(talk(['common', 'orc'], ['orc'])).toBe(true);
    expect(talk(['common'], ['orc'])).toBe(false);
    expect([talk([ALL_TONGUES], ['orc']), talk(['orc'], [ALL_TONGUES])]).toEqual([true, true]);
    expect([talk([ALL_TONGUES], undefined), talk(undefined, [ALL_TONGUES]), talk(undefined, undefined)]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('are none while something on it keeps it from understanding any', () => {
    const [me, foe] = two(['common'], ['common']);
    foe.effects.push({ name: 'feeblemind', from: 'me', boon: { noTongue: true } });
    expect([tonguesOf(me), tonguesOf(foe), sharesTongue(me, foe)]).toEqual([['common'], [], false]);
  });

  it.each(EDITIONS)('are told of every creature by names the books have (%s)', (edition) => {
    const { monsters, monster } = rulesShelf(edition);
    const known: readonly string[] = TONGUES;
    expect(
      monsters.flatMap(({ id, tongues = [] }) => tongues.filter((one) => !known.includes(one)).map(() => id))
    ).toEqual([]);
    expect(monster(edition === '5.1' ? 'goblin' : 'goblin-warrior').tongues).toEqual(['common', 'goblin']);
    expect(monster('wolf').tongues).toBeUndefined();
  });

  it('stay with one turned into a beast that keeps its mind, and go with one that does not', () => {
    const battle = battleOf([['me', dummy({ tongues: ['common', 'elvish'] }), 5, 5]]);
    const me = fighterIn(battle, 'me');
    const wolf: Creature = rulesShelf('5.2.1').monster('wolf');
    shapeInto(me, wolf, { name: 'wild-shape', by: 'me', mind: true }, '5.2.1');
    expect(tonguesOf(me)).toEqual(['common', 'elvish']);
    me.effects = [];
    shapeInto(me, wolf, { name: 'polymorph', by: 'me' }, '5.2.1');
    expect(tonguesOf(me)).toEqual([]);
  });
});

describe('the languages an adventurer knows', () => {
  const knows = (role: AdventurerRole, edition: RulesEdition, picks: ClassPicks = {}, level = 1): readonly string[] =>
    heroOf(role, level, edition, picks).tongues ?? [];
  const asked = (role: AdventurerRole, edition: RulesEdition, picks: ClassPicks = {}, level = 1) =>
    choicesFor(role, level, edition, picks).filter(({ are }) => are === 'tongues' || are === 'trades');

  it('are common, and two of its choice by the newer rules whatever its people and its past', () => {
    for (const people of ['dwarf', 'halfling', 'tiefling-infernal'])
      for (const role of ADVENTURER_ROLES) {
        const tongues = knows(role, '5.2.1', { people });
        const more = role === 'rogue' ? 2 : role === 'druid' ? 1 : 0;
        expect([role, tongues[0], tongues.length, new Set(tongues).size]).toEqual([role, 'common', 3 + more, 3 + more]);
      }
  });

  it('are those of its people by the older rules, and as many more as that lets it choose', () => {
    const own = {
      human: ['common'],
      'hill-dwarf': ['common', 'dwarvish'],
      'high-elf': ['common', 'elvish'],
      'lightfoot-halfling': ['common', 'halfling'],
      'rock-gnome': ['common', 'gnomish'],
      dragonborn: ['common', 'draconic'],
      'half-elf': ['common', 'elvish'],
      'half-orc': ['common', 'orc'],
      tiefling: ['common', 'infernal'],
    };
    const chooses = ['human', 'high-elf', 'half-elf'];
    for (const [people, all] of Object.entries(own)) {
      const picks = { people, 'past-trade.1': 'dice-set', 'past-trade.2': 'flute' };
      const tongues = knows('fighter', '5.1', picks);
      expect([people, tongues.slice(0, all.length)]).toEqual([people, all]);
      expect([people, tongues.length]).toEqual([people, all.length + (chooses.includes(people) ? 1 : 0)]);
    }
  });

  it('are two more for one of a temple by the older rules, none of them a tool', () => {
    const picks = { people: 'half-orc', past: 'acolyte' };
    expect(knows('fighter', '5.1', picks)).toHaveLength(4);
    expect(asked('fighter', '5.1', picks).map(({ id }) => id)).toEqual(['tongue.1', 'tongue.2']);
    expect(asked('fighter', '5.1', picks)[0].of).not.toContain('flute');
  });

  it('may be left for tools by one with a past of its own, which it is proficient with then', () => {
    const picks = { people: 'half-orc', 'past-trade.1': 'thieves-tools', 'past-trade.2': 'sylvan' };
    const one = heroOf('fighter', 1, '5.1', picks);
    expect(one.tongues).toEqual(['common', 'orc', 'sylvan']);
    expect(one.tools).toEqual({ 'thieves-tools': 2 });
    const [first] = asked('rogue', '5.1');
    expect([first.id, first.of.includes('thieves-tools'), first.of.includes('flute')]).toEqual([
      'past-trade.1',
      false,
      true,
    ]);
  });

  it('are chosen of the standard ones by the newer rules, and of the rare ones too by the older', () => {
    expect(asked('fighter', '5.2.1')[0].of).toEqual([
      'common-sign',
      'draconic',
      'dwarvish',
      'elvish',
      'giant',
      'gnomish',
      'goblin',
      'halfling',
      'orc',
    ]);
    const older = asked('fighter', '5.1')[0].of;
    expect(older).toEqual(expect.arrayContaining(['undercommon', 'sylvan', 'orc']));
    expect(older).not.toContain('common');
    const standard = ['dwarvish', 'elvish', 'giant', 'gnomish', 'goblin', 'halfling', 'orc'];
    for (let seed = 0; seed < 30; seed++) {
      const [, ...drawn] = heroOf('fighter', 1, '5.1', {}, `${seed}`).tongues ?? [];
      expect(drawn.filter((one) => !standard.includes(one))).toEqual([]);
    }
  });

  it('are never the same twice, what was said of one choice kept from the draw of another', () => {
    expect(knows('fighter', '5.1', { 'tongue.1': 'giant', 'past-trade.1': 'giant' })).toHaveLength(4);
    for (const one of ['dwarvish', 'elvish', 'giant', 'gnomish', 'goblin', 'halfling', 'orc'])
      expect(asked('rogue', '5.2.1', { 'calling-tongue@1.1': one })[2].value).toBe(one);
  });

  it('grow by its calling as the books say', () => {
    const picks = { people: 'dragonborn', 'past-trade.1': 'dice-set', 'past-trade.2': 'flute' };
    const older = (role: AdventurerRole, level = 1) => knows(role, '5.1', picks, level);
    expect(older('druid')).toEqual(['common', 'draconic', 'druidic']);
    expect([older('monk', 12), older('monk', 13)]).toEqual([['common', 'draconic'], [ALL_TONGUES]]);
    expect(knows('monk', '5.2.1', {}, 20)).toHaveLength(3);
    expect([1, 5, 6, 14].map((level) => older('ranger', level).length)).toEqual([3, 3, 4, 5]);
    expect([1, 2].map((level) => knows('ranger', '5.2.1', {}, level).length)).toEqual([3, 5]);
    expect(older('rogue')).toEqual(['common', 'draconic', 'thieves-cant']);
    expect(older('sorcerer')).toEqual(['common', 'draconic']);
    expect(asked('rogue', '5.2.1').map(({ id }) => id)).toEqual(['tongue.1', 'tongue.2', 'calling-tongue@1.1']);
    expect(asked('rogue', '5.2.1')[2].of).toEqual(expect.arrayContaining(['infernal', 'orc']));
  });

  it('are told apart by what its people and its past gave it, however much its calling has taught it', () => {
    const picks = { people: 'dragonborn', past: 'own', 'past-trade.1': 'elvish', 'past-trade.2': 'flute' };
    const born = (role: AdventurerRole, level = 1) => heroOf(role, level, '5.1', picks).bornWith;
    for (const role of ADVENTURER_ROLES)
      expect(born(role, 20), role).toEqual({ walk: 30, tongues: ['common', 'draconic', 'elvish'] });
    const [halfling, dwarf] = [
      heroOf('monk', 13, '5.1', { ...picks, people: 'lightfoot-halfling' }),
      heroOf('druid', 1, '5.2.1', { people: 'dwarf', 'tongue.1': 'giant', 'tongue.2': 'orc' }),
    ];
    expect([halfling.bornWith, halfling.speed.walk]).toEqual([
      { walk: 25, tongues: ['common', 'halfling', 'elvish'] },
      45,
    ]);
    expect(dwarf.bornWith?.tongues).toEqual(['common', 'giant', 'orc']);
  });

  it('are of what its favored enemies speak for a ranger of the older rules', () => {
    const of = (enemy: string) =>
      asked('ranger', '5.1', { 'favored-enemy': enemy }).find(({ id }) => id.startsWith('enemy-tongue'))?.of;
    expect(of('giant')).toEqual(['giant', 'orc']);
    expect(of('elemental')).toEqual(['primordial']);
    expect(of('ooze')).toBeUndefined();
    expect(asked('ranger', '5.1', {}, 14).filter(({ id }) => id.startsWith('enemy-tongue'))).toHaveLength(3);
  });

  it('are the same whenever the same one is made', () => {
    expect(heroOf('ranger', 6, '5.1', {}, 'a').tongues).toEqual(heroOf('ranger', 6, '5.1', {}, 'a').tongues);
    const drawn = Array.from({ length: 20 }, (_, seed) => `${heroOf('fighter', 1, '5.1', {}, `${seed}`).tongues}`);
    expect(new Set(drawn).size).toBeGreaterThan(5);
  });
});
