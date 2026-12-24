import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { ETHEREAL, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside, secondsAside, usedUpAside } from '@axe/domain/rules5e/casting-aside';
import { takeStep } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { familiarOf } from '@axe/domain/rules5e/familiars';
import { doByHand, handReach, type HandUse, handUsesOf, prospectsOf, throughOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import type { Creature, MultiAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { sendOffAtRest } from '@axe/domain/rules5e/summons';
import { tendingOf } from '@axe/domain/rules5e/tending-aside';
import { blowInPassing } from '@axe/domain/rules5e/walking';
import { askedBy, handDoes, heroOf, offered, warlockWith } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const FIND = 'find-familiar';
const cell = (col: number, row: number): number => row * 20 + col;

/** Somebody with a familiar of some form beside it, a foe four squares off, and a friend beside that. */
function bound(
  way: string,
  { edition = '5.2.1', me = casterOf({ [FIND]: 1 }) }: { edition?: RulesEdition; me?: Creature } = {}
): { battle: Battle; me: Fighter; familiar: Fighter; foe: Fighter; friend: Fighter } {
  const battle = battleOf(
    [
      ['me', me, 5, 5],
      ['foe', dummy({ hp: 200 }), 9, 5],
      ['friend', dummy({ hp: 40 }), 10, 5],
    ],
    { edition }
  );
  const caster = fighterIn(battle, 'me');
  callUp(battle, caster, way);
  return {
    battle,
    me: caster,
    familiar: familiarOf(battle, caster)!,
    foe: fighterIn(battle, 'foe'),
    friend: fighterIn(battle, 'friend'),
  };
}

function callUp(battle: Battle, caster: Fighter, way: string, at = cell(6, 6)): Beat[] {
  const use = asideUsesOf(battle, caster).find((one) => one.name === FIND && one.way === way && one.isReady);
  if (!use) throw new Error(`no ${way} to call`);
  const beats = doAside(battle, caster, { key: use.key, at }, rolls());
  if (!beats) throw new Error(`${way} cannot be called`);
  return beats;
}

const formsOf = (uses: readonly HandUse[]): string[] => [
  ...new Set(uses.filter(({ name, slot }) => name === FIND && slot !== undefined).map(({ way = '' }) => way)),
];

const chained = (level: number, seed = '1'): Creature =>
  heroOf('warlock', level, '5.1', { 'pact-boon': 'chain' }, seed);

describe('calling a familiar', () => {
  it.each(EDITIONS)('has its caster choose a form of the book and a kind of spirit for it (%s)', (edition) => {
    const battle = battleOf([['me', casterOf({ [FIND]: 1 }), 5, 5]], { edition });
    const ways = formsOf(asideUsesOf(battle, fighterIn(battle, 'me')));
    expect(new Set(ways.map((way) => way.split('@')[1]))).toEqual(new Set(['celestial', 'fey', 'fiend']));
    const forms = new Set(ways.map((way) => way.split('@')[0]));
    const own =
      edition === '5.1'
        ? ['bat', 'cat', 'crab', 'frog', 'hawk', 'lizard', 'octopus', 'owl', 'poisonous-snake', 'quipper']
        : ['bat', 'cat', 'frog', 'hawk', 'lizard', 'octopus', 'owl', 'rat', 'raven', 'spider', 'weasel'];
    for (const one of own) expect(forms).toContain(one);
    expect(forms.has('goat')).toBe(edition === '5.2.1');
    expect(forms.has('imp')).toBe(false);
  });

  it.each(EDITIONS)(
    'takes an hour and incense worth 10 pieces of gold, and ten minutes more as a ritual (%s)',
    (edition) => {
      const battle = battleOf([['me', casterOf({ [FIND]: 1 }), 5, 5]], { edition });
      battle.goods = { 'material/fine-incense': 100 };
      const me = fighterIn(battle, 'me');
      const [use] = asideUsesOf(battle, me).filter(({ name, slot }) => name === FIND && slot === 1);
      expect(secondsAside(battle, me, use.key)).toBe(3600);
      expect(usedUpAside(battle, me, use.key)).toMatchObject([{ stuff: 'fine-incense', gp: 10 }]);
      const ritual = asideUsesOf(battle, me).find(({ name, ritual }) => name === FIND && ritual);
      if (edition === '5.2.1') expect(secondsAside(battle, me, ritual!.key)).toBe(4200);
    }
  );

  it('is of the kind chosen for it, of the strength of the beast, and there till it drops', () => {
    const { battle, familiar } = bound('raven@fiend');
    expect(familiar.creature).toMatchObject({ id: 'raven', type: 'fiend' });
    expect(familiar).toMatchObject({ familiar: true, calledBy: 'me', side: 'party' });
    const beats = hurt(battle, familiar, [{ type: 'fire', amount: 99 }], { name: 'Test' }, rolls());
    expect(beats.some((beat) => beat.is === 'vanish')).toBe(true);
    expect(familiar.dead).toBe(true);
  });

  it('turns the one there is into another form where it stands, acting when it did', () => {
    const { battle, me, familiar } = bound('owl@fey');
    familiar.at = cell(12, 12);
    familiar.initiative = 17;
    const beats = callUp(battle, me, 'cat@celestial');
    expect(familiar.dead).toBe(true);
    const next = familiarOf(battle, me);
    expect(next).toMatchObject({ at: cell(12, 12), initiative: 17, creature: { id: 'cat', type: 'celestial' } });
    expect(beats.filter(({ is }) => is === 'summon')).toHaveLength(1);
    expect(battle.fighters.filter((one) => one.familiar && !one.dead)).toHaveLength(1);
  });
});

describe('what a familiar does', () => {
  it.each(EDITIONS)('never attacks, nor strikes at who leaves its reach, but does all else (%s)', (edition) => {
    const { battle, familiar, foe } = bound('hawk@fey', { edition });
    battle.turn = familiar.id;
    familiar.spent = freshTurn();
    const names = handUsesOf(battle, familiar).map(({ name, sort }) => `${sort}/${name}`);
    expect(names.some((name) => name.startsWith('blow/'))).toBe(false);
    expect(names).not.toContain('deed/Grapple');
    expect(names).toEqual(expect.arrayContaining(['plain/Help', 'plain/Dodge', 'plain/Dash', 'plain/Disengage']));
    foe.at = cell(7, 6);
    expect(blowInPassing(battle, familiar, foe)).toBeUndefined();
    familiar.familiar = undefined;
    expect(blowInPassing(battle, familiar, foe)).toBeDefined();
  });

  it('helps a friend against an enemy and flies out of its reach again, by itself', () => {
    const { battle, familiar, foe } = bound('owl@fey');
    battle.turn = familiar.id;
    familiar.spent = freshTurn();
    const beats: Beat[] = [];
    for (let step = takeStep(battle, familiar, rolls()); step; step = takeStep(battle, familiar, rolls())) {
      beats.push(...step);
    }
    expect(beats.some((beat) => beat.is === 'use' && beat.name === 'Help' && beat.targets[0] === 'foe')).toBe(true);
    expect(foe.effects.some(({ name }) => name === 'Help')).toBe(true);
    const off = Math.abs((familiar.at % 20) - 9);
    expect(Math.max(off, Math.abs(Math.floor(familiar.at / 20) - 5))).toBeGreaterThan(2);
  });

  it('is on guard and keeps away where it is hurt and no flier by', () => {
    const { battle, familiar, foe } = bound('imp', { me: warlockWith('Pact of the Chain', 3) });
    familiar.hp = 3;
    familiar.at = cell(8, 6);
    battle.turn = familiar.id;
    familiar.spent = freshTurn();
    for (let step = takeStep(battle, familiar, rolls()); step; step = takeStep(battle, familiar, rolls())) {
      expect(step.some((beat) => beat.is === 'attack')).toBe(false);
    }
    expect(foe.effects).toEqual([]);
    expect(Math.abs((familiar.at % 20) - 9)).toBeGreaterThan(2);
  });
});

describe('the senses of a familiar', () => {
  it('are perceived through with an action by the older rules, blind and deaf to all else', () => {
    const { battle, me } = bound('owl@fey', { edition: '5.1' });
    handDoes(battle, me, 'Familiar Senses');
    expect(me.spent.action).toBe(true);
    expect(hasCondition(me, 'blinded')).toBe(true);
    expect(hasCondition(me, 'deafened')).toBe(true);
    expect(me.effects.some(({ until }) => until === 'sourceStart')).toBe(true);
  });

  it('are perceived through with a bonus action by the newer rules, with its own beside them', () => {
    const { battle, me } = bound('owl@fey');
    handDoes(battle, me, 'Familiar Senses');
    expect(me.spent).toMatchObject({ bonus: true });
    expect(me.spent.action).toBeFalsy();
    expect(hasCondition(me, 'blinded')).toBe(false);
    expect(me.effects.some(({ name }) => name === 'Familiar Senses')).toBe(true);
  });

  it.each(EDITIONS)('reach no farther than 100 feet, nor from another plane (%s)', (edition) => {
    const { battle, me, familiar } = bound('owl@fey', { edition });
    battle.ground = openGround(30, 20);
    me.at = 0;
    familiar.at = 20;
    expect(offered(battle, me, 'Familiar Senses')).toHaveLength(1);
    familiar.at = 21;
    expect(offered(battle, me, 'Familiar Senses')).toHaveLength(0);
    familiar.at = 1;
    familiar.within = ETHEREAL;
    expect(offered(battle, me, 'Familiar Senses')).toHaveLength(0);
  });

  it('reach a warlock with the voice of the chain master from anywhere on its plane', () => {
    const me = Array.from({ length: 200 }, (_, seed) => chained(5, `${seed}`)).find(({ traits }) =>
      traits?.some(({ name }) => name === 'Voice of the Chain Master')
    )!;
    const { battle, me: warlock, familiar } = bound('imp', { edition: '5.1', me });
    battle.ground = openGround(40, 20);
    warlock.at = 0;
    familiar.at = 39;
    warlock.spent = freshTurn();
    expect(offered(battle, warlock, 'Familiar Senses')).toHaveLength(1);
    familiar.within = ETHEREAL;
    expect(offered(battle, warlock, 'Familiar Senses')).toHaveLength(0);
  });
});

describe('a familiar as a fight begins', () => {
  it('rolls for its own turn, as nothing has it act with who called it', () => {
    const { battle, familiar } = bound('owl@fey');
    const rolled = rollInitiative(battle, battle.fighters, [], rolls());
    expect(rolled.map(({ who }) => who)).toContain(familiar.id);
  });
});

describe('a familiar sent off', () => {
  it('waits as it was, and comes back within 30 feet of who calls it', () => {
    const { battle, me, familiar } = bound('imp', { me: warlockWith('Pact of the Chain', 3) });
    familiar.hp = 9;
    familiar.used = { Trick: 1 };
    const off = handDoes(battle, me, 'Dismiss Familiar');
    expect(off).toContainEqual({ is: 'vanish', who: familiar.id, off: true });
    expect(me.pocketed).toMatchObject({ spell: FIND, hp: 9 });
    expect(offered(battle, me, 'Call Familiar Back').some(({ isReady }) => isReady)).toBe(false);
    me.spent = freshTurn();
    const [back] = offered(battle, me, 'Call Familiar Back');
    expect(back.asks).toBe('place');
    expect(() => handDoes(battle, me, 'Call Familiar Back', { at: cell(12, 5) })).toThrow();
    const beats = handDoes(battle, me, 'Call Familiar Back', { at: cell(11, 6) });
    expect(beats).toContainEqual(expect.objectContaining({ is: 'summon', at: cell(11, 6), left: 9 }));
    expect(familiarOf(battle, me)).toMatchObject({ hp: 9, used: { Trick: 1 }, familiar: true, at: cell(11, 6) });
    expect(me.pocketed).toBeUndefined();
  });

  it('is gone for good where it is released, from beside its caster or from where it waits', () => {
    const { battle, me } = bound('cat@fey');
    handDoes(battle, me, 'Dismiss Familiar');
    me.spent = freshTurn();
    handDoes(battle, me, 'Release Familiar');
    expect(me.pocketed).toBeUndefined();
    me.spent = freshTurn();
    expect(offered(battle, me, 'Call Familiar Back').some(({ isReady }) => isReady)).toBe(false);
  });

  it('is there no more once another is called', () => {
    const { battle, me } = bound('cat@fey');
    handDoes(battle, me, 'Dismiss Familiar');
    callUp(battle, me, 'owl@fey');
    expect(me.pocketed).toBeUndefined();
    expect(familiarOf(battle, me)?.creature.id).toBe('owl');
  });
});

describe('a touch a familiar delivers', () => {
  const HEALER = casterOf({ [FIND]: 1, 'cure-wounds': 1, 'shocking-grasp': 0, 'fire-bolt': 0, 'vampiric-touch': 3 });

  /** The key of a spell cast through the familiar of whoever casts it. */
  function through(battle: Battle, me: Fighter, name: string): string | undefined {
    const [use] = offered(battle, me, name);
    const found = throughOf(battle, me, use.key);
    return found?.isOn === false ? found.key : undefined;
  }

  it.each(EDITIONS)('lands on whom the familiar is beside, for its reaction (%s)', (edition) => {
    const { battle, me, familiar, friend } = bound('owl@fey', { edition, me: HEALER });
    familiar.at = cell(11, 5);
    friend.hp = 1;
    const key = through(battle, me, 'cure-wounds')!;
    expect(prospectsOf(battle, me, key, handReach(battle, me)).map(({ who }) => who)).toContain('friend');
    expect(doByHand(battle, me, { key, targets: ['friend'] }, rolls())).not.toBeNull();
    expect(friend.hp).toBeGreaterThan(1);
    expect(familiar.reacted).toBe(true);
    expect(me.at).toBe(cell(5, 5));
    me.spent = freshTurn();
    expect(through(battle, me, 'cure-wounds')).toBeUndefined();
  });

  it('is rolled to hit with the bonus of who casts it', () => {
    const { battle, me, familiar } = bound('owl@fey', { me: HEALER });
    familiar.at = cell(9, 4);
    const beats = doByHand(battle, me, { key: through(battle, me, 'shocking-grasp')!, targets: ['foe'] }, rolls());
    expect(beats?.find((beat) => beat.is === 'attack')).toMatchObject({ who: 'me', target: 'foe', roll: { bonus: 5 } });
  });

  it('is none of a spell that reaches farther, or of one whose range is its caster', () => {
    const { battle, me } = bound('owl@fey', { me: HEALER });
    expect(through(battle, me, 'fire-bolt')).toBeUndefined();
    expect(through(battle, me, 'vampiric-touch')).toBeUndefined();
  });

  it('takes a familiar within 100 feet', () => {
    const { battle, me, familiar } = bound('owl@fey', { me: HEALER });
    me.at = cell(0, 0);
    familiar.at = cell(19, 0);
    expect(through(battle, me, 'cure-wounds')).toBeDefined();
    battle.ground = openGround(30, 20);
    familiar.at = 25;
    expect(through(battle, me, 'cure-wounds')).toBeUndefined();
  });
});

describe('a warlock with a familiar for its pact', () => {
  const CHAINED = warlockWith('Pact of the Chain', 3);

  it('calls it with an action and no slot, in more forms', () => {
    const battle = battleOf([['me', CHAINED, 5, 5]]);
    const me = fighterIn(battle, 'me');
    const uses = offered(battle, me, FIND).filter(({ slot }) => slot === undefined);
    const forms = uses.map(({ way }) => way);
    for (const one of ['imp', 'quasit', 'pseudodragon', 'skeleton', 'sphinx-of-wonder', 'sprite']) {
      expect(forms).toContain(one);
    }
    expect(forms).toContain('venomous-snake@fey');
    handDoes(battle, me, FIND, { at: cell(6, 6) }, rolls(), ({ way }) => way === 'imp');
    expect(me.spent.action).toBe(true);
    expect(familiarOf(battle, me)?.creature).toMatchObject({ id: 'imp', type: 'fiend' });
  });

  it('has it attack with its reaction in place of an attack of the Attack action', () => {
    const { battle, me, familiar, foe } = bound('imp', { me: CHAINED });
    familiar.at = cell(9, 6);
    me.spent = freshTurn();
    const [bid] = handUsesOf(battle, me).filter(({ by }) => by === familiar.id);
    expect(bid).toMatchObject({ name: 'Sting', as: 'action', asks: 'foe' });
    const beats = handDoes(battle, me, 'Sting', { targets: ['foe'] }, rolls([15, 20]));
    expect(beats[0]).toMatchObject({ is: 'use', who: 'me', name: 'Familiar Attack', targets: [familiar.id] });
    expect(foe.hp).toBeLessThan(200);
    expect(familiar.reacted).toBe(true);
    expect(familiar.familiar).toBe(true);
    expect(me.spent.action).toBe(true);
    me.spent = freshTurn();
    expect(handUsesOf(battle, me).some(({ by }) => by === familiar.id)).toBe(false);
  });
});

describe('one left to itself with no fight on', () => {
  const alone = (me: Creature, edition: RulesEdition = '5.2.1'): { battle: Battle; me: Fighter } => {
    const battle = battleOf(
      [
        ['me', me, 5, 5],
        ['friend', dummy({ hp: 40 }), 7, 5],
      ],
      { edition }
    );
    battle.goods = { 'material/fine-incense': 10 };
    return { battle, me: fighterIn(battle, 'me') };
  };

  it('calls a familiar as a ritual where it has none, and no other', () => {
    const { battle, me } = alone(casterOf({ [FIND]: 1 }));
    doAside(battle, me, tendingOf(battle, me)!, rolls());
    expect(familiarOf(battle, me)?.creature.id).toBe('owl');
    expect(me.used).toEqual({});
    expect(battle.goods).toEqual({});
    expect(tendingOf(battle, me)).toBeNull();
  });

  it('waits with a ritual for what would run out meanwhile, and not with an action', () => {
    const [wizard, warlock] = [alone(casterOf({ [FIND]: 1 })), alone(warlockWith('Pact of the Chain', 3))];
    for (const { battle } of [wizard, warlock]) {
      fighterIn(battle, 'friend').effects.push({ name: 'haste', from: 'me', turns: 300 });
    }
    expect(tendingOf(wizard.battle, wizard.me)).toBeNull();
    fighterIn(wizard.battle, 'friend').effects[0].turns = 650;
    expect(tendingOf(wizard.battle, wizard.me)).toBeNull();
    fighterIn(wizard.battle, 'friend').effects[0].turns = 50;
    expect(tendingOf(wizard.battle, wizard.me)).not.toBeNull();
    const order = tendingOf(warlock.battle, warlock.me)!;
    doAside(warlock.battle, warlock.me, order, rolls());
    expect(familiarOf(warlock.battle, warlock.me)?.creature.id).toBe('imp');
  });

  it('calls back the one it has sent off', () => {
    const { battle, me } = bound('cat@fey');
    battle.fighters = battle.fighters.filter(({ id }) => id !== 'foe');
    handDoes(battle, me, 'Dismiss Familiar');
    doAside(battle, me, tendingOf(battle, me)!, rolls());
    expect(familiarOf(battle, me)?.creature.id).toBe('cat');
  });
});

describe('a warlock who has invested its familiar', () => {
  const INVESTED = warlockWith('Investment of the Chain Master', 5);

  it('has it fly or swim, ask saves of its own difficulty and deal darker damage', () => {
    const { familiar } = bound('quasit', { me: INVESTED });
    const dc = 8 + 3 + Math.floor((INVESTED.scores[5] - 10) / 2);
    expect(familiar.creature.speed).toMatchObject({ walk: 40, fly: 40 });
    const [rend] = familiar.creature.actions!.filter(({ name }) => name === 'Rend');
    expect(rend).toMatchObject({ hit: { damage: [{ type: ['slashing', 'necrotic', 'radiant'] }] } });
    expect(familiar.creature.actions!.find(({ name }) => name === 'Scare')).toMatchObject({ dc });
    const { familiar: flier } = bound('imp', { me: INVESTED });
    expect(flier.creature.speed).toMatchObject({ fly: 40, swim: 40 });
  });

  it('has it fly or swim as is chosen, asked as it is called', () => {
    const calls = (pick: string) => {
      const make = () => battleOf([['me', INVESTED, 5, 5]]);
      const { asked, battle } = askedThrough(make, (at) => callUp(at, fighterIn(at, 'me'), 'quasit'), rolls(), [pick]);
      return { asked, speed: familiarOf(battle, fighterIn(battle, 'me'))!.creature.speed };
    };
    const { asked, speed } = calls('swims');
    expect(asked.map(({ about, options }) => [about.is, options.map(({ id }) => id)])).toEqual([
      ['gaits', ['flies', 'swims']],
    ]);
    expect(speed).toMatchObject({ walk: 40, swim: 40 });
    expect(speed.fly).toBeUndefined();
    expect(calls('flies').speed.swim).toBeUndefined();
  });

  it('has it attack for a bonus action, which leaves it its reaction', () => {
    const { battle, me, familiar, foe } = bound('imp', { me: INVESTED });
    familiar.at = cell(9, 6);
    me.spent = freshTurn();
    handDoes(battle, me, 'Sting', { targets: ['foe'] }, rolls([15, 20]), ({ as }) => as === 'bonus');
    expect(foe.hp).toBeLessThan(200);
    expect(me.spent.bonus).toBe(true);
    expect(me.spent.action).toBeFalsy();
    expect(familiar.reacted).toBeFalsy();
    handDoes(battle, me, 'Sting', { targets: ['foe'] }, rolls([15, 20]), ({ as, by }) => as === 'action' && !!by);
    expect(me.spent.action).toBe(true);
  });

  it('may grant it resistance against what it is dealt, with a reaction', () => {
    const { battle, me, familiar } = bound('imp', { me: INVESTED });
    const deal = (): Beat[] =>
      hurt(battle, familiar, [{ type: 'slashing', amount: 20 }], { name: 'Test', by: 'foe' }, rolls());
    const asked = askedBy(battle, deal);
    expect(asked).toMatchObject({ who: 'me', about: { is: 'damage', at: familiar.id, total: 20 } });
    familiar.hp = familiar.maxHp;
    deal();
    expect(familiar.hp).toBe(familiar.maxHp - 10);
    expect(me.reacted).toBe(true);
    deal();
    expect(familiar.hp).toBeLessThanOrEqual(0);
  });
});

describe('a warlock who has its familiar attack for one of its own', () => {
  const CHAINED = warlockWith('Pact of the Chain', 3);
  const TWICE: MultiAction = {
    kind: 'multi',
    name: 'Attack',
    text: '',
    steps: [{ of: ['Club'], times: 2 }],
    attackAction: true,
  };

  it('has the rest of its attacks left', () => {
    const { battle, me, familiar } = bound('imp', { me: CHAINED });
    me.creature = { ...CHAINED, actions: [TWICE, ...dummy().actions!] };
    familiar.at = cell(9, 6);
    me.at = cell(8, 5);
    me.spent = freshTurn();
    handDoes(battle, me, 'Sting', { targets: ['foe'] }, rolls([15, 20]));
    const isLeft = (): boolean => offered(battle, me, 'Club').some(({ sort, isReady }) => sort === 'blow' && isReady);
    expect(isLeft()).toBe(true);
    handDoes(battle, me, 'Club', { targets: ['foe'] }, rolls([15, 20]));
    expect(isLeft()).toBe(false);
  });

  it('does so by itself where that does more than its own', () => {
    const { battle, me, familiar, foe } = bound('imp', { me: warlockWith('Investment of the Chain Master', 5) });
    familiar.at = cell(9, 6);
    foe.hp = foe.maxHp;
    battle.turn = me.id;
    me.spent = freshTurn();
    me.creature = { ...me.creature, speed: { walk: 5 } };
    const isIt = (beat: Beat): boolean => beat.is === 'use' && beat.name === 'Familiar Attack';
    let has: Beat | undefined;
    for (let step = takeStep(battle, me, rolls()); step && !has; step = takeStep(battle, me, rolls()))
      has = step.find(isIt);
    expect(has).toMatchObject({ targets: [familiar.id] });
  });
});

describe('a warlock by the older rules', () => {
  it('has a familiar for its pact, called as a ritual without that counting among its spells', () => {
    const battle = battleOf([['me', chained(3), 5, 5]], { edition: '5.1' });
    const me = fighterIn(battle, 'me');
    const ritual = asideUsesOf(battle, me).filter(({ name, ritual }) => name === FIND && ritual);
    const forms = ritual.map(({ way = '' }) => way.split('@')[0]);
    for (const one of ['imp', 'quasit', 'pseudodragon', 'sprite', 'owl']) expect(forms).toContain(one);
    expect(forms).not.toContain('skeleton');
    const known = (creature: Creature): number =>
      creature.actions!.flatMap((one) => (one.kind === 'spells' ? one.spells : [])).filter(({ slot }) => slot).length;
    expect(known(chained(3))).toBe(known(heroOf('warlock', 3, '5.1', { 'pact-boon': 'tome' }, '1')) + 1);
    expect(chained(3).traits?.some(({ name }) => name === 'Pact of the Tome')).toBe(false);
    expect(heroOf('warlock', 3, '5.1').traits?.some(({ name }) => name === 'Pact of the Chain')).toBe(false);
  });
});

describe('a druid with a wild companion', () => {
  it('has a fey one for a use of its shape, which leaves as it rests long, wherever it waits', () => {
    const me = heroOf('druid', 2);
    const { battle, me: druid } = bound('owl@fey', { me });
    expect(druid.used['Wild Shape'] ?? druid.used['slot:1']).toBe(1);
    druid.spent = freshTurn();
    handDoes(battle, druid, 'Dismiss Familiar');
    expect(druid.pocketed).toBeDefined();
    sendOffAtRest(battle, [druid]);
    expect(druid.pocketed).toBeUndefined();
  });
});
