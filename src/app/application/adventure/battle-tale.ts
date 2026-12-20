import type { RulesWords } from '@axe/application/adventure/rules-words';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import type { BattleScene } from '@axe/domain/adventure/beat-look';
import type { Beat, RolledAgain } from '@axe/domain/rules5e/battle';
import { type HouseName, isHouseName } from '@axe/domain/rules5e/house-names';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import { snareCalled } from '@axe/domain/rules5e/snares';
import { boonOfOmen, isOmen } from '@axe/domain/rules5e/wonders';

const GROUP = 'feature.dungeonRun.tale';
/** What parts the things told in one line. */
const COMMA = encodeI18nMessage(`${GROUP}.comma`);
/** The line of its own each thing done by a name of the app's own has. */
const HOUSE_LINES: Partial<Readonly<Record<HouseName, string>>> = {
  'light-keg': 'lightsKeg',
  'holy-spring': 'drinksOfSpring',
  'old-shrine': 'praysAtShrine',
};

/** What a tale of a fight takes its names from. */
export interface TaleNames {
  /** The name one of those in the fight goes by. */
  readonly nameOf: (id: string) => string;
  /** Whether one of them is of the party, whose end is told otherwise than a foe's. */
  readonly isHero: (id: string) => boolean;
  /** The words the line is to carry to the whole room (see {@link RulesWords.said}). */
  readonly words: RulesWords;
}

/**
 * Tells one thing done in a fight and all that came of it in a line for the chat, each reader's in their
 * own language, or nothing for what is seen well enough on the table, as a walk is.
 */
export function taleOf({ head, then }: BattleScene, names: TaleNames): string {
  const about =
    head.is === 'attack' ? head.target : head.is === 'use' && head.targets.length === 1 ? head.targets[0] : '';
  const begins = told(head, '', names);
  const came = [
    ...then.map((beat) => told(beat, about, names)).filter((one) => one !== ''),
    ...calledUp([head, ...then], names),
  ];
  if (begins === '' && came.length < 1) return '';
  if (begins === '' || came.length < 1) return begins || encodeI18nList(came, COMMA);
  return say('then', { begins, came: encodeI18nList(came, COMMA) });
}

function told(beat: Beat, about: string, names: TaleNames): string {
  const line = toldOnce(beat, about, names);
  const { words } = names;
  if ((beat.is === 'heal' || beat.is === 'hurt') && isOmen(beat.name))
    return say('omenDid', { what: words.doing(beat.name), came: line });
  if (beat.is === 'attack' || beat.is === 'save') return withAgain(line, beat.roll.again, words);
  return beat.is === 'deathSave' ? withAgain(line, beat.again, words) : line;
}

/** A line of a roll, told with the die of it that was rolled again and by what. */
export function withAgain(line: string, again: RolledAgain | undefined, words: RulesWords): string {
  return again ? say('again', { line, by: words.doing(again.by), from: again.from }) : line;
}

function toldOnce(beat: Beat, about: string, { nameOf, isHero, words }: TaleNames): string {
  switch (beat.is) {
    case 'attack':
      return say(snareCalled(beat.name) ? 'snareShot' : 'attack', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        target: nameOf(beat.target),
        total: beat.roll.total,
        ac: beat.ac,
        result: say(beat.crit ? 'crit' : beat.hit ? 'hit' : 'miss'),
      });
    case 'use': {
      const line = isHouseName(beat.name) && HOUSE_LINES[beat.name];
      if (line) return say(line, { who: nameOf(beat.who) });
      const others = beat.targets.filter((target) => target !== beat.who).map(nameOf);
      const what = words.doing(magicItemOf(beat.name) ? beat.name : (beat.spell ?? beat.name));
      const said = { who: nameOf(beat.who), what };
      return others.length > 0 ? say('useAt', { ...said, targets: encodeI18nList(others, COMMA) }) : say('use', said);
    }
    case 'hurt':
      return hurt(beat, beat.who === about, { nameOf, words });
    case 'heal':
      return say('heal', { who: nameOf(beat.who), amount: beat.amount });
    case 'shielded':
      return say('shielded', { who: nameOf(beat.who), amount: beat.tempHp });
    case 'save':
      if (magicItemOf(beat.name)?.sort === 'scroll') {
        const { total } = beat.roll;
        const said = { who: nameOf(beat.who), what: words.doing(beat.name), total, dc: beat.dc };
        return say(beat.made ? 'scrollRead' : 'scrollLost', said);
      }
      return say(beat.chosen ? 'saveChosen' : beat.made ? 'saveMade' : 'saveFailed', {
        who: nameOf(beat.who),
        ability: words.ability(beat.ability),
        total: beat.roll.total,
        dc: beat.dc,
      });
    case 'condition':
      return say(beat.on ? 'conditionOn' : 'conditionOff', {
        who: nameOf(beat.who),
        condition: words.condition(beat.condition),
      });
    case 'boon': {
      const omen = beat.on ? boonOfOmen(beat.name) : null;
      return omen ? say('omen', { what: words.doing(beat.name), does: words.boon(omen) }) : '';
    }
    case 'down':
      return say('down', { who: nameOf(beat.who) });
    case 'dead':
      return say(isHero(beat.who) ? 'deadHero' : 'deadFoe', { who: nameOf(beat.who) });
    case 'up':
    case 'steady':
    case 'gone':
    case 'back':
      return say(beat.is, { who: nameOf(beat.who) });
    case 'deathSave':
      return say(Number.isFinite(beat.face) && beat.face > 0 ? 'deathSave' : 'deathSaveStruck', {
        who: nameOf(beat.who),
        face: beat.face,
        saved: beat.saved,
        failed: beat.failed,
      });
    case 'recharge':
      return beat.ready ? say('recharge', { who: nameOf(beat.who), what: words.doing(beat.name) }) : '';
    case 'sprung':
      if (snareCalled(beat.name) === 'keg') return say('blast');
      return say('sprung', { who: nameOf(beat.who), what: words.doing(beat.name) });
    case 'spotted':
      return say('spotted', { who: nameOf(beat.who), what: words.doing(beat.name) });
    case 'disarm':
      return say(beat.roll ? (beat.made ? 'disarmedBy' : 'botched') : 'disarmed', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        total: beat.roll?.total ?? 0,
        dc: beat.dc ?? 0,
      });
    case 'hide':
      return say('hide', { who: nameOf(beat.who), total: beat.total });
    case 'lose':
    case 'fade':
      return say(beat.is, { who: nameOf(beat.who), what: words.doing(beat.spell) });
    case 'drift':
    case 'shift':
      return say(beat.is, { who: nameOf(beat.who), what: words.doing(beat.spell), feet: beat.feet });
    case 'vanish':
    case 'turnOn':
      return say(beat.is, { who: nameOf(beat.who) });
    case 'addled':
      return say(`addled.${beat.does}`, { who: nameOf(beat.who), face: beat.face });
    case 'sway':
      return say(beat.on ? 'sway' : 'swayEnds', { who: nameOf(beat.who), by: nameOf(beat.by) });
    case 'shape': {
      const who = nameOf(beat.who);
      if (beat.into === null) return say('shapeBack', { who });
      return say('shape', { who, into: words.creature({ id: beat.into, name: beat.called ?? beat.into }) });
    }
    default:
      return '';
  }
}

/** Those a thing done called up, each kind of them told once with how many of it came. */
function calledUp(beats: readonly Beat[], { words }: TaleNames): string[] {
  const kinds = new Map<string, { name: string; count: number }>();
  for (const beat of beats) {
    if (beat.is !== 'summon') continue;
    const kind = kinds.get(beat.called.id) ?? { name: beat.name, count: 0 };
    kinds.set(beat.called.id, { ...kind, count: kind.count + 1 });
  }
  return [...kinds].map(([id, { name, count }]) => {
    const what = words.creature({ id, name });
    return count > 1 ? say('summonMany', { what, count }) : say('summon', { what });
  });
}

/** The harm somebody took, kind by kind, its one named unless the line is about nobody else. */
function hurt(
  { who, amount, parts }: Extract<Beat, { is: 'hurt' }>,
  isAbout: boolean,
  { nameOf, words }: Pick<TaleNames, 'nameOf' | 'words'>
): string {
  const kinds = new Map<string, { amount: number; as?: string }>();
  for (const part of parts) {
    const kind = words.damage(part.type);
    kinds.set(kind, { amount: (kinds.get(kind)?.amount ?? 0) + part.amount, as: part.as ?? kinds.get(kind)?.as });
  }
  const each = [...kinds].map(([kind, one]) =>
    say('part', { kind, amount: one.amount, as: one.as ? say(`as.${one.as}`) : '' })
  );
  const harm = say('harm', { amount, parts: encodeI18nList(each, COMMA) });
  return isAbout ? harm : say('hurt', { who: nameOf(who), harm });
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`${GROUP}.${key}`, params);
}
