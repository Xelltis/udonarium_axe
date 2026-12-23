import { ROLE_SHEETS } from '@axe/domain/rules5e/adventurer-features';
import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { rollSave, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { slotsOfLevelLeft } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { spellOfFeature } from '@axe/domain/rules5e/feature-spells';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { askSaves, inflict } from '@axe/domain/rules5e/harm';
import { glowsOf, sunOn } from '@axe/domain/rules5e/light-sources';
import {
  ABILITIES,
  type AttackAction,
  type Creature,
  type CreatureAction,
  type CreatureTrait,
  modifierOf,
  type MultiAction,
  type RulesEdition,
  type SaveAction,
  type SmallAction,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.2.1', '5.1'];
const LEVELS = Array.from({ length: 20 }, (_, at) => at + 1);
const CON = ABILITIES.indexOf('con');
const CHA = ABILITIES.indexOf('cha');

/** An adventurer of a calling with the books of its edition to choose its spells out of. */
function made(role: AdventurerRole, level: number, edition: RulesEdition = '5.2.1', seed?: string): Creature {
  return adventurerOf(role, level, edition, {
    spells: rulesShelf(edition).spells,
    ...(seed === undefined ? {} : { seed }),
  });
}

/** Something read off a calling at each of its twenty levels. */
function byLevel<T>(role: AdventurerRole, edition: RulesEdition, read: (one: Creature, level: number) => T): T[] {
  return LEVELS.map((level) => read(made(role, level, edition), level));
}

/** Twenty levels of something that changes at the levels given, and is the same between them. */
function steps<T>(...changes: readonly (readonly [from: number, value: T])[]): T[] {
  return LEVELS.map((level) => changes.filter(([from]) => level >= from).at(-1)![1]);
}

/** The shape of what is done, by its kind. */
type Done<K extends CreatureAction['kind']> = K extends 'attack'
  ? AttackAction
  : K extends 'save'
    ? SaveAction
    : K extends 'multi'
      ? MultiAction
      : K extends 'spells'
        ? SpellsAction
        : SmallAction;

/** What somebody does of a name, as an action or a bonus action. */
function doing<K extends CreatureAction['kind']>(one: Creature, name: string, kind: K): Done<K> | undefined {
  const found = [...(one.actions ?? []), ...(one.bonus ?? [])].find((action) => action.name === name);
  return found?.kind === kind ? (found as Done<K>) : undefined;
}

/** The die of what a blow of a name deals, without what is added to it. */
function dieOf(one: Creature, name: string): string | undefined {
  return doing(one, name, 'attack')?.hit?.damage?.[0].dice.replace(/[+-]\d+$/, '');
}

const casting = (one: Creature): SpellsAction | undefined => doing(one, 'Spellcasting', 'spells');
const slotsOf = (one: Creature): string => Object.values(casting(one)?.slots ?? {}).join('');
const traitOf = (one: Creature, name: string): CreatureTrait | undefined =>
  (one.traits ?? []).find((trait) => trait.name === name);

/** The slots of one who casts half as well as a wizard, from the level it has its first. */
const HALF_SLOTS = steps(
  [1, '2'],
  [3, '3'],
  [5, '42'],
  [7, '43'],
  [9, '432'],
  [11, '433'],
  [13, '4331'],
  [15, '4332'],
  [17, '43331'],
  [19, '43332']
);

describe('what a calling has by its level', () => {
  it('has a barbarian rage more often and harder as it grows, and without end at the last level of the older rules', () => {
    const uses = steps<number | undefined>([1, 2], [3, 3], [6, 4], [12, 5], [17, 6]);
    for (const edition of EDITIONS) {
      const rage = (one: Creature) => doing(one, 'Rage', 'gives')!;
      expect(
        byLevel('barbarian', edition, (one) => rage(one).perDay),
        edition
      ).toEqual(edition === '5.1' ? [...uses.slice(0, 19), undefined] : uses);
      expect(
        byLevel('barbarian', edition, (one) => rage(one).gives?.hits),
        edition
      ).toEqual(steps([1, '2'], [9, '3'], [16, '4']).map((dice) => [{ dice, type: 'same' }]));
      expect(
        byLevel('barbarian', edition, (one) => one.speed.walk),
        edition
      ).toEqual(steps([1, 30], [5, 40]));
    }
    expect(byLevel('barbarian', '5.2.1', (one) => traitOf(one, 'Frenzy')?.hit?.damage)).toEqual(
      steps<string | undefined>([1, undefined], [3, '2d6'], [9, '3d6'], [16, '4d6']).map((dice) =>
        dice ? [{ dice, type: 'same' }] : undefined
      )
    );
    expect(byLevel('barbarian', '5.1', (one) => traitOf(one, 'Frenzy')?.does)).toEqual(steps([1, undefined]));
    expect(doing(made('barbarian', 5, '5.2.1'), 'Rage', 'gives')).toMatchObject({ shortRest: 'one', lasts: 100 });
    expect(doing(made('barbarian', 5, '5.1'), 'Rage', 'gives')).toMatchObject({ lasts: 10 });
    expect(doing(made('barbarian', 5, '5.1'), 'Rage', 'gives')).not.toHaveProperty('shortRest');
  });

  it('has a bard inspire with a greater die as it grows, and again after a short rest from the fifth level', () => {
    for (const edition of EDITIONS) {
      const inspires = (one: Creature) => doing(one, 'Bardic Inspiration', 'gives')!;
      expect(
        byLevel('bard', edition, (one) => inspires(one).gives?.aid),
        edition
      ).toEqual(steps([1, '1d6'], [5, '1d8'], [10, '1d10'], [15, '1d12']));
      expect(
        byLevel('bard', edition, (one) => inspires(one).shortRest),
        edition
      ).toEqual(steps<string | undefined>([1, undefined], [5, 'all']));
      expect(
        byLevel('bard', edition, (one) => inspires(one).perDay),
        edition
      ).toEqual(byLevel('bard', edition, (one) => Math.max(1, modifierOf(one.scores[CHA]))));
    }
  });

  it('has a druid change its shape as often as each edition lets it, and call on the land by the newer', () => {
    const shape = (one: Creature) => doing(one, 'Wild Shape', 'spells');
    expect(byLevel('druid', '5.2.1', (one) => shape(one)?.perDay)).toEqual(
      steps<number | undefined>([1, undefined], [2, 2], [6, 3], [17, 4])
    );
    expect(byLevel('druid', '5.1', (one) => shape(one)?.perDay)).toEqual(
      steps<number | undefined>([1, undefined], [2, 2], [20, undefined])
    );
    expect(EDITIONS.map((edition) => byLevel('druid', edition, (one) => !!shape(one)))).toEqual([
      steps([1, false], [2, true]),
      steps([1, false], [2, true]),
    ]);
    expect([shape(made('druid', 5, '5.2.1'))!.shortRest, shape(made('druid', 5, '5.1'))!.shortRest]).toEqual([
      'one',
      'all',
    ]);
    expect(byLevel('druid', '5.2.1', (one) => doing(one, "Land's Aid", 'save')?.fail?.damage?.[0].dice)).toEqual(
      steps<string | undefined>([1, undefined], [3, '2d6'], [10, '3d6'], [14, '4d6'])
    );
    expect(doing(made('druid', 5, '5.2.1'), "Land's Aid", 'save')).toMatchObject({ pool: 'Wild Shape' });
    expect(doing(made('druid', 20, '5.1'), "Land's Aid", 'save')).toBeUndefined();
  });

  it('has a monk strike harder with its hands, run faster and have more of its focus as it grows', () => {
    const die = (one: Creature): string | undefined => dieOf(one, 'Unarmed Strike');
    expect(byLevel('monk', '5.2.1', die)).toEqual(steps([1, '1d6'], [5, '1d8'], [11, '1d10'], [17, '1d12']));
    expect(byLevel('monk', '5.1', die)).toEqual(steps([1, '1d4'], [5, '1d6'], [11, '1d8'], [17, '1d10']));
    for (const edition of EDITIONS) {
      const flurry = (one: Creature) => doing(one, 'Flurry of Blows', 'multi');
      expect(
        byLevel('monk', edition, (one) => flurry(one)?.perDay),
        edition
      ).toEqual(LEVELS.map((level) => (level >= 2 ? level : undefined)));
      expect(
        byLevel('monk', edition, (one) => flurry(one)?.steps[0].times),
        edition
      ).toEqual(steps<number | undefined>([1, undefined], [2, 2], ...(edition === '5.2.1' ? [[10, 3] as const] : [])));
      expect(
        byLevel('monk', edition, (one) => one.speed.walk),
        edition
      ).toEqual(steps([1, 30], [2, 40], [6, 45], [10, 50], [14, 55], [18, 60]));
      expect(
        byLevel('monk', edition, (one) => dieOf(one, 'Dart')),
        edition
      ).toEqual(steps([1, '1d4']));
      expect(
        byLevel('monk', edition, (one) => doing(one, 'Stunning Strike', 'spells')?.pool),
        edition
      ).toEqual(steps<string | undefined>([1, undefined], [5, 'Ki']));
    }
  });

  it('has a paladin heal more, call on its oath more often and ward those further off as it grows', () => {
    for (const edition of EDITIONS) {
      const newer = edition === '5.2.1';
      expect(
        byLevel('paladin', edition, (one) => doing(one, 'Lay on Hands', 'heal')),
        edition
      ).toEqual(
        LEVELS.map((level) =>
          expect.objectContaining({
            perDay: 5 * level,
            pooled: {
              cures:
                newer && level >= 14
                  ? ['poisoned', 'blinded', 'charmed', 'deafened', 'frightened', 'paralyzed', 'stunned']
                  : newer
                    ? ['poisoned']
                    : ['disease', 'poisoned'],
              cost: 5,
              ...(newer ? {} : { each: true }),
            },
            ...(newer ? {} : { spares: ['undead', 'construct'] }),
          })
        )
      );
      expect(
        byLevel('paladin', edition, (one) => doing(one, 'Sacred Weapon', 'gives')?.perDay),
        edition
      ).toEqual(
        newer
          ? steps<number | undefined>([1, undefined], [3, 2], [11, 3])
          : steps<number | undefined>([1, undefined], [3, 1])
      );
      expect(
        byLevel('paladin', edition, (one) => traitOf(one, 'Aura of Protection')?.area?.size),
        edition
      ).toEqual(steps<number | undefined>([1, undefined], [6, 10], [18, 30]));
      expect(
        byLevel(
          'paladin',
          edition,
          (one) => (one.traits ?? []).filter(({ does }) => does === 'auraOfProtection').length
        ),
        edition
      ).toEqual(steps([1, 0], [6, 1]));
      expect(byLevel('paladin', edition, slotsOf), edition).toEqual(newer ? HALF_SLOTS : ['', ...HALF_SLOTS.slice(1)]);
      expect(
        byLevel('paladin', edition, (one) => (one.traits ?? []).find(({ does }) => does === 'everyBlow')?.hit),
        edition
      ).toEqual(
        steps<string | undefined>([1, undefined], [11, '1d8']).map((dice) =>
          dice ? { damage: [{ dice, type: 'radiant', ...(newer ? {} : { creature: true }) }] } : undefined
        )
      );
    }
  });

  it('has a ranger cast as a paladin does, and mark its prey without a slot by the newer rules alone', () => {
    const marks = (one: Creature): number | undefined =>
      casting(one)?.spells.find(({ spell, perDay }) => spell === 'hunters-mark' && perDay)?.perDay;
    expect(byLevel('ranger', '5.2.1', slotsOf)).toEqual(HALF_SLOTS);
    expect(byLevel('ranger', '5.1', slotsOf)).toEqual(['', ...HALF_SLOTS.slice(1)]);
    expect(byLevel('ranger', '5.2.1', marks)).toEqual(steps([1, 2], [5, 3], [9, 4], [13, 5], [17, 6]));
    expect(byLevel('ranger', '5.1', marks)).toEqual(steps([1, undefined]));
    for (const edition of EDITIONS)
      expect(
        byLevel('ranger', edition, (one) => traitOf(one, 'Colossus Slayer')?.does),
        edition
      ).toEqual(steps<string | undefined>([1, undefined], [3, 'oncePerTurnBlow']));
  });

  it('has a sorcerer bend its spells more ways as it grows, tougher for its blood from where each edition says', () => {
    const bends = (one: Creature): number => (one.traits ?? []).filter(({ name }) => / Spell$/.test(name)).length;
    expect(byLevel('sorcerer', '5.2.1', bends)).toEqual(steps([1, 0], [2, 2], [10, 4], [17, 6]));
    expect(byLevel('sorcerer', '5.1', bends)).toEqual(steps([1, 0], [3, 2], [10, 3], [17, 4]));
    for (const edition of EDITIONS) {
      const tough = edition === '5.2.1' ? 3 : 1;
      expect(
        byLevel('sorcerer', edition, (one) => one.hp),
        edition
      ).toEqual(
        byLevel(
          'sorcerer',
          edition,
          (one, level) => 6 + (level - 1) * 4 + level * (modifierOf(one.scores[CON]) + (level >= tough ? 1 : 0))
        )
      );
      expect(
        byLevel('sorcerer', edition, (one) => traitOf(one, 'Elemental Affinity')?.deals),
        edition
      ).toEqual(steps<string | undefined>([1, undefined], [6, 'fire']));
      expect(
        byLevel('sorcerer', edition, (one) => (one.resists ?? []).includes('fire')),
        edition
      ).toEqual(edition === '5.2.1' ? steps([1, false], [6, true]) : steps([1, false]));
    }
  });

  it('has a warlock keep few slots, all of one level, and be taught more by its patron as it grows', () => {
    const slots = steps<Record<number, number>>(
      [1, { 1: 1 }],
      [2, { 1: 2 }],
      [3, { 2: 2 }],
      [5, { 3: 2 }],
      [7, { 4: 2 }],
      [9, { 5: 2 }],
      [11, { 5: 3 }],
      [17, { 5: 4 }]
    );
    const taught = ROLE_SHEETS.warlock.arts!.countAt;
    expect(LEVELS.map((level) => taught(level, '5.2.1'))).toEqual(
      steps([1, 1], [2, 3], [5, 5], [7, 6], [9, 7], [12, 8], [15, 9], [18, 10])
    );
    expect(LEVELS.map((level) => taught(level, '5.1'))).toEqual(
      steps([1, 0], [2, 2], [5, 3], [7, 4], [9, 5], [12, 6], [15, 7], [18, 8])
    );
    for (const edition of EDITIONS) {
      const from = edition === '5.2.1' ? 3 : 1;
      expect(
        byLevel('warlock', edition, (one) => casting(one)!.slots),
        edition
      ).toEqual(slots);
      expect(
        byLevel('warlock', edition, (one) => traitOf(one, 'Pact Magic')?.does),
        edition
      ).toEqual(steps([1, 'pactMagic']));
      expect(
        byLevel('warlock', edition, (one) => traitOf(one, "Dark One's Blessing")?.heals),
        edition
      ).toEqual(
        byLevel('warlock', edition, (one, level) =>
          level >= from ? Math.max(1, modifierOf(one.scores[CHA]) + level) : undefined
        )
      );
    }
  });

  it('teaches a warlock what is done with a cantrip only for one it knows, by the older rules of eldritch blast alone', () => {
    const done = new Set(['Agonizing Blast', 'Repelling Blast', 'Eldritch Spear']);
    const taught: Record<string, Set<string>> = { '5.1': new Set(), '5.2.1': new Set() };
    for (const edition of EDITIONS)
      for (const seed of Array.from({ length: 12 }, (_, at) => `${at}`))
        for (const level of [2, 5, 12, 20]) {
          const one = made('warlock', level, edition, seed);
          const known = casting(one)!.spells.map(({ spell }) => spell);
          for (const { cantrips = [] } of (one.traits ?? []).filter(({ name }) => done.has(name))) {
            expect(cantrips.length, `${edition} ${seed} ${level}`).toBeGreaterThan(0);
            expect(known, `${edition} ${seed} ${level}`).toEqual(expect.arrayContaining([...cantrips]));
            for (const cantrip of cantrips) taught[edition].add(cantrip);
          }
        }
    expect([...taught['5.1']]).toEqual(['eldritch-blast']);
    expect(taught['5.2.1'].size).toBeGreaterThan(1);
  });
});

describe('the sight of devils a warlock is taught', () => {
  it('has a warlock taught it see in any darkness out to 120 feet, and no other', () => {
    let sighted = 0;
    for (const edition of EDITIONS)
      for (const seed of Array.from({ length: 12 }, (_, at) => `${at}`))
        for (const level of [2, 5, 12, 20]) {
          const one = made('warlock', level, edition, seed);
          const taught = (one.traits ?? []).some(({ name }) => name === "Devil's Sight");
          if (taught) sighted++;
          expect(one.senses?.darkSight, `${edition} ${seed} ${level}`).toBe(taught ? 120 : undefined);
        }
    expect(sighted).toBeGreaterThan(0);
  });
});

/** A fight of one adventurer beside a friend, with a foe that is hard to bring down next to it. */
function fight(me: Creature, edition: RulesEdition = '5.2.1', foe: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['me', me, 5, 5],
      ['foe', dummy({ hp: 200, ...foe }), 6, 5],
      ['friend', dummy(), 4, 5],
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe'), friend: fighterIn(battle, 'friend') };
}

/** What a blow of the adventurer deals to the foe, by the kinds of harm, with the face given on its die. */
function blow(battle: Battle, who: Fighter, key: string, face = 15): Record<string, number> {
  return dealtTo(doByHand(battle, who, { key, targets: ['foe'] }, rolls([face, 20])) ?? [], 'foe');
}

/** A blow of the adventurer at the foe that misses, however often its die is rolled. */
function miss(battle: Battle, who: Fighter, key: string): Record<string, number> {
  return dealtTo(doByHand(battle, who, { key, targets: ['foe'] }, rolls([2, 20], [2, 20], [2, 20])) ?? [], 'foe');
}

/** The blows somebody may strike now, each with how often. */
function offered(battle: Battle, who: Fighter): string[] {
  return handUsesOf(battle, who)
    .filter(({ sort, isReady }) => sort === 'blow' && isReady)
    .map(({ key, times }) => `${key} x${times}`);
}

describe('what a calling does in a fight', () => {
  it('has a raging barbarian strike harder, the first it hits in a turn harder still, and be hurt less', () => {
    const { battle, me, foe } = fight(made('barbarian', 5));
    expect(blow(battle, me, 'action/blow/Greataxe')).toEqual({ slashing: 11 });
    expect(doByHand(battle, me, { key: 'bonus/deed/Rage' }, rolls())).not.toBeNull();
    expect(blow(battle, me, 'action/blow/Greataxe')).toEqual({ slashing: 21 });
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    expect(miss(battle, me, 'action/blow/Greataxe')).toEqual({});
    expect(blow(battle, me, 'action/blow/Greataxe')).toEqual({ slashing: 21 });
    me.spent.action = false;
    expect(blow(battle, me, 'action/blow/Greataxe')).toEqual({ slashing: 13 });
    expect(me.used).toEqual({ Rage: 1 });
    battle.turn = 'foe';
    expect(
      dealtTo(doByHand(battle, foe, { key: 'action/blow/Club', targets: ['me'] }, rolls([19, 20])) ?? [], 'me')
    ).toEqual({
      bludgeoning: 3,
    });
  });

  it('has a bard lend its die to a friend, who adds it to one roll', () => {
    const { battle, me, friend } = fight(made('bard', 5));
    const key = 'bonus/deed/Bardic Inspiration';
    expect(doByHand(battle, me, { key, targets: ['me'] }, rolls())).toBeNull();
    expect(doByHand(battle, me, { key, targets: ['friend'] }, rolls())).not.toBeNull();
    expect(me.used).toEqual({ 'Bardic Inspiration': 1 });
    const save = rollSave(battle, friend, 'wis', 10, { name: 'x', by: undefined }, rolls([5, 20], [6, 8]));
    expect(save.beat).toMatchObject({ roll: { total: 11, boons: [{ sides: 8, faces: [6] }] } });
    expect(friend.effects).toEqual([]);
  });

  it('has a druid take the shape of a beast with its own level over it, out of what its call on the land is paid from', () => {
    const { battle, me } = fight(made('druid', 5));
    const ready = (key: string): boolean => handUsesOf(battle, me).find((use) => use.key === key)!.isReady;
    const [shape, aid] = ['bonus/spell/wild-shape-0.5-5/0/black-bear', "action/deed/Land's Aid"];
    expect([ready(shape), ready(aid)]).toEqual([true, true]);
    me.used = { 'Wild Shape': 2 };
    expect([ready(shape), ready(aid)]).toEqual([false, false]);
    me.used = { 'Wild Shape': 1 };
    expect(doByHand(battle, me, { key: shape }, rolls())).not.toBeNull();
    expect(me.used).toEqual({ 'Wild Shape': 2 });
    expect(me.form).toEqual({ id: 'black-bear', mind: true, keeps: 'calling', gear: 'merged' });
    expect(me.tempHp).toBe(5);
  });

  it('has a monk follow its two blows with a flurry out of its focus, and pay for a strike that stuns only as it lands', () => {
    const { battle, me, foe } = fight(made('monk', 5));
    expect(offered(battle, me)).toEqual([
      'action/blow/Unarmed Strike x2',
      'action/blow/Quarterstaff x2',
      'action/blow/Dart x2',
      'action/blow/Spear x2',
      'action/blow/Shortbow x2',
      'bonus/blow/Bonus Unarmed Strike x1',
      'bonus/blow/Flurry Unarmed Strike x2',
    ]);
    const stun = { key: 'bonus/spell/stunning-strike/0', targets: ['foe'] };
    expect(miss(battle, me, 'action/blow/Unarmed Strike')).toEqual({});
    expect(doByHand(battle, me, stun, rolls())).toBeNull();
    expect(blow(battle, me, 'action/blow/Unarmed Strike')).toEqual({ bludgeoning: 9 });
    expect(me.used).not.toHaveProperty('Ki');
    expect(doByHand(battle, me, stun, rolls([2, 20]))).not.toBeNull();
    expect(me.used).toMatchObject({ Ki: 1 });
    expect(foe.effects).toContainEqual(expect.objectContaining({ condition: 'stunned', from: 'me' }));
    expect(blow(battle, me, 'bonus/blow/Flurry Unarmed Strike')).toEqual({ bludgeoning: 9 });
    expect(me.used).toMatchObject({ Ki: 2 });
    expect(offered(battle, me)).toEqual(['action/blow/Flurry Unarmed Strike x1']);
  });

  it('has a paladin ward the saves of a friend near it with its presence', () => {
    const paladin = made('paladin', 6);
    const presence = modifierOf(paladin.scores[CHA]);
    const { battle, me, friend, foe } = fight(paladin);
    const bonus = (who: Fighter): number => saveOddsOf(battle, who, 'dex', { name: 'x', by: undefined }).bonus;
    expect(presence).toBeGreaterThan(0);
    expect([bonus(friend), bonus(foe)]).toEqual([presence, 0]);
    expect(bonus(me)).toBe(paladin.saves[ABILITIES.indexOf('dex')] + presence);
    friend.at = me.at - 3;
    expect(bonus(friend)).toBe(0);
  });

  it('has a ranger mark its prey without a slot, and strike one already hurt harder once a turn', () => {
    const { battle, me, foe } = fight(made('ranger', 5));
    expect(doByHand(battle, me, { key: 'bonus/spell/hunters-mark/0', targets: ['foe'] }, rolls())).not.toBeNull();
    expect(Object.keys(me.used).filter((key) => key.startsWith('slot:'))).toEqual([]);
    expect(foe.effects).toEqual([expect.objectContaining({ name: 'hunters-mark', from: 'me' })]);
    expect(blow(battle, me, 'action/blow/Shortsword')).toEqual({ piercing: 8, force: 4 });
    expect(blow(battle, me, 'action/blow/Shortsword')).toEqual({ piercing: 13, force: 4 });
    me.spent.action = false;
    expect(blow(battle, me, 'action/blow/Shortsword')).toEqual({ piercing: 8, force: 4 });
  });

  it('has a sorcerer of the sixth level add its presence to the fire it deals, and one of the fifth add nothing', () => {
    const fire = (level: number): [Record<string, number>, number] => {
      const sorcerer = made('sorcerer', level);
      const { battle, me, foe } = fight({
        ...sorcerer,
        actions: (sorcerer.actions ?? []).map((action) =>
          action.kind === 'spells' ? { ...action, spells: [{ spell: 'fire-bolt' }] } : action
        ),
      });
      foe.at += 4;
      return [blow(battle, me, 'action/spell/fire-bolt/0'), modifierOf(sorcerer.scores[CHA])];
    };
    const [plain] = fire(5);
    const [more, presence] = fire(6);
    expect(plain).toEqual({ fire: 12 });
    expect(presence).toBeGreaterThan(0);
    expect(more).toEqual({ fire: 12 + presence });
  });

  it('has a warlock take heart as it brings a foe down, and add its presence to each beam where it was taught to', () => {
    const warlock = made('warlock', 5);
    const { battle, me } = fight(warlock, '5.2.1', { hp: 1 });
    expect(blow(battle, me, 'action/blow/Dagger')).not.toEqual({});
    expect(me.tempHp).toBe(modifierOf(warlock.scores[CHA]) + 5);
    const seed = Array.from({ length: 40 }, (_, at) => `${at}`).find((one) =>
      (made('warlock', 5, '5.2.1', one).traits ?? []).some(({ does }) => does === 'agonizing')
    )!;
    const pained = made('warlock', 5, '5.2.1', seed);
    const beams = fight(pained);
    beams.foe.at += 4;
    const each = 6 + modifierOf(pained.scores[CHA]);
    expect(blow(beams.battle, beams.me, 'action/spell/eldritch-blast/0')).toEqual({ force: each * 2 });
  });
});

describe('the holy nimbus of a paladin', () => {
  /** The damage the nimbus of a paladin of the twentieth level deals: its presence and its proficiency by the newer rules. */
  const hurtsOf = (paladin: Creature, edition: RulesEdition): number =>
    edition === '5.2.1' ? modifierOf(paladin.scores[CHA]) + 6 : 10;
  /** A paladin of the twentieth level with a foe 30 feet off, another 35 feet off, a friend beside it, and others given. */
  const shining = (edition: RulesEdition, others: Parameters<typeof battleOf>[0] = []) => {
    const paladin = made('paladin', 20, edition);
    const battle = battleOf(
      [
        ['me', paladin, 5, 5],
        ['foe', dummy({ hp: 200 }), 11, 5],
        ['far', dummy({ hp: 200 }), 12, 5],
        ['friend', dummy({ hp: 200 }), 4, 5],
        ...others,
      ],
      { edition }
    );
    battle.turn = 'me';
    const key = `${edition === '5.2.1' ? 'bonus' : 'action'}/spell/holy-nimbus-${hurtsOf(paladin, edition)}`;
    return { battle, me: fighterIn(battle, 'me'), key, hurts: hurtsOf(paladin, edition) };
  };
  const burnt = (battle: Battle, id: string) => dealtTo(beginTurn(battle, fighterIn(battle, id), rolls()), id);

  it.each(EDITIONS)(
    'is cast once between two long rests from the twentieth level, given back with a slot by the newer rules, %s',
    (edition) => {
      const newer = edition === '5.2.1';
      const nimbus = (one: Creature) => doing(one, 'Holy Nimbus', 'spells');
      const paladin = made('paladin', 20, edition);
      expect(byLevel('paladin', edition, (one) => nimbus(one) !== undefined)).toEqual(steps([1, false], [20, true]));
      expect(nimbus(paladin)).toMatchObject({
        perDay: 1,
        spells: [{ spell: `holy-nimbus-${hurtsOf(paladin, edition)}` }],
      });
      expect([
        nimbus(paladin)?.restoredBySlot,
        (newer ? paladin.bonus : paladin.actions)?.includes(nimbus(paladin)!),
      ]).toEqual([newer ? 5 : undefined, true]);
      expect(traitOf(paladin, 'Holy Nimbus')).toBeUndefined();
      expect(spellOfFeature(`holy-nimbus-${hurtsOf(paladin, edition)}`, edition)).toMatchObject(
        newer ? { cast: 'bonus', lasts: 100 } : { cast: 'action', lasts: 10 }
      );
    }
  );

  it.each(EDITIONS)(
    'sheds sunlight and burns the foes that start their turns near the paladin, its friends alone left be, %s',
    (edition) => {
      const newer = edition === '5.2.1';
      const { battle, me, key, hurts } = shining(edition);
      expect(dealtTo(doByHand(battle, me, { key: `${key}/0` }, rolls()) ?? [], 'foe')).toEqual({});
      expect(me.effects.find((one) => one.name.startsWith('holy-nimbus'))?.boon?.sheds).toEqual({
        bright: 30,
        dim: newer ? 0 : 30,
        sun: true,
      });
      expect([sunOn(battle, fighterIn(battle, 'foe'))?.from, sunOn(battle, fighterIn(battle, 'far'))?.from]).toEqual([
        'me',
        newer ? undefined : 'me',
      ]);
      expect([burnt(battle, 'foe'), burnt(battle, 'far'), burnt(battle, 'friend')]).toEqual([
        { radiant: hurts },
        {},
        {},
      ]);
      expect(me.used).toEqual({ 'Holy Nimbus': 1 });
    }
  );

  it.each(EDITIONS)(
    'is the aura of the paladin by the newer rules, which sheds nothing and burns nobody while it is incapacitated, %s',
    (edition) => {
      const newer = edition === '5.2.1';
      const { battle, me, key, hurts } = shining(edition);
      doByHand(battle, me, { key: `${key}/0` }, rolls());
      me.effects.push({ name: 'stunned', from: 'foe', condition: 'incapacitated' });
      expect(glowsOf(battle).map(({ from }) => from)).toEqual(newer ? [] : ['me']);
      expect(burnt(battle, 'foe')).toEqual(newer ? {} : { radiant: hurts });
    }
  );

  it.each(EDITIONS)(
    'has the paladin save the better against fiends and undead, against their spells alone by the older rules, %s',
    (edition) => {
      const newer = edition === '5.2.1';
      const { battle, me, key } = shining(edition, [
        ['fiend', dummy({ type: 'fiend' }), 5, 7],
        ['dead', dummy({ type: 'undead' }), 6, 7],
      ]);
      const mode = (by: string, spell?: boolean) =>
        saveOddsOf(battle, me, 'wis', { name: 'x', by, ...(spell ? { spell } : {}) }).mode;
      expect(mode('fiend', true)).toBe('plain');
      doByHand(battle, me, { key: `${key}/0` }, rolls());
      expect([mode('fiend', true), mode('dead', true), mode('foe', true)]).toEqual(['advantage', 'advantage', 'plain']);
      expect([mode('fiend'), mode('dead')]).toEqual(newer ? ['advantage', 'advantage'] : ['plain', 'plain']);
    }
  );

  it('has the paladin save the better against what a fiend asks of it, and to keep its mind on a spell a fiend hurts it in', () => {
    const { battle, me, key } = shining('5.2.1', [['fiend', dummy({ type: 'fiend' }), 5, 7]]);
    const fiend = fighterIn(battle, 'fiend');
    doByHand(battle, me, { key: `${key}/0` }, rolls());
    const asked = askSaves(battle, fiend, [me], { save: 'wis', dc: 30 }, { name: 'gaze' }, rolls([5, 20], [18, 20]));
    expect(asked.find((beat) => beat.is === 'save')).toMatchObject({ roll: { mode: 'advantage', faces: [5, 18] } });
    me.holding = 'bless';
    const claw = { damage: [{ dice: '40', type: 'slashing' as const }] };
    inflict(battle, fiend, me, claw, { name: 'claw', by: 'fiend' }, {}, rolls([5, 20], [18, 20]));
    expect(me.holding).toBe('bless');
  });

  it('is worth more to a paladin with fiends to face, for the saves it makes the better', () => {
    const worthAgainst = (type: Creature['type']): number => {
      const battle = battleOf([
        ['me', made('paladin', 20), 5, 5],
        ['foe', dummy({ type }), 13, 5],
      ]);
      const me = fighterIn(battle, 'me');
      battle.turn = 'me';
      const use = usesOf(battle, me, 'bonus').find((one) => one.cast?.spell.id.startsWith('holy-nimbus'));
      return use ? bestAim(battle, me, use, temperOf(me)).worth : -1;
    };
    expect([worthAgainst('humanoid'), worthAgainst('fiend') > 0]).toEqual([0, true]);
  });

  it.each(EDITIONS)(
    'is given back by the newer rules alone with a slot of the fifth level, which casts no spell with it, %s',
    (edition) => {
      const newer = edition === '5.2.1';
      const { battle, me, key } = shining(edition);
      doByHand(battle, me, { key: `${key}/0` }, rolls());
      me.spent = { ...me.spent, action: false, bonus: false };
      const again = () => handUsesOf(battle, me).find((use) => use.key === `${key}/5`);
      expect(again()).toEqual(newer ? expect.objectContaining({ slot: 5, left: 2, isReady: true }) : undefined);
      expect([4, 5, 6].map((level) => slotsOfLevelLeft(me, level))).toEqual([3, 2, 0]);
      if (!newer) return;
      expect(doByHand(battle, me, { key: `${key}/5` }, rolls())).not.toBeNull();
      expect([me.used, me.spent.slot]).toEqual([{ 'Holy Nimbus': 1, 'slot:5': 1 }, undefined]);
      me.used['slot:5'] = 2;
      me.spent = { ...me.spent, bonus: false };
      expect(again()).toBeUndefined();
    }
  );

  it('is worth casting where foes are near and not while it shines, a slot that gives it back costing a party more', () => {
    const { battle, me, key } = shining('5.2.1');
    const worth = () => {
      me.spent = { ...me.spent, bonus: false };
      const use = usesOf(battle, me, 'bonus').find((one) => one.cast?.spell.id.startsWith('holy-nimbus'));
      return use ? bestAim(battle, me, use, temperOf(me)).worth : undefined;
    };
    const fresh = worth()!;
    expect(fresh).toBeGreaterThan(0);
    doByHand(battle, me, { key: `${key}/0` }, rolls());
    expect(worth()).toBeLessThanOrEqual(0);
    battle.standing = [];
    me.effects = [];
    expect(worth()).toBeLessThan(fresh);
  });
});
