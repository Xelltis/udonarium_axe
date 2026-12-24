import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, isUnderground, openGround } from '@axe/domain/rules5e/battle-ground';
import { doAside, mayDoAside } from '@axe/domain/rules5e/casting-aside';
import { isVeiled } from '@axe/domain/rules5e/closed-minds';
import { canSee, hasCondition, stopHolding } from '@axe/domain/rules5e/conditions';
import { underSkyHeld } from '@axe/domain/rules5e/controlled-sky';
import { shelterOf } from '@axe/domain/rules5e/domes';
import type { FloorFacts } from '@axe/domain/rules5e/floor-facts';
import { doByHand, DONE_AS_SAID, type HandOrder, handUsesOf } from '@axe/domain/rules5e/hand';
import { inflict } from '@axe/domain/rules5e/harm';
import { hears } from '@axe/domain/rules5e/hushed';
import { kindsOfCreature } from '@axe/domain/rules5e/kin';
import { letTimePass } from '@axe/domain/rules5e/passing-time';
import type { Creature, DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { slowingFor } from '@axe/domain/rules5e/standing-spells';
import { takenBySurprise } from '@axe/domain/rules5e/surprise';
import { sharesTongue } from '@axe/domain/rules5e/tongues';
import { type Faced, facing } from '@axe/testing/rules5e-adventurers';
import { casterOf, dummy, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const FAILED = [1, 20] as const;

/** One who casts a spell out of a slot of so high a level, beside a foe and a friend. */
function caster(
  edition: RulesEdition,
  spell: string,
  level: number,
  {
    me = {},
    foe = {},
    friend = {},
  }: { me?: Partial<Creature>; foe?: Partial<Creature>; friend?: Partial<Creature> } = {}
): Faced {
  const faced = facing(casterOf({ [spell]: level }, me), edition, foe, friend);
  faced.battle.turn = 'me';
  return faced;
}

/** The keys a spell is offered by, in a way where that is told, with no fight on where that is said. */
const keysOf = ({ battle, me }: Pick<Faced, 'battle' | 'me'>, spell: string, way = ''): string[] =>
  handUsesOf(battle, me)
    .filter(({ name, way: how = '' }) => name === spell && how === way)
    .map(({ key }) => key);

/** Has the caster cast a spell in a fight, a way where that is told. */
function casts(
  at: Pick<Faced, 'battle' | 'me'>,
  spell: string,
  order: Omit<HandOrder, 'key'> = {},
  way = '',
  draw = rolls()
) {
  at.me.spent = freshTurn();
  const [key] = keysOf(at, spell, way);
  const beats = key === undefined ? null : doByHand(at.battle, at.me, { key, ...order }, draw);
  if (!beats) throw new Error(`${spell} ${way} cannot be cast: ${keysOf(at, spell, way).join(' ')}`);
  return beats;
}

/** Has the caster cast a spell with no fight on. */
function castsAside(
  at: Pick<Faced, 'battle' | 'me'>,
  spell: string,
  order: Omit<HandOrder, 'key'> = {},
  way = '',
  draw: Draw = rolls()
) {
  const { battle, me } = at;
  battle.leisure = true;
  const key = keysOf(at, spell, way).find((one) => mayDoAside(battle, me, { key: one, ...order }));
  battle.leisure = undefined;
  const beats = key === undefined ? null : doAside(battle, me, { key, ...order }, draw);
  if (!beats) throw new Error(`${spell} ${way} cannot be cast aside`);
  return beats;
}

const land = (over: Partial<BattleGround> = {}): BattleGround => ({ ...openGround(20, 20), outdoors: true, ...over });
const facts = (natural: boolean): FloorFacts => ({ things: () => [], doors: new Set(), natural, isKnown: () => true });
const wrought = (beats: readonly Beat[]): unknown[] =>
  beats.flatMap((beat) => (beat.is === 'works' ? [beat.wrought] : []));
const harm = (battle: Battle, by: Fighter, on: Fighter, type: DamageKind): number => {
  const { hp } = on;
  inflict(battle, by, on, { damage: [{ dice: '10', type }] }, { name: 'x', by: by.id }, { magical: true }, rolls());
  return hp - on.hp;
};

describe.each(EDITIONS)('the spells of speech and of what is found out, by the %s rules', (edition) => {
  it('have one speak with anybody, with beasts alone, or with those linked to them', () => {
    const stranger = { tongues: ['draconic'] };
    const tongues = caster(edition, 'tongues', 3, { me: { tongues: ['common'] }, foe: stranger });
    expect(sharesTongue(tongues.me, tongues.foe)).toBe(false);
    casts(tongues, 'tongues', { targets: ['me'] });
    expect(sharesTongue(tongues.me, tongues.foe)).toBe(true);
    const beasts = caster(edition, 'speak-with-animals', 1, {
      me: { tongues: ['common'] },
      foe: { type: 'beast', tongues: [] },
      friend: { type: 'ooze', tongues: [] },
    });
    casts(beasts, 'speak-with-animals');
    expect([sharesTongue(beasts.me, beasts.foe), sharesTongue(beasts.me, beasts.friend)]).toEqual([true, false]);
    const linked = caster(edition, 'telepathic-bond', 5, {
      me: { tongues: ['common'] },
      friend: { tongues: ['orc'] },
      foe: { tongues: ['draconic'] },
    });
    casts(linked, 'telepathic-bond', { targets: ['me', 'friend'] });
    expect([sharesTongue(linked.me, linked.friend), sharesTongue(linked.me, linked.foe)]).toEqual([true, false]);
  });

  it('carry what is said with them, or leave it to whoever runs the adventure', () => {
    const at = caster(edition, 'sending', 3);
    const said = casts(at, 'sending', { asked: { of: [], words: ['Hold the gate.'] } });
    expect(wrought(said)).toEqual([{ is: 'says', words: 'Hold the gate.' }]);
    expect(wrought(casts(at, 'sending'))).toEqual([{ is: 'judged' }]);
  });

  it('ask a corpse, but of no undead, and not again for ten days', () => {
    const at = caster(edition, 'speak-with-dead', 3);
    expect(() => casts(at, 'speak-with-dead')).toThrow();
    at.foe.dead = true;
    casts(at, 'speak-with-dead', { asked: { of: [], words: ['Who killed you?'] } });
    expect(() => casts(at, 'speak-with-dead')).toThrow();
    const undead = caster(edition, 'speak-with-dead', 3, { foe: { type: 'undead' } });
    undead.foe.dead = true;
    expect(() => casts(undead, 'speak-with-dead')).toThrow();
  });

  it('hide one from what divines, and have magic take one for another kind of creature', () => {
    const hidden = caster(edition, 'nondetection', 3);
    casts(hidden, 'nondetection', { targets: ['friend'] });
    const prying = { by: 'foe', divines: true } as const;
    expect([
      isVeiled(hidden.battle, hidden.friend, ['place'], prying),
      isVeiled(hidden.battle, hidden.me, ['place'], prying),
    ]).toEqual([true, false]);
    const masked = caster(edition, 'arcanists-magic-aura', 2, { friend: { type: 'humanoid' } });
    casts(masked, 'arcanists-magic-aura', { targets: ['friend'] }, 'undead');
    expect(kindsOfCreature(masked.friend.creature)).toEqual(['undead']);
    masked.friend.effects.find(({ boon }) => boon?.seems)!.turns = 0;
    settleStanding(masked.battle, rolls());
  });

  it('have nobody in a zone tell a lie, and somebody shut away out of time and sight', () => {
    const at = caster(edition, 'zone-of-truth', 2);
    casts(at, 'zone-of-truth', { at: at.foe.at }, '', rolls(FAILED, FAILED, FAILED));
    expect(at.battle.standing.map(({ spell }) => spell)).toEqual(['zone-of-truth']);
    const shut = caster(edition, 'sequester', 7);
    casts(shut, 'sequester', { targets: ['friend'] });
    expect([hasCondition(shut.friend, 'invisible'), hasCondition(shut.friend, 'unconscious')]).toEqual([true, true]);
    harm(shut.battle, shut.foe, shut.friend, 'fire');
    expect(hasCondition(shut.friend, 'unconscious')).toBe(false);
  });

  it('have a creature know nothing about it while its memory is changed, till it is hurt', () => {
    const at = caster(edition, 'modify-memory', 5);
    casts(
      at,
      'modify-memory',
      { targets: ['foe'], asked: { of: [], words: ['You saw nobody.'] } },
      '',
      rolls(FAILED, FAILED)
    );
    expect([hasCondition(at.foe, 'charmed'), hasCondition(at.foe, 'incapacitated')]).toEqual([true, true]);
    harm(at.battle, at.me, at.foe, 'fire');
    expect(hasCondition(at.foe, 'incapacitated')).toBe(false);
  });
});

describe.each(EDITIONS)('the spells laid on a place, by the %s rules', (edition) => {
  it('wake whoever laid an alarm, or all who hear it, before anybody comes at them', () => {
    const asleep = (way: string): string[] => {
      const at = caster(edition, 'alarm', 1);
      castsAside(at, 'alarm', { at: at.me.at }, way);
      for (const one of [at.me, at.friend])
        one.effects.push({ name: 'asleep', from: one.id, condition: 'unconscious' });
      return takenBySurprise(at.battle, [at.me, at.friend], [at.foe]).map(({ id }) => id);
    };
    expect([asleep('mental'), asleep('audible')]).toEqual([['friend'], []]);
  });

  it('have plants make four feet of each, or ground no harder than any', () => {
    const at = caster(edition, 'plant-growth', 3);
    expect(() => casts(at, 'plant-growth', { at: at.foe.at }, 'growth-100')).toThrow();
    at.battle.floor = facts(true);
    casts(at, 'plant-growth', { at: at.foe.at }, 'growth-15');
    expect(slowingFor(at.battle, at.foe)(at.foe.at, at.foe.at + 1).each).toBe(4);
    expect(at.battle.standing[0].turns).toBeGreaterThan(1e6);
    const easy = caster(edition, 'mirage-arcane', 7);
    const cells = new Uint16Array(easy.battle.ground.cells).fill(GROUND.rough);
    easy.battle.ground = { ...easy.battle.ground, cells };
    castsAside(easy, 'mirage-arcane', { at: easy.me.at }, 'terrain-easy');
    expect(easy.battle.ground.cells[easy.foe.at] & GROUND.rough).toBe(0);
  });

  it('let neither sight nor sound nor what divines over the edge of a sanctum', () => {
    const at = caster(edition, 'private-sanctum', 4);
    at.foe.at = 19 * 20 + 19;
    at.battle.standing.push({
      spell: 'private-sanctum',
      from: 'me',
      cells: [at.me.at, at.friend.at],
      way: 'sanctum-whole',
      dc: 13,
      bonus: 5,
      level: 4,
      turns: 100,
    } as never);
    const { battle, me, foe, friend } = at;
    expect([
      canSee(battle, foe, me),
      hears(battle, foe, me),
      canSee(battle, friend, me),
      hears(battle, friend, me),
    ]).toEqual([false, false, true, true]);
    expect(isVeiled(battle, me, ['place'], { by: 'foe', divines: true })).toBe(true);
  });

  it('open a place out of the world to rest in, up a rope or through a door', () => {
    const rope = caster(edition, 'rope-trick', 2);
    rope.battle.goods = {};
    expect(() => casts(rope, 'rope-trick')).toThrow();
    rope.battle.goods = { rope: 1 };
    casts(rope, 'rope-trick');
    expect(shelterOf(rope.battle, [rope.me])).toMatchObject({ as: 'dwelling', seconds: 3600 });
    const door = caster(edition, 'demiplane', 8);
    casts(door, 'demiplane');
    expect(shelterOf(door.battle, [door.me])).toMatchObject({ as: 'dwelling', spell: 'demiplane' });
  });

  it('take one into the stone, where nothing comes at them till they step out', () => {
    const at = caster(edition, 'meld-into-stone', 3);
    casts(at, 'meld-into-stone');
    expect([isUnderground(at.me), canSee(at.battle, at.foe, at.me)]).toEqual([true, false]);
    casts(at, 'leave-the-stone');
    expect(isUnderground(at.me)).toBe(false);
    const wood = caster(edition, 'meld-into-stone', 3);
    wood.battle.ground = land();
    expect(() => casts(wood, 'meld-into-stone')).toThrow();
  });

  it('hallow ground against some kinds of creature, with one thing more on it', () => {
    const at = caster(edition, 'hallow', 5, { foe: { type: 'fiend' } });
    castsAside(at, 'hallow', { at: at.me.at }, 'hallow-guard');
    settleStanding(at.battle, rolls());
    const [left] = at.battle.standing;
    expect(left.harm).toBe('acid');
    expect(harm(at.battle, at.foe, at.friend, 'acid')).toBe(5);
    expect(harm(at.battle, at.foe, at.friend, 'fire')).toBe(10);
  });

  it('change the weather by a stage under the open sky alone', () => {
    const at = caster(edition, 'control-weather', 8);
    expect(() => castsAside(at, 'control-weather', {}, 'sky-wind-up')).toThrow();
    at.battle.ground = land({ weather: { falls: 'rain' } });
    castsAside(at, 'control-weather', {}, 'sky-falls-down');
    castsAside(at, 'control-weather', {}, 'sky-wind-up');
    castsAside(at, 'control-weather', {}, 'sky-wind-up');
    const [{ sky }] = at.battle.standing;
    expect(sky).toEqual({ falls: 4, heat: 3, wind: 3 });
    expect(underSkyHeld(at.battle.standing, at.battle.ground, undefined).ground.weather).toEqual({ wind: true });
  });

  it('ward a house with fog that hides nothing from those of its caster', () => {
    const at = caster(edition, 'guards-and-wards', 6);
    const beats = castsAside(at, 'guards-and-wards');
    expect(wrought(beats)).toContainEqual({ is: 'warded', doors: 0 });
    at.foe.at = at.me.at + 3;
    expect([canSee(at.battle, at.foe, at.me), canSee(at.battle, at.me, at.foe)]).toEqual([false, true]);
  });

  it('move earth into a trench, a wall or level ground, where nature made the floor', () => {
    const at = caster(edition, 'move-earth', 6);
    expect(() => castsAside(at, 'move-earth', { at: at.me.at + 6 }, 'earth-trench')).toThrow();
    at.battle.floor = facts(true);
    castsAside(at, 'move-earth', { at: at.me.at + 6 }, 'earth-trench');
    const [{ passage }] = at.battle.standing;
    expect([passage?.down, (passage?.cells.length ?? 0) > 8]).toEqual([20, true]);
  });
});

describe.each(EDITIONS)('the spells that make, mark, bind and wish, by the %s rules', (edition) => {
  it('conjure up goods that are gone in time, and call a marked weapon back to hand', () => {
    const at = caster(edition, 'creation', 5);
    at.battle.goods = {};
    castsAside(at, 'creation', {}, 'creation-rope');
    expect(at.battle.goods).toEqual({ rope: 1 });
    const when = { isFighting: false, isResting: false } as never;
    letTimePass(at.battle, at.me, 14_399, rolls(), when);
    expect(at.battle.goods).toEqual({ rope: 1 });
    letTimePass(at.battle, at.me, 1, rolls(), when);
    expect([at.battle.goods, at.me.conjured]).toEqual([{}, undefined]);
  });

  it('bind a creature of another plane to serve, one called up for longer than it was', () => {
    const at = caster(edition, 'planar-binding', 5, { foe: { type: 'fiend' } });
    castsAside(at, 'planar-binding', { targets: ['foe'] }, '', rolls(FAILED, FAILED));
    expect(at.foe.side).toBe('party');
    const plain = caster(edition, 'planar-binding', 5, { foe: { type: 'beast' } });
    expect(() => castsAside(plain, 'planar-binding', { targets: ['foe'] })).toThrow();
  });

  it('lay a command on a creature that hurts it once a day for going against it', () => {
    const at = caster(edition, 'geas', 5);
    castsAside(
      at,
      'geas',
      { targets: ['foe'], asked: { of: [], words: ['Guard this gate.'] } },
      '',
      rolls(FAILED, FAILED)
    );
    expect(hasCondition(at.foe, 'charmed')).toBe(true);
    expect(at.foe.effects.find(({ boon }) => boon?.worded)?.words).toBe('Guard this gate.');
    at.battle.turn = 'foe';
    const strays = () => handUsesOf(at.battle, at.foe).filter(({ name }) => name === 'go-against-it');
    expect(handUsesOf(at.battle, at.foe).some(({ name }) => name === DONE_AS_SAID)).toBe(false);
    const { hp } = at.foe;
    doByHand(at.battle, at.foe, { key: strays()[0].key }, rolls(...Array.from({ length: 5 }, () => [2, 10] as const)));
    expect([hp - at.foe.hp, strays()]).toEqual([10, []]);
    letTimePass(at.battle, at.foe, 14400, rolls(), { isFighting: false });
    expect(strays()).toHaveLength(1);
  });

  it.each(['remove-curse', 'greater-restoration'])('free one of a command laid on it by %s', (cure) => {
    const at = caster(edition, 'geas', 5);
    castsAside(
      at,
      'geas',
      { targets: ['foe'], asked: { of: [], words: ['Guard this gate.'] } },
      '',
      rolls(FAILED, FAILED)
    );
    const healer = caster(edition, cure, 5);
    healer.friend.effects = at.foe.effects;
    const [way = ''] = handUsesOf(healer.battle, healer.me).flatMap(({ name, way: how }) =>
      name === cure ? [how] : []
    );
    casts(healer, cure, { targets: ['friend'] }, way);
    expect(healer.friend.effects).toEqual([]);
  });

  it('wake wits in a beast, and stow what is heavy away', () => {
    const at = caster(edition, 'awaken', 5, {
      friend: { type: 'beast', scores: [10, 10, 10, 2, 10, 10], tongues: [] },
    });
    castsAside(at, 'awaken', { targets: ['friend'] });
    expect(sharesTongue(at.friend, at.me) || at.me.creature.tongues === undefined).toBe(true);
    const chest = caster(edition, 'secret-chest', 4);
    casts(chest, 'secret-chest');
    expect(chest.me.effects.find(({ boon }) => boon?.stows)?.boon?.stows).toBe(300);
  });

  it('wear out whoever wishes for anything but a spell', () => {
    const at = caster(edition, 'wish', 9);
    at.friend.hp = 1;
    const beats = casts(at, 'wish', { targets: ['friend'] }, 'wish-health', rolls([2, 4], [2, 4], [50, 100]));
    expect(at.friend.hp).toBe(at.friend.maxHp);
    expect(wrought(beats)).toContainEqual({ is: 'wornOut', days: 4, face: 50 });
    const { hp } = at.me;
    at.me.used = {};
    casts(
      at,
      'wish',
      { targets: ['friend'] },
      'wish-resist-fire',
      rolls(...Array.from({ length: 9 }, () => [2, 10] as const), [1, 4], [1, 4], [1, 100])
    );
    expect(hp - at.me.hp).toBe(18);
    expect(harm(at.battle, at.foe, at.friend, 'fire')).toBe(5);
    expect(keysOf(at, 'wish', 'wish-health')).toEqual([]);
  });

  it('are none that one left to itself wishes for', () => {
    const at = caster(edition, 'wish', 9);
    stopHolding(at.battle, at.me);
    expect(keysOf(at, 'wish', 'wish-else').length).toBeGreaterThan(0);
    expect(dummy().actions?.length).toBeGreaterThan(0);
  });
});

it.each(EDITIONS)(
  'has a spell kept on its caster take effect once they say that what they set has come, %s',
  (edition) => {
    const { battle, me, ...others } = facing(casterOf({ contingency: 6, 'false-life': 1 }), edition);
    battle.turn = 'me';
    const at = { battle, me, ...others };
    const key = handUsesOf({ ...battle, leisure: true }, me).find(({ name }) => name === 'contingency')!.key;
    doAside(battle, me, { key, asked: { of: [], words: ['When I snap my fingers.'] } }, rolls());
    expect(me.effects.find(({ keeps }) => keeps)?.words).toBe('When I snap my fingers.');
    expect(me.tempHp).toBe(0);
    casts(at, 'say-it-came');
    expect([me.tempHp > 0, me.effects.some(({ keeps }) => keeps)]).toEqual([true, false]);
  }
);
