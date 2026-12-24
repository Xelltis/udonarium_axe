import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { attackBonusOf, rollSave, saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { castOfFeature, spellOfFeature } from '@axe/domain/rules5e/feature-spells';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { hurt } from '@axe/domain/rules5e/harm';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import type {
  AttackAction,
  Creature,
  CreatureAction,
  CreatureTrait,
  RulesEdition,
  SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const CLUB = 'action/blow/Club';
const SLING: AttackAction = {
  kind: 'attack',
  name: 'Sling',
  text: '',
  to: 'ranged',
  bonus: 4,
  range: [30, 120],
  hit: { damage: [{ dice: '1d4', type: 'bludgeoning' }] },
};
const club = (more: Partial<AttackAction> = {}): AttackAction => ({
  ...(dummy().actions![0] as AttackAction),
  by: 'str',
  ...more,
});
const casting = (spells: SpellsAction['spells'], slots: Record<string, number> = {}): SpellsAction => ({
  kind: 'spells',
  name: 'Spellcasting',
  text: '',
  ability: 'cha',
  dc: 13,
  bonus: 5,
  spells,
  slots,
});
const trait = (does: CreatureTrait['does'], more: Partial<CreatureTrait> = {}): CreatureTrait => ({
  name: `${does}`,
  text: '',
  does,
  ...more,
});

/** A fight of one with what a test gives it against a foe beside it that has a great many hit points. */
function fight(over: Partial<Creature>, foe: Partial<Creature> = {}, edition: RulesEdition = '5.2.1') {
  const battle = battleOf(
    [
      ['me', dummy({ scores: [10, 10, 10, 10, 10, 16], ...over }), 5, 5],
      ['foe', dummy({ hp: 200, ...foe }), 6, 5],
      ['friend', dummy(), 4, 5],
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
}

/** What a blow deals to the foe, by the kinds of harm, where it hits or with the face given. */
function blow(battle: Battle, who: Fighter, key = CLUB, face = 15): Record<string, number> {
  who.spent.action = false;
  const target = who.side === 'party' ? 'foe' : 'me';
  return dealtTo(doByHand(battle, who, { key, targets: [target] }, rolls([face, 20])) ?? [], target);
}

describe('what a boon adds to the blows of the one who has it', () => {
  const rage: CreatureAction = {
    kind: 'gives',
    name: 'Rage',
    text: '',
    perDay: 2,
    gives: {
      resists: ['bludgeoning', 'piercing', 'slashing'],
      hits: [{ dice: '2', type: 'same' }],
      hitsBy: 'strength',
      rage: { endsUnder: 'unconscious' },
    },
  };

  it('is dealt with a blow struck from near with strength, and with no other', () => {
    const { battle, me, foe } = fight({ actions: [club(), club({ name: 'Rapier', by: 'dex' }), SLING], bonus: [rage] });
    expect(blow(battle, me)).toEqual({ bludgeoning: 6 });
    expect(doByHand(battle, me, { key: 'bonus/deed/Rage' }, rolls())).toEqual(
      expect.arrayContaining([{ is: 'boon', who: 'me', name: 'Rage', on: true }])
    );
    expect(blow(battle, me)).toEqual({ bludgeoning: 8 });
    expect(blow(battle, me, 'action/blow/Rapier')).toEqual({ bludgeoning: 6 });
    foe.at += 4;
    expect(blow(battle, me, 'action/blow/Sling')).toEqual({ bludgeoning: 3 });
    foe.at -= 4;
    expect(blow(battle, me, CLUB, 20)).toEqual({ bludgeoning: 12 });
    expect(me.effects.map(({ name }) => name)).toEqual(['Rage']);
    battle.turn = 'foe';
    expect(blow(battle, foe)).toEqual({ bludgeoning: 3 });
  });

  it('is something one who chooses for itself takes up while there is a foe and it has it not', () => {
    const { battle, me } = fight({ actions: [club()], bonus: [rage] });
    const [use] = usesOf(battle, me, 'bonus');
    expect(bestAim(battle, me, use, temperOf(me))).toEqual({ worth: 8, aim: { targets: ['me'] } });
    doByHand(battle, me, { key: 'bonus/deed/Rage' }, rolls());
    me.spent.bonus = false;
    expect(usesOf(battle, me, 'bonus')).toEqual([]);
  });

  it('is dealt by a smite of the older rules right after a hit from near, by its slot to five dice, taking nothing of the turn', () => {
    const spells = casting([{ spell: 'divine-smite', slot: 1 }], { 1: 2, 2: 1, 4: 1, 5: 1 });
    const { battle, me, foe } = fight(
      { actions: [club({ weapon: true }), { ...SLING, weapon: true }, spells] },
      {},
      '5.1'
    );
    const smites = () =>
      usesOf(battle, me, 'bonus')
        .filter(({ cast }) => cast?.spell.id === 'divine-smite')
        .map(({ cast }) => cast?.slot);
    const smite = (slot: number) =>
      dealtTo(doByHand(battle, me, { key: `bonus/spell/divine-smite/${slot}` }, rolls()) ?? [], 'foe');
    expect(smites()).toEqual([]);
    expect(blow(battle, me, CLUB, 2)).toEqual({});
    expect(smites()).toEqual([]);
    foe.at += 4;
    expect(blow(battle, me, 'action/blow/Sling')).toEqual({ bludgeoning: 3 });
    expect(smites()).toEqual([]);
    foe.at -= 4;
    me.spent.bonus = true;
    expect(blow(battle, me)).toEqual({ bludgeoning: 6 });
    expect(smites()).toEqual([1, 2, 4, 5]);
    expect(handUsesOf(battle, me).find(({ name }) => name === 'divine-smite')).toMatchObject({ isFree: true });
    expect(smite(1)).toEqual({ radiant: 10 });
    expect([me.used, me.spent.slot, me.spent.bonus]).toEqual([{ 'slot:1': 1 }, undefined, true]);
    me.spent.slot = true;
    expect(blow(battle, me)).toEqual({ bludgeoning: 6 });
    expect(smite(4)).toEqual({ radiant: 25 });
    expect(blow(battle, me)).toEqual({ bludgeoning: 6 });
    expect(smite(5)).toEqual({ radiant: 25 });
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    expect(blow(battle, me)).toEqual({ bludgeoning: 6 });
    expect(smite(1)).toEqual({ radiant: 10 });
    expect(me.spent.bonus).toBeUndefined();
    const undead = fight(
      { actions: [club({ weapon: true }), casting([{ spell: 'divine-smite', slot: 1 }], { 1: 1 })] },
      { type: 'undead' },
      '5.1'
    );
    blow(undead.battle, undead.me);
    const smitten = doByHand(undead.battle, undead.me, { key: 'bonus/spell/divine-smite/1' }, rolls());
    expect(dealtTo(smitten ?? [], 'foe')).toEqual({ radiant: 15 });
  });

  it('is told of as a spell is cast, grown by its slot', () => {
    expect(rulesShelf('5.2.1').spellOf('divine-favor')).toMatchObject({
      kind: 'gives',
      on: 'self',
      gives: { hits: [{ dice: '1d4', type: 'radiant' }] },
    });
    const actions = [club({ weapon: true }), casting([{ spell: 'divine-favor', slot: 1 }], { 1: 1 })];
    const { battle, me } = fight({ actions });
    doByHand(battle, me, { key: 'bonus/spell/divine-favor/1' }, rolls());
    expect(blow(battle, me)).toEqual({ bludgeoning: 6, radiant: 3 });
    expect(blow(battle, me)).toEqual({ bludgeoning: 6, radiant: 3 });
  });
});

describe('a mark laid on a foe', () => {
  it('has the blows of the one who laid it deal more, and those of nobody else', () => {
    for (const [edition, spell, kind] of [
      ['5.2.1', 'hunters-mark', 'force'],
      ['5.2.1', 'hex', 'necrotic'],
      ['5.1', 'hunters-mark', 'bludgeoning'],
    ] as const) {
      const { battle, me, foe } = fight({ actions: [club(), casting([{ spell, slot: 1 }], { 1: 1 })] }, {}, edition);
      const key = `bonus/spell/${spell}/1${spell === 'hex' ? '/str' : ''}`;
      expect(
        handUsesOf(battle, me).find((use) => use.key === key),
        spell
      ).toMatchObject({ asks: 'foe', most: 1 });
      expect(doByHand(battle, me, { key, targets: ['foe'] }, rolls()), spell).not.toBeNull();
      expect(foe.effects, spell).toEqual([expect.objectContaining({ name: spell, from: 'me', held: true })]);
      expect(me.holding).toBe(spell);
      const both = kind === 'bludgeoning' ? { bludgeoning: 10 } : { bludgeoning: 6, [kind]: 4 };
      expect(blow(battle, me), spell).toEqual(both);
      expect(blow(battle, me), spell).toEqual(both);
      battle.turn = 'friend';
      const friend = fighterIn(battle, 'friend');
      friend.at = foe.at + 1;
      expect(blow(battle, friend), spell).toEqual({ bludgeoning: 6 });
    }
  });

  it('is laid by one who chooses for itself on a foe worth it, and not twice over', () => {
    const { battle, me, foe } = fight({ actions: [club(), casting([{ spell: 'hex', slot: 1 }], { 1: 2 })] });
    const hex = (): ReturnType<typeof usesOf>[number] =>
      usesOf(battle, me, 'bonus').find((use) => use.cast?.spell.id === 'hex')!;
    const looked = bestAim(battle, me, hex(), temperOf(me));
    expect(looked.aim).toEqual({ targets: ['foe'] });
    expect(looked.worth).toBeGreaterThan(0);
    foe.hp = 5;
    expect(bestAim(battle, me, hex(), temperOf(me)).worth).toBeLessThanOrEqual(0);
    foe.hp = 200;
    doByHand(battle, me, { key: 'bonus/spell/hex/1/str', targets: ['foe'] }, rolls());
    me.spent = { feet: 0, dashed: 0, walks: 0 };
    expect(bestAim(battle, me, hex(), temperOf(me)).worth).toBeLessThanOrEqual(0);
  });
});

describe('what a calling adds to a blow', () => {
  it('counts a use only of a blow that hits, where it is paid for so', () => {
    const stun = club({ name: 'Stunning Strike', pool: 'Ki', perDay: 1, paidOnHit: true });
    const { battle, me } = fight({ actions: [club(), stun] });
    const key = 'action/blow/Stunning Strike';
    expect(blow(battle, me, key, 2)).toEqual({});
    expect(me.used).toEqual({});
    expect(blow(battle, me, key)).toEqual({ bludgeoning: 6 });
    expect(me.used).toEqual({ Ki: 1 });
    me.spent.action = false;
    expect(handUsesOf(battle, me).find((use) => use.key === key)).toMatchObject({ isReady: false });
    const plain = fight({ actions: [club({ perDay: 3 })] });
    blow(plain.battle, plain.me, CLUB, 2);
    expect(plain.me.used).toEqual({ Club: 1 });
  });

  it('adds to every blow from near, and once a turn to one that finds its mark already hurt', () => {
    const every = trait('everyBlow', { hit: { damage: [{ dice: '1d8', type: 'radiant' }] } });
    const once = trait('oncePerTurnBlow', { hit: { damage: [{ dice: '1d8', type: 'same', when: 'hurt' }] } });
    const near = fight({ actions: [club(), SLING], traits: [every] });
    expect(blow(near.battle, near.me)).toEqual({ bludgeoning: 6, radiant: 5 });
    expect(blow(near.battle, near.me)).toEqual({ bludgeoning: 6, radiant: 5 });
    near.foe.at += 4;
    expect(blow(near.battle, near.me, 'action/blow/Sling')).toEqual({ bludgeoning: 3 });
    const { battle, me, foe } = fight({ actions: [club(), SLING], traits: [once] });
    expect(blow(battle, me)).toEqual({ bludgeoning: 6 });
    expect(me.spent.preyed).toBeUndefined();
    expect(blow(battle, me)).toEqual({ bludgeoning: 11 });
    expect(me.spent.preyed).toBe(true);
    expect(blow(battle, me)).toEqual({ bludgeoning: 6 });
    me.spent.preyed = false;
    foe.at += 4;
    expect(blow(battle, me, 'action/blow/Sling')).toEqual({ bludgeoning: 8 });
    me.spent.preyed = false;
    battle.turn = 'foe';
    foe.at -= 4;
    me.reacted = false;
    expect(me.spent.preyed).toBe(false);
  });

  it('adds its modifier to each ray of the one cantrip it has learnt to, and once to a spell of its kind', () => {
    const blast = casting([{ spell: 'eldritch-blast' }, { spell: 'fire-bolt' }]);
    const far = (over: Partial<Creature>): ReturnType<typeof fight> => {
      const made = fight({ cr: 5, actions: [blast], ...over });
      made.foe.at += 4;
      return made;
    };
    const cast = ({ battle, me }: ReturnType<typeof fight>, spell: string): Record<string, number> =>
      blow(battle, me, `action/spell/${spell}/0`);
    expect(cast(far({}), 'eldritch-blast')).toEqual({ force: 12 });
    expect(cast(far({ cr: 4 }), 'eldritch-blast')).toEqual({ force: 6 });
    expect(cast(far({ cr: 17 }), 'eldritch-blast')).toEqual({ force: 24 });
    const agonizing = far({ traits: [trait('agonizing', { cantrips: ['eldritch-blast'] })] });
    expect(cast(agonizing, 'eldritch-blast')).toEqual({ force: 18 });
    expect(cast(agonizing, 'fire-bolt')).toEqual({ fire: 12 });
    const akin = far({ traits: [trait('elementalAffinity', { deals: 'fire' })] });
    expect(cast(akin, 'fire-bolt')).toEqual({ fire: 15 });
    expect(cast(akin, 'eldritch-blast')).toEqual({ force: 12 });
  });

  it('gives one who brings a foe down hit points over its own, and no fewer than it has', () => {
    const fed = trait('feedsOnKill', { heals: 7 });
    const { battle, me, foe } = fight({ actions: [club()], traits: [fed] }, { hp: 3 });
    expect(blow(battle, me)).toEqual({ bludgeoning: 6 });
    expect([foe.hp, me.tempHp]).toEqual([0, 7]);
    const more = fight({ actions: [club()], traits: [fed] }, { hp: 3 });
    more.me.tempHp = 9;
    blow(more.battle, more.me);
    expect(more.me.tempHp).toBe(9);
    const alive = fight({ actions: [club()], traits: [fed] });
    blow(alive.battle, alive.me);
    expect(alive.me.tempHp).toBe(0);
    const { battle: own, me: struck } = fight({ hp: 3 }, { actions: [club()], traits: [fed] });
    own.turn = 'foe';
    blow(own, fighterIn(own, 'foe'));
    expect([struck.hp, fighterIn(own, 'foe').tempHp]).toEqual([0, 7]);
  });
});

describe('what a calling does for saves and at a rest', () => {
  it('adds the aura of one near and able to act to the saves of its side, the most of several', () => {
    const aura = trait('auraOfProtection', { bonus: 3, area: { shape: 'emanation', size: 10 } });
    const { battle, me, foe } = fight({ traits: [aura] });
    const friend = fighterIn(battle, 'friend');
    const bonus = (who: Fighter): number => saveOddsOf(battle, who, 'wis', { name: 'x', by: undefined }).bonus;
    expect([bonus(me), bonus(friend), bonus(foe)]).toEqual([3, 3, 0]);
    friend.at = me.at + 2;
    expect(bonus(friend)).toBe(3);
    friend.at = me.at + 3;
    expect(bonus(friend)).toBe(0);
    friend.at = me.at - 1;
    friend.creature = { ...friend.creature, traits: [{ ...aura, bonus: 5 }] };
    expect([bonus(me), bonus(friend)]).toEqual([5, 5]);
    friend.effects.push({ name: 'sleep', from: 'foe', condition: 'unconscious' });
    expect([bonus(me), bonus(friend)]).toEqual([3, 3]);
    me.dead = true;
    expect(bonus(friend)).toBe(0);
  });

  it('has one who senses danger roll its saves of dexterity with advantage while it can act', () => {
    const { battle, me } = fight({ traits: [trait('dangerSense')] });
    expect(saveOddsOf(battle, me, 'dex', { name: 'x', by: undefined }).mode).toBe('advantage');
    expect(saveOddsOf(battle, me, 'wis', { name: 'x', by: undefined }).mode).toBe('plain');
    me.effects.push({ name: 'hold', from: 'foe', condition: 'stunned' });
    expect(saveOddsOf(battle, me, 'dex', { name: 'x', by: undefined }).mode).toBe('plain');
  });

  it('gives a pact its slots back at a short rest, and some back once a day to one who recovers them', () => {
    const { me } = fight({ cr: 5, traits: [trait('pactMagic')] });
    me.used = { 'slot:3': 2, Rage: 1 };
    restShort(me, rolls());
    expect(me.used).toEqual({ Rage: 1 });
    const druid = fight({ cr: 6, traits: [trait('slotsRecovered', { name: 'Natural Recovery' })] }).me;
    druid.used = { 'slot:1': 2, 'slot:2': 2, 'slot:3': 1 };
    restShort(druid, rolls());
    expect(druid.used).toEqual({ 'slot:1': 2, 'slot:2': 2, 'slot:3': 0, 'Natural Recovery': 1 });
    druid.used['slot:3'] = 1;
    restShort(druid, rolls());
    expect(druid.used).toEqual({ 'slot:1': 2, 'slot:2': 2, 'slot:3': 1, 'Natural Recovery': 1 });
    restLong(druid, '5.2.1');
    expect(druid.used).toEqual({});
    const plain = fight({ cr: 5 }).me;
    plain.used = { 'slot:3': 2 };
    restShort(plain, rolls());
    expect(plain.used).toEqual({ 'slot:3': 2 });
  });
});

describe('the shape a druid takes', () => {
  it('is written with an hour to it where its level is not told, as it was once', () => {
    expect(spellOfFeature('wild-shape-0.5', '5.2.1')).toMatchObject({
      cast: 'bonus',
      lasts: 600,
      kind: 'shape',
      shape: { kinds: ['beast'], most: 0.5, on: 'self', mind: true, hp: 'level' },
    });
    expect(spellOfFeature('wild-shape-1', '5.1')!.shape).toEqual({ kinds: ['beast'], most: 1, on: 'self', mind: true });
    expect(spellOfFeature('wild-shape-1', '5.1')!.cast).toBe('action');
    expect(spellOfFeature('wild-shape', '5.1')).toBeUndefined();
    expect(spellOfFeature('divine-smite', '5.2.1')).toBeUndefined();
    expect(rulesShelf('5.2.1').spellOf('divine-smite')!.text).not.toBe('');
    expect(rulesShelf('5.1').spellOf('fireball')!.level).toBe(3);
  });

  it('is taken with the hit points of the beast by the older rules, with its level over its own by the newer', () => {
    const shape = castOfFeature('Wild Shape', 'wild-shape-0.5', { perDay: 2, shortRest: 'all' });
    expect(shape).toEqual({
      kind: 'spells',
      name: 'Wild Shape',
      text: '',
      perDay: 2,
      shortRest: 'all',
      spells: [{ spell: 'wild-shape-0.5' }],
    });
    const older = fight({ cr: 4, actions: [shape] }, {}, '5.1');
    expect(doByHand(older.battle, older.me, { key: 'action/spell/wild-shape-0.5/0' }, rolls())).toEqual(
      expect.arrayContaining([expect.objectContaining({ is: 'shape', who: 'me' })])
    );
    const beast = rulesShelf('5.1').monster(older.me.form!.id);
    expect([beast.type, beast.cr]).toEqual(['beast', 0.5]);
    expect(older.me.form).toEqual({ id: beast.id, hp: beast.hp, maxHp: beast.hp, mind: true });
    expect([older.me.used, older.me.spent.action]).toEqual([{ 'Wild Shape': 1 }, true]);
    const newer = fight({ cr: 4, bonus: [shape] });
    expect(doByHand(newer.battle, newer.me, { key: 'bonus/spell/wild-shape-0.5/0' }, rolls())).not.toBeNull();
    expect(newer.me.form).toMatchObject({ hp: 4, maxHp: 4, mind: true });
    expect([newer.me.spent.bonus, newer.me.spent.action]).toEqual([true, undefined]);
  });
});

describe('what a boon and a calling leave alone', () => {
  it('adds what a boon says nothing more of to a blow from afar, and to no spell', () => {
    const favor: CreatureAction = {
      kind: 'gives',
      name: 'Favor',
      text: '',
      gives: { hits: [{ dice: '1d4', type: 'radiant' }] },
    };
    const { battle, me, foe } = fight({ actions: [club(), SLING, casting([{ spell: 'fire-bolt' }])], bonus: [favor] });
    doByHand(battle, me, { key: 'bonus/deed/Favor' }, rolls());
    foe.at += 4;
    expect(blow(battle, me, 'action/blow/Sling')).toEqual({ bludgeoning: 3, radiant: 3 });
    expect(blow(battle, me, 'action/spell/fire-bolt/0')).toEqual({ fire: 6 });
  });

  it('adds what is added once a turn in the turn of the one who strikes only, and while it is under what it takes', () => {
    const once = trait('oncePerTurnBlow', { hit: { damage: [{ dice: '1d8', type: 'same' }] } });
    const { battle, me, foe } = fight({ actions: [club()], traits: [once] });
    battle.turn = 'foe';
    expect(dealtTo(strike(battle, me, club(), foe, rolls([15, 20]), {}), 'foe')).toEqual({ bludgeoning: 6 });
    expect(me.spent.preyed).toBeUndefined();
    battle.turn = 'me';
    expect(dealtTo(strike(battle, me, club(), foe, rolls([15, 20]), {}), 'foe')).toEqual({ bludgeoning: 11 });
    expect(me.spent.preyed).toBe(true);

    const raging = fight({ actions: [club()], traits: [{ ...once, with: 'Rage' }] });
    expect(blow(raging.battle, raging.me)).toEqual({ bludgeoning: 6 });
    expect(raging.me.spent.preyed).toBeUndefined();
    raging.me.effects.push({ name: 'Rage', from: 'me' });
    expect(blow(raging.battle, raging.me)).toEqual({ bludgeoning: 11 });
  });

  it('feeds nobody for bringing down one of its own side', () => {
    const { battle, me } = fight({ traits: [trait('feedsOnKill', { heals: 7 })] });
    const friend = fighterIn(battle, 'friend');
    hurt(battle, friend, [{ type: 'bludgeoning', amount: 99 }], { by: 'me', name: 'Club' }, rolls());
    expect([friend.hp, me.tempHp]).toEqual([0, 0]);
  });
});

describe('what more a calling does', () => {
  it('has a gnome save with its mind at an advantage, against magic only by the older rules', () => {
    const newer = fight({ traits: [trait('gnomeCunning')] });
    const older = fight({ traits: [trait('gnomeCunning', { with: 'magic' })] });
    const mode = (
      { battle, me }: ReturnType<typeof fight>,
      ability: 'int' | 'wis' | 'cha' | 'dex' | 'con',
      spell = false
    ) => saveOddsOf(battle, me, ability, { name: 'x', by: undefined, ...(spell ? { spell: true } : {}) }).mode;
    expect((['int', 'wis', 'cha', 'dex', 'con'] as const).map((ability) => mode(newer, ability))).toEqual([
      'advantage',
      'advantage',
      'advantage',
      'plain',
      'plain',
    ]);
    expect([mode(older, 'wis'), mode(older, 'wis', true), mode(older, 'dex', true)]).toEqual([
      'plain',
      'advantage',
      'plain',
    ]);
  });

  it('adds the modifier of one whose cantrips are potent to what they deal', () => {
    const spells = casting([{ spell: 'fire-bolt', of: 'cleric' }]);
    const wise = { actions: [spells], scores: [10, 10, 10, 10, 16, 10] } satisfies Partial<Creature>;
    const potent = fight({ ...wise, traits: [trait('potentSpellcasting', { with: 'cleric' })] });
    const plain = fight({ ...wise, traits: [trait('potentSpellcasting', { with: 'druid' })] });
    for (const { foe } of [potent, plain]) foe.at += 4;
    expect(blow(potent.battle, potent.me, 'action/spell/fire-bolt/0')).toEqual({ fire: 9 });
    expect(blow(plain.battle, plain.me, 'action/spell/fire-bolt/0')).toEqual({ fire: 6 });
  });

  it('adds what a boon adds to the attack rolls of the one who has it', () => {
    const sacred: CreatureAction = { kind: 'gives', name: 'Sacred Weapon', text: '', gives: { toHit: 3 } };
    const { battle, me } = fight({ actions: [club()], bonus: [sacred] });
    expect(attackBonusOf(me)).toBeCloseTo(0);
    doByHand(battle, me, { key: 'bonus/deed/Sacred Weapon' }, rolls());
    expect(attackBonusOf(me)).toBe(3);
  });

  it('offers the blows of a flurry by the flurry alone, and leaves what is left of an attack of several to be struck', () => {
    const twice: CreatureAction = {
      kind: 'multi',
      name: 'Extra Attack',
      text: '',
      steps: [{ times: 2, of: ['Club'] }],
    };
    const flurry: CreatureAction = {
      kind: 'multi',
      name: 'Flurry of Blows',
      text: '',
      steps: [{ times: 2, of: ['Flurry Strike'] }],
      pool: 'Ki',
      perDay: 2,
    };
    const { battle, me } = fight({
      actions: [twice, club()],
      bonus: [flurry, club({ name: 'Flurry Strike', stepOnly: true })],
    });
    const offered = (): string[] =>
      handUsesOf(battle, me)
        .filter(({ sort, isReady }) => sort === 'blow' && isReady)
        .map(({ key, times }) => `${key} x${times}`);
    expect(offered()).toEqual(['action/blow/Club x2', 'bonus/blow/Flurry Strike x2']);
    expect(usesOf(battle, me, 'bonus').map(({ action }) => action.name)).toEqual(['Flurry of Blows']);
    doByHand(battle, me, { key: 'action/blow/Club', targets: ['foe'] }, rolls([15, 20]));
    expect(me.spent.pending).toEqual([{ times: 1, of: ['Club'] }]);
    doByHand(battle, me, { key: 'bonus/blow/Flurry Strike', targets: ['foe'] }, rolls([15, 20]));
    expect(me.spent.pending).toEqual([
      { times: 1, of: ['Club'] },
      { times: 1, of: ['Flurry Strike'] },
    ]);
    expect(me.used).toEqual({ Ki: 1 });
    expect(offered()).toEqual(['action/blow/Club x1', 'action/blow/Flurry Strike x1']);
  });

  it('keeps a blow that is only one of several out of the one more a quickened fighter strikes', () => {
    const { battle, me } = fight({ actions: [club(), club({ name: 'Flurry Strike', stepOnly: true })] });
    me.effects.push({ name: 'haste', from: 'me', boon: { extraAttack: true } });
    me.spent.action = true;
    const names = usesOf(battle, me, 'action').map(({ action }) => action.name);
    expect(names).toContain('Club');
    expect(names).not.toContain('Flurry Strike');
  });

  it('lends what is for others to a friend and never to the one who gives it, and is used up by the first roll it is added to', () => {
    const inspire: CreatureAction = {
      kind: 'gives',
      name: 'Bardic Inspiration',
      text: '',
      range: 60,
      on: 'others',
      lasts: 100,
      gives: { aid: '1d6' },
    };
    const key = 'bonus/deed/Bardic Inspiration';
    const { battle, me } = fight({ actions: [club()], bonus: [inspire] });
    const friend = fighterIn(battle, 'friend');
    const looked = (): ReturnType<typeof bestAim> => bestAim(battle, me, usesOf(battle, me, 'bonus')[0], temperOf(me));
    expect(handUsesOf(battle, me).find((use) => use.key === key)).toMatchObject({ asks: 'ally', most: 1 });
    expect(doByHand(battle, me, { key, targets: ['me'] }, rolls())).toBeNull();
    expect(looked()).toEqual({ worth: 4, aim: { targets: ['friend'] } });
    expect(doByHand(battle, me, { key, targets: ['friend'] }, rolls())).not.toBeNull();
    expect(friend.effects.map(({ name }) => name)).toEqual(['Bardic Inspiration']);
    me.spent.bonus = false;
    expect(looked().worth).toBe(0);
    const made = rollSave(battle, friend, 'wis', 10, { name: 'x', by: undefined }, rolls([12, 20]));
    expect([made.made, friend.effects.length]).toEqual([true, 1]);
    const save = rollSave(battle, friend, 'wis', 10, { name: 'x', by: undefined }, rolls([7, 20], [4, 6]));
    expect(save.beat).toMatchObject({ roll: { total: 11, boons: [{ sides: 6, faces: [4] }] } });
    expect(friend.effects).toEqual([]);
  });
});
