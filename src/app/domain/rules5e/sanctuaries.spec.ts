import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import { outlookOf } from '@axe/domain/rules5e/choose';
import { GRAPPLE, SHOVE, TOPPLE } from '@axe/domain/rules5e/grappling';
import type { AttackAction, Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { chanceToComeAt } from '@axe/domain/rules5e/sanctuaries';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedBy, facing, handDoes, heroOf, knowing } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const NAME = "Nature's Sanctuary";

const blowOf = (one: Fighter): AttackAction =>
  one.creature.actions?.find((act) => act.kind === 'attack') as AttackAction;

/** What came of attacks and of saves, and whose. */
function told(beats: readonly Beat[]): string[] {
  return beats.flatMap((one) =>
    one.is === 'attack' ? [`at ${one.target}`] : one.is === 'save' ? [`${one.name} ${one.dc} ${one.made}`] : []
  );
}

/** A druid with a foe of some kind on one side of it, whose turn it is, and a friend near enough to that one. */
function sheltered(
  foe: Partial<Creature> = {},
  level = 14
): { battle: Battle; me: Fighter; foe: Fighter; friend: Fighter } {
  const at = facing(heroOf('druid', level, '5.1'), '5.1', { type: 'beast', ...foe });
  at.friend.at = at.foe.at + 1;
  at.battle.turn = 'foe';
  return at;
}

function dcOf(me: Fighter): number {
  return me.creature.actions?.find((one): one is SpellsAction => one.kind === 'spells')?.dc ?? 0;
}

describe('what a beast or a plant attacks a druid of the older rules with', () => {
  it('goes at somebody else in its reach where it fails its save, and at nobody where there is none', () => {
    const { battle, me, foe, friend } = sheltered();
    const dc = dcOf(me);
    expect(told(strike(battle, foe, blowOf(foe), me, rolls([dc - 1, 20], [15, 20])))).toEqual([
      `${NAME} ${dc} false`,
      'at friend',
    ]);
    friend.at += 3;
    const strikes = strike(battle, foe, blowOf(foe), me, rolls([dc - 1, 20]));
    expect(told(strikes)).toEqual([`${NAME} ${dc} false`]);
    expect(foe.spent.attacks).toBe(2);
  });

  it('goes at the druid once it has made its save, and is asked none any more', () => {
    const { battle, me, foe } = sheltered({ type: 'plant' });
    const dc = dcOf(me);
    expect(told(strike(battle, foe, blowOf(foe), me, rolls([dc, 20], [15, 20])))).toEqual([
      `${NAME} ${dc} true`,
      'at me',
    ]);
    expect(told(strike(battle, foe, blowOf(foe), me, rolls([15, 20])))).toEqual(['at me']);
    expect(foe.inured).toEqual([{ name: NAME, by: 'me' }]);
  });

  it('goes at it as ever where it is another kind of creature, or the druid is not of the fourteenth level', () => {
    for (const { battle, me, foe } of [sheltered({ type: 'humanoid' }), sheltered({}, 13)]) {
      expect(told(strike(battle, foe, blowOf(foe), me, rolls([15, 20])))).toEqual(['at me']);
    }
  });

  it('goes at nobody else out of its own turn', () => {
    const { battle, me, foe } = sheltered();
    battle.turn = 'me';
    expect(told(strike(battle, foe, blowOf(foe), me, rolls([1, 20])))).toHaveLength(1);
  });

  it('makes a save for each of those sheltered it turns to', () => {
    const { battle, me, foe, friend } = sheltered();
    friend.creature = { ...me.creature, name: 'Other' };
    const dc = dcOf(me);
    const beats = strike(battle, foe, blowOf(foe), me, rolls([dc - 1, 20], [dc, 20], [15, 20]));
    expect(told(beats)).toEqual([`${NAME} ${dc} false`, `${NAME} ${dc} true`, 'at friend']);
  });

  it('is kept off by its attacks alone, and casts at it as ever', () => {
    const { battle, me, foe } = sheltered();
    const [attack, spell] = (['attack', 'spell'] as const).map((goes) => chanceToComeAt(battle, foe, me, goes));
    expect(attack).toBeLessThan(1);
    expect(spell).toBe(1);
  });

  it('is less likely to hit it, as it knows before it attacks', () => {
    const { battle, me, foe } = sheltered();
    const wary = outlookOf(battle, foe, blowOf(foe), me).chance;
    foe.inured = [{ name: NAME, by: 'me' }];
    const sure = outlookOf(battle, foe, blowOf(foe), me).chance;
    expect(wary).toBeCloseTo((sure * (21 - dcOf(me))) / 20);
  });
});

describe('taking hold of somebody in a sanctuary', () => {
  /** One in a sanctuary beside one who takes hold of it or shoves it, and a friend of the first beside them both. */
  function wrestled(edition: RulesEdition, name: string, over: Partial<Creature> = {}) {
    const battle = battleOf(
      [
        ['a', dummy({ hp: 60 }), 7, 5],
        ['friend', dummy({ hp: 60 }), 7, 6],
        ['foe', dummy({ hp: 60, ...over }), 8, 5],
      ],
      { edition }
    );
    const [a, foe] = ['a', 'foe'].map((id) => fighterIn(battle, id));
    a.effects.push({ name: 'sanctuary', from: 'a', turns: 10, dc: 13, boon: { sanctuary: true } });
    battle.turn = 'foe';
    const goes = (...dice: Parameters<typeof rolls>) => {
      foe.spent = freshTurn();
      const use = usesOf(battle, foe, 'action').find(({ action }) => action.name === name)!;
      return perform(battle, foe, use, { targets: ['a'] }, rolls(...dice));
    };
    return { battle, a, foe, goes, friend: fighterIn(battle, 'friend') };
  }

  it('is going at it with an attack by the older rules, which is turned on another where the save fails', () => {
    for (const name of [GRAPPLE, SHOVE, TOPPLE]) {
      const { battle, friend, goes, foe } = wrestled('5.1', name);
      expect(told(goes([1, 20])).slice(0, 1)).toEqual(['sanctuary 13 false']);
      friend.at += 5;
      const beats = goes([1, 20]);
      expect([name, ...beats.map(({ is }) => is)]).toEqual([name, 'save']);
      expect(usesOf(battle, foe, 'action').some(({ action }) => action.kind === 'attack')).toBe(false);
    }
  });

  it.each([GRAPPLE, SHOVE, TOPPLE])('is done to the other alone where it is turned on that one: %s', (name) => {
    const { a, friend, goes } = wrestled('5.1', name);
    const stands = (one: Fighter) => [one.at, one.effects.map(({ condition }) => condition)];
    const [was, were] = [stands(a), stands(friend)];
    goes([1, 20], [20, 20], [1, 20]);
    expect(stands(a)).toEqual(was);
    expect(stands(friend)).not.toEqual(were);
  });

  it('is lost where the one it might be turned on is too large for it', () => {
    const { friend, goes } = wrestled('5.1', GRAPPLE);
    friend.creature = { ...friend.creature, size: 'huge' };
    expect(goes([1, 20]).map(({ is }) => is)).toEqual(['save']);
  });

  it('goes at it as ever by a save that is made, and puts an end to what an attack does', () => {
    const unseen: EffectOn = { name: 'veil', from: 'foe', boon: { endsOnAct: ['attacks'] } };
    const after = (edition: RulesEdition) => {
      const { foe, goes } = wrestled(edition, GRAPPLE);
      foe.effects.push({ ...unseen });
      const beats = edition === '5.1' ? goes([20, 20], [20, 20], [1, 20]) : goes([1, 20]);
      return [beats.some((one) => one.is === 'condition' && one.who === 'a' && one.on), foe.effects.length];
    };
    expect(after('5.1')).toEqual([true, 0]);
    expect(after('5.2.1')).toEqual([true, 1]);
  });

  it('is what a rage of the older rules goes on by', () => {
    const rage = { name: 'Rage', text: '', kind: 'gives', gives: { rage: { kept: 'attackOrHurt' } } };
    const fought = (edition: RulesEdition, side: Fighter['side'] = 'party') => {
      const { a, foe, goes } = wrestled(edition, SHOVE, { bonus: [rage] } as unknown as Partial<Creature>);
      a.effects = [];
      a.side = side;
      goes([1, 20]);
      return foe.fought === true;
    };
    expect([fought('5.1'), fought('5.1', 'foes')]).toEqual([true, false]);
  });

  it('is none by the newer rules, which has no roll to hit', () => {
    const { a, goes } = wrestled('5.2.1', GRAPPLE);
    expect(told(goes([1, 20])).filter((one) => one.startsWith('sanctuary'))).toEqual([]);
    expect(a.effects.some(({ condition }) => condition === 'grappled')).toBe(true);
  });
});

describe('who goes at somebody in a sanctuary', () => {
  const laidOn = (one: Fighter): EffectOn[] => [
    { name: 'sanctuary', from: one.id, until: 'spell', turns: 10, dc: 13, boon: { sanctuary: true } },
  ];

  /** A caster with two foes, the nearer of them in a sanctuary, and the one spell it has. */
  function casting(edition: RulesEdition, spell: string, slot = 0) {
    const hero = knowing(heroOf('cleric', 5, edition), [{ spell, ...(slot ? { slot } : {}) }], { '2': 2 });
    const at = facing(hero, edition);
    at.friend.side = 'foes';
    at.foe.effects = laidOn(at.foe);
    return at;
  }

  it('is asked whom to go at instead, a blow', () => {
    const { battle, me, foe, friend } = casting('5.2.1', 'sacred-flame');
    foe.at = me.at + 1;
    const mace = blowOf(me);
    const asked = askedBy(battle, () => strike(battle, me, mace, foe, rolls([1, 20])));
    expect(asked.about).toEqual({ is: 'averted', who: 'me', at: 'foe', name: mace.name });
    expect(asked.options.map(({ id }) => id)).toEqual([friend.id]);
  });

  it('turns a spell that deals damage on another, or loses it', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const { battle, me, foe, friend } = casting(edition, 'sacred-flame');
      const flame = (): Beat[] =>
        handDoes(battle, me, 'sacred-flame', { targets: ['foe'] }, rolls([1, 20], [8, 8], [1, 20]));
      expect(told(flame())).toEqual(['sanctuary 13 false', expect.stringMatching(/^sacred-flame .* false$/)]);
      expect([foe.hp, friend.hp < friend.maxHp]).toEqual([foe.maxHp, true]);
      me.spent.action = undefined;
      friend.dead = true;
      expect(told(flame())).toEqual(['sanctuary 13 false']);
    }
  });

  it('turns one that deals none away by the older rules alone, for good at the cost of its slot', () => {
    const holds = (edition: RulesEdition): string[] => {
      const { battle, me, friend } = casting(edition, 'hold-person', 2);
      friend.dead = true;
      const beats = handDoes(battle, me, 'hold-person', { targets: ['foe'] }, rolls([1, 20], [1, 20]));
      expect(me.used['slot:2']).toBe(1);
      return told(beats).map((one) => one.split(' ')[0]);
    };
    expect(holds('5.1')).toEqual(['sanctuary']);
    expect(holds('5.2.1')).toEqual(['hold-person']);
  });
});
