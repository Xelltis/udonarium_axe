import { type Battle, type Beat, type Fighter, hasBoon, hasCondition } from '@axe/domain/rules5e/battle';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { asideUsesOf, doAside, hasAsides, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { takeStep } from '@axe/domain/rules5e/choose';
import { isCloud } from '@axe/domain/rules5e/cloud-forms';
import { dropEffects, speedOf } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import { type CreatureAction, RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { tendingOf } from '@axe/domain/rules5e/tending-aside';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HOURS_8 = 4800;

/** A druid with two friends by it, one of them too far off, and a foe; no fight being on. */
function gather(edition: RulesEdition = '5.2.1', leisure = true) {
  const battle = battleOf(
    [
      ['me', casterOf({ 'wind-walk': 6 }, { hp: 80 }), 5, 5],
      ['pal', dummy({ hp: 80 }), 6, 5],
      ['far', dummy({ hp: 80 }), 15, 5],
      ['foe', dummy({ hp: 200 }), 18, 15],
    ],
    { edition }
  );
  if (leisure) battle.leisure = true;
  const [me, pal, far, foe] = ['me', 'pal', 'far', 'foe'].map((id) => fighterIn(battle, id));
  far.side = me.side;
  pal.side = me.side;
  foe.side = me.side === 'party' ? 'foes' : 'party';
  return { battle, me, pal, far, foe };
}

/** The same with the druid and the friend by it wisps of cloud. */
function clouded(edition: RulesEdition = '5.2.1') {
  const all = gather(edition);
  const { battle, me } = all;
  const { key } = asideUsesOf(battle, me).find(({ name }) => name === 'wind-walk')!;
  const takes = secondsAside(battle, me, key);
  expect(doAside(battle, me, { key, targets: ['pal', 'far'] }, rolls())).toBeNull();
  const beats = doAside(battle, me, { key, targets: ['pal'] }, rolls())!;
  return { ...all, takes, beats };
}

const deedOf = (battle: Battle, one: Fighter, name: string) => handUsesOf(battle, one).find((use) => use.name === name);
const cloudBeats = (beats: readonly Beat[]) =>
  beats.flatMap((beat) => (beat.is === 'works' ? [`${beat.who} ${beat.wrought.is}`] : []));

/** Has a round of a fight go by, with nobody doing anything. */
function passRound(battle: Battle): Beat[] {
  battle.round++;
  return battle.fighters.flatMap((one) => {
    battle.turn = one.id;
    return [...beginTurn(battle, one, rolls()), ...endTurn(battle, one, rolls())];
  });
}

describe('going as wisps of cloud', () => {
  it.each(RULES_EDITIONS)('takes along those near enough for eight hours, by %s', (edition) => {
    const { battle, me, pal, far, takes } = clouded(edition);
    expect(takes).toBe(60);
    expect([me, pal, far].map(isCloud)).toEqual([true, true, false]);
    expect(pal.effects.find(({ boon }) => boon?.cloud)?.turns).toBe(HOURS_8);
    expect([speedOf(battle, pal), hasBoon(pal, 'hovers')]).toEqual([300, edition === '5.2.1']);
  });

  it.each(RULES_EDITIONS)('takes half of what plain weapons deal, by %s', (edition) => {
    const { battle, pal, foe } = clouded(edition);
    hurt(battle, pal, [{ type: 'slashing', amount: 20 }], { name: 'Sword', by: foe.id }, rolls());
    hurt(battle, pal, [{ type: 'fire', amount: 20 }], { name: 'Torch', by: foe.id }, rolls());
    expect(pal.hp).toBe(80 - 10 - 20);
  });

  it('takes as many as ten along', () => {
    const { battle, me } = gather();
    expect(asideUsesOf(battle, me).find(({ name }) => name === 'wind-walk')).toMatchObject({
      asks: 'ally',
      most: 10,
      alone: true,
    });
  });

  it('leaves a cloud nothing to do in a fight but to dash and to turn back', () => {
    const { battle, me } = clouded();
    battle.leisure = undefined;
    battle.turn = 'me';
    const mend: CreatureAction = { kind: 'heal', name: 'Mend', text: '', dice: '1d4', on: 'self' };
    me.creature = { ...me.creature, actions: [...(me.creature.actions ?? []), mend] };
    me.hp = 40;
    const ready = handUsesOf(battle, me).filter(({ isReady, isFree }) => isReady && !isFree);
    expect(ready.map(({ name }) => name).sort()).toEqual(['Dash', 'regain-form']);
  });

  it.each(RULES_EDITIONS)(
    'turns back over a minute in which it can do nothing, and into the cloud again, by %s',
    (edition) => {
      const { battle, pal } = clouded(edition);
      battle.leisure = undefined;
      battle.turn = 'pal';
      battle.round = 1;
      expect(doByHand(battle, pal, { key: deedOf(battle, pal, 'regain-form')!.key }, rolls())).not.toBeNull();
      const [held, other] = edition === '5.1' ? ['incapacitated', 'stunned'] : ['stunned', 'incapacitated'];
      expect([hasCondition(pal, held as 'stunned'), hasCondition(pal, other as 'stunned')]).toEqual([true, false]);
      expect([isCloud(pal), speedOf(battle, pal)]).toEqual([true, edition === '5.1' ? 0 : 300]);
      expect(deedOf(battle, pal, 'regain-form')).toBeUndefined();
      let rounds = 0;
      const beats: Beat[] = endTurn(battle, pal, rolls());
      for (; isCloud(pal) && rounds < 20; rounds++) beats.push(...passRound(battle));
      expect(cloudBeats(beats)).toEqual(['pal unclouded']);
      expect(rounds).toBe(10);
      expect([hasCondition(pal, held as 'stunned'), speedOf(battle, pal), hasBoon(pal, 'fly')]).toEqual([
        false,
        30,
        false,
      ]);
      battle.turn = 'pal';
      pal.spent.action = undefined;
      doByHand(battle, pal, { key: deedOf(battle, pal, 'become-cloud')!.key }, rolls());
      expect(isCloud(pal)).toBe(false);
      endTurn(battle, pal, rolls());
      for (let round = 0; round < 10; round++) passRound(battle);
      expect([isCloud(pal), speedOf(battle, pal)]).toEqual([true, 300]);
    }
  );

  it('is not to begin again in the midst of turning, though nothing keeps it from doing things', () => {
    const { battle, pal } = clouded();
    battle.leisure = undefined;
    battle.turn = 'pal';
    pal.creature = { ...pal.creature, conditionImmune: ['stunned'] };
    doByHand(battle, pal, { key: deedOf(battle, pal, 'regain-form')!.key }, rolls());
    pal.spent.action = undefined;
    expect([hasCondition(pal, 'stunned'), deedOf(battle, pal, 'regain-form')]).toEqual([false, undefined]);
    expect(deedOf(battle, pal, 'Dash')).toMatchObject({ isReady: true });
  });

  it('turns with no fight on as a minute goes by, those left to themselves along with it', () => {
    const { battle, me, pal } = clouded();
    expect(hasAsides(pal)).toBe(true);
    const { key } = asideUsesOf(battle, pal).find(({ name }) => name === 'regain-form')!;
    expect(secondsAside(battle, pal, key)).toBe(60);
    expect(cloudBeats(doAside(battle, pal, { key }, rolls())!)).toEqual(['pal unclouded', 'me unclouded']);
    expect([me, pal].map((one) => hasCondition(one, 'stunned'))).toEqual([false, false]);
    const { key: again } = asideUsesOf(battle, pal).find(({ name }) => name === 'become-cloud')!;
    doAside(battle, pal, { key: again }, rolls());
    expect([me, pal].map(isCloud)).toEqual([true, true]);
  });

  it('leaves those a player acts for as they are, with no fight on', () => {
    const { battle, me, pal } = clouded();
    battle.asking = { byItself: (one) => one !== me, answers: [], at: 0 };
    const { key } = asideUsesOf(battle, pal).find(({ name }) => name === 'regain-form')!;
    doAside(battle, pal, { key }, rolls());
    expect([me, pal].map(isCloud)).toEqual([true, false]);
  });

  it('comes down sixty feet a round as the spell ends in the air, and falls after a minute', () => {
    const { battle, pal } = clouded();
    battle.leisure = undefined;
    battle.turn = 'pal';
    battle.round = 1;
    pal.up = 200;
    dropEffects(pal, ({ boon }) => boon?.cloud !== undefined);
    settleStanding(battle, rolls());
    expect(pal.up).toBe(140);
    passRound(battle);
    expect(pal.up).toBe(80);
    passRound(battle);
    passRound(battle);
    expect([pal.up, pal.hp, hasCondition(pal, 'prone')]).toEqual([undefined, 80, false]);
    const low = clouded();
    dropEffects(low.pal, ({ boon }) => boon?.cloud !== undefined);
    expect(low.pal.effects).toEqual([]);
  });

  it('is done turning once a fight it began to in is over and the minute gone by', () => {
    const { battle, pal } = clouded();
    battle.leisure = undefined;
    battle.turn = 'pal';
    doByHand(battle, pal, { key: deedOf(battle, pal, 'regain-form')!.key }, rolls());
    expect(cloudBeats(wearBetweenFights(battle, 5, rolls()))).toEqual([]);
    expect(cloudBeats(wearBetweenFights(battle, 5, rolls()))).toEqual(['pal unclouded']);
    expect([isCloud(pal), hasCondition(pal, 'stunned')]).toEqual([false, false]);
  });

  it('no longer turns as the spell ends in the midst of it', () => {
    const { battle, pal } = clouded();
    battle.leisure = undefined;
    battle.turn = 'pal';
    doByHand(battle, pal, { key: deedOf(battle, pal, 'regain-form')!.key }, rolls());
    dropEffects(pal, ({ boon }) => boon?.cloud !== undefined);
    settleStanding(battle, rolls());
    expect([hasCondition(pal, 'stunned'), pal.effects]).toEqual([false, []]);
  });

  it('is never cast, nor turned by, by one left to itself', () => {
    const { battle, me } = gather();
    expect(tendingOf(battle, me)).toBeNull();
    const on = clouded();
    on.battle.leisure = undefined;
    on.battle.turn = 'me';
    const beats: Beat[] = [];
    for (let step = takeStep(on.battle, on.me, rolls()), nth = 0; step && nth < 20; nth++) {
      beats.push(...step);
      step = takeStep(on.battle, on.me, rolls());
    }
    expect(isCloud(on.me)).toBe(true);
    expect(beats.flatMap((beat) => (beat.is === 'use' ? [beat.name] : [])).filter((name) => name !== 'Dash')).toEqual(
      []
    );
  });
});
