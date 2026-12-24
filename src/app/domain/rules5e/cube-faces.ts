import { partOf } from '@axe/domain/rules5e/item-stores';
import type { CubeFace, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';

/** The cube whose faces put a barrier up about whoever presses them, by the older rules. */
export const FORCE_CUBE = 'cube-of-force';

/** What each face of it keeps from going through the barrier, with the charges pressing it takes. */
export const CUBE_FACES: readonly (readonly [face: CubeFace, charges: number])[] = [
  ['gas', 1],
  ['matter', 2],
  ['life', 3],
  ['spells', 4],
  ['all', 5],
];

/** What pressing a face of the cube is cast as, by what that goes by; nothing for anything else. */
export function forceCubeOf(name: string, edition: RulesEdition): Spell | undefined {
  const [face] = CUBE_FACES.find(([one]) => partOf(FORCE_CUBE, one) === name) ?? [];
  if (!face || edition !== '5.1') return undefined;
  return {
    id: name,
    name,
    level: 0,
    school: 'abjuration',
    cast: 'action',
    range: 0,
    lasts: 10,
    kind: 'zone',
    area: { shape: 'emanation', size: 5 },
    stays: { as: 'zone' },
    barrier: face,
    dismissed: true,
    notSpell: true,
    item: true,
    text: '',
  };
}

/** Whether a barrier does not let some magic through: gas, mist and wind, or spells, or whatever there is of it. */
export function stopsMagic(face: CubeFace, { blown, wind, notSpell }: Spell): boolean {
  if (face === 'all') return true;
  if (face === 'spells') return notSpell !== true;
  return face === 'gas' && (blown !== undefined || wind === true);
}
