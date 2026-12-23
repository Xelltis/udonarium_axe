import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { grant, hurt } from '@axe/domain/rules5e/harm';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const RELENTLESS = 'Relentless Rage';
const ENDURANCE = 'Relentless Endurance';

/** A barbarian of a level in a fight with a foe beside it, raging or not. */
function barbarian(edition: RulesEdition, level: number, raging: boolean): { battle: Battle; me: Fighter } {
  const battle = battleOf(
    [
      ['me', adventurerOf('barbarian', level, edition), 5, 5],
      ['foe', dummy(), 6, 5],
    ],
    { edition }
  );
  const me = fighterIn(battle, 'me');
  if (raging) grant(battle, me, { rage: { endsUnder: 'unconscious' } }, { name: 'Rage', by: 'me', turns: 10 }, rolls());
  return { battle, me };
}

/** So much damage of a kind nothing resists, dealt by the foe, the die of a save coming up as given. */
const deal = ({ battle, me }: { battle: Battle; me: Fighter }, amount: number, ...faces: number[]): Beat[] =>
  hurt(
    battle,
    me,
    [{ type: 'force', amount }],
    { name: 'Blow', by: 'foe' },
    rolls(...faces.map((face): [number, number] => [face, 20]))
  );
const saves = (beats: readonly Beat[]): [number, boolean][] =>
  beats.flatMap((beat): [number, boolean][] => (beat.is === 'save' ? [[beat.dc, beat.made]] : []));
const held = (beats: readonly Beat[]): string[] => beats.flatMap((beat) => (beat.is === 'endures' ? [beat.name] : []));

describe('what keeps an orc on its feet', () => {
  it.each(['5.2.1', '5.1'] as const)('leaves it a hit point once between two long rests, by %s', (edition) => {
    const at = barbarian(edition, 3, false);
    expect(held(deal(at, at.me.hp + 5))).toEqual([ENDURANCE]);
    expect(at.me.hp).toBe(1);
    expect(held(deal(at, 5))).toEqual([]);
    expect(at.me.hp).toBe(0);
    at.me.hp = 1;
    restShort(at.me, rolls());
    expect(held(deal(at, at.me.hp))).toEqual([]);
    at.me.hp = 1;
    restLong(at.me, edition);
    expect(held(deal(at, at.me.hp))).toEqual([ENDURANCE]);
  });

  it('is its own to use or to keep, the saving of a rage and what it is born with asked one after the other', () => {
    const falls = (...picks: string[]) =>
      askedThrough(
        () => barbarian('5.2.1', 11, true).battle,
        (battle) => deal({ battle, me: fighterIn(battle, 'me') }, fighterIn(battle, 'me').hp, 20),
        rolls(),
        picks
      );
    const keeps = falls(PASS, PASS);
    expect(keeps.asked.map(({ about }) => about)).toEqual([
      { is: 'falls', who: 'me', name: RELENTLESS },
      { is: 'falls', who: 'me', name: ENDURANCE },
    ]);
    expect(fighterIn(keeps.battle, 'me')).toMatchObject({ hp: 0, used: {} });
    expect(held(falls(PASS, ENDURANCE).done)).toEqual([ENDURANCE]);
    const rages = falls(RELENTLESS);
    expect([rages.asked.length, held(rages.done)]).toEqual([1, [RELENTLESS]]);
  });

  it('does nothing for one killed outright', () => {
    const at = barbarian('5.2.1', 3, false);
    expect(held(deal(at, at.me.hp + at.me.maxHp))).toEqual([]);
    expect(at.me.dead).toBe(true);
    const spared = barbarian('5.2.1', 3, false);
    expect(held(deal(spared, spared.me.hp + spared.me.maxHp - 1))).toEqual([ENDURANCE]);
  });

  it('holds against hit points lost as well as against damage', () => {
    const { battle, me } = barbarian('5.1', 3, false);
    hurt(battle, me, [{ type: 'psychic', amount: me.hp }], { name: 'Breath', loss: true, drops: true }, rolls());
    expect(me.hp).toBe(1);
  });
});

describe('a rage that keeps a barbarian on its feet', () => {
  it.each([
    ['5.2.1', 22],
    ['5.1', 1],
  ] as const)('asks a harder save each time, and leaves it by %s %i hit points', (edition, left) => {
    const at = barbarian(edition, 11, true);
    const first = deal(at, at.me.hp, 10);
    expect([held(first), saves(first), at.me.hp]).toEqual([[RELENTLESS], [[10, true]], left]);
    const second = deal(at, at.me.hp, 20);
    expect([held(second), saves(second)]).toEqual([[RELENTLESS], [[15, true]]]);
    const third = deal(at, at.me.hp, 1);
    expect([held(third), saves(third), at.me.hp]).toEqual([[ENDURANCE], [[20, false]], 1]);
    const last = deal(at, at.me.hp, 1);
    expect([held(last), saves(last), at.me.hp]).toEqual([[], [[25, false]], 0]);
  });

  it('asks the first save again after a short rest', () => {
    const at = barbarian('5.2.1', 11, true);
    deal(at, at.me.hp, 20);
    restShort(at.me, rolls());
    grant(at.battle, at.me, { rage: { endsUnder: 'unconscious' } }, { name: 'Rage', by: 'me', turns: 10 }, rolls());
    expect(saves(deal(at, at.me.hp, 20))).toEqual([[10, true]]);
  });

  it('does nothing for one that does not rage, or is killed outright', () => {
    const calm = barbarian('5.2.1', 11, false);
    expect(held(deal(calm, calm.me.hp, 20))).toEqual([ENDURANCE]);
    const slain = barbarian('5.2.1', 11, true);
    expect(held(deal(slain, slain.me.hp + slain.me.maxHp, 20))).toEqual([]);
  });
});
