import { PASS } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, freshTurn } from '@axe/domain/rules5e/battle';
import { inEachMastery } from '@axe/domain/rules5e/masteries';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import type { WeaponId } from '@axe/domain/rules5e/weapons';
import { handDoes } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { armedHero, blowOf, dueling } from '@axe/testing/rules5e-weapons';

/** Of a people and a past that have nothing to be asked about as a blow hits. */
const PLAIN = { people: 'dwarf', past: 'criminal' };

/** A fight of a fighter that has mastered the one weapon it has, against a foe beside it. */
const wielding = (of: WeaponId, foe: Partial<Creature> = {}, cells = 1): Battle =>
  dueling(armedHero('fighter', '5.2.1', [{ of, count: 1 }], { picks: PLAIN }), '5.2.1', cells, foe).battle;

/** Has the fighter hit the foe with its weapon, with a save after that which comes to so much. */
const hits = (battle: Battle, name: string, saved = 1): Beat[] =>
  handDoes(battle, fighterIn(battle, 'me'), name, { targets: ['foe'] }, rolls([15, 20], [saved, 20]));

const lyingOn = (battle: Battle): string[] => fighterIn(battle, 'foe').effects.map(({ name }) => name);

describe('a mastery in place of that of a weapon', () => {
  it('leaves nothing of the first to the blow, for each of those it may be', () => {
    const maul = blowOf(armedHero('fighter', '5.2.1', [{ of: 'maul', count: 1 }], { level: 9 }), 'Maul');
    const ways = inEachMastery({ as: 'action', action: maul }).map(({ action, way }) =>
      action.kind === 'attack' ? [way, action.then?.may ?? false, action.hit?.pushes !== undefined] : []
    );
    expect(ways).toEqual([
      ['topple', 'Topple', false],
      ['push', false, true],
      ['sap', false, false],
      ['slow', false, false],
    ]);
  });
});

describe('what the mastery of a weapon does as it hits', () => {
  it('has whoever is slowed or struck the surer after it be harmed by the blow', () => {
    for (const [of, name, kind] of [
      ['shortsword', 'Shortsword', 'piercing'],
      ['whip', 'Whip', 'slashing'],
    ] as const) {
      const battle = wielding(of);
      hits(battle, name);
      expect(lyingOn(battle)).toHaveLength(1);
      const proof = wielding(of, { immune: [kind] });
      hits(proof, name);
      expect(lyingOn(proof)).toEqual([]);
    }
  });

  it('knocks nobody over whom whoever strikes would rather have stand', () => {
    const throughWith = (picks: string[]) =>
      askedThrough(
        () => wielding('maul'),
        (battle) => hits(battle, 'Maul'),
        rolls([15, 20], [1, 20]),
        picks
      );
    const spared = throughWith([]);
    expect(spared.asked.map(({ about, options }) => [about.is, options.map(({ id }) => id)])).toContainEqual([
      'struck',
      ['Topple'],
    ]);
    expect(spared.done.some(({ is }) => is === 'save')).toBe(false);
    const picked = spared.asked.map(({ options }) => options[0].id);
    expect(throughWith(picked).done.some(({ is }) => is === 'save')).toBe(true);
  });

  it('does so for one left to itself, but to nobody who lies there already', () => {
    const battle = wielding('maul');
    expect(hits(battle, 'Maul').some(({ is }) => is === 'save')).toBe(true);
    expect(fighterIn(battle, 'foe').effects.some(({ condition }) => condition === 'prone')).toBe(true);
    fighterIn(battle, 'me').spent = freshTurn();
    expect(hits(battle, 'Maul').some(({ is }) => is === 'save')).toBe(false);
  });

  it('pushes as far as whoever strikes likes, up to ten feet, or not at all', () => {
    const throughWith = (picks: string[], foe: Partial<Creature> = {}) =>
      askedThrough(
        () => wielding('pike', foe, 2),
        (battle) => hits(battle, 'Pike'),
        rolls([15, 20]),
        picks
      );
    const { asked, battle: still } = throughWith([]);
    const at = asked.findIndex(({ about }) => about.is === 'moves');
    expect(asked[at].options.map(({ id }) => id)).toEqual(['push-10', 'push-5']);
    const before = asked.slice(0, at).map(() => PASS);
    const colOf = (battle: Battle): number => fighterIn(battle, 'foe').at % battle.ground.grid.cols;
    expect(colOf(still)).toBe(7);
    expect(colOf(throughWith([...before, 'push-5']).battle)).toBe(8);
    expect(colOf(throughWith([...before, 'push-10']).battle)).toBe(9);
    expect(throughWith([], { size: 'huge' }).asked.some(({ about }) => about.is === 'moves')).toBe(false);
  });
});
