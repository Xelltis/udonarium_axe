import type { Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { strikesWith } from '@axe/domain/rules5e/blows';
import { dealtIn, hurt, takesAs } from '@axe/domain/rules5e/harm';
import type { AttackAction, Creature, RulesEdition, Struck } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { doesTo, HIT, met } from '@axe/testing/rules5e-met';

const BLOW: Struck = { by: 'weapon' };
const FIST: Struck = { by: 'body' };
const SILVER: Struck = { by: 'weapon', metal: 'silvered' };
const ADAMANTINE: Struck = { by: 'weapon', metal: 'adamantine' };

/** The share a monster takes of ten points of a kind, by what they are dealt with. */
function share(
  monster: string,
  type: 'bludgeoning' | 'piercing' | 'slashing' | 'fire',
  from: { struck?: Struck; magical?: boolean },
  {
    edition = '5.1',
    by = {},
    blessed = false,
  }: { edition?: RulesEdition; by?: Partial<Creature>; blessed?: boolean } = {}
): number {
  const battle = battleOf(
    [
      ['foe', { ...rulesShelf(edition).monster(monster), hp: 1000 }, 8, 5],
      ['a', dummy(by), 7, 5],
    ],
    { edition }
  );
  const [foe, a] = ['foe', 'a'].map((id) => fighterIn(battle, id));
  if (blessed) a.effects.push({ name: 'bless', from: 'a' });
  const parts = [{ amount: 10, type }];
  const lost = dealtTo(hurt(battle, foe, parts, { by: 'a', name: 'Blow', ...from }, rolls()), 'foe')[type] ?? 0;
  const told = takesAs(foe, type, from.magical ?? false, dealtIn(battle, { by: 'a', ...from }));
  expect(told * 10).toBe(lost);
  return lost / 10;
}

describe('a hide proof against attacks without magic', () => {
  it('takes nothing of plain steel or fists, and all of what magic or the right metal deals', () => {
    const from = [
      { struck: BLOW },
      { struck: FIST },
      { struck: SILVER },
      { struck: ADAMANTINE },
      { struck: BLOW, magical: true },
    ];
    const shares = (monster: string) => from.map((one) => share(monster, 'slashing', one));
    expect(shares('iron-golem')).toEqual([0, 0, 0, 1, 1]);
    expect(shares('gargoyle')).toEqual([0.5, 0.5, 0.5, 1, 1]);
    expect(shares('imp')).toEqual([0.5, 0.5, 1, 0.5, 1]);
    expect(shares('werewolf')).toEqual([0, 0, 1, 0, 1]);
    expect(shares('mummy-lord')).toEqual([0, 0, 0, 0, 1]);
  });

  it('takes a fall and all else that is no attack in full', () => {
    for (const monster of ['iron-golem', 'gargoyle', 'imp', 'werewolf', 'mummy-lord']) {
      expect([monster, share(monster, 'bludgeoning', {})]).toEqual([monster, 1]);
    }
  });

  it('of a xorn is proof against edges and points alone', () => {
    expect(share('xorn', 'bludgeoning', { struck: BLOW })).toBe(1);
    expect(share('xorn', 'piercing', { struck: BLOW })).toBe(0.5);
    expect(share('xorn', 'slashing', { struck: BLOW })).toBe(0.5);
    expect(share('xorn', 'slashing', { struck: ADAMANTINE })).toBe(1);
  });

  it('is not what fire is dealt against', () => {
    expect(share('gargoyle', 'fire', { struck: BLOW })).toBe(1);
  });
});

describe('a rakshasa', () => {
  const good = { alignment: 'lawful good' };
  const enchanted = { struck: BLOW, magical: true };

  it('takes twice as much of a magic weapon with a point in the hand of one that is good, by the older rules', () => {
    expect(share('rakshasa', 'piercing', enchanted, { by: good })).toBe(2);
    expect(share('rakshasa', 'piercing', enchanted, { by: { alignment: 'neutral evil' } })).toBe(1);
    expect(share('rakshasa', 'piercing', enchanted)).toBe(1);
    expect(share('rakshasa', 'slashing', enchanted, { by: good })).toBe(1);
    expect(share('rakshasa', 'piercing', { struck: BLOW }, { by: good })).toBe(0);
    expect(share('rakshasa', 'piercing', { struck: FIST, magical: true }, { by: good })).toBe(1);
    expect(share('rakshasa', 'piercing', { struck: { by: 'spell' }, magical: true }, { by: good })).toBe(1);
  });

  it('would take no more of a weapon without magic, whoever holds it, were it to take any of it', () => {
    const battle = battleOf([
      ['foe', dummy({ weakTo: { type: 'piercing', wielded: 'magicByGood' } }), 8, 5],
      ['a', dummy(good), 7, 5],
    ]);
    const dealt = dealtIn(battle, { by: 'a', struck: BLOW });
    const taken = [false, true].map((magical) => takesAs(fighterIn(battle, 'foe'), 'piercing', magical, dealt));
    expect(taken).toEqual([1, 2]);
  });

  it('takes twice as much of a weapon with a point in the hand of one that is blessed, by the newer rules', () => {
    const newer = { edition: '5.2.1' as const };
    expect(share('rakshasa', 'piercing', { struck: BLOW }, { ...newer, blessed: true })).toBe(2);
    expect(share('rakshasa', 'piercing', { struck: BLOW }, { ...newer, by: good })).toBe(1);
    expect(share('rakshasa', 'slashing', { struck: BLOW }, { ...newer, blessed: true })).toBe(1);
    expect(share('rakshasa', 'piercing', { struck: FIST }, { ...newer, blessed: true })).toBe(1);
  });
});

describe('what an attack strikes with', () => {
  const attack = (name: string, over: Partial<AttackAction> = {}): AttackAction => ({
    name,
    text: '',
    kind: 'attack',
    to: 'melee',
    bonus: 5,
    hit: { damage: [{ dice: '1d8', type: 'slashing' }] },
    ...over,
  });

  it('is a weapon where it is named for one, a body where it is not, and a spell where it is one', () => {
    const battle = battleOf([['a', dummy(), 5, 5]]);
    expect(strikesWith(battle, attack('Longsword'))).toEqual({ by: 'weapon' });
    expect(strikesWith(battle, attack('Claw'))).toEqual({ by: 'body' });
    expect(strikesWith(battle, attack('Longsword'), true)).toEqual({ by: 'spell' });
    expect(strikesWith(battle, attack('Longsword', { spell: true }))).toEqual({ by: 'spell' });
    expect(strikesWith(battle, attack('Longsword', { metal: 'silvered' }))).toEqual({
      by: 'weapon',
      metal: 'silvered',
    });
  });

  it('counts against the hide it strikes', () => {
    const blow = (metal?: 'silvered') => {
      const battle = battleOf(
        [
          ['a', dummy({ actions: [attack('Longsword', metal ? { metal } : {})] }), 7, 5],
          ['foe', { ...rulesShelf('5.1').monster('werewolf'), hp: 300 }, 8, 5],
        ],
        { edition: '5.1' }
      );
      const a = fighterIn(battle, 'a');
      const use = usesOf(battle, a, 'action').find(({ action }) => action.name === 'Longsword')!;
      return dealtTo(perform(battle, a, use, { targets: ['foe'] }, rolls(HIT, [8, 8])), 'foe');
    };
    expect(blow().slashing ?? 0).toBe(0);
    expect(blow('silvered').slashing).toBe(8);
  });
});

describe('the attacks and breaths of monsters of the older rules', () => {
  it('has a scout loose its bow at one a hundred feet off', () => {
    const battle = battleOf(
      [
        ['foe', rulesShelf('5.1').monster('scout'), 0, 5],
        ['a', dummy({ hp: 100 }), 18, 5],
      ],
      { edition: '5.1' }
    );
    const scout = fighterIn(battle, 'foe');
    const bow = usesOf(battle, scout, 'action').find(({ action }) => action.name === 'Longbow')!;
    const beats: Beat[] = perform(battle, scout, bow, { targets: ['a'] }, rolls(HIT, [8, 8]));
    expect(dealtTo(beats, 'a').piercing).toBeGreaterThan(0);
  });

  it('has a dragon of metal breathe neither of its breaths again till one die brings both back', () => {
    const at = met('5.1', 'adult-gold-dragon');
    const breaths = () =>
      usesOf(at.battle, at.foe, 'action')
        .map(({ action }) => action.name)
        .filter((name) => name.endsWith('Breath'));
    expect(breaths()).toEqual(['Fire Breath', 'Weakening Breath']);
    doesTo(at, at.a, 'Fire Breath');
    at.foe.spent = freshTurn();
    expect(breaths()).toEqual([]);
  });

  it('rolls one die to have both the breaths of such a dragon back', () => {
    const at = met('5.1', 'adult-gold-dragon');
    doesTo(at, at.a, 'Weakening Breath');
    const back = (face: number) => beginTurn(at.battle, at.foe, rolls([face, 6])).filter(({ is }) => is === 'recharge');
    expect(back(4)).toEqual([{ is: 'recharge', who: 'foe', name: 'Breath Weapons', face: 4, ready: false }]);
    expect(back(5)).toEqual([{ is: 'recharge', who: 'foe', name: 'Breath Weapons', face: 5, ready: true }]);
    expect(back(5)).toEqual([]);
    expect(at.foe.used).toEqual({});
  });

  it('casts the cantrips of one of its levels, not of how dangerous it is', () => {
    const lordly = (monster: string, id: string, face: readonly [number, number]) => {
      const battle = battleOf(
        [
          ['foe', rulesShelf('5.1').monster(monster), 8, 5],
          ['a', dummy({ hp: 500 }), 10, 5],
        ],
        { edition: '5.1' }
      );
      const caster = fighterIn(battle, 'foe');
      const use = usesOf(battle, caster, 'action').find(({ cast }) => cast?.spell.id === id)!;
      const beats = perform(battle, caster, use, { targets: ['a'] }, rolls(face, face, [1, 20]));
      return Object.values(dealtTo(beats, 'a'));
    };
    expect(lordly('mummy-lord', 'sacred-flame', [8, 8])).toEqual([16]);
    expect(lordly('priest', 'sacred-flame', [8, 8])).toEqual([16]);
    expect(lordly('acolyte', 'sacred-flame', [1, 8])).toEqual([1]);
  });

  it('leaves the cantrips of an adventurer to its own level', () => {
    const battle = battleOf([
      ['a', { ...casterOf({ 'sacred-flame': 0 }), cr: 5 }, 8, 5],
      ['foe', dummy({ hp: 500 }), 10, 5],
    ]);
    const a = fighterIn(battle, 'a');
    const use = usesOf(battle, a, 'action').find(({ cast }) => cast?.spell.id === 'sacred-flame')!;
    const beats = perform(battle, a, use, { targets: ['foe'] }, rolls([8, 8], [8, 8], [1, 20]));
    expect(dealtTo(beats, 'foe').radiant).toBe(16);
  });
});
