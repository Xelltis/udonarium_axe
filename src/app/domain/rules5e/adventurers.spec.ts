import { type BookCaster, spellsReadyOf } from '@axe/domain/rules5e/adventurer-spells';
import { ADVENTURER_ROLES, adventurerOf, type AdventurerRole, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import { type AttackAction, type Creature, RULES_EDITIONS, type SpellsAction } from '@axe/domain/rules5e/rules-data';
import { highestSlotOf, readyCountOf, slotsOf } from '@axe/domain/rules5e/spell-learning';
import { heldAs } from '@axe/domain/rules5e/weapons';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';

/** The levels an adventurer made before any drew its choices is kept the same at. */
const LEVELS = [1, 2, 3, 4, 5];
const ALL_LEVELS = Array.from({ length: MOST_LEVEL }, (_, at) => at + 1);
const SEEDS = ['a', 'k2x9', 'zz', '7'];
const FIRST_PARTY = ['fighter', 'cleric', 'rogue', 'wizard'] as const;
/** What the people of the older rules add to the abilities where it is not three: a human one to each, a half-elf four. */
const OLDER_GIFTS: Partial<Record<AdventurerRole, number>> = { fighter: 6, monk: 6, sorcerer: 6, bard: 4 };
const total = (scores: readonly number[]): number => scores.reduce((sum, score) => sum + score, 0);

describe.each(RULES_EDITIONS)('somebody built as the book tells it, %s', (edition) => {
  const isNewer = edition === '5.2.1';
  const of = (role: (typeof ADVENTURER_ROLES)[number], level: number): Creature => adventurerOf(role, level, edition);

  it.each(ADVENTURER_ROLES)('%s spreads the array out, and adds what its people or its past gives it', (role) => {
    const first = of(role, 1).scores;
    const gift = isNewer ? 3 : (OLDER_GIFTS[role] ?? 3);
    expect(total(first)).toBe(15 + 14 + 13 + 12 + 10 + 8 + gift);
    expect(of(role, 3).scores).toEqual(first);
  });

  it.each(FIRST_PARTY)('%s of a first party raises what it lives by at the fourth level', (role) => {
    const [first, grown] = [1, 4].map((level) => of(role, level).scores);
    expect(total(grown)).toBe(total(first) + 2);
    expect(Math.max(...grown)).toBe(18);
  });

  it.each(['cleric', 'wizard'] as BookCaster[])('%s has as many spells ready as the table gives it', (role) => {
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
    const casting = (role: BookCaster, level: number) =>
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
            { spell: 'healing-word', perDay: 1, of: 'cleric' },
            { spell: 'healing-word', slot: 1, of: 'cleric' },
          ]
        : [{ spell: 'healing-word', slot: 1, of: 'cleric' }]
    );
  });

  it.each(ADVENTURER_ROLES)('is told of in Japanese down to the last word, as a %s', (role) => {
    const { told, traits, actions } = rulesNames();
    const { spells } = rulesShelf(edition);
    const lost: string[] = [];
    const all = [
      ...LEVELS.map((level) => of(role, level)),
      ...SEEDS.flatMap((seed) => ALL_LEVELS.map((level) => adventurerOf(role, level, edition, { spells, seed }))),
    ];
    for (const made of all) {
      const doings = [...(made.actions ?? []), ...(made.bonus ?? [])];
      const texts = [...(made.traits ?? []), ...doings].map(({ text }) => text);
      for (const text of texts) if (text && !told[text]) lost.push(text);
      for (const { name, text } of made.traits ?? []) if (!traits[name] || !text) lost.push(name);
      for (const one of doings) {
        if ((one.kind !== 'spells' || one.asked) && !actions[heldAs(one.name)]) lost.push(one.name);
      }
      expect(made.origin).toBeTruthy();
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
            [1, 14, 'medium', 40, 14, [7, 1, 6, -1, 1, 0]],
            [5, 14, 'medium', 30, 14, [-1, 5, 1, 0, 1, 6]],
            [1, 17, 'small', 30, 17, [-1, 1, 3, 4, 7, 0]],
            [7, 12, 'medium', 40, 16, [4, 7, 2, 0, 2, -1]],
            [0, 11, 'medium', 30, 20, [4, 0, 2, -1, 4, 5]],
            [7, 18, 'medium', 35, 16, [4, 7, 2, 0, 2, -1]],
            [5, 14, 'medium', 30, 15, [-1, 2, 5, 0, 1, 6]],
            [2, 11, 'medium', 30, 14, [-1, 2, 2, 0, 4, 7]],
          ]
        : [
            [2, 14, 'medium', 30, 20, [7, 2, 5, -1, 1, 0]],
            [0, 14, 'medium', 25, 18, [2, 0, 2, -1, 7, 4]],
            [4, 15, 'small', 25, 16, [-1, 7, 2, 4, 2, 0]],
            [3, 14, 'medium', 30, 16, [-1, 3, 1, 7, 4, 0]],
            [1, 14, 'medium', 40, 14, [7, 1, 6, -1, 1, 0]],
            [4, 14, 'medium', 30, 15, [-1, 6, 2, 0, 1, 7]],
            [1, 16, 'small', 25, 14, [-1, 1, 3, 5, 6, 0]],
            [3, 12, 'medium', 40, 15, [4, 6, 2, 0, 2, -1]],
            [0, 11, 'medium', 30, 20, [4, 0, 1, -1, 4, 6]],
            [4, 15, 'medium', 30, 16, [4, 7, 2, 0, 2, -1]],
            [2, 12, 'medium', 30, 15, [-1, 2, 6, 0, 2, 6]],
            [2, 11, 'medium', 30, 14, [-1, 2, 2, 0, 4, 7]],
          ]
    );
  });

  it('strikes with what its calling arms it with', () => {
    const blows = (role: (typeof ADVENTURER_ROLES)[number]) =>
      [...(of(role, 5).actions ?? []), ...(of(role, 5).bonus ?? [])]
        .filter((one): one is AttackAction => one.kind === 'attack')
        .map(({ name, bonus, hit }) => `${name} +${bonus} ${hit?.damage?.[0].dice}`);
    expect(blows('fighter')).toEqual([
      'Longsword +7 1d8+4',
      'Javelin +7 1d6+4',
      ...(isNewer ? ['Spear +7 1d6+4', 'Shortbow +4 1d6+1'] : []),
    ]);
    expect(blows('cleric')).toEqual(isNewer ? ['Warhammer +4 1d8+1'] : ['Warhammer +5 1d8+2', 'Light Crossbow +3 1d8']);
    expect(blows('rogue').sort()).toEqual([
      'Dagger +7 1d4+4',
      'Off-Hand Dagger +7 1d4',
      'Off-Hand Shortsword +7 1d6',
      'Shortbow +7 1d6+4',
      'Shortsword +7 1d6+4',
    ]);
    expect(blows('wizard')).toEqual(
      isNewer ? ['Dagger +5 1d4+2', 'Quarterstaff +2 1d6-1', 'Off-Hand Dagger +5 1d4'] : ['Dagger +6 1d4+3']
    );
  });
});

describe.each(RULES_EDITIONS)('somebody grown to the twentieth level by the choices it drew, %s', (edition) => {
  const { spells, spellOf } = rulesShelf(edition);
  const of = (role: AdventurerRole, level: number, seed = 'k2x9'): Creature =>
    adventurerOf(role, level, edition, { spells, seed });
  const casting = (made: Creature) => made.actions?.find((one): one is SpellsAction => one.kind === 'spells');

  it.each(ADVENTURER_ROLES)('%s raises its abilities or takes a feat, never past what the book lets it', (role) => {
    for (const seed of SEEDS) {
      const totals = ALL_LEVELS.map((level) => of(role, level, seed).scores.reduce((sum, one) => sum + one, 0));
      for (const [at, total] of totals.entries()) {
        if (at > 0) expect(total, `${seed} ${at + 1}`).toBeGreaterThanOrEqual(totals[at - 1]);
      }
      expect(totals[19]).toBeGreaterThan(totals[0]);
      for (const level of ALL_LEVELS) {
        const most = edition === '5.2.1' && level >= 19 ? 30 : role === 'barbarian' && level === 20 ? 24 : 20;
        expect(Math.max(...of(role, level, seed).scores), `${seed} ${level}`).toBeLessThanOrEqual(most);
      }
    }
  });

  it('draws the same at the same seed, and something else at another', () => {
    const ready = (seed: string) => JSON.stringify(casting(of('wizard', 20, seed))?.spells);
    expect(ready('a')).toBe(ready('a'));
    expect(new Set(SEEDS.map(ready)).size).toBeGreaterThan(1);
  });

  it.each(['cleric', 'wizard'] as const)(
    '%s chooses as many spells as its level lets it, out of its own list',
    (role) => {
      const ability = role === 'cleric' ? 4 : 3;
      for (const seed of SEEDS) {
        for (const level of ALL_LEVELS) {
          const made = of(role, level, seed);
          const spellsOf = casting(made)!.spells;
          const top = highestSlotOf(role, level, edition);
          for (const { spell, slot } of spellsOf) {
            const found = spellOf(spell);
            expect(found?.classes, spell).toContain(role);
            if (slot !== undefined) expect([slot, found?.level], spell).toEqual([slot, slot]);
            if (slot !== undefined) expect(slot, spell).toBeLessThanOrEqual(top);
          }
          expect(casting(made)!.slots, `${seed} ${level}`).toEqual(
            Object.fromEntries(
              Object.entries(slotsOf(role, level, edition)).map(([at, count]) => [
                at,
                at === '1' && role === 'wizard' && made.traits?.some(({ name }) => name === 'Mage Armor')
                  ? count - 1
                  : count,
              ])
            )
          );
          const modifier = Math.floor((made.scores[ability] - 10) / 2);
          const written = new Set(spellsOf.filter(({ slot }) => slot !== undefined).map(({ spell }) => spell));
          expect(written.size, `${seed} ${level}`).toBeGreaterThanOrEqual(
            readyCountOf(role, level, edition, modifier) - 1
          );
        }
      }
    }
  );

  it('keeps what it chose before as it grows', () => {
    for (const seed of SEEDS) {
      for (const level of ALL_LEVELS.slice(1)) {
        const names = (at: number) => new Set(casting(of('cleric', at, seed))!.spells.map(({ spell }) => spell));
        const before = names(level - 1);
        const now = names(level);
        for (const one of before) expect(now.has(one), `${seed} ${level} ${one}`).toBe(true);
      }
    }
  });

  it('may ready cures at a rest where its calling prepares its spells, a wizard out of its book, giving up its own', () => {
    const readies = (role: AdventurerRole, level: number, seed?: string) => casting(of(role, level, seed))?.readies;
    for (const seed of SEEDS) {
      const { cures, spares } = readies('cleric', 5, seed)!;
      const has = casting(of('cleric', 5, seed))!.spells.map(({ spell }) => spell);
      expect(has).toEqual(expect.arrayContaining(spares));
      expect(cures.filter((id) => has.includes(id))).toEqual([]);
      expect([...cures, ...has]).toContain('remove-curse');
      expect(readies('bard', 20, seed)).toBeUndefined();
    }
    const booked = edition === '5.1' ? 's' : 'i';
    expect([5, 9].map((level) => readies('wizard', level, booked)?.cures)).toEqual([undefined, ['remove-curse']]);
    const undrawn = (role: AdventurerRole) => casting(adventurerOf(role, 5, edition, { spells }))?.readies;
    expect([undrawn('cleric')?.cures.includes('remove-curse'), undrawn('wizard')]).toEqual([true, undefined]);
  });

  it('has all its calling brings it by the twentieth level', () => {
    const named = (role: AdventurerRole) => (of(role, 20).traits ?? []).map(({ name }) => name);
    expect(named('fighter')).toEqual(expect.arrayContaining(['Superior Critical', 'Indomitable', 'Survivor']));
    expect(named('fighter')).not.toContain('Improved Critical');
    expect(named('cleric')).toEqual(expect.arrayContaining(['Supreme Healing', 'Divine Intervention']));
    expect(named('rogue')).toEqual(expect.arrayContaining(['Elusive', 'Stroke of Luck']));
    expect(named('wizard')).toEqual(expect.arrayContaining(['Signature Spells', 'Spell Mastery', 'Overchannel']));
    const many = of('fighter', 20).actions?.find(({ kind }) => kind === 'multi');
    expect(many?.name).toBe('Three Extra Attacks');
    expect(of('fighter', 20).traits?.find(({ name }) => name === 'Indomitable')?.perDay).toBe(3);
  });
});
