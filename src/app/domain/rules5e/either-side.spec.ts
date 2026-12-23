import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import type { Creature, CreatureAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const CLUB = 'action/blow/Club';

/** One with a friend and a foe on either side of it, and the other side’s name of what it does by its key. */
function met(creature: Creature, edition: RulesEdition = '5.2.1'): { battle: Battle; me: Fighter } {
  const battle = battleOf(
    [
      ['me', creature, 5, 5],
      ['friend', dummy({ hp: 100 }), 4, 5],
      ['foe', dummy({ hp: 100 }), 6, 5],
    ],
    { edition }
  );
  for (const one of battle.fighters) one.hp = 50;
  return { battle, me: fighterIn(battle, 'me') };
}

function shown({ battle, me }: ReturnType<typeof met>, key: string, whoever: boolean) {
  return prospectsOf(battle, me, key, handReach(battle, me), { whoever }).map(({ who, isOther }) =>
    isOther ? `${who}*` : who
  );
}

const keyOf = ({ battle, me }: ReturnType<typeof met>, part: string): string =>
  handUsesOf(battle, me).find(({ key }) => key.includes(part))!.key;

describe('turning something on whichever side', () => {
  it.each(EDITIONS)('strikes a friend where that is asked for, and never the one itself (%s)', (edition) => {
    const one = met(dummy({ hp: 100 }), edition);
    expect(shown(one, CLUB, false)).toEqual(['foe']);
    expect(shown(one, CLUB, true)).toEqual(['friend*', 'foe']);
    const strike = (order: { targets: string[]; whoever?: true }) =>
      doByHand(one.battle, one.me, { key: CLUB, ...order }, rolls([15, 20]));
    expect(strike({ targets: ['friend'] })).toBeNull();
    expect(strike({ targets: ['me'], whoever: true })).toBeNull();
    expect(strike({ targets: ['friend'], whoever: true })).not.toBeNull();
    expect(fighterIn(one.battle, 'friend').hp).toBeLessThan(50);
  });

  it.each(EDITIONS)('casts what harms on a friend or oneself, and what mends on a foe (%s)', (edition) => {
    const one = met(casterOf({ 'hold-person': 2, 'cure-wounds': 1 }, { hp: 100 }), edition);
    const holds = keyOf(one, 'spell/hold-person');
    const mends = keyOf(one, 'spell/cure-wounds');
    expect([shown(one, holds, false), shown(one, holds, true)]).toEqual([['foe'], ['me*', 'friend*', 'foe']]);
    expect([shown(one, mends, false), shown(one, mends, true)]).toEqual([
      ['me', 'friend'],
      ['me', 'friend', 'foe*'],
    ]);
    expect(doByHand(one.battle, one.me, { key: mends, targets: ['foe'] }, rolls())).toBeNull();
    expect(doByHand(one.battle, one.me, { key: mends, targets: ['foe'], whoever: true }, rolls())).not.toBeNull();
    expect(fighterIn(one.battle, 'foe').hp).toBeGreaterThan(50);
    one.me.spent = freshTurn();
  });

  it('casts what takes one willing on nobody of the other side', () => {
    const one = met(casterOf({ haste: 3, invisibility: 2 }, { hp: 100 }));
    const uses = handUsesOf(one.battle, one.me);
    const mayBeAny = (part: string) => uses.find(({ key }) => key.includes(part))?.whoever;
    expect([mayBeAny('spell/haste'), mayBeAny('spell/invisibility')]).toEqual([undefined, true]);
    const key = keyOf(one, 'spell/haste');
    expect(shown(one, key, true)).not.toContain('foe*');
    expect(doByHand(one.battle, one.me, { key, targets: ['foe'], whoever: true }, rolls())).toBeNull();
  });

  it('does what its words say is done to an enemy to no friend', () => {
    const save = (text: string): CreatureAction => ({
      kind: 'save',
      name: 'Glare',
      text,
      save: 'wis',
      dc: 12,
      range: 30,
      fail: { damage: [{ dice: '1d6', type: 'psychic' }] },
    });
    const glares = (text: string) => shown(met(dummy({ actions: [save(text)] })), 'action/deed/Glare', true);
    expect(glares('It glares at one creature within 30 feet.')).toEqual(['friend*', 'foe']);
    expect(glares('It glares at one enemy within 30 feet.')).toEqual(['foe']);
    expect(glares('It glares at one Hostile creature within 30 feet.')).toEqual(['foe']);
    expect(glares('It glares at one of its enemies within 30 feet.')).toEqual(['foe']);
  });

  it('casts a spell at anybody whatever is said of the list it is out of', () => {
    const lists = casterOf({ 'hold-person': 2 }, { hp: 100 });
    const actions = lists.actions?.map((one) => ({ ...one, text: 'It casts one of these at its enemies.' }));
    const one = met({ ...lists, actions });
    expect(shown(one, keyOf(one, 'spell/hold-person'), true)).toContain('friend*');
  });

  it('sends a weapon at anybody where that is asked for', () => {
    const { battle, me } = met(casterOf({ 'spiritual-weapon': 2 }, { hp: 100 }));
    const sent = handUsesOf(battle, me).filter(({ key }) => key.includes('spiritual-weapon'));
    expect(new Set(sent.map(({ asks, whoever }) => `${asks} ${whoever}`))).toEqual(new Set(['place true']));
  });

  it('does what its words say is done to an ally or one willing to no foe, and to any creature else as its words say', () => {
    const { monster } = rulesShelf('5.2.1');
    const giant = met({ ...monster('frost-giant'), size: 'medium' });
    const cry = keyOf(giant, 'War Cry');
    expect([shown(giant, cry, false), shown(giant, cry, true)]).toEqual([
      ['me', 'friend'],
      ['me', 'friend', 'foe*'],
    ]);
    const urging = (text: string): CreatureAction => ({
      kind: 'gives',
      name: 'Urging',
      text,
      range: 30,
      gives: { attacksWell: true },
    });
    const urged = (text: string) => shown(met(dummy({ actions: [urging(text)] })), 'action/deed/Urging', true);
    expect(urged('It urges on one creature within 30 feet.')).toEqual(['me', 'friend', 'foe*']);
    expect(urged('It urges on one ally within 30 feet.')).toEqual(['me', 'friend']);
    expect(urged('It urges on two Allies within 30 feet.')).toEqual(['me', 'friend']);
    expect(urged('It urges on one willing creature within 30 feet.')).toEqual(['me', 'friend']);
  });

  it('turns a shape the willing take on none of the other side', () => {
    const { battle, me } = met(casterOf({ 'animal-shapes': 8 }));
    expect(handUsesOf(battle, me).find(({ key }) => key.includes('animal-shapes'))?.whoever).toBeUndefined();
  });

  it('asks nothing of the kind of what is turned on anybody at all, or on nobody', () => {
    const { battle, me } = met(
      casterOf({ 'enlarge-reduce': 2, fireball: 3, 'mirror-image': 2, shield: 1 }, { hp: 100 })
    );
    const uses = handUsesOf(battle, me);
    const whoever = (part: string) => uses.filter(({ key }) => key.includes(part)).map((one) => one.whoever);
    for (const part of ['enlarge-reduce', 'fireball', 'mirror-image', 'plain/']) {
      expect([part, ...new Set(whoever(part))]).toEqual([part, undefined]);
    }
  });
});
