import { inject, Injectable } from '@angular/core';
import { HeldTableService } from '@axe/application/file/held-table.service';
import {
  ScenarioPackExportService,
  type ScenarioPackSource,
} from '@axe/application/scenario-pack/scenario-pack-export.service';
import type { GameObject } from '@axe/core/sync/game-object';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { PackKind } from '@axe/domain/scenario-pack/scenario-pack';

/** The kind of the parts that are told by their kinds alone, however many there are of each. */
export const OTHER_PARTS = 'other';

/**
 * The kinds that are no parts of a scenario, but may go along into a room all the same, in the order they
 * are listed, each with what it is called.
 */
export const OTHER_KINDS: Readonly<Record<string, string>> = {
  'light-source': 'feature.boardSwitch.thing.light-source',
  'dice-symbol': 'feature.boardSwitch.thing.dice-symbol',
  coin: 'feature.boardSwitch.thing.coin',
  range: 'feature.boardSwitch.thing.range',
  'table-ruler': 'feature.boardSwitch.thing.table-ruler',
  'effect-field': 'feature.boardSwitch.thing.effect-field',
  terrain: 'feature.boardSwitch.thing.terrain',
  party: 'feature.boardSwitch.thing.party',
  'progress-clock': 'feature.progressClock.title',
  'switch-flag': 'feature.boardSwitch.flags.title',
  'stamp-pack': 'feature.featureGuide.entry.stamps.name',
  playlist: 'feature.media.jukebox.tabPlaylist',
};

/** Something of the table on this page that may go along into a room: one thing by its name, or all of a kind by what the kind is called. */
export interface HeldPart {
  readonly kind: PackKind | typeof OTHER_PARTS;
  readonly identifier: string;
  readonly name: string;
  readonly folder: string;
  /** What the kind is called and how many there are of it, for a part that is all of a kind. */
  readonly all?: { readonly labelKey: string; readonly count: number };
}

/** The parts of the table that came from elsewhere, as they stood when it was opened. */
export class HeldTableParts {
  readonly parts: readonly HeldPart[];
  private readonly held: ReadonlyMap<string, GameObject>;
  private readonly ofKind = new Map<string, string[]>();

  constructor(
    things: readonly GameObject[],
    private readonly source: ScenarioPackSource
  ) {
    this.held = new Map(things.map((thing) => [thing.identifier, thing]));
    for (const thing of things) {
      if (!(thing.aliasName in OTHER_KINDS)) continue;
      this.ofKind.set(thing.aliasName, [...(this.ofKind.get(thing.aliasName) ?? []), thing.identifier]);
    }
    this.parts = [
      ...source.candidates.filter(({ identifier }) => this.held.has(identifier)),
      ...Object.entries(OTHER_KINDS).flatMap(([alias, labelKey]) => {
        const count = this.ofKind.get(alias)?.length ?? 0;
        if (count < 1) return [];
        return [{ kind: OTHER_PARTS, identifier: alias, name: '', folder: '', all: { labelKey, count } } as const];
      }),
    ];
  }

  /** What a part uses of the others, as a scene its table and its pieces. */
  usedIn(identifier: string): readonly string[] {
    return this.held.has(identifier) ? this.source.usedIn(identifier) : [];
  }

  /** The things some parts come to, by identifier: all there are of a kind, and with a piece those that are parts of it. */
  thingsOf(parts: Iterable<string>): string[] {
    return [...parts].flatMap((part) => {
      const kind = this.ofKind.get(part);
      if (kind) return kind;
      const thing = this.held.get(part);
      const along = thing instanceof GameCharacter ? thing.partsAlong().map(({ identifier }) => identifier) : [];
      return [part, ...along];
    });
  }
}

/** Opens the table that came from elsewhere for the reader to pick what of it goes along into a room. */
@Injectable({ providedIn: 'root' })
export class HeldTablePartsService {
  private readonly heldTable = inject(HeldTableService);
  private readonly packs = inject(ScenarioPackExportService);

  open(): HeldTableParts {
    return new HeldTableParts(this.heldTable.things(), this.packs.open());
  }
}
