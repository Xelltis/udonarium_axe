import { type CasterRole, spellsReadyOf } from '@axe/domain/rules5e/adventurer-spells';
import { ADVENTURER_ROLES, adventurerOf, MOST_LEVEL, withPotions } from '@axe/domain/rules5e/adventurers';
import { type AttackAction, type Creature, RULES_EDITIONS, type SpellsAction } from '@axe/domain/rules5e/rules-data';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';

const LEVELS = Array.from({ length: MOST_LEVEL }, (_, at) => at + 1);

describe.each(RULES_EDITIONS)('somebody built as the book tells it, %s', (edition) => {
  const isNewer = edition === '5.2.1';
  const of = (role: (typeof ADVENTURER_ROLES)[number], level: number): Creature => adventurerOf(role, level, edition);

  it.each(ADVENTURER_ROLES)('%s spreads the array out, and adds what its people or its past gives it', (role) => {
    const [first, grown] = [1, 4].map((level) => of(role, level).scores);
    const total = (scores: readonly number[]) => scores.reduce((sum, score) => sum + score, 0);
    const array = 15 + 14 + 13 + 12 + 10 + 8;
    expect(total(first)).toBe(array + (role === 'fighter' && !isNewer ? 6 : 3));
    expect(total(grown)).toBe(total(first) + 2);
    expect(Math.max(...grown)).toBe(18);
    expect(of(role, 3).scores).toEqual(first);
  });

  it.each(['cleric', 'wizard'] as CasterRole[])('%s has as many spells ready as the table gives it', (role) => {
    const { spellOf } = rulesShelf(edition);
    const own = (level: number) => spellsReadyOf(role, level, edition).filter(({ isExtra }) => !isExtra);
    const counts = LEVELS.map((level) => [
      own(level).filter(({ level: at }) => at === 0).length,
      own(level).filter(({ level: at }) => at > 0).length,
    ]);
    const modifier = (level: number) => Math.floor((of(role, level).scores[role === 'cleric' ? 4 : 3] - 10) / 2);
    expect(counts).toEqual(
      LEVELS.map((level) => [level >= 4 ? 4 : 3, isNewer ? [4, 5, 6, 7, 9][level - 1] : modifier(level) + level])
    );
    for (const level of LEVELS) {
      const ready = spellsReadyOf(role, level, edition);
      expect(new Set(ready.map(({ spell }) => spell)).size).toBe(ready.length);
      for (const { spell, level: at } of ready) {
        expect(spellOf(spell)?.level, spell).toBe(at);
        expect(spellOf(spell)?.classes, spell).toContain(role);
        expect(at, spell).toBeLessThanOrEqual(Math.ceil(level / 2));
      }
    }
  });

  it('casts what is ready but for what was cast ahead, the slot of that gone with it', () => {
    const casting = (role: CasterRole, level: number) =>
      of(role, level).actions!.find((one): one is SpellsAction => one.kind === 'spells')!;
    for (const level of LEVELS) {
      expect(casting('wizard', level).spells.map(({ spell }) => spell)).not.toContain('mage-armor');
    }
    expect(casting('wizard', 1).slots).toEqual({ '1': isNewer ? 2 : 1 });
    expect(casting('cleric', 1).slots).toEqual({ '1': 2 });
    const words = casting('cleric', 1).spells.filter(({ spell }) => spell === 'healing-word');
    expect(words).toEqual(
      isNewer
        ? [
            { spell: 'healing-word', perDay: 1 },
            { spell: 'healing-word', slot: 1 },
          ]
        : [{ spell: 'healing-word', slot: 1 }]
    );
  });

  it('is told of in Japanese down to the last word', () => {
    const { told, traits } = rulesNames();
    const lost: string[] = [];
    for (const role of ADVENTURER_ROLES) {
      for (const level of LEVELS) {
        const made = withPotions(of(role, level), 1, edition);
        const doings = [...(made.actions ?? []), ...(made.bonus ?? [])];
        const texts = [made.origin ?? '', ...[...(made.traits ?? []), ...doings].map(({ text }) => text)];
        for (const text of texts) if (text && !told[text]) lost.push(text);
        for (const { name, text } of made.traits ?? []) if (!traits[name] || !text) lost.push(name);
        expect(made.origin).toBeTruthy();
      }
    }
    expect([...new Set(lost)]).toEqual([]);
  });

  it('acts and sees as its people, its past and its calling let it', () => {
    const numbers = ADVENTURER_ROLES.map((role) => {
      const { initiative, passivePerception, size, speed, ac, saves } = of(role, 5);
      return [initiative, passivePerception, size, speed.walk, ac, saves];
    });
    expect(numbers).toEqual(
      isNewer
        ? [
            [4, 14, 'medium', 30, 20, [7, 1, 6, -1, 1, 0]],
            [1, 14, 'medium', 30, 18, [1, 1, 2, -1, 7, 4]],
            [7, 14, 'small', 30, 16, [-1, 7, 3, 4, 1, 0]],
            [2, 14, 'medium', 30, 15, [-1, 2, 2, 7, 4, 0]],
          ]
        : [
            [2, 14, 'medium', 30, 20, [7, 2, 5, -1, 1, 0]],
            [0, 14, 'medium', 25, 18, [2, 0, 2, -1, 7, 4]],
            [4, 15, 'small', 25, 16, [-1, 7, 2, 4, 2, 0]],
            [3, 14, 'medium', 30, 16, [-1, 3, 1, 7, 4, 0]],
          ]
    );
  });

  it('strikes with what its calling arms it with', () => {
    const blows = (role: (typeof ADVENTURER_ROLES)[number]) =>
      [...(of(role, 5).actions ?? []), ...(of(role, 5).bonus ?? [])]
        .filter((one): one is AttackAction => one.kind === 'attack')
        .map(({ name, bonus, hit }) => `${name} +${bonus} ${hit?.damage?.[0].dice}`);
    expect(blows('fighter')).toEqual(['Longsword +7 1d8+4', 'Javelin +7 1d6+4']);
    expect(blows('cleric')).toEqual([isNewer ? 'Warhammer +4 1d8+1' : 'Warhammer +5 1d8+2']);
    expect(blows('rogue').sort()).toEqual(['Off-Hand Dagger +7 1d4', 'Shortbow +7 1d6+4', 'Shortsword +7 1d6+4']);
    expect(blows('wizard')).toEqual([isNewer ? 'Dagger +5 1d4+2' : 'Dagger +6 1d4+3']);
  });
});
