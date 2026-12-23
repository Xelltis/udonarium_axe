import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/battle';
import { GROUND } from '@axe/domain/rules5e/battle-ground';
import { saveOddsOf } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import { renewAtInitiative } from '@axe/domain/rules5e/initiative-renewal';
import type { AttackAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { modifierOf, proficiencyOf } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

interface At {
  battle: Battle;
  me: Fighter;
  foe: Fighter;
}

/** A barbarian of a level in its turn, with a foe so many cells off. */
function barbarian(edition: RulesEdition, level: number, cells = 1): At {
  const battle = battleOf(
    [
      ['me', adventurerOf('barbarian', level, edition), 5, 5],
      ['foe', dummy({ hp: 500 }), 5 + cells, 5],
    ],
    { edition }
  );
  const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
  beginTurn(battle, me, rolls());
  return { battle, me, foe };
}

const offers = ({ battle, me }: At, as: 'action' | 'bonus', name: string): boolean =>
  usesOf(battle, me, as).some(({ action }) => action.name === name);

function does({ battle, me, foe }: At, as: 'action' | 'bonus', name: string, ...faces: number[]): Beat[] {
  const use = usesOf(battle, me, as).find(({ action }) => action.name === name);
  if (!use) throw new Error(`no ${name}`);
  const dice = faces.map((face): [number, number] => [face, 20]);
  return perform(battle, me, use, { targets: [foe.id] }, rolls(...dice));
}

const weaponOf = ({ me }: At, name: string): AttackAction =>
  (me.creature.actions ?? []).find((one): one is AttackAction => one.kind === 'attack' && one.name === name)!;

/** A blow of a weapon of the barbarian's at its foe, the die of its attack roll and those of its damage as given. */
const blow = (at: At, name: string, ...dice: [number, number][]): Beat[] =>
  strike(at.battle, at.me, weaponOf(at, name), at.foe, rolls(...dice));

/** Has the barbarian have settled on going at it recklessly in its turn already. */
function recklessly({ me }: At): void {
  me.spent.swung = true;
  me.spent.reckless = true;
}

describe('a critical hit of a half-orc', () => {
  it.each([
    [8, 1],
    [9, 2],
    [13, 3],
    [17, 4],
  ])('rolls at level %i as many more dice of its axe as its people and its calling have it do: %i', (level, more) => {
    const at = barbarian('5.1', level);
    recklessly(at);
    const die: [number, number] = [2, 12];
    const { hit } = weaponOf(at, 'Greataxe');
    const plus = Number(/\+(\d+)/.exec(hit?.damage?.[0].dice ?? '')?.[1]);
    const dealt = dealtTo(blow(at, 'Greataxe', [20, 20], [20, 20], ...Array.from({ length: 6 }, () => die)), 'foe');
    expect(dealt).toEqual({ slashing: 2 * (2 + more) + plus });
  });

  it('rolls none more from afar, nor where it is no critical hit', () => {
    const near = barbarian('5.1', 9);
    recklessly(near);
    const { hit } = weaponOf(near, 'Handaxe');
    const plus = Number(/\+(\d+)/.exec(hit?.damage?.[0].dice ?? '')?.[1]);
    const die: [number, number] = [2, 6];
    expect(dealtTo(blow(near, 'Handaxe', [19, 20], [19, 20], die, die, die, die), 'foe')).toEqual({
      slashing: 2 + plus,
    });
    const far = barbarian('5.1', 9, 3);
    expect(dealtTo(blow(far, 'Handaxe', [20, 20], die, die, die, die), 'foe')).toEqual({ slashing: 4 + plus });
  });
});

describe('the frenzy of a berserker by the newer rules', () => {
  /** How many rolls of damage a handaxe thrown at a foe three cells off makes. */
  const thrown = (at: At): number =>
    blow(at, 'Handaxe', [15, 20]).flatMap((beat) => (beat.is === 'hurt' ? beat.parts : [])).length;

  it('deals more once in a turn it strikes recklessly in alone, with a handaxe thrown as well', () => {
    const at = barbarian('5.2.1', 3, 3);
    does(at, 'bonus', 'Rage');
    at.me.spent.swung = true;
    const plain = thrown(at);
    recklessly(at);
    expect([thrown(at), thrown(at)]).toEqual([plain + 1, plain]);
  });

  it('deals nothing more for a blow struck by another ability', () => {
    const at = barbarian('5.2.1', 3, 3);
    does(at, 'bonus', 'Rage');
    recklessly(at);
    const quick = { ...weaponOf(at, 'Handaxe'), by: 'dex' as const };
    const beats = strike(at.battle, at.me, quick, at.foe, rolls([15, 20]));
    expect(beats.flatMap((beat) => (beat.is === 'hurt' ? beat.parts : []))).toHaveLength(1);
  });
});

describe('a barbarian that channels primal power', () => {
  const sneaks = (level: number, isRaging: boolean): { mode: string; bonus: number } => {
    const at = barbarian('5.2.1', level);
    if (isRaging) does(at, 'bonus', 'Rage');
    const { mode, bonus } = rollCheck(at.battle, at.me, { ability: 'dex', skill: 'stealth' }, rolls());
    return { mode, bonus };
  };

  it('makes some checks with strength while it rages, by the newer rules from level 3', () => {
    const { creature } = barbarian('5.2.1', 3).me;
    const strength = modifierOf(creature.scores[0]);
    const dexterity = modifierOf(creature.scores[1]);
    expect(sneaks(3, true)).toEqual({ mode: 'advantage', bonus: strength });
    expect([sneaks(3, false), sneaks(2, true)]).toEqual([
      { mode: 'plain', bonus: dexterity },
      { mode: 'plain', bonus: dexterity },
    ]);
  });

  it('adds what it is practised at all the same, and makes no other check so', () => {
    const at = barbarian('5.2.1', 3);
    does(at, 'bonus', 'Rage');
    const { scores, skills, cr } = at.me.creature;
    expect(rollCheck(at.battle, at.me, { ability: 'wis', skill: 'perception' }, rolls()).bonus).toBe(
      modifierOf(scores[0]) + skills!['perception'] - modifierOf(scores[4])
    );
    expect(proficiencyOf(cr)).toBe(skills!['perception'] - modifierOf(scores[4]));
    expect(rollCheck(at.battle, at.me, { ability: 'wis', skill: 'insight' }, rolls()).bonus).toBe(
      modifierOf(scores[4])
    );
  });
});

describe('a presence that menaces', () => {
  const NAME = 'Intimidating Presence';
  const FRIGHTENED = (at: At): boolean => hasCondition(at.foe, 'frightened');

  it('frightens one creature by the older rules, and goes on for an action each turn', () => {
    const at = barbarian('5.1', 10, 4);
    expect(offers(at, 'action', `${NAME} (Extend)`)).toBe(false);
    does(at, 'action', NAME, 1);
    expect(FRIGHTENED(at)).toBe(true);
    endTurn(at.battle, at.me, rolls());
    beginTurn(at.battle, at.me, rolls());
    does(at, 'action', `${NAME} (Extend)`);
    endTurn(at.battle, at.me, rolls());
    expect(FRIGHTENED(at)).toBe(true);
    beginTurn(at.battle, at.me, rolls());
    endTurn(at.battle, at.me, rolls());
    expect(FRIGHTENED(at)).toBe(false);
  });

  it('ends as the creature ends its turn more than 60 feet away', () => {
    const ends = (col: number): boolean => {
      const at = barbarian('5.1', 10, 4);
      does(at, 'action', NAME, 1);
      endTurn(at.battle, at.me, rolls());
      at.foe.at = 5 * at.battle.ground.grid.cols + col;
      endTurn(at.battle, at.foe, rolls());
      return FRIGHTENED(at);
    };
    expect([ends(17), ends(18)]).toEqual([true, false]);
  });

  it('is asked no more of one who withstood it', () => {
    const at = barbarian('5.1', 10, 4);
    does(at, 'action', NAME, 20);
    at.me.spent.action = undefined;
    does(at, 'action', NAME, 1);
    expect(FRIGHTENED(at)).toBe(false);
  });

  it('is had back for a use of the rage by the newer rules, once it is spent', () => {
    const at = barbarian('5.2.1', 14);
    expect(offers(at, 'bonus', `${NAME} (Rage)`)).toBe(false);
    does(at, 'bonus', NAME, 1);
    expect(offers(at, 'bonus', NAME)).toBe(false);
    does(at, 'bonus', `${NAME} (Rage)`);
    expect([at.me.used['Rage'], at.me.used[NAME]]).toEqual([1, undefined]);
    at.me.spent.bonus = undefined;
    expect(offers(at, 'bonus', NAME)).toBe(true);
  });
});

describe('a rage that persists', () => {
  it('may have all its uses back as it rolls for who acts first, once between two long rests', () => {
    const make = (): Battle => {
      const { battle, me } = barbarian('5.2.1', 15);
      me.used['Rage'] = 2;
      return battle;
    };
    const roll = (battle: Battle, draw: ReturnType<typeof rolls>): Beat[] =>
      renewAtInitiative(battle, fighterIn(battle, 'me'), draw);
    const taken = askedThrough(make, roll, rolls(), ['Persistent Rage']);
    expect(taken.asked).toHaveLength(1);
    expect(fighterIn(taken.battle, 'me').used).toEqual({ 'Persistent Rage': 1 });
    expect(fighterIn(askedThrough(make, roll, rolls()).battle, 'me').used).toEqual({ Rage: 2 });
    expect(barbarian('5.1', 15).me.creature.traits?.find(({ name }) => name === 'Persistent Rage')?.perDay).toBe(
      undefined
    );
  });
});

describe('a rage', () => {
  it('ends what its bearer concentrates on as it begins, by either edition', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const at = barbarian(edition, 3);
      at.me.holding = 'bless';
      at.foe.effects.push({ name: 'bless', from: 'me', held: true, boon: { rolls: '+1d4' } });
      does(at, 'bonus', 'Rage');
      expect([at.me.holding, at.foe.effects], edition).toEqual([undefined, []]);
    }
  });
});

describe('a sense for danger', () => {
  const mode = (at: At, by?: string): string => saveOddsOf(at.battle, at.me, 'dex', { name: 'x', by }).mode;

  it('takes eyes and ears by the older rules, and only being able to act by the newer', () => {
    for (const condition of ['blinded', 'deafened'] as const) {
      const [older, newer] = (['5.1', '5.2.1'] as const).map((edition) => {
        const at = barbarian(edition, 2);
        at.me.effects.push({ name: 'x', from: 'foe', condition });
        return mode(at, 'foe');
      });
      expect([older, newer], condition).toEqual(['plain', 'advantage']);
    }
    const held = barbarian('5.2.1', 2);
    held.me.effects.push({ name: 'x', from: 'foe', condition: 'incapacitated' });
    expect(mode(held, 'foe')).toBe('plain');
  });

  it('goes by what one sees by the older rules: not in the dark, but for what somebody in the light does', () => {
    const at = barbarian('5.1', 2, 3);
    expect(mode(at)).toBe('advantage');
    const { ground } = at.battle;
    ground.cells = ground.cells.slice();
    ground.cells[at.me.at] |= GROUND.dark;
    at.me.creature = { ...at.me.creature, senses: {} };
    expect([mode(at), mode(at, 'me'), mode(at, 'foe')]).toEqual(['plain', 'plain', 'advantage']);
    ground.cells = ground.cells.slice();
    ground.cells[at.foe.at] |= GROUND.dark;
    expect(mode(at, 'foe')).toBe('plain');
  });
});
