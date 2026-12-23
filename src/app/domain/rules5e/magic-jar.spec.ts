import { type EffectOn, type Fighter, freshTurn, type StandingSpell } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { GO_BACK, GO_HOME, POSSESS } from '@axe/domain/rules5e/jar-bodies';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { isInJar, isSoulInJar, jarOf, leftBodyOf, MAGIC_JAR, mayFlit } from '@axe/domain/rules5e/magic-jar';
import { ROUNDS_A_DAY } from '@axe/domain/rules5e/rounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { castJar, flits, housed, jarCaster, jarred } from '@axe/testing/rules5e-jars';
import { ONE, TWENTY } from '@axe/testing/rules5e-met';

const EDITIONS = ['5.1', '5.2.1'] as const;

describe.each(EDITIONS)('a soul that leaves its body for a container, by the rules of %s', (edition) => {
  it('leaves its body where it stood, able to do nothing, and is itself in the container there', () => {
    const { battle, soul, left, beats } = jarred(edition);
    expect(beats).toContainEqual({ is: 'soul', who: 'soul', does: 'leaves', body: left.id });
    expect([soul.gone, isSoulInJar(soul), soul.at]).toEqual([true, true, left.at]);
    expect([left.hp, left.maxHp, left.side, left.leftBy]).toEqual([41, 41, 'party', 'soul']);
    expect(left.initiative).toBeLessThan(soul.initiative);
    expect(jarOf(battle, soul)?.jar?.hp).toBe(5);
    battle.turn = left.id;
    left.spent = freshTurn();
    expect(usesOf(battle, left, 'action')).toEqual([]);
  });

  it('takes along what lies on its mind, and leaves what lies on its body there', () => {
    const battle = battleOf(
      [
        ['soul', jarCaster(), 5, 5],
        ['foe', dummy(), 8, 5],
      ],
      { edition }
    );
    const soul = fighterIn(battle, 'soul');
    const from = 'foe';
    soul.effects.push(
      { name: 'Charm', from, condition: 'charmed' },
      { name: 'Fear', from, condition: 'frightened' },
      { name: 'Call', from, binds: true },
      { name: 'Dread', from, condition: 'blinded', mad: { kind: 'long', of: 'senses' } },
      { name: 'Hush', from, boon: { closedMind: true } },
      { name: 'Babble', from, boon: { noTongue: true } },
      { name: 'Venom', from, condition: 'poisoned' },
      { name: 'Weights', from, boon: { testsBadly: ['str'] } },
      { name: 'Fall', from: soul.id, condition: 'prone' }
    );
    castJar(battle, soul);
    const left = leftBodyOf(battle, soul)!;
    const on = ({ effects }: Fighter): string[][] => effects.map(({ name, from: by }) => [name, by]);
    expect(on(soul)).toEqual(
      expect.arrayContaining([
        ['Charm', from],
        ['Fear', from],
        ['Call', from],
        ['Dread', from],
        ['Hush', from],
        ['Babble', from],
      ])
    );
    expect(on(left)).toEqual(
      expect.arrayContaining([
        ['Venom', from],
        ['Weights', from],
        ['Fall', left.id],
      ])
    );
  });

  it('is kept from no spell in the body of another by what that one’s mind alone was blasted with', () => {
    const { battle, soul, foe } = jarred(edition);
    const [blast, hush]: EffectOn[] = [
      { name: 'feeblemind', from: 'friend', boon: { noSpells: true, noMagic: 'items' } },
      { name: 'silence', from: 'friend', boon: { noSpells: true } },
    ];
    foe.effects.push(blast, hush);
    flits(battle, soul, POSSESS, ['foe'], ONE);
    const on = ({ effects }: Fighter): string[] => effects.map(({ name }) => name);
    expect([on(foe).includes('feeblemind'), on(foe).includes('silence')]).toEqual([true, false]);
    expect([on(soul).includes('feeblemind'), on(soul).includes('silence')]).toEqual([false, true]);
  });

  it('leaves what goes about with its body with that, and whoever is inside of it, till it is back in it', () => {
    const caster = jarCaster({ traits: [{ name: 'Swallow', text: '' }] });
    const battle = battleOf(
      [
        ['soul', caster, 5, 5],
        ['friend', dummy(), 5, 5],
      ],
      { edition }
    );
    const [soul, friend] = ['soul', 'friend'].map((id) => fighterIn(battle, id));
    const light: StandingSpell = {
      ...{ spell: 'daylight', from: 'friend', carried: 'soul' },
      ...{ level: 3, dc: 0, bonus: 0, plus: 0, turns: 600 },
    };
    battle.standing.push(light);
    friend.within = 'soul';
    friend.effects.push({ name: 'Swallow', from: 'soul', swallowed: {} });
    const whose = () => [light.carried, friend.within, friend.effects.find(({ swallowed }) => swallowed)?.from];
    castJar(battle, soul);
    const { id } = leftBodyOf(battle, soul)!;
    expect(whose()).toEqual([id, id, id]);
    flits(battle, soul, GO_HOME, []);
    expect(whose()).toEqual(['soul', 'soul', 'soul']);
  });

  it('leaves what it wears on its body, as spent as that is, and finds what the other body wears as that left it', () => {
    const WAND = 'wand-of-magic-missiles';
    const caster = withGear(jarCaster(), [WAND], edition);
    const { battle, soul, left, foe } = jarred(edition, { caster, foe: withGear(dummy(), [WAND], edition) });
    const spent = () => [soul, left, foe].map(({ used, stores }) => [used[WAND], stores?.[WAND]?.unused]);
    left.used[WAND] = 4;
    left.stores = { [WAND]: { unused: 7 } };
    foe.used[WAND] = 2;
    foe.used['Trick'] = 1;
    flits(battle, soul, POSSESS, ['foe'], ONE);
    const none = [undefined, undefined];
    expect(spent()).toEqual([[2, undefined], [4, 7], none]);
    soul.used[WAND] = 3;
    flits(battle, soul, GO_BACK, []);
    expect([spent(), foe.used['Trick']]).toEqual([[none, [4, 7], [3, undefined]], 1]);
    flits(battle, soul, GO_HOME, []);
    expect(spent()[0]).toEqual([4, 7]);
  });

  it('leaves the plague it carries, how long it has been dry and what its hands are at with its body', () => {
    const battle = battleOf([['soul', jarCaster(), 5, 5]], { edition });
    const soul = fighterIn(battle, 'soul');
    Object.assign(soul, { carries: 'sewer-plague', dry: 12, bothHands: true });
    castJar(battle, soul);
    expect([soul.carries, soul.dry, soul.bothHands]).toEqual([undefined, undefined, undefined]);
    expect(leftBodyOf(battle, soul)).toMatchObject({ carries: 'sewer-plague', dry: 12, bothHands: true });
  });

  it('costs the party the container, which is destroyed as the spell ends', () => {
    const { spellOf } = rulesShelf(edition);
    const at = (worth: number): boolean => {
      const battle = battleOf([['soul', jarCaster(), 5, 5]], { edition });
      battle.goods = { [`material/ornate-vessel/${worth}`]: 1 };
      return asideUsesOf(battle, fighterIn(battle, 'soul')).some(({ name, isReady }) => name === MAGIC_JAR && isReady);
    };
    expect([spellOf(MAGIC_JAR)?.consumes, at(499), at(500)]).toEqual([500, false, true]);
  });

  it('goes into a humanoid that fails its save, whose own soul is in the container then', () => {
    const { battle, soul, foe, beats } = housed(edition);
    expect(beats).toContainEqual({ is: 'soul', who: 'soul', does: 'takes', body: 'foe' });
    expect([soul.gone, soul.hp, soul.maxHp, soul.at]).toEqual([undefined, 30, 30, 5 * 20 + 8]);
    expect([foe.gone, isInJar(foe), isSoulInJar(foe), foe.at]).toEqual([true, true, false, 5 * 20 + 5]);
    expect(soul.creature.scores).toEqual([10, 10, 10, 17, 13, 11]);
    expect(usesOf(battle, soul, 'action')).toEqual([]);
  });

  it('is in the container still where that one makes it, and does not get at that one again for a day', () => {
    const { battle, soul } = jarred(edition);
    flits(battle, soul, POSSESS, ['foe'], TWENTY);
    expect([isSoulInJar(soul), usesOf(battle, soul, 'action')]).toEqual([true, []]);
    flits(battle, soul, POSSESS, ['foe'], ONE);
    expect(isSoulInJar(soul)).toBe(true);
    wearBetweenFights(battle, ROUNDS_A_DAY - 2, rolls());
    flits(battle, soul, POSSESS, ['foe'], ONE);
    expect(isSoulInJar(soul)).toBe(true);
    wearBetweenFights(battle, 2, rolls());
    flits(battle, soul, POSSESS, ['foe'], ONE);
    expect(isSoulInJar(soul)).toBe(false);
  });

  it('goes back into the container, and from there home, which ends the spell', () => {
    const { battle, soul, foe, left } = housed(edition);
    flits(battle, soul, GO_BACK, []);
    expect([isSoulInJar(soul), foe.gone, foe.at, foe.hp]).toEqual([true, undefined, 5 * 20 + 8, 30]);
    left.hp = 12;
    const beats = flits(battle, soul, GO_HOME, []);
    expect(beats).toContainEqual({ is: 'vanish', who: left.id });
    expect([soul.gone, soul.hp, soul.maxHp, soul.outside, jarOf(battle, soul)]).toEqual([
      undefined,
      12,
      41,
      undefined,
      undefined,
    ]);
    expect(soul.creature.scores).toEqual([8, 14, 12, 17, 13, 11]);
  });

  it('does what there is to do of that with no fight on too', () => {
    const { battle, soul } = jarred(edition);
    doAside(battle, soul, { key: `action/deed/${POSSESS}`, targets: ['friend'] }, rolls(ONE));
    expect([soul.outside?.host, soul.gone]).toEqual(['friend', undefined]);
    expect(mayFlit(battle, soul, { kind: 'flits', flits: 'jar', name: '', text: '' })).toBe(true);
    doAside(battle, soul, { key: `action/deed/${GO_BACK}` }, rolls());
    expect(isSoulInJar(soul)).toBe(true);
    doAside(battle, soul, { key: `action/deed/${GO_HOME}` }, rolls());
    expect([soul.outside, soul.gone]).toEqual([undefined, undefined]);
  });
});
