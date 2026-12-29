import { inject, Injectable, signal } from '@angular/core';
import { type CharacterImportError, CharacterImportService } from '@axe/application/character/character-import.service';
import { HandoutService } from '@axe/application/handout/handout.service';
import { takeOwnRole } from '@axe/application/lobby/own-role';
import { ScheduleService } from '@axe/application/schedule/schedule.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { WhiteBoardService } from '@axe/application/tabletop/white-board.service';
import { Logger } from '@axe/core/logging/logger';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { detectImportFetchPlan } from '@axe/domain/character/import/import-source';
import { DisclosureMode } from '@axe/domain/disclosure/disclosure';
import { HandoutRole } from '@axe/domain/handout/handout-role';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { titleOfYoki } from '@axe/domain/yoki/yoki-link';
import type { YokiSession, YokiSheet, YokiSlot } from '@axe/domain/yoki/yoki-session';
import { clearToBlankTable } from '@axe/features/tabletop/tutorial/put-away-tutorial';

/** How many sheets are read at once, each from a site of somebody else's. */
const AT_ONCE = 4;
/** How many cells from the near edge of the table the pieces are lined up. */
const FROM_EDGE = 4;

/** What of a session the room is laid out with. */
export interface YokiChoice {
  readonly room: boolean;
  readonly date: boolean;
  readonly handouts: boolean;
  readonly pieces: boolean;
  /** A saved room to go on from, with what it lacks put in; a blank table where there is none. */
  readonly onto: File | null;
}

/** What came of a sheet: a piece made of it, one that was there already, or why there is none. */
export interface SheetOutcome {
  readonly sheet: YokiSheet;
  readonly came: 'made' | 'kept' | CharacterImportError;
  readonly name: string;
}

export type PrepareState =
  | { readonly at: 'choosing'; readonly isUnread: boolean }
  | { readonly at: 'preparing' }
  | { readonly at: 'done'; readonly sheets: readonly SheetOutcome[]; readonly roles: number };

/** Lays a room out for a session of Yoki, with the reader as its game master, and reads again the sheets that failed. */
@Injectable({ providedIn: 'root' })
export class YokiPrepareService {
  private readonly objectStore = inject(ObjectStore);
  private readonly archiver = inject(FileArchiver);
  private readonly boards = inject(WhiteBoardService);
  private readonly history = inject(TableHistoryService);
  private readonly imports = inject(CharacterImportService);
  private readonly handouts = inject(HandoutService);
  private readonly schedule = inject(ScheduleService);

  /** How many pieces the row is laid out for. */
  private rowLength = 1;
  private readonly moved = signal<PrepareState>({ at: 'choosing', isUnread: false });
  readonly state = this.moved.asReadonly();

  /** Whether the sites of these sheets are read by their address. One of any other is to be put in by hand. */
  static isReadable(sheet: YokiSheet): boolean {
    const { kind } = detectImportFetchPlan(sheet.url);
    return kind === 'fetch' || kind === 'jsonp';
  }

  /** Lays the room out. Nothing of the sites the sheets lie on is asked before this. */
  async prepare(session: YokiSession, choice: YokiChoice, dateWords: string): Promise<void> {
    if (this.state().at === 'preparing') return;
    this.moved.set({ at: 'preparing' });
    const roleBefore = PeerCursor.myRole;
    takeOwnRole(PeerRole.GameMaster);
    if (choice.onto) {
      const { dataRead } = await this.archiver.load([choice.onto], undefined, { check: 'agreed', tellsItself: true });
      if (!dataRead) {
        takeOwnRole(roleBefore);
        this.moved.set({ at: 'choosing', isUnread: true });
        return;
      }
      takeOwnRole(PeerRole.GameMaster);
    } else {
      this.history.quietly(() => clearToBlankTable(this.boards, this.objectStore));
    }
    const config = Config.instance;
    const before = choice.onto ? config.yokiLink : null;
    config.yokiLink = {
      id: session.id,
      name: session.name,
      url: session.groupUrl,
      room: choice.room ? session.name : '',
      made: before?.made ?? [],
    };
    const roles = choice.handouts ? this.layOut(session.slots) : 0;
    if (choice.date && session.at !== null) this.schedule.decide(titleOfYoki(session), session.at, dateWords);
    const sheets = choice.pieces ? await this.readAll(session.sheets) : [];
    this.moved.set({ at: 'done', sheets, roles });
  }

  /** Reads a sheet again that could not be read. */
  async readAgain(sheet: YokiSheet): Promise<void> {
    const state = this.state();
    if (state.at !== 'done') return;
    const outcome = await this.read(
      sheet,
      state.sheets.findIndex((one) => one.sheet === sheet)
    );
    this.moved.set({ ...state, sheets: state.sheets.map((one) => (one.sheet === sheet ? outcome : one)) });
  }

  /** Writes the roles the room does not hold yet, each with who it was given to over there as no more than a plan. */
  private layOut(slots: readonly YokiSlot[]): number {
    let written = 0;
    for (const { pos, label, summary, secret, assigned } of slots) {
      const name = label || `HO${pos}`;
      if (HandoutRole.all().some((role) => role.name === name && role.front === summary)) continue;
      const role = this.handouts.create(name);
      if (!role) continue;
      this.handouts.write(role, { front: summary });
      this.handouts.keep(role, { back: secret, planned: assigned });
      written++;
    }
    return written;
  }

  private async readAll(sheets: readonly YokiSheet[]): Promise<SheetOutcome[]> {
    this.rowLength = sheets.length;
    const outcomes: SheetOutcome[] = [];
    const waiting = [...sheets.entries()];
    const reader = async (): Promise<void> => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const [at, sheet] = next;
        outcomes[at] = await this.read(sheet, at);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, reader));
    return outcomes;
  }

  private async read(sheet: YokiSheet, at: number): Promise<SheetOutcome> {
    const known = this.pieceMadeOf(sheet);
    if (known) {
      this.goesWith(sheet, known);
      return { sheet, came: 'kept', name: known.name };
    }
    if (!YokiPrepareService.isReadable(sheet)) return { sheet, came: 'unsupported', name: sheet.pc };
    const { character, error } = await this.imports.importFromText(sheet.url, false).catch((reason: unknown) => {
      Logger.warn('[Yoki] could not read a sheet', reason);
      return { character: null, error: 'failed' as const };
    });
    if (!character) return { sheet, came: error ?? 'failed', name: sheet.pc };
    // It is for its player to take with their role, and until then for everybody to see.
    character.owner = '';
    character.disclosureMode = DisclosureMode.All;
    character.location = { name: 'table', ...placeInRow(at, this.rowLength) };
    character.update();
    this.goesWith(sheet, character);
    const link = Config.instance.yokiLink;
    if (link) Config.instance.yokiLink = { ...link, made: [...link.made, { url: sheet.url, name: character.name }] };
    return { sheet, came: 'made', name: character.name };
  }

  /** The piece this room had made of a sheet before, where it still stands under the name it was given. */
  private pieceMadeOf(sheet: YokiSheet): GameCharacter | null {
    const made = Config.instance.yokiLink?.made.find(({ url }) => url === sheet.url);
    if (!made) return null;
    return this.objectStore.getObjects(GameCharacter).find(({ name }) => name === made.name) ?? null;
  }

  /** Has a piece handed over with the role planned for whoever plays it. */
  private goesWith(sheet: YokiSheet, piece: GameCharacter): void {
    const role = HandoutRole.all().find((one) => one.kept?.planned === sheet.member && !one.isDealt);
    if (!role || !sheet.member) return;
    const things = role.kept?.things ?? [];
    if (things.some(({ name }) => name === piece.name)) return;
    this.handouts.keep(role, { things: [...things, { identifier: piece.identifier, name: piece.name }] });
  }
}

/** Where a piece of a row stands: in the middle of the table from side to side, a little in from its near edge. */
function placeInRow(at: number, count: number): { x: number; y: number } {
  const { width, height, gridSize } = TableSelecter.instance.viewTable ?? { width: 20, height: 15, gridSize: 50 };
  const first = Math.max(0, Math.floor((width - count) / 2));
  return { x: Math.min(width - 1, first + at) * gridSize, y: Math.max(0, height - FROM_EDGE) * gridSize };
}
