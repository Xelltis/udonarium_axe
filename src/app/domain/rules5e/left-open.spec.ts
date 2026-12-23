import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { bestPlan, temperOf } from '@axe/domain/rules5e/choose';
import { passivePerceptionOf } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { countSeconds } from '@axe/domain/rules5e/interventions';
import {
  EVERY_SKILL,
  isLeftOpen,
  settledByDraw,
  settledOf,
  tonguesOffered,
  tonguesToPick,
  withSettled,
} from '@axe/domain/rules5e/left-open';
import { inVariant, settledWords, variantDrawn, writeSettled } from '@axe/domain/rules5e/monster-variants';
import { restLong } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { SKILLS } from '@axe/domain/rules5e/skills';
import { STANDARD_TONGUES } from '@axe/domain/rules5e/tongues';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const of = (edition: RulesEdition, id: string, written?: string): Creature =>
  inVariant(rulesShelf(edition).monster(id), written, rulesShelf(edition).spells);
/** What is drawn for a creature by many draws, spread over all there are. */
const drawnFor = (edition: RulesEdition, id: string, many: number): string[] =>
  Array.from({ length: many }, (_, at) => variantDrawn(rulesShelf(edition).monster(id), at / many, edition)!);

describe('what its book leaves the game master to settle of a creature', () => {
  it('is its size, its languages, its skill and its wishes, and nothing of one the book settles all of', () => {
    expect(rulesShelf('5.2.1').monster('mage').open).toEqual({ size: 'small', tongues: { count: 3 } });
    expect(rulesShelf('5.2.1').monster('commoner').open).toEqual({ size: 'small', skill: true });
    expect(rulesShelf('5.2.1').monster('efreeti').open).toEqual({ wishes: 30 });
    expect(rulesShelf('5.1').monster('mage').open).toEqual({ tongues: { count: 4, usual: true } });
    expect(rulesShelf('5.1').monster('skeleton').open).toEqual({ tongues: { count: 'any', usual: true } });
    expect(rulesShelf('5.1').monster('lich').open).toEqual({ tongues: { count: 5 } });
    const goblin = rulesShelf('5.2.1').monster('goblin-warrior');
    expect([goblin.open, isLeftOpen(goblin), inVariant(goblin, 'small')]).toEqual([undefined, false, goblin]);
  });

  it('is the first there is to pick where nobody settles it', () => {
    const commoner = of('5.2.1', 'commoner');
    expect([commoner.size, commoner.skills, commoner.open]).toEqual(['medium', { acrobatics: 2 }, undefined]);
    expect(commoner.variant).toBe('medium+acrobatics');
    expect(of('5.2.1', 'mage').tongues).toEqual(['common']);
    expect(of('5.1', 'skeleton')).toMatchObject({ tongues: ['common'], variant: 'common' });
    expect(of('5.2.1', 'commoner')).toBe(inVariant(rulesShelf('5.2.1').monster('commoner')));
  });

  it('is settled by the words written of it, whatever of them makes no sense for it left out', () => {
    const mage = of('5.2.1', 'mage', 'small+elvish+common+orc+gnoll+giant+athletics+wishes');
    expect([mage.size, mage.tongues]).toEqual(['small', ['common', 'elvish', 'orc', 'gnoll']]);
    expect([mage.skills?.['athletics'], mage.variant]).toEqual([undefined, 'small+elvish+orc+gnoll']);
    expect(settledOf(rulesShelf('5.2.1').monster('mage'), settledWords('small+orc+orc'))).toEqual({
      size: 'small',
      tongues: ['orc'],
    });
  });

  it('is another language than Common for one said only to speak some, but never less than it is named with', () => {
    expect(of('5.1', 'cultist', 'goblin').tongues).toEqual(['goblin']);
    expect(of('5.1', 'assassin', 'elvish+infernal').tongues).toEqual(['thieves-cant', 'elvish', 'infernal']);
    expect(of('5.1', 'zombie', 'elvish+infernal+orc+giant+common').tongues).toHaveLength(5);
    expect(of('5.2.1', 'spy', 'elvish').tongues).toEqual(expect.arrayContaining(['common', 'elvish']));
  });

  it('offers every language but those it is named with', () => {
    const [spy, assassin] = [rulesShelf('5.2.1').monster('mage'), rulesShelf('5.1').monster('assassin')];
    expect(tonguesOffered(spy)).not.toContain('common');
    expect(tonguesOffered(spy)).toContain('undercommon');
    expect([tonguesOffered(assassin).includes('common'), tonguesOffered(assassin).includes('thieves-cant')]).toEqual([
      true,
      false,
    ]);
    expect(tonguesOffered(spy)).not.toContain('all');
    expect([tonguesToPick(spy), tonguesToPick(rulesShelf('5.1').monster('ghost')) > 20]).toEqual([3, true]);
  });

  it('is drawn, either size and every skill as likely, and as many languages as it is to have', () => {
    const commoners = drawnFor('5.2.1', 'commoner', 72).map(settledWords);
    expect(commoners.filter(([size]) => size === 'small')).toHaveLength(36);
    for (const drawn of ['small', 'medium'])
      expect(new Set(commoners.flatMap(([size, skill]) => (size === drawn ? [skill] : [])))).toEqual(
        new Set(EVERY_SKILL)
      );
    for (const written of drawnFor('5.2.1', 'archmage', 500)) {
      const { tongues = [] } = of('5.2.1', 'archmage', written);
      expect([tongues.length, new Set(tongues).size, tongues.includes('undefined')]).toEqual([6, 6, false]);
    }
    for (const written of drawnFor('5.1', 'mage', 500))
      expect(new Set(of('5.1', 'mage', written).tongues).size).toBe(4);
    expect(new Set(drawnFor('5.1', 'skeleton', 9))).toEqual(new Set(['common']));
  });

  it('is never a language it is named with already as it is drawn', () => {
    const [last, ...named] = STANDARD_TONGUES['5.2.1'];
    const learned = { ...rulesShelf('5.2.1').monster('spy'), tongues: ['common', ...named] };
    for (const drawn of [0, 0.4, 0.9]) expect(settledByDraw(learned, drawn, '5.2.1').tongues).toEqual([last]);
  });

  it('is written and read back as it was', () => {
    for (const id of ['mage', 'commoner', 'djinni', 'half-dragon', 'mummy-lord']) {
      for (const written of drawnFor('5.2.1', id, 40)) {
        const creature = rulesShelf('5.2.1').monster(id);
        expect(writeSettled(settledOf(creature, settledWords(written)))).toBe(written);
      }
    }
  });

  it('is told apart from one of which nothing is open, though nothing be settled of it', () => {
    const { variant, tongues } = of('5.2.1', 'zombie', '');
    expect([variant, tongues]).toEqual(['none', ['common']]);
    expect(of('5.2.1', 'zombie', variant!).tongues).toEqual(['common']);
    expect(of('5.2.1', 'ogre', '').variant).toBeUndefined();
  });
});

describe('a commoner trained in a skill', () => {
  const about = (skill: string): { battle: Battle; one: Fighter } => {
    const battle = battleOf([['a', of('5.2.1', 'commoner', skill), 1, 1]], { edition: '5.2.1' });
    return { battle, one: fighterIn(battle, 'a') };
  };

  it('is proficient in it, and rolls its checks with that alone at an advantage', () => {
    const { battle, one } = about('athletics');
    const check = (skill: 'athletics' | 'stealth') =>
      rollCheck(battle, one, { ability: SKILLS[skill], skill, name: 'x' }, rolls([4, 20], [15, 20]));
    expect([check('athletics').total, check('stealth').total]).toEqual([17, 4]);
  });

  it('is the better at it by the ability it goes by as well', () => {
    const nimble: Creature = { ...rulesShelf('5.2.1').monster('commoner'), scores: [10, 16, 10, 10, 8, 10] };
    const bonusTo = (skill: 'stealth' | 'insight'): number | undefined =>
      withSettled(nimble, { tongues: [], skill }, []).skills?.[skill];
    expect([bonusTo('stealth'), bonusTo('insight')]).toEqual([5, 1]);
  });

  it('notices the more for it where it is perception it is trained in', () => {
    const { battle, one } = about('perception');
    expect(passivePerceptionOf(battle, one)).toBe(17);
    expect(passivePerceptionOf(battle, one, 'hearing')).toBe(17);
    const other = about('insight');
    expect(passivePerceptionOf(other.battle, other.one)).toBe(10);
  });
});

describe('a genie that may have learnt to cast Wish', () => {
  const YEAR_S = 365 * 24 * 60 * 60;
  const met = (written: string, wishing: Partial<Creature> = {}): { battle: Battle; genie: Fighter; one: Fighter } => {
    const battle = battleOf(
      [
        ['a', of('5.2.1', 'djinni', written), 3, 3],
        ['b', dummy({ hp: 100, tongues: ['primordial'], ...wishing }), 6, 3],
        ['foe', dummy({ hp: 300 }), 12, 3],
      ],
      { edition: '5.2.1' }
    );
    battle.turn = 'a';
    return { battle, genie: fighterIn(battle, 'a'), one: fighterIn(battle, 'b') };
  };
  const wishes = (battle: Battle, genie: Fighter) =>
    handUsesOf(battle, genie).filter(({ from, isReady }) => from === 'Wish' && isReady);

  it('has three in ten of them know it, whose book says so', () => {
    const drawn = drawnFor('5.2.1', 'djinni', 100);
    expect(drawn.filter((one) => one === 'wishes')).toHaveLength(30);
    expect(of('5.2.1', 'djinni', 'no-wishes').traits?.some(({ name }) => name === 'Wishes')).toBe(false);
    expect(of('5.2.1', 'djinni', 'wishes').traits?.some(({ name }) => name === 'Wishes')).toBe(true);
    expect(of('5.2.1', 'djinni').variant).toBe('no-wishes');
  });

  it('casts it, or any spell of level 8 or lower it stands in for, by its own charisma and with no slot', () => {
    const { battle, genie, one } = met('wishes');
    one.hp = 10;
    const names = wishes(battle, genie).map(({ name }) => name);
    expect(names).toEqual(expect.arrayContaining(['heal', 'fireball']));
    expect(names).not.toContain('mass-heal');
    expect(names).not.toContain('wish');
    const heal = wishes(battle, genie).find(({ name }) => name === 'heal')!;
    doByHand(battle, genie, { key: heal.key, targets: ['b'] }, rolls());
    expect([one.hp, genie.spent.action, genie.used['Wish']]).toEqual([80, true, 1]);
    const quiet = met('wishes');
    quiet.battle.leisure = true;
    expect(wishes(quiet.battle, quiet.genie).map(({ name }) => name)).toContain('wish');
    const { battle: other, genie: unlearnt } = met('no-wishes');
    expect(wishes(other, unlearnt)).toEqual([]);
  });

  it('does so only for somebody else that is no genie and tells it of the wish in a language it knows', () => {
    const can = (wishing: Partial<Creature>, change: (one: Fighter) => void = () => undefined): boolean => {
      const { battle, genie, one } = met('wishes', wishing);
      change(one);
      return wishes(battle, genie).length > 0;
    };
    expect(can({})).toBe(true);
    expect(can({ tongues: ['common'] })).toBe(false);
    expect(can({ tags: ['genie'] })).toBe(false);
    expect(can({}, (one) => one.effects.push({ name: 'x', from: 'foe', condition: 'unconscious' }))).toBe(false);
    expect(can({}, (one) => (one.gone = true))).toBe(false);
    const { battle, genie } = met('wishes');
    genie.effects.push({ name: 'x', from: 'foe', condition: 'deafened' });
    expect(wishes(battle, genie)).toEqual([]);
  });

  it('is asked by nobody where it plays itself, however much its side needs mending', () => {
    const battle = battleOf(
      [
        ['a', of('5.2.1', 'djinni', 'wishes'), 3, 3],
        ['b', dummy({ hp: 100, tongues: ['primordial'] }), 6, 3],
        ['down', dummy({ hp: 100 }), 3, 6],
        ['foe', dummy({ hp: 300 }), 12, 3],
      ],
      { edition: '5.2.1' }
    );
    battle.turn = 'a';
    fighterIn(battle, 'b').hp = 1;
    fighterIn(battle, 'down').hp = 0;
    const genie = fighterIn(battle, 'a');
    expect(wishes(battle, genie).some(({ name }) => name === 'heal')).toBe(true);
    expect(bestPlan(battle, genie, 'action', 0, temperOf(genie))?.use.action.name).not.toBe('Wish');
  });

  it('grants three, whatever rest it has between them, and none for a year after the third', () => {
    const { battle, genie } = met('wishes');
    const grant = (): void => {
      const use = wishes(battle, genie).find(({ name }) => name === 'heal')!;
      doByHand(battle, genie, { key: use.key, targets: ['b'] }, rolls());
      beginTurn(battle, genie, rolls());
    };
    grant();
    grant();
    restLong(genie, '5.2.1');
    expect(genie.used['Wish']).toBe(2);
    grant();
    expect([wishes(battle, genie), genie.used['Wish']]).toEqual([[], undefined]);
    restLong(genie, '5.2.1');
    expect(wishes(battle, genie)).toEqual([]);
    countSeconds(genie, YEAR_S - 1);
    expect(wishes(battle, genie)).toEqual([]);
    countSeconds(genie, 1);
    expect(wishes(battle, genie).length).toBeGreaterThan(0);
  });
});
