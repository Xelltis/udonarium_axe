import { Battle, Beat, Fighter, fighterFrom, isUp, winnerOf } from '@axe/domain/rules5e/battle';
import { BattleGround, openGround } from '@axe/domain/rules5e/battle-ground';
import { NAMES_JA } from '@axe/domain/rules5e/books/names.ja';
import { SRD_5_1 } from '@axe/domain/rules5e/books/srd-5.1/book';
import { SRD_5_2_1 } from '@axe/domain/rules5e/books/srd-5.2.1/book';
import { takeLegendary, takeStep } from '@axe/domain/rules5e/choose';
import { withFeatureSpells } from '@axe/domain/rules5e/feature-spells';
import { withItemSpells } from '@axe/domain/rules5e/item-spells';
import { wentLed } from '@axe/domain/rules5e/mounted';
import { sizeMet } from '@axe/domain/rules5e/own-shapes';
import { CELLS_OF_SIZE, Creature, RulesEdition, RulesNames, Spell, SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { bestiaryOf } from '@axe/domain/rules5e/summon-blocks';
import { beginTurn, endTurn, passTurn } from '@axe/domain/rules5e/turn-bounds';

const BOOKS = { '5.1': SRD_5_1, '5.2.1': SRD_5_2_1 };

/** The monsters and the spells of an edition, as the app ships them. */
export interface RulesShelf {
  monsters: readonly Creature[];
  spells: readonly Spell[];
  monster: (id: string) => Creature;
  spellOf: (id: string) => Spell | undefined;
}

const shelves = new Map<RulesEdition, RulesShelf>();

/** An edition of the rules, put together once. */
export function rulesShelf(edition: RulesEdition): RulesShelf {
  const known = shelves.get(edition);
  if (known) return known;
  const { monsters, spells } = BOOKS[edition];
  const byId = new Map(spells.map((spell) => [spell.id, spell]));
  const shelf: RulesShelf = {
    monsters,
    spells,
    monster: (id) => {
      const found = monsters.find((one) => one.id === id);
      if (!found) throw new Error(`no monster ${id} in ${edition}`);
      return found;
    },
    spellOf: withFeatureSpells(
      withItemSpells((id) => byId.get(id), edition),
      edition
    ),
  };
  shelves.set(edition, shelf);
  return shelf;
}

/** The names of the rules in Japanese. */
export function rulesNames(): RulesNames {
  return NAMES_JA;
}

/** Draws that bring up the same dice every time. */
export function seededDraw(seed: number): Draw {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Draws that bring up the faces given, each with the sides of its die, and middling ones after them. */
export function rolls(...faces: (readonly [face: number, sides: number])[]): Draw {
  const left = [...faces];
  return () => {
    const next = left.shift();
    return next ? (next[0] - 0.5) / next[1] : 0.5;
  };
}

/** A plain fighter with one blow, whose numbers a test can change. */
export function dummy(over: Partial<Creature> = {}): Creature {
  return {
    id: 'dummy',
    name: 'Dummy',
    size: 'medium',
    type: 'humanoid',
    alignment: 'unaligned',
    ac: 12,
    initiative: 0,
    hp: 20,
    hitDice: '4d8',
    speed: { walk: 30 },
    scores: [10, 10, 10, 10, 10, 10],
    saves: [0, 0, 0, 0, 0, 0],
    passivePerception: 10,
    tongues: ['common'],
    cr: 1,
    xp: 200,
    actions: [
      {
        kind: 'attack',
        name: 'Club',
        text: '',
        to: 'melee',
        bonus: 4,
        reach: 5,
        hit: { damage: [{ dice: '1d6+2', type: 'bludgeoning' }] },
      },
    ],
    ...over,
  };
}

/** A fight on open ground, each fighter given by its id, its side, its numbers, and where it stands. */
export function battleOf(
  fighters: readonly (readonly [id: string, creature: Creature, col: number, row: number])[],
  over: { edition?: RulesEdition; ground?: BattleGround; pouch?: Record<string, number> } = {}
): Battle {
  const edition = over.edition ?? '5.2.1';
  const ground = over.ground ?? openGround(20, 20);
  return {
    edition,
    ground,
    fighters: fighters.map(([id, creature, col, row]) =>
      fighterFrom(
        id,
        id.startsWith('foe') ? 'foes' : 'party',
        creature,
        row * ground.grid.cols + col,
        CELLS_OF_SIZE[sizeMet(creature)]
      )
    ),
    standing: [],
    ...(over.pouch ? { pouch: over.pouch } : {}),
    round: 1,
    turn: fighters[0]?.[0] ?? '',
    spellOf: rulesShelf(edition).spellOf,
    book: rulesShelf(edition).spells,
    bestiary: bestiaryOf(rulesShelf(edition).monsters, edition),
  };
}

/** The fighter of an id, which has to be there. */
export function fighterIn(battle: Battle, id: string): Fighter {
  const found = battle.fighters.find((one) => one.id === id);
  if (!found) throw new Error(`no fighter ${id}`);
  return found;
}

/**
 * Fights a fight out, everybody seeing to itself, and gives back everything that happened. Whoever comes into
 * it on the way, as one a spell calls up does, acts from the round after.
 */
export function fightOut(battle: Battle, draw: Draw, mostRounds = 30): Beat[] {
  const beats: Beat[] = [];
  for (; battle.round <= mostRounds && !winnerOf(battle); battle.round++) {
    const order = [...battle.fighters].sort((a, b) => b.initiative - a.initiative);
    for (const fighter of order) {
      if (winnerOf(battle) || wentLed(battle, fighter)) continue;
      if (fighter.dead) {
        beats.push(...passTurn(battle, fighter.id, draw));
        continue;
      }
      beats.push(...beginTurn(battle, fighter, draw));
      for (let steps = 0; ; steps++) {
        const step = takeStep(battle, fighter, draw);
        if (!step) break;
        beats.push(...step);
        if (steps > 40) throw new Error(`${fighter.id} never ends its turn`);
      }
      beats.push(...endTurn(battle, fighter, draw));
      for (const other of order) {
        if (other !== fighter && isUp(other)) beats.push(...takeLegendary(battle, other, draw));
      }
    }
  }
  return beats;
}

/** What was dealt to somebody in what happened, by the kinds of harm. */
export function dealtTo(beats: readonly Beat[], target: string): Record<string, number> {
  const wounds = beats.filter(
    (beat): beat is Extract<Beat, { is: 'hurt' }> => beat.is === 'hurt' && beat.who === target
  );
  const dealt: Record<string, number> = {};
  for (const { type, amount } of wounds.flatMap(({ parts }) => parts)) dealt[type] = (dealt[type] ?? 0) + amount;
  return dealt;
}

/** One that casts the spells named by its wisdom, each from the level of slot told, against a difficulty of 13. */
export function casterOf(spells: Readonly<Record<string, number>>, over: Partial<Creature> = {}): Creature {
  const casting: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'wis',
    dc: 13,
    bonus: 5,
    spells: Object.entries(spells).map(([spell, slot]) => ({ spell, slot })),
    slots: { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1, 7: 1, 8: 1, 9: 1 },
  };
  return dummy({ actions: [casting, ...dummy().actions!], scores: [10, 10, 10, 10, 16, 10], ...over });
}
