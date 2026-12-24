import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Fighter } from '@axe/domain/rules5e/battle';
import {
  asChosen,
  changeSpell,
  pickOne,
  picksOpen,
  readAfresh,
  spellsAfresh,
  type SpellsOpen,
  writeAfresh,
} from '@axe/domain/rules5e/choosing-afresh';
import type { ChoiceMade, ClassPicks } from '@axe/domain/rules5e/class-choices';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import { strollInto } from '@axe/domain/rules5e/lasting-areas';
import { restLong, restShort } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition, SpellChanger } from '@axe/domain/rules5e/rules-data';
import { choicesFor, heroOf, warlockWith } from '@axe/testing/rules5e-adventurers';
import { battleOf, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const SEED = 'k2x9';

/** Somebody by itself on a floor with no fight on. */
function by(creature: Creature, edition: RulesEdition) {
  const battle = battleOf([['me', creature, 5, 5]], { edition });
  battle.spellOf = rulesShelf(edition).spellOf;
  return { battle, me: fighterIn(battle, 'me') };
}

const alone = (role: AdventurerRole, level: number, edition: RulesEdition = '5.2.1') =>
  by(heroOf(role, level, edition, {}, SEED), edition);

const asked = (
  role: AdventurerRole,
  level: number,
  edition: RulesEdition = '5.2.1',
  picks: ClassPicks = {}
): readonly ChoiceMade[] => choicesFor(role, level, edition, picks, SEED);
const valueOf = (choices: readonly ChoiceMade[], id: string): string | undefined =>
  choices.find((one) => one.id === id)?.value;
const readyOf = ({ creature }: Fighter): string[] =>
  (creature.actions ?? []).flatMap((one) => (one.kind === 'spells' ? one.spells.map(({ spell }) => spell) : []));

describe('what is chosen anew', () => {
  it('is asked for in writing', () => {
    for (const one of [
      { is: 'pick', id: 'hunters-prey', option: 'horde-breaker' },
      { is: 'spell', by: 'prepares', gone: 'bless', come: 'aid' },
      { is: 'name', who: 'a mark/of its own' },
      { is: 'copy', spell: 'alarm' },
      { is: 'settle' },
      { is: 'stay', days: 14 },
      { is: 'travel', country: 'forest', hours: 8 },
      { is: 'travel', country: 'arctic', hours: 1, road: true },
      { is: 'travel', country: 'hill', hours: 2, gallop: true },
      { is: 'travel', country: 'hill', hours: 2, road: true, gallop: true },
    ] as const) {
      expect(readAfresh(writeAfresh(one))).toEqual(one);
    }
    for (const other of [
      '',
      'pick/one',
      'spell/nobody/a/b',
      'spell/prepares/a',
      'name/',
      'copy',
      'settle/a',
      'stay',
      'stay/0',
      'stay/1.5',
      'stay/many',
      'travel/forest',
      'travel/forest/none',
      'travel/sea/4',
      'else/a/b',
    ]) {
      expect(readAfresh(other)).toBeNull();
    }
  });
});

describe('a feature chosen anew after a rest', () => {
  const ids = (me: Fighter, which = asked('ranger', 7)): string[] => picksOpen(me, which).map(({ id }) => id);

  it('may be as a rest ends, till the one who rested walks or a fight begins', () => {
    const { battle, me } = alone('ranger', 7);
    expect(ids(me)).toEqual([]);
    restShort(me, rolls());
    expect(ids(me)).toEqual(['hunters-prey', 'defensive-tactics']);
    strollInto(battle, [{ fighter: me, from: 0 }], rolls());
    expect(ids(me)).toEqual([]);
    restLong(me, battle.edition);
    expect(ids(me)).toEqual(['hunters-prey', 'defensive-tactics', 'mastered-1', 'mastered-2']);
    rollInitiative(battle, [me], [], rolls([10, 20]));
    expect(ids(me)).toEqual([]);
  });

  it('is never what the older rules have chosen once and for all', () => {
    const { battle, me } = alone('ranger', 7, '5.1');
    restLong(me, battle.edition);
    expect(ids(me, asked('ranger', 7, '5.1'))).toEqual([]);
    const fiend = alone('warlock', 10, '5.1');
    restShort(fiend.me, rolls());
    expect(ids(fiend.me, asked('warlock', 10, '5.1'))).toEqual(['fiendish-resilience']);
  });

  it('is what it was chosen to be, and nothing there is not', () => {
    const { me } = alone('ranger', 7);
    restShort(me, rolls());
    const which = asked('ranger', 7);
    const pick = (option: string, choices = which, said: ClassPicks = {}): ClassPicks | null =>
      pickOne(me, choices, said, { id: 'hunters-prey', option });
    expect([valueOf(which, 'hunters-prey'), valueOf(which, 'defensive-tactics')]).toEqual([
      'colossus-slayer',
      'escape-the-horde',
    ]);
    expect([pick('giant-killer'), pick('colossus-slayer')]).toEqual([null, null]);
    const picks = pick('horde-breaker', which, { 'fighting-style': 'archery' })!;
    expect(picks).toEqual({ 'fighting-style': 'archery', 'hunters-prey': 'horde-breaker' });
    expect(pick('colossus-slayer', asked('ranger', 7, '5.2.1', picks), picks)).toEqual({
      ...picks,
      'hunters-prey': 'colossus-slayer',
    });
  });

  it('is one of several choices of one thing, that one alone to think better of', () => {
    const { battle, me } = alone('druid', 4);
    restLong(me, battle.edition);
    const forms = (picks: ClassPicks = {}) =>
      picksOpen(me, asked('druid', 4, '5.2.1', picks)).filter(({ group }) => group === 'known-form');
    const [{ id, value, options }, second, ...more] = forms();
    expect([1, 2, ...more.map(({ nth }) => nth)]).toEqual([1, 2, ...more.map((_, at) => at + 3)]);
    expect(options).not.toContain(second.value);
    const other = options.find((one) => one !== value)!;
    const picks = pickOne(me, asked('druid', 4), {}, { id, option: other })!;
    expect(forms(picks)).toHaveLength(1);
    const back = pickOne(me, asked('druid', 4, '5.2.1', picks), picks, { id, option: value })!;
    expect(forms(back)).toHaveLength(more.length + 2);
  });
});

describe('what comes with a level', () => {
  const idsOf = (me: Fighter, choices: readonly ChoiceMade[]): string[] => picksOpen(me, choices).map(({ id }) => id);

  it('is open from the level somebody grew from on, and nothing of the levels before it', () => {
    const { me } = alone('rogue', 6);
    const choices = asked('rogue', 6);
    expect(idsOf(me, choices)).toEqual([]);
    me.grownFrom = 5;
    expect(idsOf(me, choices)).toEqual(['calling@6', 'hp@6', 'expertise@6.1', 'expertise@6.2']);
    me.grownFrom = 3;
    expect(idsOf(me, choices)).toEqual(expect.arrayContaining(['hp@4', 'grows@4', 'hp@5', 'hp@6']));
  });

  it('may be thought better of as often as one likes, and takes nothing from what a rest lets it change', () => {
    const { battle, me } = alone('druid', 4);
    restLong(me, battle.edition);
    me.grownFrom = 3;
    const picks = pickOne(me, asked('druid', 4), {}, { id: 'grows@4', option: 'alert' })!;
    expect(picks).toEqual({ 'grows@4': 'alert' });
    expect(me.afresh).toEqual({ after: 'longRest' });
    const again = pickOne(me, asked('druid', 4, '5.2.1', picks), picks, { id: 'grows@4', option: 'scores' })!;
    expect(again).toEqual({ 'grows@4': 'scores' });
  });

  it('is over with once a die was rolled for it', () => {
    const { me } = alone('rogue', 5);
    me.grownFrom = 4;
    expect(idsOf(me, asked('rogue', 5))).toEqual(['calling@5', 'hp@5']);
    const picks = pickOne(me, asked('rogue', 5), {}, { id: 'hp@5', option: 'rolled' })!;
    expect(idsOf(me, asked('rogue', 5, '5.2.1', picks))).toEqual(['calling@5']);
    expect(idsOf(me, asked('rogue', 5, '5.2.1', { hp: 'rolled' }))).toEqual(['calling@5']);
  });

  it('may be what is only drawn for another choice of its sort, and not what somebody said for one', () => {
    const { me } = alone('rogue', 6);
    me.grownFrom = 5;
    const optionsOf = (id: string, picks: ClassPicks = {}): readonly string[] =>
      picksOpen(me, asked('rogue', 6, '5.2.1', picks)).find((one) => one.id === id)!.options;
    const choices = asked('rogue', 6);
    const [first, second] = ['expertise@6.1', 'expertise@6.2'].map((id) => valueOf(choices, id)!);
    expect(optionsOf('expertise@6.1')).toEqual(expect.arrayContaining([first, second]));
    const picks = pickOne(me, choices, {}, { id: 'expertise@6.1', option: second })!;
    expect(valueOf(asked('rogue', 6, '5.2.1', picks), 'expertise@6.2')).not.toBe(second);
    expect(optionsOf('expertise@6.2', picks)).not.toContain(second);
  });

  it('is nothing another choice of its sort came to before', () => {
    const { me } = alone('druid', 4);
    me.grownFrom = 3;
    const [open] = picksOpen(me, asked('druid', 4)).filter(({ group }) => group === 'known-form');
    expect(open).toMatchObject({ id: 'known-form-5', from: 4, nth: 5, are: 'creatures', isGrown: true });
    expect(open.options).not.toContain('rat');
    expect(open.options).toContain('crocodile');
  });

  it('is never something that is only kept count of', () => {
    const { me } = alone('rogue', 20);
    me.grownFrom = 19;
    const choices = asked('rogue', 20);
    expect(choices.map(({ id }) => id)).toContain('feats-beyond');
    expect(idsOf(me, choices)).not.toContain('feats-beyond');
  });
});

describe('spells changed for others', () => {
  const open = ({ battle, me }: ReturnType<typeof alone>, by: SpellChanger): SpellsOpen | undefined =>
    spellsAfresh(battle, me).find((one) => one.by === by);
  const bys = ({ battle, me }: ReturnType<typeof alone>): SpellChanger[] =>
    spellsAfresh(battle, me).map(({ by }) => by);

  it('are those a cleric prepares, any of them after a long rest and none after a short one', () => {
    const one = alone('cleric', 5);
    const { battle, me } = one;
    restShort(me, rolls());
    expect(bys(one)).toEqual([]);
    restLong(me, battle.edition);
    const [first, second] = open(one, 'prepares')!.gone;
    const [come, next] = open(one, 'prepares')!.comeFor(first);
    expect(changeSpell(battle, me, { by: 'prepares' }, first, come)).toBe(0);
    expect(changeSpell(battle, me, { by: 'prepares' }, second, next)).toBe(0);
    expect(readyOf(me)).toEqual(expect.arrayContaining([come, next]));
    expect(readyOf(me)).not.toContain(first);
    expect(readyOf({ ...me, creature: asChosen(heroOf('cleric', 5, '5.2.1', {}, SEED), me, battle.spellOf) })).toEqual(
      readyOf(me)
    );
  });

  it('are no more than one for a paladin, that one to think better of or to have back', () => {
    const one = alone('paladin', 5);
    const { battle, me } = one;
    restLong(me, battle.edition);
    const [first, second] = open(one, 'prepares')!.gone;
    const [come, other] = open(one, 'prepares')!.comeFor(first);
    changeSpell(battle, me, { by: 'prepares' }, first, come);
    expect(open(one, 'prepares')!.gone).toEqual([come]);
    expect(changeSpell(battle, me, { by: 'prepares' }, second, other)).toBeNull();
    expect(changeSpell(battle, me, { by: 'prepares' }, come, other)).toBe(0);
    changeSpell(battle, me, { by: 'prepares' }, other, first);
    expect(open(one, 'prepares')!.gone).toContain(second);
    expect(me.readied).toBeUndefined();
  });

  it('take a minute of prayer for each level of each of them by the older rules, once', () => {
    const one = alone('cleric', 3, '5.1');
    const { battle, me } = one;
    restLong(me, battle.edition);
    const { gone, seconds, comeFor } = open(one, 'prepares')!;
    const levels = gone.reduce((sum, id) => sum + battle.spellOf(id)!.level, 0);
    expect(seconds).toBe(levels * 60);
    expect(changeSpell(battle, me, { by: 'prepares' }, gone[0], comeFor(gone[0])[0])).toBe(levels * 60);
    expect(open(one, 'prepares')!.seconds).toBe(0);
    restLong(me, battle.edition);
    expect(open(one, 'prepares')!.seconds).toBeGreaterThan(0);
  });

  it('are none of a sorcerer’s, who knows what it knows', () => {
    const one = alone('sorcerer', 5);
    restLong(one.me, one.battle.edition);
    expect(bys(one)).toEqual([]);
  });

  it('are of the book of a wizard alone, one of them after a short rest from the fifth level', () => {
    const one = alone('wizard', 5);
    restShort(one.me, rolls());
    expect(bys(one)).toEqual(['memorizes']);
    const casting = one.me.creature.actions!.find((each) => each.kind === 'spells' && each.inscribes);
    const book = casting?.kind === 'spells' ? casting.inscribes!.holds : [];
    const { gone, comeFor } = open(one, 'memorizes')!;
    expect(comeFor(gone[0]).length).toBeGreaterThan(0);
    expect(comeFor(gone[0]).every((id) => book.includes(id) && !readyOf(one.me).includes(id))).toBe(true);
    changeSpell(one.battle, one.me, { by: 'memorizes' }, gone[0], comeFor(gone[0])[0]);
    expect(open(one, 'memorizes')!.gone).toHaveLength(1);
    const younger = alone('wizard', 4);
    restShort(younger.me, rolls());
    expect(bys(younger)).toEqual([]);
    restLong(one.me, one.battle.edition);
    expect(bys(one)).toEqual(['prepares', 'cantrip', 'lineage']);
    const { gone: known, comeFor: taught } = open(one, 'cantrip')!;
    expect(taught(known[0]).every((id) => one.battle.spellOf(id)!.level === 0)).toBe(true);
  });

  it('are those a wizard has mastered: one after a long rest by the newer rules, by the older both for eight hours of study', () => {
    const newer = alone('wizard', 18);
    expect(bys(newer)).toEqual([]);
    restLong(newer.me, '5.2.1');
    const { gone, comeFor } = open(newer, 'masters')!;
    expect(gone.map((id) => newer.battle.spellOf(id)!.level)).toEqual([1, 2]);
    expect(comeFor(gone[1]).every((id) => newer.battle.spellOf(id)!.level === 2)).toBe(true);
    expect(comeFor(gone[1]).every((id) => newer.battle.spellOf(id)!.cast === 'action')).toBe(true);
    const older = alone('wizard', 18, '5.1');
    expect(bys(older)).toEqual(['masters']);
    const [one, two] = open(older, 'masters')!.gone;
    const change = (from: string): number | null =>
      changeSpell(older.battle, older.me, { by: 'masters' }, from, open(older, 'masters')!.comeFor(from)[0]);
    expect([change(one), change(two)]).toEqual([28_800, 0]);
    expect(older.me.afresh?.after).toBe('study');
  });

  it('are none without a book to tell what is in it, nor in the shape of something else', () => {
    const drawn = by(heroOf('wizard', 5), '5.2.1');
    restLong(drawn.me, '5.2.1');
    expect(bys(drawn)).not.toContain('prepares');
    const one = alone('druid', 5);
    restLong(one.me, one.battle.edition);
    expect(bys(one)).toEqual(['prepares']);
    one.me.unshaped = one.me.creature;
    expect(bys(one)).toEqual([]);
  });

  it('are what the book of shadows holds, after a rest of either kind', () => {
    const one = by(warlockWith('Pact of the Tome', 5), '5.2.1');
    const { me, battle } = one;
    const known = new Set(readyOf(me));
    restShort(me, rolls());
    expect(bys(one)).toEqual(['bookCantrips', 'bookRituals']);
    const { gone, comeFor } = open(one, 'bookRituals')!;
    expect([gone.length, gone.includes('find-familiar')]).toEqual([2, true]);
    expect(comeFor(gone[0]).every((id) => battle.spellOf(id)!.ritual && battle.spellOf(id)!.level === 1)).toBe(true);
    const cantrips = open(one, 'bookCantrips')!;
    expect(cantrips.gone).toHaveLength(3);
    for (const id of cantrips.gone) {
      const come = open(one, 'bookCantrips')!.comeFor(id)[0];
      expect(known.has(come)).toBe(false);
      expect(changeSpell(battle, me, { by: 'bookCantrips' }, id, come)).toBe(0);
    }
  });
});
