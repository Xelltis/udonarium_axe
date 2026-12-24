import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';

/** The horsefly as large as a horse that an ebony figurine becomes, as the book of that has it. */
const GIANT_FLY: Creature = {
  id: 'giant-fly',
  name: 'Giant Fly',
  size: 'large',
  type: 'beast',
  alignment: 'unaligned',
  ac: 11,
  hp: 19,
  hitDice: '3d10+3',
  initiative: 1,
  speed: { walk: 30, fly: 60 },
  scores: [14, 13, 13, 2, 10, 3],
  saves: [2, 1, 1, -4, 0, -4],
  senses: { darkvision: 60 },
  passivePerception: 10,
  cr: 0,
  xp: 0,
};

/** The skeleton with a scythe that comes for whoever draws the card of the skull, as the book of that has it. */
function avatarOfDeath(edition: RulesEdition): Creature {
  const isOlder = edition === '5.1';
  const damage = [
    { dice: '1d8+3', type: 'slashing' as const },
    { dice: '1d8', type: 'necrotic' as const },
  ];
  return {
    id: 'avatar-of-death',
    name: 'Avatar of Death',
    size: 'medium',
    type: 'undead',
    alignment: 'neutral evil',
    ac: 20,
    hp: 1,
    hitDice: '',
    initiative: 3,
    speed: { walk: 60, fly: 60, hover: true },
    scores: [16, 16, 16, 16, 16, 16],
    saves: [3, 3, 3, 3, 3, 3],
    immune: ['necrotic', 'poison'],
    conditionImmune: [
      'charmed',
      'frightened',
      'paralyzed',
      'petrified',
      'poisoned',
      'unconscious',
      ...(isOlder ? [] : (['exhaustion'] as const)),
    ],
    senses: { ...(isOlder ? { darkvision: 60 } : {}), truesight: 60 },
    passivePerception: 13,
    cr: 0,
    xp: 0,
    traits: [
      {
        name: 'Incorporeal Movement',
        text: 'The avatar can move through other creatures and objects as if they were difficult terrain. It takes 5 (1d10) force damage if it ends its turn inside an object.',
        does: 'incorporeal',
        fail: { damage: [{ dice: '1d10', type: 'force' }] },
      },
      ...(isOlder
        ? [
            {
              name: 'Turning Immunity',
              text: 'The avatar is immune to features that turn undead.',
              boon: { proofToSpells: ['turn-undead'] },
            },
          ]
        : []),
    ],
    actions: [
      {
        kind: 'attack',
        name: 'Reaping Scythe',
        text: 'The avatar sweeps its spectral scythe through a creature within 5 feet of it, dealing 7 (1d8 + 3) slashing damage plus 4 (1d8) necrotic damage.',
        to: 'melee',
        reach: 5,
        bonus: 0,
        sureOn: 'any',
        magical: true,
        hit: { damage },
      },
    ],
  };
}

/** A creature no book lists among its monsters, that something magic brings; nothing for any other. */
export function wondrousCreatureOf(id: string, edition: RulesEdition): Creature | undefined {
  if (id === 'giant-fly') return GIANT_FLY;
  return id === 'avatar-of-death' ? AVATARS[edition] : undefined;
}

const AVATARS: Readonly<Record<RulesEdition, Creature>> = {
  '5.1': avatarOfDeath('5.1'),
  '5.2.1': avatarOfDeath('5.2.1'),
};
