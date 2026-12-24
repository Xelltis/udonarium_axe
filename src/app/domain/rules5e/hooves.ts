import type { Creature } from '@axe/domain/rules5e/rules-data';

/** The creatures horseshoes go on, by their ids: horses, and what goes on hooves as they do. */
const HOOVED: ReadonlySet<string> = new Set([
  'centaur',
  'centaur-trooper',
  'deer',
  'draft-horse',
  'elk',
  'giant-elk',
  'mule',
  'nightmare',
  'otherworldly-steed',
  'pegasus',
  'pony',
  'riding-horse',
  'unicorn',
  'warhorse',
  'warhorse-skeleton',
]);

/** Whether a creature goes on hooves horseshoes are made for. */
export function isHooved({ id }: Pick<Creature, 'id'>): boolean {
  return HOOVED.has(id);
}
