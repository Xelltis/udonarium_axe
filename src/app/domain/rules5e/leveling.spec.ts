import { type AdventurerRole, hitDieOf } from '@axe/domain/rules5e/adventurers';
import type { ChoiceMade, ClassPicks } from '@axe/domain/rules5e/class-choices';
import { hitPointsOf } from '@axe/domain/rules5e/leveling';
import { ABILITIES, type Ability, modifierOf, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { choicesFor, heroOf } from '@axe/testing/rules5e-adventurers';

const SEED = 'k2x9';

const asked = (
  role: AdventurerRole,
  level: number,
  picks: ClassPicks = {},
  edition: RulesEdition = '5.2.1'
): readonly ChoiceMade[] => choicesFor(role, level, edition, picks, SEED);
const hero = (role: AdventurerRole, level: number, picks: ClassPicks = {}, edition: RulesEdition = '5.2.1') =>
  heroOf(role, level, edition, picks, SEED);
const find = (choices: readonly ChoiceMade[], id: string): ChoiceMade | undefined =>
  choices.find((one) => one.id === id);
const scoreOf = (one: ReturnType<typeof hero>, ability: Ability): number => one.scores[ABILITIES.indexOf(ability)];
const levelsOf = (choices: readonly ChoiceMade[], sort: string): number[] =>
  choices.filter(({ id }) => id.startsWith(`${sort}@`)).map(({ from }) => from);

describe('the hit points of a level', () => {
  const faceAt = (level: number, role: AdventurerRole = 'fighter'): number =>
    hitDieOf({ role, edition: '5.2.1', seed: SEED }, level);

  it('are the number the book fixes till somebody would rather roll for them, level by level', () => {
    const plain = hero('fighter', 5);
    const con = modifierOf(scoreOf(plain, 'con'));
    expect(plain.hp).toBe(10 + con + 4 * (6 + con));
    expect(hero('fighter', 5, { 'hp@3': 'rolled' }).hp - plain.hp).toBe(faceAt(3) - 6);
    expect(hero('fighter', 5, { 'hp@3': 'rolled', 'hp@4': 'rolled' }).hp - plain.hp).toBe(faceAt(3) + faceAt(4) - 12);
  });

  it('are rolled for all levels at once, but for those where somebody takes the fixed number', () => {
    const plain = hero('fighter', 4).hp;
    const all = faceAt(2) + faceAt(3) + faceAt(4) - 18;
    expect(hero('fighter', 4, { hp: 'rolled' }).hp - plain).toBe(all);
    expect(hero('fighter', 4, { hp: 'rolled', 'hp@3': 'fixed' }).hp - plain).toBe(all - (faceAt(3) - 6));
  });

  it('are a face of the hit die that stays what it was', () => {
    const faces = Array.from({ length: 19 }, (_, at) => faceAt(at + 2, 'wizard'));
    expect(faces.every((face) => Number.isInteger(face) && face >= 1 && face <= 6)).toBe(true);
    expect(new Set(faces).size).toBeGreaterThan(3);
    expect(faces).toEqual(Array.from({ length: 19 }, (_, at) => faceAt(at + 2, 'wizard')));
  });

  it('are one at least for each level, however frail somebody is', () => {
    const rolled = new Map([
      [2, 1],
      [3, 4],
    ]);
    expect(hitPointsOf([6, 6, 6], -2, rolled)).toBe(4 + 1 + 2);
    expect(hitPointsOf([6, 6, 6], -2, new Map())).toBe(4 + 2 + 2);
  });
});

describe('what an adventurer takes as it grows', () => {
  it('comes at the levels of its calling, a fighter having two more of them and a rogue one', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      expect(levelsOf(asked('wizard', 20, {}, edition), 'grows')).toEqual([4, 8, 12, 16, 19]);
      expect(levelsOf(asked('fighter', 20, {}, edition), 'grows')).toEqual([4, 6, 8, 12, 14, 16, 19]);
      expect(levelsOf(asked('rogue', 20, {}, edition), 'grows')).toEqual([4, 8, 10, 12, 16, 19]);
    }
  });

  it('raises one ability by two or two by one, and none past twenty', () => {
    const before = hero('fighter', 3);
    const raised = (one: Ability, other: Ability) =>
      hero('fighter', 4, { 'grows@4': 'scores', 'raises@4.1': one, 'raises@4.2': other });
    expect(scoreOf(raised('cha', 'cha'), 'cha')).toBe(scoreOf(before, 'cha') + 2);
    const both = raised('cha', 'int');
    expect([scoreOf(both, 'cha'), scoreOf(both, 'int')]).toEqual([
      scoreOf(before, 'cha') + 1,
      scoreOf(before, 'int') + 1,
    ]);
    const all = Object.fromEntries([4, 6, 8, 12].map((at) => [`grows@${at}`, 'scores']));
    const strong = Object.fromEntries(
      [4, 6, 8, 12].flatMap((at) => [1, 2].map((nth) => [`raises@${at}.${nth}`, 'str']))
    );
    expect(scoreOf(hero('fighter', 12, { ...all, ...strong }), 'str')).toBe(20);
    expect(find(asked('fighter', 12, { ...all, ...strong }), 'raises@12.2')!.of).not.toContain('str');
  });

  it('may be any feat of its book it is fit for and has not got, one of a boon from the nineteenth level alone', () => {
    const open = (level: number, picks: ClassPicks = {}, role: AdventurerRole = 'fighter') =>
      find(asked(role, level, picks), `grows@${level}`)!.of;
    expect(open(4)).toEqual(expect.arrayContaining(['scores', 'grappler', 'magic-initiate', 'skilled']));
    expect(open(4).filter((one) => one.startsWith('boon-'))).toEqual([]);
    expect(open(19)).toContain('boon-of-fate');
    expect(open(19)).not.toContain('boon-of-spell-recall');
    expect(open(19, {}, 'wizard')).toContain('boon-of-spell-recall');
    const alert = { 'grows@4': 'alert' };
    expect(open(4, {}, 'wizard')).toContain('alert');
    expect(open(8, alert, 'wizard')).not.toContain('alert');
    expect(open(8, { 'grows@4': 'skilled' }, 'wizard')).toContain('skilled');
    expect(hero('wizard', 4, alert).traits!.some(({ name }) => name === 'Alert')).toBe(true);
  });

  it('is drawn for whoever says nothing, the same for all it says of something else', () => {
    const drawn = (picks: ClassPicks = {}) => asked('wizard', 12, picks).map(({ id, value }) => `${id}=${value}`);
    expect(drawn()).toEqual(drawn());
    expect(drawn({ 'hp@2': 'rolled' }).filter((one) => !one.startsWith('hp@'))).toEqual(
      drawn().filter((one) => !one.startsWith('hp@'))
    );
  });
});

describe('the feats past the highest level', () => {
  it('are as many as were written down, a boon or any other, by the newer rules at the twentieth level alone', () => {
    const beyond = { 'feats-beyond': '2' };
    const more = asked('fighter', 20, beyond);
    expect(levelsOf(more, 'grows').slice(-3)).toEqual([19, 21, 22]);
    expect(find(more, 'grows@21')!.of).toEqual(expect.arrayContaining(['scores', 'boon-of-truesight', 'skilled']));
    expect(levelsOf(asked('fighter', 20), 'grows').at(-1)).toBe(19);
    expect(levelsOf(asked('fighter', 19, beyond), 'grows').at(-1)).toBe(19);
    expect(levelsOf(asked('fighter', 20, beyond, '5.1'), 'grows').at(-1)).toBe(19);
  });

  it('raise its abilities as those before did', () => {
    const picks = { 'feats-beyond': '1', 'grows@21': 'scores', 'raises@21.1': 'cha', 'raises@21.2': 'cha' };
    const [before, after] = [{}, picks].map((said) => hero('wizard', 20, said));
    expect(scoreOf(after, 'cha')).toBe(scoreOf(before, 'cha') + 2);
  });
});
