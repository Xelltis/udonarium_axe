import type { RulesWords } from '@axe/application/adventure/rules-words';
import { THING_WORDS, thingName } from '@axe/application/adventure/thing-names';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import type { BattleScene } from '@axe/domain/adventure/beat-look';
import type { Beat, RolledAgain, RollShown } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { compassOf } from '@axe/domain/rules5e/compelled';
import { PINTS_A_GALLON } from '@axe/domain/rules5e/fare';
import { gearBehind, gearName } from '@axe/domain/rules5e/gear-names';
import { type HouseName, isHouseName } from '@axe/domain/rules5e/house-names';
import { FORAGING } from '@axe/domain/rules5e/journeys';
import { burnsOil } from '@axe/domain/rules5e/lamps';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import type { DamageKind } from '@axe/domain/rules5e/rules-data';
import { TRUE_SHAPE } from '@axe/domain/rules5e/rules-data';
import type { SnareStopId } from '@axe/domain/rules5e/snare-rules';
import { snareCalled } from '@axe/domain/rules5e/snares';
import { boonOfOmen, isOmen } from '@axe/domain/rules5e/wonders';

const GROUP = THING_WORDS;
/** What the eight ways of the compass are called. */
const COMPASS_GROUP = 'feature.dungeonRun.compass';
/** What parts the things told in one line. */
const COMMA = encodeI18nMessage(`${GROUP}.comma`);
/** What is told of the ways of seeing to a trap that do not just take it apart, where they come off and where not. */
const FORCED: Readonly<Partial<Record<SnareStopId, readonly [string, string]>>> = {
  'knock-over': ['toppled', 'toppled'],
  'hold-back': ['slowed', 'unslowed'],
  pry: ['pried', 'unpried'],
  unspring: ['pried', 'unpried'],
};
/** How somebody's hiding is told, by what it came to. */
const HIDES = { well: 'hide', seen: 'hideSeen', short: 'hideShort' } as const;
/** The line of its own each thing done by a name of the app's own has. */
const HOUSE_LINES: Partial<Readonly<Record<HouseName, string>>> = {
  'light-keg': 'lightsKeg',
  'holy-spring': 'drinksOfSpring',
  'old-shrine': 'praysAtShrine',
  'coming-back': 'picksWayBack',
  'pull-out': 'uproots',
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
export function taleOf({ head, then }: BattleScene, given: TaleNames): string {
  const names = { ...given, nameOf: (id: string) => thingName(id, { ...given, say }) ?? given.nameOf(id) };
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
  if ((beat.is === 'heal' || beat.is === 'hurt') && isOmen(beat.name))
    return say('omenDid', { what: names.words.doing(beat.name), came: line });
  switch (beat.is) {
    case 'attack':
    case 'save':
    case 'deathSave':
    case 'disarm':
    case 'unlock':
    case 'picksPocket':
    case 'travels':
    case 'burst':
    case 'hide':
    case 'search':
      return withAids(line, beat.roll, names);
    default:
      return line;
  }
}

/**
 * A line of a roll, told with everything done about it after the die had come up, but for what the line tells itself.
 */
function withAids(line: string, roll: RollShown | undefined, { nameOf, words }: TaleNames): string {
  return (roll?.aids ?? []).reduce(
    (told, { by, who, adds, from, turned, comes, eased, spared, breaks, least, die }) => {
      const what = words.doing(by);
      const said = { line: told, by: who === undefined ? what : say('whose', { who: nameOf(who), what }) };
      if (adds !== undefined) return say(adds < 0 ? 'aidTakes' : 'aidAdds', { ...said, amount: Math.abs(adds) });
      if (comes) return say(breaks ? 'aidBreaks' : spared ? 'aidSpared' : 'aidComes', said);
      if (eased) return say('aidEases', said);
      if (least)
        return 'die' in least
          ? say('aidCounts', { ...said, from, to: least.die })
          : say('aidTotals', { ...said, to: least.total });
      if (die) return say('againDie', { ...said, ...die, from });
      return say(turned ? 'aidTurns' : 'again', { ...said, from });
    },
    withAgain(line, roll?.again, words)
  );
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
        result: say(beat.isBlown ? 'blownOff' : beat.crit ? 'crit' : beat.hit ? 'hit' : 'miss'),
      });
    case 'use': {
      const line = isHouseName(beat.name) && HOUSE_LINES[beat.name];
      if (line) return say(line, { who: nameOf(beat.who) });
      const others = beat.targets.filter((target) => target !== beat.who).map(nameOf);
      const { deed } = gearBehind(beat.name) ?? {};
      if (deed) {
        const did = say(`gear.${deed}`, { who: nameOf(beat.who), what: words.doing(beat.name) });
        return others.length > 0 ? say('gearAt', { line: did, targets: encodeI18nList(others, COMMA) }) : did;
      }
      const what = words.doing(magicItemOf(beat.name) ? beat.name : (beat.spell ?? beat.name));
      const cast = beat.ritual ? say('ritual', { what }) : what;
      const from = beat.through === undefined ? cast : say('through', { what: cast, whom: nameOf(beat.through) });
      const said = { who: nameOf(beat.who), what: from };
      const does = beat.charge === 'bursts' ? 'bursts' : 'use';
      return others.length > 0
        ? say(`${does}At`, { ...said, targets: encodeI18nList(others, COMMA) })
        : say(does, said);
    }
    case 'hurt':
      return hurt(beat, beat.who === about, { nameOf, words });
    case 'struck': {
      const line = hurt(beat, beat.who === about, { nameOf, words });
      if (!beat.broken) return line;
      const who = nameOf(beat.who);
      const broke = beat.layer
        ? say('layerBroken', { who, layer: say(`layer.${beat.layer}`) })
        : say('broken', { who });
      return encodeI18nList([line, broke], COMMA);
    }
    case 'thingBack':
      return say(beat.count > 1 ? 'thingsBack' : 'thingBack', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        count: beat.count,
      });
    case 'alight':
      return say('alight', { what: beat.spell ? words.doing(beat.spell) : nameOf(beat.who) });
    case 'shuts': {
      const said = { who: nameOf(beat.who), what: words.doing(beat.spell) };
      if (beat.whom.length < 1) return say('shutsNobody', said);
      return say('shuts', { ...said, whom: encodeI18nList(beat.whom.map(nameOf), COMMA) });
    }
    case 'guards': {
      const said = { who: nameOf(beat.who), what: words.doing(beat.spell) };
      return beat.whom === undefined ? say('guardsPlace', said) : say('guards', { ...said, whom: nameOf(beat.whom) });
    }
    case 'unmade': {
      const { who, spell, thing, part } = beat;
      const what = thing ? nameOf(thing) : spell && words.doing(spell);
      if (!what) return say('unmadeGround', { who: nameOf(who) });
      return say(part ? 'unmadePart' : 'unmade', { who: nameOf(who), what });
    }
    case 'dusts':
      return say('dusts', { who: nameOf(beat.who) });
    case 'freezes':
    case 'thaws':
      return say(beat.is, { who: nameOf(beat.who) });
    case 'sticks':
      return say('sticks', { who: nameOf(beat.who), what: words.doing(beat.name), on: nameOf(beat.on) });
    case 'absorbsSpell': {
      const { who, name, spell, level } = beat;
      return say('absorbsSpell', { who: nameOf(who), by: words.doing(name), what: words.doing(spell), level });
    }
    case 'unruly':
      return say('unruly', { who: nameOf(beat.who) });
    case 'absorbs':
      return say('absorbs', { who: nameOf(beat.who), target: nameOf(beat.target) });
    case 'pent':
      return say(beat.out ? 'pentOut' : 'pent', { who: nameOf(beat.who), what: words.doing(beat.spell) });
    case 'peel':
      return say('layerBroken', { who: nameOf(beat.who), layer: say(`layer.${beat.layer}`) });
    case 'sapped':
      return say('sapped', { who: nameOf(beat.who), amount: beat.amount });
    case 'reads': {
      const said = { who: nameOf(beat.who), by: nameOf(beat.by) };
      if (beat.alignment === undefined) return say('reads', said);
      return say('readsAlignment', { ...said, alignment: words.alignment(beat.alignment) });
    }
    case 'haunted':
      return say('haunted', { who: nameOf(beat.who), by: nameOf(beat.by) });
    case 'laidToRest':
      return say('laidToRest', { who: nameOf(beat.who), by: nameOf(beat.by), what: words.spell(beat.name) });
    case 'sprouts': {
      const { die, face, into } = beat;
      const said = { who: nameOf(beat.who), what: words.doing(beat.name), die, face };
      return into ? say('sprouts', { ...said, into: words.creature({ id: into, name: into }) }) : say('withers', said);
    }
    case 'soulKept': {
      const said = { who: nameOf(beat.who), by: nameOf(beat.by), what: words.doing(beat.name) };
      return say(beat.on ? 'soulKept' : 'soulFree', said);
    }
    case 'coming': {
      const { creature: id, name, count, rounds } = beat;
      return say('coming', { who: nameOf(beat.who), what: words.creature({ id, name }), count, rounds });
    }
    case 'lowered': {
      const { amount, score } = beat;
      return say('lowered', { who: nameOf(beat.who), ability: words.ability(beat.ability), amount, score });
    }
    case 'startled':
      return say('startled', { who: nameOf(beat.who), whom: nameOf(beat.by) });
    case 'ages':
      return say('ages', { who: nameOf(beat.who), years: beat.years });
    case 'festers':
      return say(`${beat.clings ? 'clings' : 'festers'}${beat.on ? 'On' : 'Off'}`, {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
      });
    case 'heal':
      return say('heal', { who: nameOf(beat.who), amount: beat.amount });
    case 'shielded':
      return say('shielded', { who: nameOf(beat.who), amount: beat.tempHp });
    case 'dulled':
      return say('dulled', { who: nameOf(beat.who), what: words.doing(beat.name), by: beat.by });
    case 'save':
      if (magicItemOf(beat.name)?.sort === 'scroll') {
        const { total } = beat.roll;
        const said = { who: nameOf(beat.who), what: words.doing(beat.name), total, dc: beat.dc };
        return say(beat.made ? 'scrollRead' : 'scrollLost', said);
      }
      if (beat.contest) {
        const said = { who: nameOf(beat.who), ability: words.ability(beat.ability), total: beat.roll.total };
        return say(beat.made ? 'contestMade' : 'contestFailed', { ...said, by: nameOf(beat.contest.by), dc: beat.dc });
      }
      return say(`${beat.check ? 'check' : 'save'}${beat.made ? 'Made' : 'Failed'}`, {
        who: nameOf(beat.who),
        ability: words.ability(beat.ability),
        total: beat.roll.total,
        dc: beat.dc,
      });
    case 'condition': {
      const said = { who: nameOf(beat.who), condition: words.condition(beat.condition) };
      if (beat.level !== undefined) return say('conditionLevel', { ...said, level: beat.level });
      return say(beat.on ? 'conditionOn' : 'conditionOff', said);
    }
    case 'boon': {
      if (beat.ails) {
        return say(`${beat.ails}${beat.on ? 'On' : 'Off'}`, { who: nameOf(beat.who), what: words.doing(beat.name) });
      }
      const omen = beat.on ? boonOfOmen(beat.name) : null;
      return omen ? say('omen', { what: words.doing(beat.name), does: words.boon(omen) }) : '';
    }
    case 'down':
      return say('down', { who: nameOf(beat.who) });
    case 'dead':
      return say(isHero(beat.who) ? 'deadHero' : 'deadFoe', { who: nameOf(beat.who) });
    case 'knockedOut':
      return say('knockedOut', { who: nameOf(beat.who), by: nameOf(beat.by) });
    case 'up':
    case 'steady':
    case 'gone':
    case 'back':
    case 'away':
      return say(beat.is, { who: nameOf(beat.who) });
    case 'charge': {
      const whom = beat.to === undefined ? '' : nameOf(beat.to);
      return say(`charge.${beat.does}`, { who: nameOf(beat.who), what: words.doing(beat.spell), whom });
    }
    case 'berries':
      return say(`berries.${beat.does}`, { who: nameOf(beat.who), whom: nameOf(beat.to), count: beat.count });
    case 'litThing':
      return say(`litThing.${beat.does}`, { who: nameOf(beat.who), what: words.doing(beat.spell) });
    case 'lamp': {
      const does = beat.does === 'next' && burnsOil(beat.lamp) ? 'nextFlask' : beat.does;
      return say(`lamp.${does}`, { who: nameOf(beat.who), what: words.doing(gearName(beat.lamp)) });
    }
    case 'travels': {
      const { who, name, roll, dc, made, food = 0 } = beat;
      const came = name === FORAGING ? (made ? 'food' : 'none') : made ? 'way' : 'lost';
      return say(`travels.${came}`, { who: nameOf(who), total: roll.total, dc, food });
    }
    case 'icesOver': {
      const said = { who: nameOf(beat.who), what: words.doing(beat.spell) };
      const targets = encodeI18nList(beat.whom.map(nameOf), COMMA);
      return beat.whom.length > 0 ? say('icesOverOn', { ...said, targets }) : say('icesOver', said);
    }
    case 'iceBreaks':
      return say('iceBreaks', { targets: encodeI18nList(beat.whom.map(nameOf), COMMA) });
    case 'tide':
      return say(`tide.${beat.way ?? 'flood'}${beat.toward ? 'Toward' : beat.rise ? 'By' : ''}`, {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        ...(beat.rise ? { feet: beat.rise } : {}),
        ...(beat.toward ? { way: encodeI18nMessage(`${COMPASS_GROUP}.${beat.toward}`) } : {}),
      });
    case 'upended':
      return say(beat.ceiling ? 'upendedCeiling' : 'upended', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        up: beat.up,
      });
    case 'rise':
      return say(beat.up > 0 ? 'rise' : 'landed', { who: nameOf(beat.who), up: beat.up });
    case 'leapsUp':
      return say('leapsUp', { who: nameOf(beat.who), feet: beat.feet });
    case 'climb':
      if (beat.leaps) return say('leapOut', { who: nameOf(beat.who) });
      if (beat.down)
        return beat.left > 0
          ? say('climbDown', { who: nameOf(beat.who), feet: beat.feet, left: beat.left })
          : say('climbDownAll', { who: nameOf(beat.who) });
      return beat.left > 0
        ? say('climb', { who: nameOf(beat.who), feet: beat.feet, left: beat.left })
        : say('climbOut', { who: nameOf(beat.who) });
    case 'swallowed':
      return say(beat.clear ? 'engulfed' : 'swallowed', { who: nameOf(beat.who), by: nameOf(beat.by) });
    case 'mounts':
      return say(`mounts.${beat.leads ? 'leads' : 'rides'}`, { who: nameOf(beat.who), on: nameOf(beat.on) });
    case 'reins':
      return say(`reins.${beat.leads ? 'taken' : 'free'}`, { who: nameOf(beat.who), on: nameOf(beat.on) });
    case 'dismounts':
      return say(`dismounts.${beat.how}`, { who: nameOf(beat.who), from: nameOf(beat.from) });
    case 'fades':
      return say('fades', { who: nameOf(beat.who), turns: beat.turns });
    case 'comesOut':
      return say(`comesOut.${beat.how}`, { who: nameOf(beat.who), by: nameOf(beat.by) });
    case 'beyond':
      return say('beyond', { who: nameOf(beat.who), what: words.doing(beat.spell) });
    case 'crosses':
      return say(beat.back ? 'crossesBack' : 'crosses', { who: nameOf(beat.who) });
    case 'burrows':
      return say(beat.back ? 'burrowsUp' : 'burrows', { who: nameOf(beat.who) });
    case 'flickers':
      return say('flickers', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        die: beat.die,
        least: beat.least,
        face: beat.face,
      });
    case 'dismisses':
      return say('dismisses', { who: nameOf(beat.who), what: words.doing(beat.spell) });
    case 'crawls':
      return say('crawls', { who: nameOf(beat.who), by: nameOf(beat.by), feet: beat.feet, left: beat.left });
    case 'stow':
      if (beat.name) {
        return say(beat.draws ? 'draws' : 'stowsOne', { who: nameOf(beat.who), what: words.doing(beat.name) });
      }
      return say(beat.draws ? 'drawsAgain' : 'stows', { who: nameOf(beat.who) });
    case 'fall':
      return say('fall', { who: nameOf(beat.who), feet: beat.feet });
    case 'disarmed':
      return say(beat.gone ? 'weaponGone' : beat.lost ? 'weaponLost' : 'weaponDropped', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
      });
    case 'corrode': {
      const how = beat.unsure ? 'corrodeUnsure' : beat.ruined ? 'corrodeRuined' : 'corrode';
      return say(how, { who: nameOf(beat.who), what: words.gear(beat), by: words.doing(beat.name), less: beat.less });
    }
    case 'mend': {
      const said = { who: nameOf(beat.who), whom: nameOf(beat.whom), what: words.gear(beat) };
      return say(beat.who === beat.whom ? 'mendOwn' : 'mend', { ...said, by: words.doing(beat.name) });
    }
    case 'sheds':
      return say(beat.what ? 'shedsShield' : 'sheds', { who: nameOf(beat.who) });
    case 'dresses':
      return say('dresses', { who: nameOf(beat.who) });
    case 'comesToHand':
      return say(beat.falls ? 'comesToHandFalls' : 'comesToHand', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
      });
    case 'wonder': {
      const { sides, face } = beat;
      const what = words.doing(beat.name);
      return say('wonder', { who: nameOf(beat.who), what, sides, face, came: words.wonder(beat.came) });
    }
    case 'risks':
      return say(beat.isBroken ? 'risksBroken' : 'risks', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        face: beat.face,
        chance: beat.chance,
      });
    case 'wearsAway':
      return say(beat.isOver ? 'wearsAwayOver' : 'wearsAway', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        count: beat.count,
      });
    case 'flares':
      return say(beat.count === undefined ? 'flares' : 'flaresUp', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        face: beat.face,
        count: beat.count,
      });
    case 'pickUp':
      return say('pickUp', { who: nameOf(beat.who), what: words.doing(beat.name) });
    case 'gathers':
      return say('gathers', { who: nameOf(beat.who), what: words.shots(beat.found) });
    case 'deathSave':
      return say(beat.roll ? 'deathSave' : 'deathSaveStruck', {
        who: nameOf(beat.who),
        total: beat.roll?.total,
        saved: beat.saved,
        failed: beat.failed,
      });
    case 'recharge':
      return beat.ready ? say('recharge', { who: nameOf(beat.who), what: words.doing(beat.name) }) : '';
    case 'refills':
      return say(`refills.${beat.of}`, {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        count: beat.count,
        left: beat.left,
      });
    case 'empties':
      return say('empties', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        face: beat.face,
        came: emptiedOf(beat, words),
      });
    case 'broken':
      return say('breaks', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        came: brokenInto(beat.as, words),
      });
    case 'rerolls': {
      const { sides, from, to } = beat;
      return say('rerolls', { who: nameOf(beat.who), what: words.doing(beat.by), sides, from, to });
    }
    case 'spares':
      return beat.isSpared ? say('spares', { who: nameOf(beat.who), what: words.doing(beat.name) }) : '';
    case 'sprung':
      if (snareCalled(beat.name) === 'keg') return say('blast');
      return say(snareCalled(beat.name) === 'filth' ? 'wades' : 'sprung', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
      });
    case 'beholds':
      return say('beholds', {
        targets: encodeI18nList(beat.whom.map(nameOf), COMMA),
        what: words.doing(beat.name),
      });
    case 'spotted': {
      const { who, name, clues = [] } = beat;
      const signs = clues.map((clue) => encodeI18nMessage(`feature.dungeonRun.snare.clue.${clue}`));
      const told = { who: nameOf(who), what: words.doing(name) };
      return signs.length < 1
        ? say('spotted', told)
        : say('spottedBy', { ...told, signs: encodeI18nList(signs, COMMA) });
    }
    case 'disarm': {
      const how = beat.by && FORCED[beat.by];
      return say(how ? how[beat.made ? 0 : 1] : beat.roll ? (beat.made ? 'disarmedBy' : 'botched') : 'disarmed', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        total: beat.roll?.total ?? 0,
        dc: beat.dc ?? 0,
      });
    }
    case 'rolls': {
      const { name, way, stops, initiative } = beat;
      const what = words.doing(name);
      const feet = (way.length - 1) * FEET_A_CELL;
      if (initiative !== undefined) return say('stoneFalls', { what, initiative });
      if (feet < 1) return say('stoneStops', { what });
      return say(stops ? 'stoneRollsUp' : 'stoneRolls', { what, feet });
    }
    case 'unlock':
      return say(beat.made ? 'unlocked' : 'lockHeld', {
        who: nameOf(beat.who),
        total: beat.roll.total,
        dc: beat.dc,
      });
    case 'picksPocket':
      return say(beat.made ? 'picksPocket' : 'pocketHeld', {
        who: nameOf(beat.who),
        whom: nameOf(beat.whom),
        total: beat.roll.total,
        dc: beat.dc,
      });
    case 'burst': {
      const { who, thing, dc = 0, roll, rounds, made } = beat;
      const told = { who: nameOf(who), what: nameOf(thing), total: roll?.total ?? 0, dc, rounds: rounds ?? 0 };
      if (rounds !== undefined) return say(made ? 'battered' : 'batteredInVain', told);
      return say(made ? 'burst' : 'burstNot', told);
    }
    case 'search': {
      const told = { who: nameOf(beat.who), total: beat.roll.total };
      if (beat.by) return say('studied', { ...told, skill: words.skill(beat.by) });
      if (beat.found.length < 1) return say('search', told);
      return say('searchFound', { ...told, whom: beat.found.map(nameOf).join(say('comma')) });
    }
    case 'hide':
      return say(HIDES[beat.failed ?? 'well'], { who: nameOf(beat.who), total: beat.total, dc: beat.dc });
    case 'lose':
    case 'fade':
    case 'outlasts':
    case 'blown':
    case 'washed':
    case 'veer':
    case 'madeOut':
      return say(beat.is, { who: nameOf(beat.who), what: words.doing(beat.spell) });
    case 'seenThrough':
      return say(beat.is, { who: nameOf(beat.who), whom: nameOf(beat.whom), what: words.doing(beat.name) });
    case 'wink':
      return say('wink', { who: nameOf(beat.who), what: words.doing(beat.spell), out: beat.out });
    case 'quench':
      return say('quench', { who: nameOf(beat.who), what: words.doing(beat.spell), by: words.doing(beat.by) });
    case 'drift':
    case 'shift':
    case 'resize':
      return say(beat.is, { who: nameOf(beat.who), what: words.doing(beat.spell), feet: beat.feet });
    case 'grow':
      return beat.size
        ? say('growTo', { who: nameOf(beat.who), size: words.size(beat.size) })
        : say('grow', { who: nameOf(beat.who), span: beat.span });
    case 'phantasm':
      return say('phantasm', { who: nameOf(beat.who), count: beat.count, left: beat.left });
    case 'mirrored': {
      const { faces, sides, least } = beat;
      const said = { who: nameOf(beat.who), count: faces.length, sides, least, faces: faces.join('・') };
      return say(beat.isImage ? 'mirrored' : 'unmirrored', said);
    }
    case 'imageLost':
      return say('imageLost', { who: nameOf(beat.who), left: beat.left });
    case 'steer':
    case 'compelled': {
      const way = encodeI18nMessage(`${COMPASS_GROUP}.${compassOf(beat.heading)}`);
      return say(beat.is, { who: nameOf(beat.who), what: words.doing(beat.name), way });
    }
    case 'stage':
      return say('stage', { who: nameOf(beat.who), what: words.doing(beat.spell), turn: beat.turn });
    case 'fissures':
      return say('fissures', { who: nameOf(beat.who), what: words.doing(beat.spell), count: beat.count });
    case 'ray': {
      const colours = encodeI18nList(
        beat.colours.map((colour) => say(`layer.${colour}`)),
        COMMA
      );
      return say(beat.colours.length > 1 ? 'rays' : 'ray', { who: nameOf(beat.who), colours });
    }
    case 'vanish':
      return say(beat.off ? 'sentOff' : 'vanish', { who: nameOf(beat.who) });
    case 'turnOn':
      return say(beat.is, { who: nameOf(beat.who) });
    case 'gated':
      return say(`gated.${beat.does}`, { who: nameOf(beat.who), by: nameOf(beat.by) });
    case 'addled':
      return say(`addled.${beat.does}`, { who: nameOf(beat.who), die: beat.die, face: beat.face });
    case 'slowCast':
      return say(`slowCast.${beat.comes}`, {
        who: nameOf(beat.who),
        what: words.doing(beat.spell),
        face: beat.face,
        sides: beat.sides,
      });
    case 'poise':
      return say(isHero(beat.who) ? `poise.${beat.on}` : 'poise.unseen', {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
      });
    case 'tied':
      return say('tied', { who: encodeI18nList(beat.order.map(nameOf), ' → ') });
    case 'swap':
      return say('swap', { who: nameOf(beat.who), other: nameOf(beat.with) });
    case 'circles':
      return say(beat.harms ? 'circlesHarm' : beat.holds ? 'circlesIn' : 'circlesOut', {
        who: nameOf(beat.who),
        what: words.doing(beat.spell),
        kinds: encodeI18nList(
          beat.kinds.map((one) => words.creatureType(one)),
          COMMA
        ),
      });
    case 'chant':
      return say('chant', { who: nameOf(beat.who), what: words.doing(beat.spell), left: beat.left });
    case 'finish':
      return say(beat.wasted ? 'finishWasted' : 'finish', { who: nameOf(beat.who), what: words.doing(beat.spell) });
    case 'flee':
      if (beat.place) return say('fleePlace', { who: nameOf(beat.who), what: words.doing(beat.name) });
      return say('flee', { who: nameOf(beat.who), from: nameOf(beat.from) });
    case 'driven':
      return say('driven', { who: nameOf(beat.who), from: nameOf(beat.from), what: words.doing(beat.name) });
    case 'drawn':
      return say('drawn', { who: nameOf(beat.who), from: nameOf(beat.from), what: words.doing(beat.name) });
    case 'obey': {
      const said = { who: nameOf(beat.who), from: nameOf(beat.from), what: words.doing(beat.name) };
      return say(beat.lost ? 'obeyLost' : `obey.${beat.word}`, said);
    }
    case 'order':
      return say(`order.${beat.does}`, {
        who: nameOf(beat.who),
        to: nameOf(beat.to),
        at: beat.at === undefined ? '' : nameOf(beat.at),
      });
    case 'said':
      return say(beat.ends ? 'saidEnding' : 'said', {
        who: nameOf(beat.who),
        to: nameOf(beat.to),
        what: words.doing(beat.name),
        words: beat.words,
      });
    case 'waver':
      return say(`waver.${beat.does}`, { who: nameOf(beat.who), what: words.doing(beat.name) });
    case 'restored':
      return say('restored', { who: nameOf(beat.who), what: words.doing(beat.name), amount: beat.amount });
    case 'uncursed':
      return say('uncursed', { who: nameOf(beat.who), what: words.doing(beat.name) });
    case 'bends':
      return say('bends', { who: nameOf(beat.who), what: words.doing(beat.name), spell: words.spell(beat.spell) });
    case 'regains': {
      const said = { who: nameOf(beat.who), by: words.doing(beat.name), count: beat.count ?? 1 };
      if (beat.slot !== undefined)
        return say(said.count > 1 ? 'regainsSlots' : 'regainsSlot', { ...said, level: beat.slot });
      return say('regains', { ...said, what: words.doing(beat.pool ?? beat.name) });
    }
    case 'feels': {
      const kinds = (beat.found.length > 0 ? beat.found : beat.for).map((one) => words.creatureType(one));
      return say(beat.later ? 'feelsMore' : beat.found.length > 0 ? 'feels' : 'feelsNone', {
        who: nameOf(beat.who),
        kinds: encodeI18nList(kinds, COMMA),
      });
    }
    case 'works':
      return words.wrought(beat.wrought, { who: nameOf(beat.who), what: words.doing(beat.name) });
    case 'booms':
      return say('booms', { what: words.doing(beat.name), feet: beat.feet });
    case 'shoves': {
      const things = beat.things.map((one) => ('arm' in one ? words.doing(one.arm) : words.sought(one.kind)));
      return say('shoves', { what: words.doing(beat.name), things: encodeI18nList([...new Set(things)], COMMA) });
    }
    case 'rests':
      return say('rests', { who: nameOf(beat.who) });
    case 'meal': {
      const { food, water, leftFood, leftWater } = beat;
      const amounts = { food, water: gallonsOf(water), leftFood, leftWater: gallonsOf(leftWater) };
      return say(`meal.${beat.short ? 'short' : beat.byWater ? 'byWater' : 'full'}`, amounts);
    }
    case 'learns':
      return words.learnt(
        beat.learnt,
        { who: nameOf(beat.who), what: words.doing(beat.name) },
        { fighter: nameOf, list: (names) => encodeI18nList(names, COMMA) }
      );
    case 'calls': {
      const said = { who: nameOf(beat.who), what: words.doing(beat.name), days: beat.days };
      if (beat.face === undefined) return say('callsSure', said);
      return say(beat.made ? 'callsHeard' : 'callsUnheard', { ...said, face: beat.face, of: beat.of ?? 0 });
    }
    case 'awaits':
      return say('awaits', { who: nameOf(beat.who), what: words.doing(beat.name), count: beat.rests });
    case 'readied':
      return say(beat.stays ? 'readiedAnew' : 'readied', {
        who: nameOf(beat.who),
        what: words.doing(beat.spell),
        instead: words.doing(beat.instead),
      });
    case 'scribes':
      return say(beat.made ? 'scribes' : 'scribesNot', { who: nameOf(beat.who), what: words.doing(beat.spell) });
    case 'settled':
      return say('settled', { who: nameOf(beat.who), what: words.doing(beat.name) });
    case 'unhealed':
      return say('unhealed', { who: nameOf(beat.who), what: words.doing(beat.name) });
    case 'endures':
      return say('endures', { who: nameOf(beat.who), what: words.doing(beat.name), hp: beat.hp });
    case 'unmoved': {
      if (beat.turned) {
        const { by, to: back } = beat.turned;
        const said = { who: nameOf(beat.who), what: words.doing(beat.name), by: words.doing(by), to: nameOf(back) };
        return say('spellTurned', said);
      }
      const { face, to } = beat.hide ?? {};
      const how = !beat.hide ? 'unmoved' : to === undefined ? 'turnedAside' : 'sentBack';
      return say(how, { who: nameOf(beat.who), what: words.doing(beat.name), face, ...(to ? { by: nameOf(to) } : {}) });
    }
    case 'urged':
      return say(beat.heeds ? `urged.${beat.to}` : 'urged.refuses', {
        who: nameOf(beat.who),
        by: nameOf(beat.by),
      });
    case 'resists':
      return say(beat.not ? 'yieldsAll' : 'resistsAgain', { who: nameOf(beat.who) });
    case 'saveSure':
    case 'yields':
      return say(beat.is, {
        who: nameOf(beat.who),
        what: words.doing(beat.name),
        ability: words.ability(beat.ability),
      });
    case 'headLost':
    case 'headsGrown':
    case 'limbLost':
    case 'limbsGrown':
      return say(beat.is, { who: nameOf(beat.who), count: beat.count, left: beat.left });
    case 'leap':
      return say('leap', { what: words.doing(beat.name), from: nameOf(beat.from), who: nameOf(beat.who) });
    case 'still':
      return say(beat.on ? 'stilled' : 'unstilled', { who: nameOf(beat.who) });
    case 'sickness':
      return say(`sickness.${beat.stage}`, { who: nameOf(beat.who), what: words.doing(beat.name), by: beat.by });
    case 'lured':
      return say(`lured.${beat.goes ? 'goes' : beat.on ? 'on' : 'off'}`, { who: nameOf(beat.who) });
    case 'madness': {
      const { who, name, kind, of, face, lasts } = beat;
      const { name: mad, does } = words.madness(of);
      const how = face === undefined ? 'stress' : 'madness';
      return say(`${how}.${kind}`, { who: nameOf(who), what: words.doing(name), face, lasts, mad, does });
    }
    case 'berserk': {
      if (beat.on && beat.name) return say('berserkBy', { who: nameOf(beat.who), what: words.doing(beat.name) });
      const how = beat.on ? 'berserk' : beat.face === undefined ? 'berserkEnds' : 'berserkNot';
      return say(how, { who: nameOf(beat.who), face: beat.face });
    }
    case 'smash':
      return say('smash', { who: nameOf(beat.who) });
    case 'sway':
      if (beat.turned) return say(beat.on ? 'turned' : 'turnedBack', { who: nameOf(beat.who) });
      return say(beat.on ? 'sway' : 'swayEnds', { who: nameOf(beat.who), by: nameOf(beat.by) });
    case 'possess':
      return say(beat.on ? 'possess' : 'possessEnds', { who: nameOf(beat.who), by: nameOf(beat.by) });
    case 'soul':
      return soulTale(beat, nameOf);
    case 'stores': {
      const how = { kept: 'storesKept', ordered: 'storesOrdered', due: 'storesDue' }[beat.as];
      const about = { who: nameOf(beat.who), at: nameOf(beat.at), what: words.spell(beat.spell), level: beat.level };
      return beat.in === undefined ? say(how, about) : say('storesIn', { ...about, thing: words.doing(beat.in) });
    }
    case 'bonds':
      return say(`bonds.${beat.as}`, { who: nameOf(beat.who), what: words.action(beat.name) });
    case 'escapes': {
      const how = { away: 'escapesAway', home: 'escapesHome', late: 'escapesLate' }[beat.as];
      return say(how, { who: nameOf(beat.who), what: words.trait(beat.name) });
    }
    case 'splits':
      return say('splits', { who: nameOf(beat.who), hp: beat.hp });
    case 'changes':
      if (beat.quiet) return '';
      return beat.into === TRUE_SHAPE
        ? say('changesBack', { who: nameOf(beat.who) })
        : say('changes', { who: nameOf(beat.who), into: words.way(beat.into) });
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
function calledUp(beats: readonly Beat[], { words, nameOf }: TaleNames): string[] {
  const kinds = new Map<string, { name: string; count: number }>();
  for (const beat of beats) {
    if (beat.is !== 'summon' || beat.less || beat.wakes) continue;
    const kind = kinds.get(beat.called.id) ?? { name: beat.name, count: 0 };
    kinds.set(beat.called.id, { ...kind, count: kind.count + 1 });
  }
  const woken = beats.flatMap((beat) =>
    beat.is === 'summon' && beat.wakes && beat.rises
      ? [
          say(beat.itself ? 'comesBack' : 'wakes', {
            who: nameOf(beat.rises.from),
            what: words.creature({ id: beat.called.id, name: beat.name }),
          }),
        ]
      : []
  );
  const came = [...kinds].map(([id, { name, count }]) => {
    const what = words.creature({ id, name });
    return count > 1 ? say('summonMany', { what, count }) : say('summon', { what });
  });
  return [...came, ...woken];
}

/** Harm somebody or something took: how much in all, and of each kind how much and how it was taken. */
interface HarmTaken {
  who: string;
  amount: number;
  parts: readonly { type: DamageKind; amount: number; as?: string }[];
  /** Whether it is hit points lost, and no harm of any kind. */
  loss?: boolean;
}

/** The harm somebody or something took, kind by kind, its one named unless the line is about nobody else. */
function hurt(
  { who, amount, parts, loss }: HarmTaken,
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
  const harm = loss ? say('loss', { amount }) : say('harm', { amount, parts: encodeI18nList(each, COMMA) });
  return isAbout ? harm : say('hurt', { who: nameOf(who), harm });
}

/** What a soul out of its body did, told of whose it is and whose body it has to do with; nothing for one led back. */
function soulTale({ who, does, body, off = [] }: Extract<Beat, { is: 'soul' }>, nameOf: TaleNames['nameOf']): string {
  if (does === 'back') return '';
  const key = {
    leaves: 'soulLeaves',
    takes: 'soulTakes',
    returns: body === undefined ? 'soulReturns' : 'soulReturnsFrom',
    home: 'soulHome',
    breaks: 'soulBreaks',
    doffs: off.length > 1 ? 'soulDoffsBoth' : off[0] === 'shield' ? 'soulDoffsShield' : 'soulDoffs',
  }[does];
  return say(key, { who: nameOf(who), ...(body === undefined ? {} : { body: nameOf(body) }) });
}

/** So many pints as the gallons they are, told to a tenth of one. */
function gallonsOf(pints: number): number {
  return Math.round((pints / PINTS_A_GALLON) * 10) / 10;
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`${GROUP}.${key}`, params);
}

/** What came of the last charge of something being spent, by the die thrown for it. */
function emptiedOf({ breaks, count }: Extract<Beat, { is: 'empties' }>, words: RulesWords): string {
  if (count !== undefined) return say('emptied.regains', { count });
  return breaks === undefined ? say('emptied.nothing') : brokenInto(breaks, words);
}

/** What is left of something magic that broke: nothing, a thing like any other, or something else. */
function brokenInto(as: string, words: RulesWords): string {
  return as === 'gone' || as === 'plain' ? say(`emptied.${as}`) : say('emptied.into', { what: words.doing(as) });
}
