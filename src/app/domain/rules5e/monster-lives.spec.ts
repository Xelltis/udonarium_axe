import { checkOddsOf } from '@axe/domain/rules5e/ability-checks';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { isProofAgainst, isSurprised } from '@axe/domain/rules5e/conditions';
import { findingsOf } from '@axe/domain/rules5e/finding';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { bring, heal, isPastHealing } from '@axe/domain/rules5e/harm';
import { HIT_DICE } from '@axe/domain/rules5e/hit-dice';
import { washWithHolyWater } from '@axe/domain/rules5e/holy-water';
import { inVariant } from '@axe/domain/rules5e/monster-variants';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { isKnownTo } from '@axe/domain/rules5e/sensing';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const COLS = 40;
const at = (col: number, row = 1): number => row * COLS + col;

describe('a shadow of the older book', () => {
  it('goes the more quietly wherever there is no bright light', () => {
    const bonusIn = (light: number, skill: 'stealth' | 'acrobatics' = 'stealth'): number => {
      const ground = openGround(COLS, 3);
      ground.cells.fill(light);
      const battle = battleOf([['foe', rulesShelf('5.1').monster('shadow'), 5, 1]], { edition: '5.1', ground });
      return checkOddsOf(battle, fighterIn(battle, 'foe'), { ability: 'dex', skill, name: 'x' }).bonus;
    };
    expect([bonusIn(0), bonusIn(GROUND.dim), bonusIn(GROUND.dark)]).toEqual([4, 6, 6]);
    expect(bonusIn(GROUND.dark, 'acrobatics')).toBe(bonusIn(0, 'acrobatics'));
  });
});

describe.each(EDITIONS)('a rust monster (%s)', (edition) => {
  const smells = (other: Creature, col: number, ground: BattleGround = openGround(COLS, 3)): boolean => {
    const battle = battleOf(
      [
        ['foe', rulesShelf(edition).monster('rust-monster'), 0, 1],
        ['me', other, col, 1],
      ],
      { edition, ground }
    );
    return isKnownTo(battle, fighterIn(battle, 'foe'), fighterIn(battle, 'me'));
  };

  it('tells by the smell where iron within 30 feet is, that is worn, held or alive, past a wall too', () => {
    const walled = openGround(COLS, 3);
    for (const row of [0, 1, 2]) walled.cells[at(3, row)] = GROUND.solid | GROUND.opaque;
    const knight = adventurerOf('fighter', 1, edition);
    expect([smells(knight, 6), smells(knight, 7), smells(knight, 6, walled)]).toEqual([true, false, true]);
    expect(smells(rulesShelf(edition).monster('iron-golem'), 5)).toBe(true);
    expect([smells(dummy(), 2), smells(rulesShelf(edition).monster('wolf'), 2)]).toEqual([false, false]);
  });
});

describe.each(EDITIONS)('a chuul (%s)', (edition) => {
  it('makes out magic within 120 feet whenever it likes', () => {
    const found = (col: number, isMagic = true): readonly string[] => {
      const battle = battleOf(
        [
          ['foe', rulesShelf(edition).monster('chuul'), 0, 1],
          ['me', dummy(), col, 1],
        ],
        { edition, ground: openGround(COLS, 3) }
      );
      if (isMagic) fighterIn(battle, 'me').effects.push({ name: 'bless', from: 'me', boon: { ac: 1 } });
      return findingsOf(battle, fighterIn(battle, 'foe')).map(({ by }) => by);
    };
    expect([found(20).length > 0, found(30), found(20, false)]).toEqual([true, [], []]);
    expect(new Set(found(20))).toEqual(new Set(['Sense Magic']));
  });
});

describe('a vampire and those it has charmed', () => {
  it('ends the charm on one of them by a bonus action, and leaves the others under it, by the older rules', () => {
    const battle = battleOf(
      [
        ['foe', rulesShelf('5.1').monster('vampire'), 5, 1],
        ['me', dummy(), 7, 1],
        ['other', dummy(), 9, 1],
      ],
      { edition: '5.1', ground: openGround(COLS, 3) }
    );
    const vampire = fighterIn(battle, 'foe');
    const ending = () => handUsesOf(battle, vampire).find(({ name }) => name === 'End Charm');
    expect(ending()?.isReady ?? false).toBe(false);
    for (const id of ['me', 'other']) {
      bring(battle, fighterIn(battle, id), { is: 'charmed' }, { name: 'Charm', by: 'foe' });
    }
    expect(ending()).toMatchObject({ as: 'bonus', isReady: true });
    doByHand(battle, vampire, { key: ending()!.key, targets: ['me'] }, rolls());
    const charmed = ['me', 'other'].filter((id) => fighterIn(battle, id).effects.length > 0);
    expect([charmed, vampire.spent.bonus]).toEqual([['other'], true]);
  });

  it('charms its own familiar, whom nobody else does, by the newer', () => {
    const { monster } = rulesShelf('5.2.1');
    const battle = battleOf([
      ['foe', monster('vampire'), 5, 1],
      ['foeFamiliar', monster('vampire-familiar'), 7, 1],
      ['foeOther', dummy(), 9, 1],
      ['mine', monster('vampire'), 11, 1],
    ]);
    const isProof = (by: string, condition: 'charmed' | 'frightened' = 'charmed'): boolean =>
      isProofAgainst(battle, fighterIn(battle, 'foeFamiliar'), condition, by);
    expect(['foe', 'foeOther', 'mine'].map((by) => isProof(by))).toEqual([false, true, true]);
    expect(isProof('foeOther', 'frightened')).toBe(false);
    const fearless: Creature = { ...monster('vampire-familiar'), conditionImmune: ['charmed', 'frightened'] };
    fighterIn(battle, 'foeFamiliar').creature = fearless;
    expect([isProof('foe'), isProof('foe', 'frightened')]).toEqual([false, true]);
  });
});

describe.each(EDITIONS)('the spores of a vrock (%s)', (edition) => {
  it('are washed off by holy water, with all the harm they went on doing', () => {
    const battle = battleOf(
      [
        ['foe', rulesShelf(edition).monster('vrock'), 5, 1],
        ['me', dummy({ hp: 300 }), 7, 1],
      ],
      { edition, ground: openGround(COLS, 3) }
    );
    const [vrock, me] = [fighterIn(battle, 'foe'), fighterIn(battle, 'me')];
    const spores = handUsesOf(battle, vrock).find(({ name }) => name === 'Spores')!;
    doByHand(battle, vrock, { key: spores.key, at: me.at }, rolls([1, 20], [1, 20]));
    me.effects.push({ name: 'x', from: 'foe', condition: 'frightened' });
    expect(me.effects.some(({ name }) => name === 'Spores')).toBe(true);
    const beats = washWithHolyWater(me);
    expect(beats).toEqual([expect.objectContaining({ is: 'condition', who: 'me', condition: 'poisoned', on: false })]);
    expect(me.effects.map(({ name }) => name)).toEqual(['x']);
  });
});

describe('the visage of a ghost, by the older rules', () => {
  /** What the ghost has one age that rolls so for its save, whose bonus is nought. */
  const agesBy = (face: number, over: Partial<Creature> = {}): number[] => {
    const battle = battleOf(
      [
        ['foe', rulesShelf('5.1').monster('ghost'), 5, 1],
        ['me', dummy({ scores: [10, 10, 10, 10, 10, 10], saves: [0, 0, 0, 0, 0, 0], ...over }), 7, 1],
      ],
      { edition: '5.1', ground: openGround(COLS, 3) }
    );
    const [ghost, me] = [fighterIn(battle, 'foe'), fighterIn(battle, 'me')];
    const visage = handUsesOf(battle, ghost).find(({ name }) => name === 'Horrifying Visage')!;
    const beats = doByHand(battle, ghost, { key: visage.key, at: ghost.at }, rolls([face, 20], [3, 4])) ?? [];
    const told = beats.flatMap((beat) => (beat.is === 'ages' ? [beat.years] : []));
    expect(me.effects.flatMap(({ aged }) => (aged ? [aged] : []))).toEqual(told);
    return told;
  };

  it('puts ten years on for each pip where the save fails by five or more, but not on what never ages', () => {
    expect([agesBy(8), agesBy(9)]).toEqual([[30], []]);
    expect(agesBy(8, { traits: [{ name: 'x', text: '', ageless: true }] })).toEqual([]);
  });
});

describe('a giant rat that has a disease, by the older rules', () => {
  /** Somebody a rat of a kind has bitten, who rolls so for the save of that, with others about who may heal it. */
  const bittenBy = (kind: string, face = 1): { battle: Battle; me: Fighter } => {
    const { monster, spells } = rulesShelf('5.1');
    const battle = battleOf(
      [
        ['foe', inVariant(monster('giant-rat'), kind, spells), 5, 1],
        ['me', dummy({ hp: 40, scores: [10, 10, 10, 10, 10, 10], saves: [0, 0, 0, 0, 0, 0] }), 6, 1],
      ],
      { edition: '5.1', ground: openGround(COLS, 3) }
    );
    const [rat, me] = [fighterIn(battle, 'foe'), fighterIn(battle, 'me')];
    const bite = handUsesOf(battle, rat).find(({ name }) => name === 'Bite')!;
    doByHand(battle, rat, { key: bite.key, targets: ['me'] }, rolls([19, 20], [4, 4], [face, 20]));
    return { battle, me };
  };
  const isIll = ({ effects }: Fighter): boolean => effects.some(({ ails }) => ails === 'disease');

  it('is one of two kinds, and gives it to whoever fails the save for its bite, where it is of that one', () => {
    expect(
      rulesShelf('5.1')
        .monster('giant-rat')
        .variants?.map(({ id }) => id)
    ).toEqual(['healthy', 'diseased']);
    expect(['healthy', 'diseased'].map((kind) => isIll(bittenBy(kind).me))).toEqual([false, true]);
    expect([isIll(bittenBy('diseased', 9).me), isIll(bittenBy('diseased', 10).me)]).toEqual([true, false]);
  });

  it('has them regain hit points by nothing but magic, neither by a rest nor by their own vigour', () => {
    const { battle, me } = bittenBy('diseased');
    const mended = (name: string): number => {
      const before = me.hp;
      heal(battle, me, 3, name);
      return me.hp - before;
    };
    me.hp = 20;
    expect([mended('Second Wind'), mended('cure-wounds'), mended('potion-of-healing')]).toEqual([0, 3, 3]);
    expect(isPastHealing(me)).toBe(false);
    me.hp = 20;
    restShort(me, () => 0.99);
    expect([me.hp, me.used[HIT_DICE] ?? 0]).toEqual([20, 0]);
    restLong(me, '5.1');
    expect(me.hp).toBe(20);
  });

  it('wastes 1d6 of the most they have each day, which kills them at nought, till the disease is cured', () => {
    const { battle, me } = bittenBy('diseased');
    const most = me.maxHp;
    wearBetweenFights(battle, 14400, rolls([4, 6]));
    expect(me.maxHp).toBe(most - 4);
    wearBetweenFights(battle, 14400 * 20, () => 0.99);
    expect(me.dead).toBe(true);
    const cured = bittenBy('diseased');
    expect(cured.me.effects.filter(({ ails }) => ails === 'disease').map(({ until }) => until)).toEqual(['cured']);
  });
});

describe('a gelatinous cube nobody has made out, by the older rules', () => {
  const walkedInto = (passivePerception: number): { battle: Battle; beats: Beat[] } => {
    const battle = battleOf(
      [
        ['foe', rulesShelf('5.1').monster('gelatinous-cube'), 6, 0],
        ['me', dummy({ hp: 300, passivePerception, speed: { walk: 60 } }), 3, 1],
      ],
      { edition: '5.1', ground: openGround(COLS, 3) }
    );
    const me = fighterIn(battle, 'me');
    beginTurn(battle, me, rolls());
    const beats = walk(battle, me, [at(3), at(4), at(5), at(6), at(7)], 60, rolls([20, 20], [20, 20]));
    return { battle, beats };
  };
  const isStartled = (beats: readonly Beat[]): boolean => beats.some(({ is }) => is === 'startled');

  it('takes whoever walks into it by surprise, whose turn is over with that', () => {
    const { battle, beats } = walkedInto(10);
    const me = fighterIn(battle, 'me');
    expect([isStartled(beats), me.spent.action, me.reacted]).toEqual([true, true, true]);
    expect(isSurprised(me)).toBe(true);
    endTurn(battle, me, rolls());
    expect(isSurprised(me)).toBe(false);
  });

  it('does nothing of the kind to one that knew it to be there', () => {
    expect(isStartled(walkedInto(15).beats)).toBe(false);
  });
});
