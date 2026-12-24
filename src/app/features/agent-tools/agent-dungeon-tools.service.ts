import { inject, Injectable, Injector } from '@angular/core';
import type { RunWish } from '@axe/application/adventure/adventure-begin.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { anySeed, DEFAULT_RUN_DRAFT, MOST_HEROES } from '@axe/application/adventure/run-draft';
import type { AgentHandler } from '@axe/application/agent/agent-tool-runner.service';
import { AgentViews } from '@axe/application/agent/agent-views.service';
import { AgentToolError } from '@axe/core/agent/agent-error';
import { ObjectStore } from '@axe/core/sync/object-store';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import {
  ADVENTURE_ZONE_IDS,
  type AdventureZone,
  adventureZoneOf,
  zoneOfFloor,
} from '@axe/domain/adventure/adventure-zone';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import {
  DEFAULT_RUN_OPTIONS,
  FOE_LOOKS,
  MARKETS,
  readMarks,
  RUN_ALTITUDES,
  RUN_CLIMATES,
  RUN_PACES,
  RUN_TREASURES,
  type RunOptions,
} from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ADVENTURER_ROLES, type AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import { ENCOUNTER_GRADES, type EncounterGrade } from '@axe/domain/rules5e/encounter-grades';
import { asRulesEdition } from '@axe/domain/rules5e/rules-data';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { findOne, textArg } from '@axe/features/agent-tools/agent-lookup';

/** The argument each kind of ready adventurer is counted in. */
export const AGENT_PARTY_ARGS: Readonly<Record<AdventurerRole, string>> = {
  fighter: 'fighters',
  cleric: 'clerics',
  rogue: 'rogues',
  wizard: 'wizards',
  barbarian: 'barbarians',
  bard: 'bards',
  druid: 'druids',
  monk: 'monks',
  paladin: 'paladins',
  ranger: 'rangers',
  sorcerer: 'sorcerers',
  warlock: 'warlocks',
};

/** The choices of an adventure answered with a yes or a no. */
type RunFlag = { [Key in keyof RunOptions]: RunOptions[Key] extends boolean ? Key : never }[keyof RunOptions];

/** The argument each choice of an adventure that is a yes or a no is given by. */
export const AGENT_RUN_FLAGS: Readonly<Record<RunFlag, string>> = {
  masterExplores: 'master_explores',
  marchesTogether: 'marches_together',
  stopsAtNotice: 'stops_at_notice',
  surprise: 'surprise',
  strikesTheFallen: 'strikes_the_fallen',
  keepsFloors: 'keeps_floors',
  ailments: 'ailments',
  madness: 'madness',
  dreads: 'dreads',
  beastsMet: 'beasts_met',
  supplies: 'supplies',
  dry: 'dry',
  featsBeyond: 'feats_beyond',
};

/**
 * The AI link's tool for going down a dungeon, begun through the service the dungeon panel begins one
 * with. Only a seat that may lead an adventure begins one, as the panel lets only such a seat; one is
 * begun at a time, and none while the room is on one. What adventures are made of is fetched only as the
 * tool is first called, so that a seat that links an AI and goes on none takes on nothing of them.
 */
@Injectable({ providedIn: 'root' })
export class AgentDungeonTools {
  private readonly injector = inject(Injector);
  private readonly runs = inject(AdventureRunService);
  private readonly views = inject(AgentViews);
  private readonly store = inject(ObjectStore);
  private beginning = false;

  readonly handlers: Readonly<Record<string, AgentHandler>> = {
    begin_dungeon: (args) => this.begin(args),
  };

  private async begin(args: Readonly<Record<string, unknown>>): Promise<unknown> {
    this.refuseToBegin();
    if (this.beginning) {
      throw new AgentToolError('failed', 'An adventure is still being begun for this seat. Wait for it to begin.');
    }
    this.beginning = true;
    try {
      const [{ AdventureBeginService }, { OwnHeroesService }] = await trackLazyLoad(
        Promise.all([
          import('@axe/application/adventure/adventure-begin.service'),
          import('@axe/application/adventure/own-heroes.service'),
        ])
      );
      const own = this.injector.get(OwnHeroesService);
      const wish = this.wishOf(args, (reference) => {
        const piece = findOne(
          own.all(),
          reference,
          (one) => one.identifier,
          (one) => this.views.nameOf(one),
          'character'
        );
        if (!own.standing(piece).isReady) {
          throw new AgentToolError(
            'invalid_input',
            `No hit points can be read off the sheet of ${this.views.nameOf(piece)}: choose its items in the dungeon panel first.`
          );
        }
        return piece;
      });
      this.refuseToBegin();
      const run = await this.injector
        .get(AdventureBeginService)
        .begin(wish)
        .catch((error: unknown) => {
          throw new AgentToolError(
            'failed',
            `The adventure could not be begun: ${error instanceof Error ? error.message : String(error)}.`
          );
        });
      return this.answerOf(run);
    } finally {
      this.beginning = false;
    }
  }

  private refuseToBegin(): void {
    const barred = this.runs.barred();
    if (barred === 'master') {
      throw new AgentToolError('not_allowed', 'A game master is in the room, and only they begin an adventure.');
    }
    if (barred === 'board') {
      throw new AgentToolError('not_allowed', 'This seat may not change the board, so it may not begin an adventure.');
    }
    if (DungeonRun.current()) {
      throw new AgentToolError(
        'failed',
        'The room is on an adventure already: whoever leads it ends it from the dungeon panel before another begins.'
      );
    }
  }

  /** What the AI's arguments ask to be begun, each left out as the panel starts on it and the seed rolled afresh. */
  private wishOf(args: Readonly<Record<string, unknown>>, characterOf: (reference: string) => GameCharacter): RunWish {
    const { zone, floor } = this.whereOf(args);
    const references = Array.isArray(args['characters']) ? (args['characters'] as unknown[]) : [];
    const brought = [...new Set(references.map((one) => characterOf(String(one))))];
    const counted = ADVENTURER_ROLES.some((role) => typeof args[AGENT_PARTY_ARGS[role]] === 'number');
    const countOf = (role: AdventurerRole): number => {
      if (counted) return wholeArg(args, AGENT_PARTY_ARGS[role], 0);
      return brought.length > 0 ? 0 : DEFAULT_RUN_DRAFT.party[role];
    };
    const level = wholeArg(args, 'level', 1);
    const heroes = ADVENTURER_ROLES.flatMap((role) => Array.from({ length: countOf(role) }, () => ({ role, level })));
    const going = heroes.length + brought.length;
    if (going < 1 || going > MOST_HEROES) {
      throw new AgentToolError(
        'invalid_input',
        `From one to ${MOST_HEROES} go down, ready adventurers and characters brought together; this asks for ${going}.`
      );
    }
    return {
      zone: zone.id,
      floor,
      seed: wholeArg(args, 'seed', anySeed()),
      edition: asRulesEdition(textArg(args, 'edition')),
      grade: oneOf(ENCOUNTER_GRADES, textArg(args, 'grade'), 'moderate') as EncounterGrade,
      options: this.optionsOf(args),
      heroes,
      own: brought.map(({ identifier }) => identifier),
    };
  }

  private whereOf(args: Readonly<Record<string, unknown>>): { zone: AdventureZone; floor: number } {
    const named = textArg(args, 'zone');
    const asked = typeof args['floor'] === 'number' ? (args['floor'] as number) : null;
    if (!named) {
      const zone = asked === null ? adventureZoneOf(ADVENTURE_ZONE_IDS[0]) : zoneOfFloor(asked);
      return { zone, floor: asked ?? zone.floors[0] };
    }
    const zone = adventureZoneOf(named);
    const [first, last] = zone.floors;
    if (asked !== null && (asked < first || asked > last)) {
      throw new AgentToolError(
        'invalid_input',
        `The ${zone.id} holds floors ${first} to ${last}; floor ${asked} lies in the ${zoneOfFloor(asked).id}.`
      );
    }
    return { zone, floor: asked ?? first };
  }

  private optionsOf(args: Readonly<Record<string, unknown>>): RunOptions {
    const defaults = DEFAULT_RUN_OPTIONS;
    const flags = (Object.keys(AGENT_RUN_FLAGS) as RunFlag[]).map((flag) => {
      const said = args[AGENT_RUN_FLAGS[flag]];
      return [flag, typeof said === 'boolean' ? said : defaults[flag]] as const;
    });
    return {
      ...defaults,
      ...(Object.fromEntries(flags) as Record<RunFlag, boolean>),
      rooms: wholeArg(args, 'rooms', defaults.rooms),
      traps: wholeArg(args, 'traps', defaults.traps),
      treasure: oneOf(RUN_TREASURES, textArg(args, 'treasure'), defaults.treasure),
      pace: oneOf(RUN_PACES, textArg(args, 'pace'), defaults.pace),
      climate: oneOf(RUN_CLIMATES, textArg(args, 'climate'), defaults.climate),
      altitude: oneOf(RUN_ALTITUDES, textArg(args, 'altitude'), defaults.altitude),
      foeLook: oneOf(FOE_LOOKS, textArg(args, 'foe_look'), defaults.foeLook),
      market: oneOf(MARKETS, textArg(args, 'market'), defaults.market),
    };
  }

  private answerOf(run: DungeonRun): unknown {
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    return {
      table: run.table ? { id: run.table.identifier, name: run.table.name } : null,
      zone: run.zone,
      floor: run.floor,
      seed: run.seed,
      edition: run.edition,
      grade: run.grade,
      party: readMarks(run.heroes)
        .flatMap((mark) => named.get(mark) ?? [])
        .map((piece) => this.views.nameOf(piece)),
    };
  }
}

function wholeArg(args: Readonly<Record<string, unknown>>, name: string, fallback: number): number {
  return typeof args[name] === 'number' ? Math.floor(args[name] as number) : fallback;
}

function oneOf<T extends string>(known: readonly T[], value: string, fallback: T): T {
  return (known as readonly string[]).includes(value) ? (value as T) : fallback;
}
