import type { RulesWords } from '@axe/application/adventure/rules-words';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import {
  EVERY_SKILL,
  type Settled,
  settledOf,
  type Skill,
  tonguesOffered,
  tonguesToPick,
} from '@axe/domain/rules5e/left-open';
import { settledWords, writeSettled } from '@axe/domain/rules5e/monster-variants';
import type { Creature, CreatureVariant } from '@axe/domain/rules5e/rules-data';

const GROUP = 'feature.dungeonRun.settling';
const RULES = 'feature.dungeonRun.rules';
const SHEET = 'feature.dungeonRun.sheet';
/** What stands in a list for a language nobody has picked. */
const NONE = '';
const TONGUE = 'tongue.';
const KNOWS = 'knows';
/** The most languages that are offered to pick for one that may have any number of them. */
const MOST_TONGUES = 8;

/** Something its book leaves the game master to settle of a creature, what it is, and all it may be. */
export interface SettlingRow {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly options: readonly { readonly id: string; readonly label: string }[];
}

/**
 * What its book leaves the game master to settle of a creature, a row for each, by what is settled of it as written: which
 * of its kinds it is, its size, each of the languages it has besides, with room for one more where it may have any number,
 * the skill it is at home in, and whether it grants wishes.
 */
export function settlingRowsOf(
  creature: Creature,
  written: string | undefined,
  words: RulesWords,
  t: TranslateFn
): SettlingRow[] {
  const { variants = [], open = {}, size } = creature;
  const settled = settledOf(creature, settledWords(written));
  const row = (id: string, value: string, options: SettlingRow['options'], params = {}): SettlingRow => ({
    id,
    label: t(`${GROUP}.${id.split('.')[0]}`, params),
    value,
    options,
  });
  const kindOf = ({ id, origin }: CreatureVariant): string =>
    origin ? words.damage(origin) : t(`${RULES}.variant.${id}`);
  const tongueNames = new Map(tonguesOffered(creature).map((id) => [id, t(`${SHEET}.tongue.${id}`)]));
  const room = open.tongues?.count === 'any' ? settled.tongues.length + 1 : tonguesToPick(creature);
  return [
    ...(settled.kind === undefined
      ? []
      : [
          row(
            'kind',
            settled.kind,
            variants.map((one) => ({ id: one.id, label: kindOf(one) }))
          ),
        ]),
    ...(open.size && settled.size
      ? [
          row(
            'size',
            settled.size,
            [size, open.size].map((id) => ({ id, label: words.size(id) }))
          ),
        ]
      : []),
    ...Array.from({ length: Math.min(room, MOST_TONGUES) }, (_, at) => {
      const others = settled.tongues.filter((_one, place) => place !== at);
      const free = [...tongueNames].filter(([id]) => !others.includes(id)).map(([id, label]) => ({ id, label }));
      const none = { id: NONE, label: t(`${GROUP}.none`) };
      return row(`${TONGUE}${at}`, settled.tongues[at] ?? NONE, [none, ...free], { number: at + 1 });
    }),
    ...(settled.skill
      ? [
          row(
            'skill',
            settled.skill,
            EVERY_SKILL.map((id) => ({ id, label: words.skill(id) }))
          ),
        ]
      : []),
    ...(settled.wishes === undefined
      ? []
      : [
          row('wishes', settled.wishes ? KNOWS : NONE, [
            { id: KNOWS, label: t(`${GROUP}.${KNOWS}`) },
            { id: NONE, label: t(`${GROUP}.knowsNot`) },
          ]),
        ]),
  ];
}

/** What is settled of a creature, as written, with something of that picked anew (see `SettlingRow.id`). */
export function settledAnew(creature: Creature, written: string | undefined, id: string, picked: string): string {
  const settled = settledOf(creature, settledWords(written));
  return writeSettled({ ...settled, ...changedBy(settled, id, picked) });
}

function changedBy({ tongues }: Settled, id: string, picked: string): Partial<Settled> {
  if (id.startsWith(TONGUE)) {
    const at = Number(id.slice(TONGUE.length));
    const now = [...tongues];
    now[at] = picked;
    return { tongues: now.filter((one) => one) };
  }
  if (id === 'kind') return { kind: picked };
  if (id === 'size') return { size: picked as Settled['size'] };
  return id === 'skill' ? { skill: picked as Skill } : { wishes: picked === KNOWS };
}
