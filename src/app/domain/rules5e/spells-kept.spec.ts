import { type Battle, type Beat, type Fighter, freshTurn, KEPT_WHEN } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { asideUsesOf, doAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import type { Goods } from '@axe/domain/rules5e/gear-goods';
import { bring, hurt } from '@axe/domain/rules5e/harm';
import { type BoonGiven, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { heedKept, readKeptWay } from '@axe/domain/rules5e/spells-kept';
import { enterStanding } from '@axe/domain/rules5e/standing-spells';
import { tendingOf } from '@axe/domain/rules5e/tending-aside';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

/** What comes to pass by itself, for a spell kept to be let go of, and is told of by nobody. */
const SEEN_WHEN = KEPT_WHEN.filter((when) => when !== 'said');
type SeenWhen = (typeof SEEN_WHEN)[number];

const at = (col: number, row: number): number => row * 20 + col;

/** One who keeps spells with some at hand, a friend by them, and a foe some way off, no fight being on. */
function camp(spells: Readonly<Record<string, number>>, edition: RulesEdition = '5.2.1', goods?: Goods) {
  const battle = battleOf(
    [
      ['me', casterOf(spells, { hp: 200 }), 5, 10],
      ['pal', dummy({ hp: 200 }), 6, 10],
      ['foe', dummy({ hp: 200 }), 17, 10],
    ],
    { edition }
  );
  battle.leisure = true;
  battle.goods = goods;
  return { battle, me: fighterIn(battle, 'me'), pal: fighterIn(battle, 'pal'), foe: fighterIn(battle, 'foe') };
}

/** The spells one may put into another, by the ways of casting that. */
const keptIn = (battle: Battle, me: Fighter, spell: string, slot?: number): string[] =>
  asideUsesOf(battle, me)
    .filter((one) => one.name === spell && one.isReady && (slot === undefined || one.slot === slot))
    .flatMap(({ way }) => {
      const kept = readKeptWay(way);
      return kept ? [[kept.spell, kept.way].filter(Boolean).join(' ')] : [];
    });

/** Has one put a spell into another, for when something comes to pass, and has a fight be on. */
function keep(
  battle: Battle,
  me: Fighter,
  by: string,
  what: string,
  more: { when?: SeenWhen; at?: number } = {}
): Beat[] {
  const { key } = asideUsesOf(battle, me).find(
    ({ name, way, isReady }) => name === by && isReady && way?.startsWith(`keep-${what}`)
  )!;
  const asked = more.when ? { asked: { of: [more.when], words: [] } } : {};
  const beats = doAside(battle, me, { key, ...asked, ...(more.at === undefined ? {} : { at: more.at }) }, rolls())!;
  me.spent = freshTurn();
  battle.leisure = undefined;
  battle.turn = 'foe';
  return beats;
}

const comesOff = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'works' && beat.wrought.is === 'comesOff' ? [beat.wrought.spell] : []));
const under = (one: Fighter): string[] => one.effects.map(({ name }) => name);

/** Has something come to pass with one, and gives back what comes of a spell kept for it. */
function happens(battle: Battle, me: Fighter, foe: Fighter, what: SeenWhen): Beat[] {
  const strikes = (amount: number): Beat[] =>
    hurt(battle, me, [{ type: 'fire', amount }], { name: 'Torch', by: foe.id }, rolls());
  const did: Record<SeenWhen, () => Beat[]> = {
    hurt: () => strikes(5),
    bloodied: () => strikes(me.hp - me.maxHp / 2),
    down: () => strikes(me.hp),
    bound: () => bring(battle, me, { is: 'restrained' }, { name: 'net', by: foe.id }),
    near: () => {
      foe.at = at(6, 11);
      return [];
    },
  };
  return heedKept(battle, did[what](), rolls());
}

/** What ends as whoever is unseen by it attacks or casts. */
const UNSEEN: BoonGiven = { endsOnAct: ['attacks', 'casts', 'castsAtFoe'] };

describe('a spell kept on its caster for later', () => {
  const HAND = { contingency: 6, stoneskin: 4, 'fire-shield': 4, fireball: 3, shield: 1, 'mass-cure-wounds': 5 };

  it.each(RULES_EDITIONS)('is one cast with an action on its caster, by the rules of %s', (edition) => {
    const { battle, me } = camp({ ...HAND, 'dimension-door': 4, regenerate: 7, 'misty-step': 2 }, edition);
    expect(keptIn(battle, me, 'contingency').sort()).toEqual([
      'dimension-door alone',
      'dimension-door together',
      'fire-shield chill',
      'fire-shield warm',
      'stoneskin',
    ]);
  });

  it('takes ten minutes, a slot for each of the two, and what either uses up', () => {
    const likeness = 'material/own-likeness/1500';
    const { battle, me } = camp(HAND, '5.2.1', { [likeness]: 1, 'material/diamond-dust': 150 });
    const { key } = asideUsesOf(battle, me).find(({ way }) => way === 'keep-stoneskin')!;
    expect(secondsAside(battle, me, key)).toBe(600);
    const beats = keep(battle, me, 'contingency', 'stoneskin', { when: 'bloodied' });
    expect([me.used['slot:6'], me.used['slot:4']]).toEqual([1, 1]);
    expect(battle.goods).toEqual({ [likeness]: 1, 'material/diamond-dust': 50 });
    expect(beats).toContainEqual({
      is: 'works',
      who: 'me',
      name: 'contingency',
      wrought: { is: 'keeps', spell: 'stoneskin', when: 'bloodied' },
    });
    expect(me.effects).toMatchObject([{ name: 'contingency', level: 6, turns: 144_000, magic: true }]);
    const others: Goods[] = [{ [likeness]: 1, 'material/diamond-dust': 99 }, { 'material/diamond-dust': 100 }];
    for (const goods of others) {
      const other = camp(HAND, '5.2.1', goods);
      expect(keptIn(other.battle, other.me, 'contingency')).not.toContain('stoneskin');
    }
  });

  it('is told of with all somebody might cast, whether or not there is what it uses up', () => {
    const { battle, me } = camp({ contingency: 6, stoneskin: 4 }, '5.2.1', {});
    const told = [battle, { ...battle, unasked: true } as const].map((all) => keptIn(all, me, 'contingency'));
    expect(told).toEqual([[], ['stoneskin']]);
  });

  it('is of no slot that is spent, or left for the other alone', () => {
    const { battle, me } = camp(HAND);
    me.used['slot:4'] = 3;
    expect(keptIn(battle, me, 'contingency')).toContain('stoneskin');
    me.used['slot:5'] = 2;
    expect(keptIn(battle, me, 'contingency')).toEqual([]);
  });

  it('is none of those cast out of the slots of a body its caster is in', () => {
    const { battle, me } = camp({ contingency: 6, stoneskin: 4 });
    const [own] = me.creature.actions!.filter((one) => one.kind === 'spells');
    const host = { ...own, name: 'Host', apart: 'host', spells: [{ spell: 'fire-shield', slot: 4 }] };
    expect(own.spells.map(({ spell }) => spell)).toContain('contingency');
    me.creature = { ...me.creature, actions: [...me.creature.actions!, host] };
    expect(keptIn(battle, me, 'contingency')).toEqual(['stoneskin']);
  });

  it.each(SEEN_WHEN)(
    'takes effect on its caster alone once what they said comes to pass, and only then: %s',
    (when) => {
      for (const other of SEEN_WHEN) {
        const { battle, me, pal, foe } = camp(HAND);
        keep(battle, me, 'contingency', 'fire-shield', { when });
        const beats = happens(battle, me, foe, other);
        const isDue = other === when || (when === 'hurt' && ['bloodied', 'down'].includes(other));
        const isDueToo = when === 'bloodied' && other === 'down';
        expect([other, comesOff(beats)]).toEqual([other, isDue || isDueToo ? ['fire-shield'] : []]);
        expect([under(me).includes('fire-shield'), under(pal)]).toEqual([isDue || isDueToo, []]);
        expect(under(me).includes('contingency')).toBe(!isDue && !isDueToo);
      }
    }
  );

  it('goes off as a blow lands, as any other answer to it', () => {
    const { battle, me, foe } = camp(HAND);
    keep(battle, me, 'contingency', 'fire-shield');
    me.effects.push({ name: 'invisibility', from: 'me', boon: UNSEEN });
    foe.at = at(5, 11);
    const club = usesOf(battle, foe, 'action').find(({ action }) => action.name === 'Club')!;
    const beats = perform(battle, foe, club, { targets: ['me'] }, rolls([19, 20]));
    expect(comesOff(beats)).toEqual(['fire-shield']);
    expect(beats.filter((beat) => beat.is === 'use' && beat.spell === 'fire-shield')).toMatchObject([{ uncast: true }]);
    expect(under(me)).toEqual(['invisibility', 'fire-shield']);
  });

  it('is over as another is kept, one at a time', () => {
    const { battle, me } = camp(HAND);
    keep(battle, me, 'contingency', 'stoneskin');
    me.used = {};
    battle.leisure = true;
    keep(battle, me, 'contingency', 'fire-shield');
    expect(me.effects.map(({ keeps }) => keeps?.known.spell)).toEqual(['fire-shield']);
  });

  it('is concentrated on as it takes effect, where it asks for that, but by nobody who can do nothing', () => {
    const { battle, me, foe } = camp(HAND);
    keep(battle, me, 'contingency', 'stoneskin', { when: 'hurt' });
    happens(battle, me, foe, 'hurt');
    expect([me.holding, under(me)]).toEqual(['stoneskin', ['stoneskin']]);
    const down = camp(HAND);
    keep(down.battle, down.me, 'contingency', 'stoneskin', { when: 'down' });
    expect(comesOff(happens(down.battle, down.me, down.foe, 'down'))).toEqual(['stoneskin']);
    expect([down.me.holding, under(down.me).includes('stoneskin')]).toEqual([undefined, false]);
    const held = camp(HAND);
    keep(held.battle, held.me, 'contingency', 'stoneskin', { when: 'bound' });
    bring(held.battle, held.me, { is: 'paralyzed' }, { name: 'hold', by: held.foe.id });
    expect(comesOff(heedKept(held.battle, [], rolls()))).toEqual(['stoneskin']);
    expect([held.me.holding, under(held.me).includes('stoneskin')]).toEqual([undefined, false]);
  });

  it('has a step take its caster as far off any foe as they see', () => {
    const { battle, me, foe } = camp({ contingency: 6, 'dimension-door': 4 });
    for (let row = 0; row < 20; row++) battle.ground.cells[at(15, row)] = GROUND.solid | GROUND.opaque;
    battle.ground = { ...battle.ground };
    keep(battle, me, 'contingency', 'dimension-door', { when: 'near' });
    foe.at = at(6, 11);
    heedKept(battle, [], rolls());
    expect(me.at % 20).toBeLessThan(15);
    expect(feetBetween(battle.ground.grid, me, foe)).toBe(55);
  });

  it('is gone after ten days, and does nothing for one who died', () => {
    const { battle, me, foe } = camp(HAND);
    keep(battle, me, 'contingency', 'fire-shield');
    wearBetweenFights(battle, 143_000, rolls());
    expect(under(me)).toEqual(['contingency']);
    wearBetweenFights(battle, 1001, rolls());
    expect(under(me)).toEqual([]);
    expect(comesOff(happens(battle, me, foe, 'hurt'))).toEqual([]);
    for (const [how, comes] of [
      [{}, ['fire-shield']],
      [{ dead: true }, []],
      [{ gone: true }, []],
    ] as const) {
      const other = camp(HAND);
      keep(other.battle, other.me, 'contingency', 'fire-shield', { when: 'near' });
      Object.assign(other.me, how);
      expect(comesOff(happens(other.battle, other.me, other.foe, 'near'))).toEqual(comes);
    }
  });

  it('is kept by one left to itself while it has spent no slot, for as it is hurt', () => {
    const { battle, me } = camp({
      contingency: 6,
      stoneskin: 4,
      'greater-invisibility': 4,
      'mirror-image': 2,
      blink: 3,
    });
    const order = tendingOf(battle, me)!;
    expect(order.key).toContain('keep-blink');
    doAside(battle, me, order, rolls());
    expect(me.effects.find(({ keeps }) => keeps)?.keeps).toMatchObject({ known: { spell: 'blink' }, when: 'hurt' });
    me.used = {};
    expect(tendingOf(battle, me)).toBeNull();
    me.effects = [];
    me.used = { 'slot:1': 1 };
    expect(tendingOf(battle, me)).toBeNull();
    const seer = camp({ contingency: 6, darkvision: 2 });
    expect(tendingOf(seer.battle, seer.me)).toBeNull();
  });
});

describe('a spell kept in a glyph', () => {
  const RUNES = 'glyph-of-warding';
  const HAND = {
    [RUNES]: 3,
    fireball: 3,
    'hold-person': 2,
    web: 2,
    'cone-of-cold': 5,
    blight: 4,
    'burning-hands': 1,
    counterspell: 3,
    'fire-bolt': 0,
    'cure-wounds': 1,
    'spiritual-weapon': 2,
    'hellish-rebuke': 1,
    'flame-blade': 2,
  };

  /** Has a foe that knows nothing of the glyph come onto it, its maker being far off. */
  function setOff(battle: Battle, me: Fighter, foe: Fighter, ...faces: Parameters<typeof rolls>): Beat[] {
    me.at = at(19, 19);
    foe.at = at(5, 11);
    return enterStanding(battle, foe, { at: at(7, 13) }, rolls(...faces));
  }

  it.each(RULES_EDITIONS)(
    'is one of a creature or of an area put about it, no higher than its slot, by %s',
    (edition) => {
      const { battle, me } = camp(HAND, edition);
      expect(keptIn(battle, me, RUNES, 3).sort()).toEqual(['fireball', 'hold-person', 'web']);
      expect(keptIn(battle, me, RUNES, 4)).toContain('blight');
      const { way } = asideUsesOf(battle, me).find((one) => one.name === RUNES)!;
      expect(way).toBe('acid');
    }
  );

  it.each(RULES_EDITIONS)(
    'is none of an object, of an image, of what is put in a free space or of words, by %s',
    (edition) => {
      const others = {
        'heat-metal': 2,
        'silent-image': 1,
        clairvoyance: 3,
        'flaming-sphere': 2,
        'guardian-of-faith': 4,
        'fire-storm': 7,
        'cone-of-cold': 5,
        'lightning-bolt': 3,
        'vampiric-touch': 3,
      };
      const { battle, me } = camp({ [RUNES]: 3, telekinesis: 5, suggestion: 2, ...others }, edition);
      expect([...new Set(keptIn(battle, me, RUNES))].sort()).toEqual([
        'suggestion leave',
        'suggestion stop',
        'telekinesis creature',
      ]);
    }
  );

  it('spends the slot of both, and lies there with what it keeps', () => {
    const { battle, me } = camp(HAND);
    me.used['slot:3'] = 2;
    expect(keptIn(battle, me, RUNES, 3).sort()).toEqual(['hold-person', 'web']);
    me.used = {};
    keep(battle, me, RUNES, 'fireball', { at: at(5, 11) });
    expect(me.used['slot:3']).toBe(2);
    expect(battle.standing).toMatchObject([
      { spell: RUNES, way: 'stored', glyph: { within: 0, keeps: { known: { spell: 'fireball', level: 3 }, dc: 13 } } },
    ]);
    expect(JSON.parse(JSON.stringify(battle.standing))).toEqual(battle.standing);
  });

  it('is put about whoever sets it off, wherever its maker is, and is over', () => {
    const { battle, me, pal, foe } = camp(HAND);
    keep(battle, me, RUNES, 'fireball', { at: at(5, 11) });
    me.effects.push({ name: 'invisibility', from: 'me', condition: 'invisible', boon: UNSEEN });
    const beats = setOff(battle, me, foe, [1, 20]);
    expect(dealtTo(beats, 'foe')['fire']).toBeGreaterThan(0);
    expect(dealtTo(beats, 'pal')['fire']).toBeGreaterThan(0);
    expect(dealtTo(beats, 'me')).toEqual({});
    expect([battle.standing, me.at, me.body, hasCondition(me, 'invisible')]).toEqual([[], at(19, 19), undefined, true]);
    expect(pal.at).toBe(at(6, 10));
  });

  it('strikes out of the glyph, past what stands about its maker and before them', () => {
    const { battle, me, foe } = camp({ ...HAND, 'acid-arrow': 2 });
    battle.fighters.push({ ...foe, id: 'guard', at: at(18, 18) });
    keep(battle, me, RUNES, 'acid-arrow', { at: at(5, 11) });
    me.effects.push({ name: 'invisibility', from: 'me', condition: 'invisible', boon: UNSEEN });
    me.effects.push({ name: 'spider', from: 'guard', condition: 'poisoned', boon: { harmless: true } });
    me.hidden = 20;
    me.spent.attacks = 1;
    for (let row = 0; row < 20; row++) battle.ground.cells[at(15, row)] = GROUND.solid | GROUND.opaque;
    battle.ground = { ...battle.ground };
    const struck = setOff(battle, me, foe).find((beat) => beat.is === 'attack');
    expect(struck).toMatchObject({ who: 'me', target: 'foe', far: true, ac: 12, roll: { mode: 'plain' } });
    expect([under(me), me.hidden, me.spent.attacks]).toEqual([['invisibility', 'spider'], 20, 1]);
  });

  it.each(['fireball', 'acid-arrow'])('goes off though its maker is dead: %s', (spell) => {
    const { battle, me, foe } = camp({ ...HAND, 'acid-arrow': 2 });
    keep(battle, me, RUNES, spell, { at: at(5, 11) });
    me.dead = true;
    me.at = at(6, 11);
    foe.at = at(5, 11);
    const beats = enterStanding(battle, foe, { at: at(7, 13) }, rolls([1, 20]));
    expect([foe.hp < 200, me.dead, me.gone, me.at]).toEqual([true, true, undefined, at(6, 11)]);
    expect(dealtTo(beats, 'me')).toEqual({});
  });

  it('lasts as long as it may with nobody concentrating on it', () => {
    const { battle, me, foe } = camp(HAND);
    keep(battle, me, RUNES, 'hold-person', { at: at(5, 11) });
    me.holding = 'bless';
    setOff(battle, me, foe, [1, 20]);
    expect([hasCondition(foe, 'paralyzed'), me.holding]).toEqual([true, 'bless']);
    expect(foe.effects.find(({ name }) => name === 'hold-person')).toMatchObject({ turns: 10 });
    const spun = camp(HAND);
    keep(spun.battle, spun.me, RUNES, 'web', { at: at(5, 11) });
    setOff(spun.battle, spun.me, spun.foe, [1, 20]);
    expect(spun.battle.standing).toMatchObject([{ spell: 'web', centre: at(5, 11) }]);
    expect([spun.battle.standing[0].held, spun.me.holding]).toEqual([undefined, undefined]);
  });

  it('is never made by one left to itself', () => {
    const { battle, me } = camp(HAND);
    battle.leisure = undefined;
    battle.turn = 'me';
    for (const use of usesOf(battle, me, 'action').filter(({ cast }) => cast?.spell.id === RUNES))
      expect(bestAim(battle, me, use, temperOf(me)).worth).toBe(0);
  });
});
