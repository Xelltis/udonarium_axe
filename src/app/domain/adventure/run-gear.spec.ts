import {
  afterFocus,
  attune,
  attunedTo,
  attuningBar,
  countOf,
  cursedBy,
  focusBar,
  focusChoices,
  focused,
  focusOf,
  focusOfItsOwn,
  foundInto,
  gearAtWork,
  gearIdle,
  goneFrom,
  isStuck,
  learned,
  learntBy,
  lostFrom,
  parted,
  putAway,
  renamed,
  strip,
  uncursed,
  underCurse,
  wear,
  wearingBar,
  withApart,
  withLearnt,
} from '@axe/domain/adventure/run-gear';
import type { RunPouch } from '@axe/domain/adventure/run-pouch';
import { readRunPouch } from '@axe/domain/adventure/run-pouch';
import type { GearBook } from '@axe/domain/rules5e/gear-kit';
import { asUnknown } from '@axe/domain/rules5e/item-names';
import { asOnlyWeapon } from '@axe/domain/rules5e/item-stores';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { blowOfItem, itemOfBlow } from '@axe/domain/rules5e/weapons';
import { withHouseGear } from '@axe/testing/house-gear';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { dummy, rolls } from '@axe/testing/rules5e-fights';

const E: RulesEdition = '5.2.1';
const EMPTY: RunPouch = { gold: 0, items: {}, worn: {} };
const CLOAK = 'cloak-of-protection';
const RING = 'ring-of-protection';
const WAND = 'wand-of-fireballs';
const BOOTS = 'boots-of-elvenkind';

/** Something plain of a test's own to wear. */
const plain = (more: Partial<GearBook> = {}): GearBook => ({
  name: 'Plain Thing',
  rarity: ['rare'],
  where: 'neck',
  suits: () => true,
  does: (creature) => ({ ...creature, ac: creature.ac + 1 }),
  ...more,
});

withHouseGear({
  'clinging-collar': plain({
    curse: { byWearing: true, clings: true, does: (creature) => ({ ...creature, ac: creature.ac - 5 }) },
  }),
  'grim-pendant': plain({ attuned: ['5.1', '5.2.1'], curse: { clings: true } }),
  'open-secret': plain({ curse: { tellsItself: true } }),
  'false-ring': plain({ where: 'ring', guise: RING, foolsSpells: true, curse: { tellsItself: true } }),
  'spare-pendant': plain(),
  'loose-hood': plain({ where: 'head', curse: { byWearing: true } }),
});

const wizard = heroOf('wizard', 5);
const fighter = heroOf('fighter', 5);

/** The pouch once somebody has put on several things out of it, one after another. */
function dressed(pouch: RunPouch, mark: string, ...ids: string[]): RunPouch {
  return ids.reduce((now, id) => wear(now, mark, id, E)?.pouch ?? now, pouch);
}

describe('what somebody of a party has on them', () => {
  it('goes by all they wear, in a pouch of before anybody was attuned to anything', () => {
    const old: RunPouch = { ...EMPTY, worn: { me: [CLOAK, BOOTS, RING] } };
    expect(attunedTo(old, 'me', E)).toEqual([CLOAK, RING]);
    expect(attunedTo(old, 'you', E)).toEqual([]);
    expect(gearAtWork(old, 'me', E)).toEqual([CLOAK, BOOTS, RING]);
    expect(gearIdle(old, E)).toEqual({});
    const parting = parted(old, 'me', CLOAK, E);
    expect(parting.attuned).toEqual({ me: [RING] });
    expect(gearIdle(parting, E)).toEqual({ me: [CLOAK] });
  });

  it('is of use to them where they are attuned to it, or where it asks for none of that and is known', () => {
    const pouch: RunPouch = { ...EMPTY, worn: { me: [CLOAK, BOOTS, `?${RING}`] }, attuned: {} };
    expect(gearAtWork(pouch, 'me', E)).toEqual([BOOTS]);
    expect(gearIdle(pouch, E)).toEqual({ me: [CLOAK, `?${RING}`] });
    expect(gearAtWork({ ...pouch, attuned: { me: [CLOAK] } }, 'me', E)).toEqual([CLOAK, BOOTS]);
    expect(gearAtWork({ ...pouch, attuned: { me: [WAND] } }, 'me', E)).toEqual([BOOTS]);
  });

  it('is a plain weapon to them where nobody knows its magic, or they are not attuned to it where it asks for that', () => {
    const [brand, sword] = ['frost-brand/Longsword', 'weapon-1/Longsword'];
    const pouch: RunPouch = { ...EMPTY, worn: { me: [brand, `?${sword}`, `?${RING}`] }, attuned: {} };
    expect(gearAtWork(pouch, 'me', E)).toEqual([asOnlyWeapon(brand), asOnlyWeapon(`?${sword}`)]);
    expect(gearIdle(pouch, E)).toEqual({ me: [brand, `?${sword}`, `?${RING}`] });
    expect(gearAtWork({ ...pouch, attuned: { me: [brand] } }, 'me', E)[0]).toBe(brand);
    const armed = withGear(fighter, gearAtWork(pouch, 'me', E), E);
    const blows = (armed.actions ?? []).filter(({ name }) => itemOfBlow(name) !== undefined);
    expect(new Set(blows.map(({ name }) => name))).toEqual(new Set([brand, `?${sword}`].map(blowOfItem)));
    expect(blows.every((one) => one.kind === 'attack' && !one.magical)).toBe(true);
  });

  it('is put on with what was in its place lying in the pouch, as it stood', () => {
    const state = { [WAND]: { used: 2 } };
    const pouch: RunPouch = { ...EMPTY, items: { 'cloak-of-elvenkind': 1 }, worn: { me: [CLOAK, BOOTS] } };
    const on = wear(pouch, 'me', 'cloak-of-elvenkind', E, (id) => (id === CLOAK ? state : undefined));
    expect(on?.pouch).toEqual({
      ...EMPTY,
      items: { [CLOAK]: 1 },
      worn: { me: [BOOTS, 'cloak-of-elvenkind'] },
      attuned: { me: [CLOAK] },
      kept: { [CLOAK]: [state] },
    });
    expect(on?.state).toBeUndefined();
    expect(wear(pouch, 'me', RING, E)).toBeNull();
  });

  it('is the fullest of those of its name in the pouch, and stands as that did', () => {
    const [spent, fuller] = [6, 2].map((used) => ({ [WAND]: { used } }));
    const pouch: RunPouch = { ...EMPTY, items: { [WAND]: 3 }, kept: { [WAND]: [spent, fuller] } };
    const first = wear(pouch, 'me', WAND, E);
    expect([first?.state, first?.pouch.kept]).toEqual([undefined, { [WAND]: [spent, fuller] }]);
    const second = wear(first?.pouch ?? EMPTY, 'you', WAND, E);
    expect([second?.state, second?.pouch.kept]).toEqual([fuller, { [WAND]: [spent] }]);
    const third = wear(second?.pouch ?? EMPTY, 'her', WAND, E);
    expect([third?.state, third?.pouch.kept, third?.pouch.items]).toEqual([spent, undefined, {}]);
  });

  it('is taken off into the pouch as it stands, and they are still attuned to it', () => {
    const pouch: RunPouch = { ...EMPTY, worn: { me: [CLOAK] }, attuned: { me: [CLOAK] } };
    expect(strip(pouch, 'me', CLOAK, E)).toEqual({ ...EMPTY, items: { [CLOAK]: 1 }, attuned: { me: [CLOAK] } });
    const spent = { [CLOAK]: { used: 1 } };
    expect(strip(pouch, 'me', CLOAK, E, spent)?.kept).toEqual({ [CLOAK]: [spent] });
    expect(strip(pouch, 'me', RING, E)).toBeNull();
  });

  it('may not be put on where it is of no use to them or on them already, but where nobody knows what it is', () => {
    const pouch: RunPouch = { ...EMPTY, worn: { me: [CLOAK] } };
    const barOf = (id: string): string | null => wearingBar(pouch, 'me', fighter, id, E);
    const ids = [CLOAK, RING, WAND, `?${WAND}`, 'holy-avenger/Longsword', 'potion-of-healing', '?no-such-thing'];
    expect(ids.map(barOf)).toEqual(['worn', null, 'unsuited', null, null, 'unsuited', 'unsuited']);
    expect(wearingBar(pouch, 'me', wizard, WAND, E)).toBeNull();
  });
});

describe('being attuned to things', () => {
  it('is to no more than three of them, no two of a name, and to none nobody knows', () => {
    const pouch: RunPouch = {
      ...EMPTY,
      items: { [WAND]: 1, 'wand-of-web': 1, [CLOAK]: 2, [`?${RING}`]: 1, [BOOTS]: 1 },
      attuned: { me: [CLOAK] },
    };
    const barOf = (now: RunPouch, id: string, who = wizard): string | null => attuningBar(now, 'me', who, id, E);
    expect(barOf(pouch, WAND)).toBeNull();
    expect(barOf(pouch, CLOAK)).toBe('copy');
    expect(barOf(pouch, `?${RING}`)).toBe('unknown');
    expect(barOf(pouch, BOOTS)).toBe('unsuited');
    expect(barOf(pouch, WAND, fighter)).toBe('unsuited');
    const full: RunPouch = { ...pouch, attuned: { me: [CLOAK, 'wand-of-web', RING] } };
    expect(barOf(full, WAND)).toBe('attuned');
    const thief = heroOf('rogue', 13);
    expect([barOf(full, 'amulet-of-health', thief), barOf(full, 'amulet-of-health')]).toEqual([null, 'attuned']);
  });

  it('goes by what they are of themselves, whatever they have on', () => {
    const geared = withGear(wizard, [CLOAK], E);
    expect(attuningBar(EMPTY, 'me', geared, WAND, E)).toBeNull();
    expect(attuningBar(EMPTY, 'me', withGear(fighter, ['circlet-of-blasting'], E), WAND, E)).toBe('unsuited');
  });

  it('may be by what else they are attuned to, where its book has it so', () => {
    const THROWER = 'dwarven-thrower/Warhammer';
    const human = heroOf('fighter', 5);
    const barOf = (attuned: string[], edition: RulesEdition, who = human): string | null =>
      attuningBar({ ...EMPTY, attuned: { me: attuned } }, 'me', who, THROWER, edition);
    expect([barOf([], E), barOf(['belt-of-dwarvenkind'], E)]).toEqual(['unsuited', null]);
    const dwarf = { ...human, tags: ['dwarf'] };
    expect([barOf(['belt-of-dwarvenkind'], '5.1'), barOf([], '5.1', dwarf)]).toEqual(['unsuited', null]);
  });

  it('is over for whoever was so to the one there is of it before, and to none of them where there is another', () => {
    const one: RunPouch = { ...EMPTY, items: { [RING]: 1 }, attuned: { me: [CLOAK, RING] } };
    expect(attune(one, 'you', RING, E).attuned).toEqual({ me: [CLOAK], you: [RING] });
    const two: RunPouch = { ...one, worn: { me: [RING] } };
    expect(countOf(two, RING)).toBe(2);
    expect(attune(two, 'you', RING, E).attuned).toEqual({ me: [CLOAK, RING], you: [RING] });
  });

  it('is told of as lost once the party has none of it, and is over as it is gone for good', () => {
    const pouch: RunPouch = {
      ...EMPTY,
      worn: { me: [CLOAK] },
      attuned: { me: [CLOAK, RING] },
      apart: { me: { [RING]: 9, [CLOAK]: 5 } },
    };
    expect(lostFrom(pouch)).toEqual([{ mark: 'me', id: RING }]);
    expect(goneFrom(pouch, 'me', CLOAK, E)).toEqual({
      ...EMPTY,
      attuned: { me: [RING] },
      apart: { me: { [RING]: 9 } },
    });
    expect(goneFrom(pouch, 'you', CLOAK, E)).toBe(pouch);
    expect(withApart(pouch, 'me', {})).toEqual({ ...EMPTY, worn: pouch.worn, attuned: pouch.attuned });
  });
});

describe('something with a curse on it', () => {
  it('takes hold as it is put on where its book has it so, and is known with that', () => {
    const pouch = dressed({ ...EMPTY, items: { '?clinging-collar': 1, 'spare-pendant': 1 } }, 'me', '?clinging-collar');
    expect(pouch.worn).toEqual({ me: ['clinging-collar'] });
    expect(cursedBy(pouch, 'me')).toEqual(['clinging-collar']);
    expect(gearAtWork(pouch, 'me', E)).toEqual(['clinging-collar', 'clinging-collar:curse']);
    expect(withGear(wizard, gearAtWork(pouch, 'me', E), E).ac).toBe(wizard.ac - 4);
    expect([isStuck(pouch, 'me', 'clinging-collar'), isStuck(pouch, 'you', 'clinging-collar')]).toEqual([true, false]);
    expect(strip(pouch, 'me', 'clinging-collar', E)).toBeNull();
    expect(wearingBar(pouch, 'me', wizard, 'spare-pendant', E)).toBe('stuck');
    expect(wearingBar(pouch, 'me', wizard, BOOTS, E)).toBeNull();
    const loose = dressed({ ...EMPTY, items: { 'loose-hood': 1 } }, 'me', 'loose-hood');
    expect([cursedBy(loose, 'me'), isStuck(loose, 'me', 'loose-hood')]).toEqual([['loose-hood'], false]);
  });

  it('takes hold as they are attuned to it otherwise, and lets go of nobody that parts with it', () => {
    const on = dressed({ ...EMPTY, items: { '~grim-pendant': 1 } }, 'me', '~grim-pendant');
    expect(cursedBy(on, 'me')).toEqual([]);
    const held = attune(on, 'me', '~grim-pendant', E);
    expect([held.worn, held.attuned, held.cursed]).toEqual([
      { me: ['grim-pendant'] },
      { me: ['grim-pendant'] },
      { me: ['grim-pendant'] },
    ]);
    expect(focusBar(held, 'me', wizard, { id: 'grim-pendant', to: 'part' }, E)).toBe('stuck');
  });

  it('goes on being so once it has let go of them, with their attunement to it over', () => {
    const held = attune(
      dressed({ ...EMPTY, items: { 'grim-pendant': 1 } }, 'me', 'grim-pendant'),
      'me',
      'grim-pendant',
      E
    );
    const free = uncursed(held, 'me', 'grim-pendant', E);
    expect([free.cursed, free.attuned, free.worn]).toEqual([undefined, {}, { me: ['grim-pendant'] }]);
    expect(strip(free, 'me', 'grim-pendant', E)?.items).toEqual({ 'grim-pendant': 1 });
    expect(cursedBy(attune(free, 'me', 'grim-pendant', E), 'me')).toEqual(['grim-pendant']);
  });

  it('is under no curse of what has none', () => {
    const pouch: RunPouch = { ...EMPTY, worn: { me: [CLOAK] } };
    expect(underCurse(pouch, 'me', CLOAK)).toBe(pouch);
  });

  it('keeps hold of them once it is gone from them, and they so of their attunement', () => {
    const held = attune(
      dressed({ ...EMPTY, items: { 'grim-pendant': 1 } }, 'me', 'grim-pendant'),
      'me',
      'grim-pendant',
      E
    );
    const gone = goneFrom(held, 'me', 'grim-pendant', E);
    expect([gone.worn, gone.cursed, gone.attuned]).toEqual([{}, { me: ['grim-pendant'] }, { me: ['grim-pendant'] }]);
  });
});

describe('what the party knows of what it has', () => {
  it('is all there is to it, or that alone which does not tell of its curse', () => {
    const items = { '?clinging-collar': 1, '?open-secret': 1, '?false-ring': 1, [`?${CLOAK}`]: 1 };
    const pouch: RunPouch = { ...EMPTY, items };
    const known = (by: 'study' | 'spell' | 'trial'): string[] =>
      Object.keys(Object.keys(items).reduce((now, id) => learned(now, id, by), pouch).items);
    expect(known('study')).toEqual(['~clinging-collar', '~open-secret', '~false-ring', CLOAK]);
    expect(known('trial')).toEqual(known('study'));
    expect(known('spell')).toEqual(['~clinging-collar', 'open-secret', '~false-ring', CLOAK]);
  });

  it('is written over wherever the name stood, with those of the new name that were there', () => {
    const state = { [CLOAK]: { used: 1 } };
    const pouch: RunPouch = {
      ...EMPTY,
      items: { [`?${CLOAK}`]: 2, [CLOAK]: 1 },
      worn: { me: [`?${CLOAK}`], you: [RING] },
      attuned: { me: [`?${CLOAK}`] },
      cursed: { me: [`?${CLOAK}`] },
      kept: { [CLOAK]: [state], [`?${CLOAK}`]: [state] },
      focus: { me: { id: `?${CLOAK}`, to: 'learn' }, you: { id: RING, to: 'part' } },
    };
    expect(renamed(pouch, `?${CLOAK}`, CLOAK)).toEqual({
      ...EMPTY,
      items: { [CLOAK]: 3 },
      worn: { me: [CLOAK], you: [RING] },
      attuned: { me: [CLOAK] },
      cursed: { me: [CLOAK] },
      kept: { [CLOAK]: [state, state] },
      focus: { you: { id: RING, to: 'part' } },
    });
    expect(renamed(pouch, CLOAK, CLOAK)).toBe(pouch);
  });
});

describe('a short rest given to one thing', () => {
  const pouch: RunPouch = {
    ...EMPTY,
    items: { [WAND]: 1, [`?${RING}`]: 1, 'potion-of-healing': 1 },
    worn: { me: [CLOAK, BOOTS] },
    attuned: { me: [CLOAK] },
  };

  it('may be to be attuned to it, to learn what it is, or to be so no longer, of what they have at hand', () => {
    expect(focusChoices(pouch, 'me', wizard, E)).toEqual([
      { id: WAND, to: 'attune' },
      { id: `?${RING}`, to: 'learn' },
      { id: CLOAK, to: 'part' },
    ]);
    expect(focusChoices(pouch, 'you', fighter, E)).toEqual([{ id: `?${RING}`, to: 'learn' }]);
    const barOf = (id: string, to: 'attune' | 'learn' | 'part'): string | null =>
      focusBar({ ...pouch, items: { ...pouch.items, '?no-such-thing': 1 } }, 'you', fighter, { id, to }, E);
    expect([barOf(CLOAK, 'attune'), barOf(CLOAK, 'part'), barOf('?no-such-thing', 'learn')]).toEqual([
      'unsuited',
      'unsuited',
      'unsuited',
    ]);
  });

  it('is written down till it is over, one thing for each', () => {
    const asked = focused(pouch, 'me', { id: WAND, to: 'attune' });
    expect(focusOf(asked, 'me')).toEqual({ id: WAND, to: 'attune' });
    expect(focusOf(asked, 'you')).toBeUndefined();
    const other = focused(asked, 'me', { id: CLOAK, to: 'part' });
    expect(focusOf(other, 'me')).toEqual({ id: CLOAK, to: 'part' });
    expect(focused(other, 'me', null)).toEqual(pouch);
  });

  it('brings that about for each that had the rest, and is let go of where it can no longer', () => {
    let asked = focused(pouch, 'me', { id: WAND, to: 'attune' });
    asked = focused(asked, 'you', { id: `?${RING}`, to: 'learn' });
    asked = focused(asked, 'her', { id: WAND, to: 'attune' });
    asked = focused(asked, 'him', { id: CLOAK, to: 'part' });
    const rested = [
      { mark: 'me', creature: wizard },
      { mark: 'you', creature: fighter },
      { mark: 'her', creature: fighter },
      { mark: 'nobody', creature: fighter },
    ];
    const { pouch: after, done } = afterFocus(asked, rested, E);
    expect(done).toEqual([
      { mark: 'me', id: WAND, to: 'attune', isCursed: false },
      { mark: 'you', id: RING, to: 'learn', isCursed: false },
    ]);
    expect(after.focus).toEqual({ him: { id: CLOAK, to: 'part' } });
    expect([after.attuned, after.items]).toEqual([
      { me: [CLOAK, WAND] },
      { [WAND]: 1, 'potion-of-healing': 1, [RING]: 1 },
    ]);
    const over = afterFocus(focused(after, 'me', { id: CLOAK, to: 'part' }), rested, E);
    expect(over.pouch.attuned).toEqual({ me: [WAND] });
    expect(over.done).toEqual([{ mark: 'me', id: CLOAK, to: 'part', isCursed: false }]);
  });

  it('tells of the curse that came of being attuned to it', () => {
    const cursed: RunPouch = {
      ...EMPTY,
      items: { '~grim-pendant': 1 },
      focus: { me: { id: '~grim-pendant', to: 'attune' } },
    };
    const { pouch: after, done } = afterFocus(cursed, [{ mark: 'me', creature: wizard }], E);
    expect(done).toEqual([{ mark: 'me', id: '~grim-pendant', to: 'attune', isCursed: true }]);
    expect(cursedBy(after, 'me')).toEqual(['grim-pendant']);
    const another = focused({ ...after, items: { '?grim-pendant': 1 } }, 'me', { id: '?grim-pendant', to: 'learn' });
    expect(afterFocus(another, [{ mark: 'me', creature: wizard }], E).done).toEqual([
      { mark: 'me', id: '~grim-pendant', to: 'learn', isCursed: false },
    ]);
  });

  it('is given of their own accord to what they wear and have room for, and else to what none of the others is at', () => {
    const bare: RunPouch = { ...pouch, attuned: {}, worn: { me: [CLOAK, `?${BOOTS}`] } };
    expect(focusOfItsOwn(bare, 'me', wizard, E)).toEqual({ id: CLOAK, to: 'attune' });
    const next = { ...bare, attuned: { me: [CLOAK] } };
    expect(focusOfItsOwn(next, 'me', wizard, E)).toEqual({ id: `?${BOOTS}`, to: 'learn' });
    expect(focusOfItsOwn(next, 'you', wizard, E)).toEqual({ id: `?${RING}`, to: 'learn' });
    const taken = focused(next, 'me', { id: `?${RING}`, to: 'learn' });
    expect(focusOfItsOwn(taken, 'you', wizard, E)).toBeUndefined();
  });
});

describe('something put away', () => {
  it('is one more of its name, with how it stands where it is less than new', () => {
    const state = { [WAND]: { used: 1 } };
    const once = putAway(EMPTY, WAND, state);
    expect(putAway(once, WAND, undefined)).toEqual({ ...EMPTY, items: { [WAND]: 2 }, kept: { [WAND]: [state] } });
    expect(putAway(once, WAND, state).kept).toEqual({ [WAND]: [state, state] });
  });

  it('may be a weapon somebody has several of on them, each put on and taken off by itself', () => {
    const [axe, stealer] = ['weapon-1/Handaxe', 'nine-lives-stealer/Longsword'];
    const pouch: RunPouch = { ...EMPTY, items: { [axe]: 2, [stealer]: 1 }, worn: { me: [stealer] } };
    const armed = heroOf('fighter', 5, E, {});
    const first = wear(pouch, 'me', axe, E)!.pouch;
    expect([wearingBar(first, 'me', armed, axe, E), wearingBar(first, 'me', armed, stealer, E)]).toEqual([
      null,
      'worn',
    ]);
    const both = wear(first, 'me', axe, E)!.pouch;
    expect([both.items, both.worn.me]).toEqual([{ [stealer]: 1 }, [stealer, axe, axe]]);
    expect(strip(both, 'me', axe, E)).toMatchObject({ items: { [axe]: 1 }, worn: { me: [stealer, axe] } });
    expect(goneFrom(both, 'me', axe, E)).toMatchObject({ items: { [stealer]: 1 }, worn: { me: [stealer, axe] } });
  });

  it('is in the pouch as it is found, with what the dice leave of it, known or not', () => {
    const stealer = 'nine-lives-stealer/Longsword';
    const loot = { gold: 7, items: [CLOAK, stealer, asUnknown(stealer)] };
    const pouch = foundInto({ ...EMPTY, gold: 3 }, loot, '5.1', rolls([3, 8], [8, 8]));
    expect(pouch).toEqual({
      ...EMPTY,
      gold: 10,
      items: { [CLOAK]: 1, [stealer]: 1, [asUnknown(stealer)]: 1 },
      kept: { [stealer]: [{ [stealer]: { used: 5 } }] },
    });
  });
});

describe('what one of the party has for good', () => {
  it('is on them whatever they wear, twice where they have it twice, and is read back with the rest', () => {
    const once = withLearnt(readRunPouch('{}'), 'me', 'gift-of-the-star/str');
    const twice = withLearnt(once, 'me', 'gift-of-the-star/str');
    expect(gearAtWork(twice, 'me', '5.1')).toEqual(['gift-of-the-star/str', 'gift-of-the-star/str']);
    expect(gearAtWork(twice, 'other', '5.1')).toEqual([]);
    expect(learntBy(readRunPouch(JSON.stringify(twice)), 'me')).toHaveLength(2);
    const { scores } = withGear(dummy(), gearAtWork(twice, 'me', '5.1'), '5.1');
    expect(scores[0] - dummy().scores[0]).toBe(4);
  });
});
