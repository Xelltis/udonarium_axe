import type { RulesEdition, Spell, SpellChange } from '@axe/domain/rules5e/rules-data';
import {
  type CasterRole,
  changedAtRest,
  chosenOf,
  highestSlotOf,
  type SpellReady,
} from '@axe/domain/rules5e/spell-learning';

/** The seconds a wizard of the older rules studies to change the spells it has mastered. */
const STUDY_S = 28_800;

/** A cantrip somebody has of its people, which it may give up for another of a list as it finishes a long rest. */
export interface CantripTraded {
  readonly gone: string;
  readonly list: string;
}

/** What has to be known of a caster to tell how it may change its spells. */
export interface ChangesAsked {
  readonly role: CasterRole;
  readonly level: number;
  readonly edition: RulesEdition;
  /** All the spells of the edition. */
  readonly spells: readonly Spell[];
  /** What is in its spell book, by id, for one who has one. */
  readonly book?: readonly string[];
  /** The cantrips of its people it may change. */
  readonly traded?: readonly CantripTraded[];
}

/**
 * How an adventurer may change the spells it has ready for others, and when: those it prepares as it finishes a long
 * rest, for any of its list it has a slot for or, for a wizard, any in its book, as many as its calling lets it; and by
 * the newer rules a wizard one it has prepared as it finishes a short rest, and one of its cantrips and one of the
 * spells it has mastered as it finishes a long one. By the older rules it studies eight hours for the last of those.
 */
export function spellChangesOf(asked: ChangesAsked, ready: readonly SpellReady[]): SpellChange[] {
  const { role, level, edition, spells, book, traded = [] } = asked;
  const isNewer = edition === '5.2.1';
  const isWizard = role === 'wizard';
  const top = highestSlotOf(role, level, edition);
  const idsOf = (isOne: (spell: Spell) => boolean): string[] => spells.filter(isOne).map(({ id }) => id);
  const cantripsOf = (list: string): string[] =>
    idsOf(({ level: of, classes }) => of === 0 && classes?.includes(list) === true);
  const isInBook = ({ id, level: of }: Spell): boolean => of > 0 && book?.includes(id) === true;
  const isListed = ({ level: of, classes = [] }: Spell): boolean => of > 0 && of <= top && classes.includes(role);
  const chosen = chosenOf(ready).map(({ spell }) => spell);
  const most = changedAtRest(role, edition);
  const changes: SpellChange[] = [];
  if (most !== undefined && (!isWizard || book)) {
    changes.push({
      by: 'prepares',
      gone: chosen,
      come: idsOf(isWizard ? (spell) => isInBook(spell) && spell.level <= top : isListed),
      after: 'longRest',
      ...(isWizard ? { fromBook: 'any' as const } : {}),
      ...(most === Infinity ? {} : { most }),
      ...(isNewer ? {} : { studies: true }),
    });
  }
  if (isWizard && isNewer) {
    const own = ready.filter((one) => one.level === 0 && !one.isExtra).map(({ spell }) => spell);
    changes.push({ by: 'cantrip', gone: own, come: cantripsOf(role), after: 'longRest', most: 1 });
    if (level >= 5)
      changes.push({
        by: 'memorizes',
        gone: chosen,
        come: idsOf(isInBook),
        after: 'shortRest',
        most: 1,
        fromBook: 'any',
      });
  }
  for (const { gone, list } of traded) {
    changes.push({ by: 'lineage', gone: [gone], come: cantripsOf(list), after: 'longRest', most: 1 });
  }
  const mastered = ready.filter(({ isAtWill }) => isAtWill).map(({ spell }) => spell);
  if (isWizard && mastered.length > 0) {
    const isMasterable = (spell: Spell): boolean =>
      isInBook(spell) && spell.level <= 2 && (!isNewer || spell.cast === 'action');
    changes.push({
      by: 'masters',
      gone: mastered,
      come: idsOf(isMasterable),
      sameLevel: true,
      fromBook: isNewer ? 'masterableAction' : 'masterable',
      ...(isNewer ? { after: 'longRest', most: 1 } : { after: 'study', seconds: STUDY_S }),
    });
  }
  return changes.filter(({ gone, come }) => gone.length > 0 && come.length > 0);
}
