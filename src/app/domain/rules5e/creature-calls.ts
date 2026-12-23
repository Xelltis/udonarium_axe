import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';

/** The rounds of an hour, and of a day. */
const HOUR = 600;
const DAY = 24 * HOUR;

/** What all of these have in common: they are done as a spell of no level is, and are no spells. */
const CALL = { level: 0, school: 'conjuration', cast: 'action', notSpell: true, kind: 'summon', text: '' } as const;

/** How many of the chains about it a chain devil has come alive at the most. */
const MOST_CHAINS = 4;

/** So many chains coming alive, that go as whoever has them do so is not up and about any more. */
function chains(count: number): Pick<Spell, 'summon'> {
  return { summon: { ways: [{ count }], block: 'animated-chain', idle: true, tied: { up: true } } };
}

/** The chains about a chain devil, up to four of them, that come alive under its hand as long as it is up and about (5.1). */
const ANIMATE_CHAINS: Spell = {
  ...CALL,
  id: 'animate-chains',
  name: 'Animate Chains',
  range: 60,
  spotSeen: true,
  lasts: null,
  ...chains(MOST_CHAINS),
  ways: Array.from({ length: MOST_CHAINS }, (_, at) => MOST_CHAINS - at).map((count) => ({
    id: `chains-${count}`,
    ...chains(count),
  })),
};

/** The trees about a treant, that rise as it is itself for a day, as long as it lives and they are near it. */
const ANIMATE_TREES: Spell = {
  ...CALL,
  id: 'animate-trees',
  name: 'Animate Trees',
  range: 60,
  lasts: DAY,
  summon: {
    ways: [{ count: 2 }],
    block: 'animated-tree',
    outOf: 'trees',
    tied: { alive: true, within: 120 },
  },
};

/** The beasts a vampire calls, of the kind it says, that come a while after and stay an hour, or till it dies (5.1). */
const CHILDREN_OF_THE_NIGHT: Spell = {
  ...CALL,
  id: 'children-of-the-night',
  name: 'Children of the Night',
  range: 0,
  lasts: HOUR,
  summon: {
    ways: [
      { count: 5, dice: '2d4', ids: ['swarm-of-bats', 'swarm-of-rats'] },
      { count: 10, dice: '3d6', ids: ['wolf'], outdoors: true },
    ],
    picked: true,
    notInSun: true,
    comesIn: '1d4',
    tied: { alive: true },
  },
};

/** The specter a wraith has rise out of the body of a humanoid not long dead, seven of them under it at the most. */
const CREATE_SPECTER: Spell = {
  ...CALL,
  id: 'create-specter',
  name: 'Create Specter',
  range: 10,
  lasts: null,
  summon: { ways: [{ count: 1, ids: ['specter'] }], outOf: 'bodies', mostAtOnce: 7 },
};

/** The greatsword a solar lets go of, which hovers and strikes as the solar wills it for a bonus action (5.1). */
const FLYING_SWORD: Spell = {
  ...CALL,
  id: 'flying-sword',
  name: 'Flying Sword',
  range: 5,
  lasts: null,
  kind: 'zone',
  on: 'self',
  to: 'melee',
  hit: {
    damage: [
      { dice: '4d6+8', type: 'slashing' },
      { dice: '6d8', type: 'radiant' },
    ],
  },
  stays: { as: 'bonus', speed: 50 },
  releases: 'Greatsword',
};

/**
 * What a creature does that calls others up, though no book lists it among the spells: the trees of a treant and the
 * specters of a wraith by either of the rules, and by the older ones the chains of a chain devil, the beasts a vampire
 * calls, and the sword a solar lets go of. They come, are bound and go as what a spell calls up does.
 */
export function creatureCallOf(id: string, edition: RulesEdition): Spell | undefined {
  if (id === 'create-specter') return CREATE_SPECTER;
  if (id === 'animate-trees') {
    const { summon } = ANIMATE_TREES;
    return edition === '5.1' ? ANIMATE_TREES : { ...ANIMATE_TREES, summon: { ...summon!, after: true } };
  }
  if (edition !== '5.1') return undefined;
  if (id === 'animate-chains') return ANIMATE_CHAINS;
  if (id === 'flying-sword') return FLYING_SWORD;
  return id === 'children-of-the-night' ? CHILDREN_OF_THE_NIGHT : undefined;
}
