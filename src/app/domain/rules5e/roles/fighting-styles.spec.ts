import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { choicesFor, facing, handDoes, heroOf, offered } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';

function styled(
  style: string,
  {
    role = 'fighter',
    level = 1,
    edition = '5.2.1',
    second = '',
  }: Partial<{
    role: AdventurerRole;
    level: number;
    edition: RulesEdition;
    second: string;
  }> = {}
): Creature {
  return heroOf(role, level, edition, { 'fighting-style': style, 'second-fighting-style': second });
}

function blowOf({ actions = [], bonus = [] }: Creature, name: string): AttackAction | undefined {
  return [...actions, ...bonus].find((one): one is AttackAction => one.kind === 'attack' && one.name === name);
}

function blowsOf({ actions = [] }: Creature): string[] {
  return actions.flatMap((one) => (one.kind === 'attack' ? [one.name] : []));
}

function names({ traits = [] }: Creature): string[] {
  return traits.map(({ name }) => name);
}

function modOf({ scores }: Creature, at: number): number {
  return Math.floor((scores[at] - 10) / 2);
}

/** What one blow of a name deals somebody who is hit by it, or missed. */
function dealtBy(me: Creature, name: string, draw: Draw, edition: RulesEdition = '5.2.1', foe: Partial<Creature> = {}) {
  const at = facing(me, edition, foe);
  at.me.used['Heroic Inspiration'] = 1;
  at.me.spent.savaged = true;
  const beats = strike(at.battle, at.me, blowOf(me, name)!, at.foe, draw);
  return { beats, amount: beats.reduce((sum, one) => (one.is === 'hurt' ? sum + one.amount : sum), 0) };
}

describe('the styles of fighting', () => {
  it('leaves one who has said nothing with a sword, a shield and the best of its armour', () => {
    for (const [edition, level, ac] of [
      ['5.2.1', 1, 19],
      ['5.1', 5, 20],
      ['5.2.1', 11, 21],
    ] as const) {
      const one = heroOf('fighter', level, edition);
      expect([one.ac, names(one).includes('Defense'), blowsOf(one).slice(0, 2)]).toEqual([
        ac,
        true,
        ['Longsword', 'Javelin'],
      ]);
      expect(one.tags).toContain('shield');
    }
  });

  it('has a champion take up another, and a dart to throw for one who shoots well', () => {
    const one = heroOf('fighter', 7);
    expect(names(one)).toEqual(expect.arrayContaining(['Defense', 'Archery']));
    const skill = 3;
    expect(blowOf(one, 'Dart')).toMatchObject({ to: 'ranged', bonus: modOf(one, 0) + skill + 2 });
    expect(blowOf(one, 'Javelin')).toMatchObject({ bonus: modOf(one, 0) + skill });
    expect(blowOf(heroOf('fighter', 6), 'Dart')).toBeUndefined();
    const older = heroOf('fighter', 10, '5.1');
    expect(names(older)).toEqual(expect.arrayContaining(['Defense', 'Protection']));
  });

  it('may be changed for another at any level a fighter of the newer rules gains, for good', () => {
    const at = (level: number, picks: Record<string, string>, edition: RulesEdition = '5.2.1') =>
      names(heroOf('fighter', level, edition, { 'fighting-style': 'archery', ...picks }));
    const swap = { 'fighting-style@3': 'two-weapon' };
    expect(at(2, swap)).toContain('Archery');
    for (const level of [3, 6]) {
      expect(at(level, swap)).toContain('Two-Weapon Fighting');
      expect(at(level, swap)).not.toContain('Archery');
    }
    expect(at(6, { ...swap, 'fighting-style@5': 'defense' })).toContain('Defense');
    expect(at(6, swap, '5.1')).toContain('Archery');
    const trade = choicesFor('fighter', 3).find(({ id }) => id === 'fighting-style@3')!;
    expect([trade.value, trade.isTrade, trade.of[0]]).toEqual(['keep', true, 'keep']);
  });

  it('may be had besides by whoever takes the feat of one, as only those taught any may', () => {
    const feat = { 'fighting-style': 'defense', 'grows@4': 'archery' };
    expect(names(heroOf('fighter', 4, '5.2.1', feat))).toEqual(expect.arrayContaining(['Defense', 'Archery']));
    expect(names(heroOf('fighter', 4, '5.2.1', { ...feat, 'grows@4': 'scores' }))).not.toContain('Archery');
    const open = (role: AdventurerRole, picks: Record<string, string> = {}) =>
      choicesFor(role, 4, '5.2.1', picks).find(({ id }) => id === 'grows@4')!.of;
    expect(open('fighter', feat)).toContain('great-weapon');
    expect(open('fighter', feat)).not.toContain('defense');
    expect(open('paladin')).toContain('archery');
    expect(open('rogue')).not.toContain('archery');
  });

  it('takes no style twice', () => {
    const one = styled('archery', { level: 7, second: 'archery' });
    expect(names(one).filter((name) => name === 'Archery')).toHaveLength(1);
    expect(names(one)).toContain('Defense');
  });

  it('has a bowman live by dexterity, in light armour and with no shield', () => {
    const one = styled('archery');
    const plain = heroOf('fighter', 1);
    expect([one.scores[0], one.scores[1]]).toEqual([plain.scores[1], plain.scores[0]]);
    expect(one.ac).toBe(12 + modOf(one, 1));
    expect(one.tags).not.toContain('shield');
    expect(blowOf(one, 'Longbow')).toMatchObject({ bonus: modOf(one, 1) + 2 + 2, by: 'dex' });
    expect(blowOf(one, 'Shortsword')).toMatchObject({ bonus: modOf(one, 1) + 2 });
    expect(one.traits?.map(({ name }) => name)).not.toContain('Defense');
  });

  it('counts a 1 or 2 on the dice of a great weapon as a 3 by the newer rules, and throws it again by the older', () => {
    const newer = styled('great-weapon');
    expect(newer.ac).toBe(16);
    expect(dealtBy(newer, 'Greatsword', rolls([15, 20], [1, 6], [2, 6])).amount).toBe(6 + modOf(newer, 0));
    expect(dealtBy(newer, 'Greatsword', rolls([15, 20], [4, 6], [2, 6])).amount).toBe(7 + modOf(newer, 0));
    expect(dealtBy(newer, 'Javelin', rolls([15, 20], [1, 6])).amount).toBe(1 + modOf(newer, 0));
    const older = styled('great-weapon', { edition: '5.1' });
    const again = rolls([15, 20], [1, 6], [5, 6], [2, 6], [1, 6]);
    expect(dealtBy(older, 'Greatsword', again, '5.1').amount).toBe(2 + 5 + modOf(older, 0));
  });

  it('grazes with a great weapon as it misses, by the newer rules', () => {
    const one = styled('great-weapon', { level: 9 });
    const missed = dealtBy(one, 'Greatsword', rolls([1, 20]));
    expect(missed.amount).toBe(modOf(one, 0));
    expect(missed.beats.find((beat): beat is Beat & { is: 'hurt' } => beat.is === 'hurt')?.parts[0].type).toBe(
      'slashing'
    );
    expect(dealtBy(heroOf('fighter', 9), 'Longsword', rolls([1, 20])).amount).toBe(0);
    const older = styled('great-weapon', { edition: '5.1' });
    expect(dealtBy(older, 'Greatsword', rolls([1, 20]), '5.1').amount).toBe(0);
  });

  it('gives another mastery to a great weapon in place of the grazing', () => {
    const { battle, me, foe } = facing(styled('great-weapon', { level: 9 }));
    const blows = offered(battle, me, 'Greatsword').filter(({ sort }) => sort === 'blow');
    expect(blows.map(({ way }) => way)).toEqual(['graze', 'push', 'sap', 'slow']);
    me.used['Heroic Inspiration'] = 1;
    handDoes(battle, me, 'Greatsword', { targets: ['foe'] }, rolls([1, 20]), ({ way }) => way === 'push');
    expect(foe.hp).toBe(foe.maxHp);
    me.spent = freshTurn();
    handDoes(battle, me, 'Greatsword', { targets: ['foe'] }, rolls([1, 20]), ({ way }) => way === 'graze');
    expect(foe.hp).toBe(foe.maxHp - modOf(me.creature, 0));
  });

  it('strikes with the other hand as hard as with the first', () => {
    const two = styled('two-weapon');
    expect([two.ac, blowsOf(two)]).toEqual([16, ['Shortsword', 'Javelin', 'Spear', 'Shortbow']]);
    const other = blowOf(two, 'Off-Hand Shortsword')!;
    expect(other.hit?.damage).toEqual([{ dice: `1d6+${modOf(two, 0)}`, type: 'piercing' }]);
    const { battle, me } = facing(two);
    const isReady = (): boolean => offered(battle, me, other.name).some((one) => one.isReady);
    expect(isReady()).toBe(false);
    handDoes(battle, me, 'Shortsword', { targets: ['foe'] });
    expect(isReady()).toBe(true);
  });

  it('hits harder with one weapon in one hand by the older rules', () => {
    const one = styled('dueling', { edition: '5.1' });
    expect(one.ac).toBe(18);
    expect(dealtBy(one, 'Longsword', rolls([10, 20], [1, 8]), '5.1').amount).toBe(1 + modOf(one, 0) + 2);
    expect(blowOf(one, 'Longsword')?.hit?.damage).toContainEqual({ dice: '2', type: 'same', when: 'duels' });
    expect(blowOf(one, 'Longsword')?.bonus).toBe(modOf(one, 0) + 2);
    const guard = styled('protection', { edition: '5.1' });
    expect(guard.traits?.some(({ does }) => does === 'protects')).toBe(true);
  });

  it('has a paladin take one at its second level, or two cantrips of a cleric it casts by its charisma', () => {
    expect([heroOf('paladin', 1).ac, heroOf('paladin', 2).ac]).toEqual([18, 19]);
    const blessed = styled('blessed-warrior', { role: 'paladin', level: 2 });
    expect(blessed.ac).toBe(18);
    const spells = blessed.actions?.flatMap((one) => (one.kind === 'spells' ? one.spells : [])) ?? [];
    expect(spells.filter(({ slot, perDay, of }) => !slot && !perDay && of === 'paladin')).toHaveLength(2);
    expect(names(blessed)).toContain('Blessed Warrior');
    const great = styled('great-weapon', { role: 'paladin', level: 5, edition: '5.1' });
    expect(blowsOf(great)).toEqual(['Greatsword', 'Javelin']);
    expect(great.actions?.[0]).toMatchObject({ kind: 'multi', steps: [{ times: 2, of: ['Greatsword', 'Javelin'] }] });
  });
});
