import { computed, inject, Injectable, signal } from '@angular/core';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { takeOwnRole } from '@axe/application/lobby/own-role';
import { ScenarioAskService } from '@axe/application/scenario-share/scenario-ask.service';
import { readScenarioFile, type ScenarioFile, scenarioFileNameOf } from '@axe/application/scenario-share/scenario-file';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BoardSceneLoader } from '@axe/application/tabletop/board-scene-loader';
import { emitScenarioPackDropped } from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { Network } from '@axe/core/network/network';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { calcSHA256Async } from '@axe/core/storage/file-reader-util';
import { readZipEntries } from '@axe/core/storage/zip-archive';
import { ObjectStore } from '@axe/core/sync/object-store';
import { fetchFile, FetchFileError, type FetchFileProblem } from '@axe/core/util/fetch-file';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { ScenarioAbout } from '@axe/domain/scenario-share/scenario-about';
import { isReleaseFile, MAX_SCENARIO_BYTES, type ScenarioLink } from '@axe/domain/scenario-share/scenario-link';
import { BoardScene } from '@axe/domain/scene/board-scene';

/**
 * Why a scenario did not start: what kept its file from being fetched, that it lies in a GitHub release, which no page
 * may read, that the address is none that may be used, or that the file holds no scenario or would not go in.
 */
export type ScenarioProblem = FetchFileProblem | 'release' | 'unusable' | 'noScenario' | 'unread';

/** Where the door stands: asking whether to look, fetching, showing the cover, setting the room out, or telling why not. */
export type DoorState =
  | { readonly at: 'asked'; readonly link: ScenarioLink }
  | { readonly at: 'fetching'; readonly link: ScenarioLink; readonly received: number }
  | { readonly at: 'cover'; readonly scenario: ScenarioFile; readonly changed?: boolean }
  | { readonly at: 'starting'; readonly scenario: ScenarioFile }
  | { readonly at: 'failed'; readonly problem: ScenarioProblem };

/** A scenario started on this page, and the table it took the place of. */
export interface StartedScenario {
  readonly about: ScenarioAbout;
  /** The table as it was, to be put back; null where the scenario went into a room in play. */
  readonly before: File | null;
}

/** Fetches a scenario on the reader's word, shows its cover, and sets its room out with them as its game master. */
@Injectable({ providedIn: 'root' })
export class ScenarioDoorService {
  private readonly asking = inject(ScenarioAskService);
  private readonly saves = inject(SaveDataService);
  private readonly archiver = inject(FileArchiver);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly scenes = inject(BoardSceneLoader);

  private readonly moved = signal<DoorState | null>(null);
  private readonly running = signal<StartedScenario | null>(null);
  private fetching: AbortController | null = null;
  private roleBefore: PeerRole = PeerRole.Player;

  readonly state = computed<DoorState | null>(() => {
    const moved = this.moved();
    if (moved) return moved;
    const asked = this.asking.asked();
    if (asked === null) return null;
    return asked === 'unusable' ? { at: 'failed', problem: 'unusable' } : { at: 'asked', link: asked };
  });
  readonly started = this.running.asReadonly();
  /** Whether the reader is in a room, where only its game master may set another out. */
  readonly inRoom = computed(() => {
    this.objectChange.networkVersion();
    return Network.peer.isRoom;
  });
  readonly mayStart = computed(() => {
    this.objectChange.trackMyCursor();
    return !this.inRoom() || PeerCursor.isMyselfGameMaster;
  });

  /** Fetches the scenario asked for and looks into it as far as its cover. Nothing is fetched before this. */
  async look(): Promise<void> {
    const state = this.state();
    if (state?.at !== 'asked') return;
    const { link } = state;
    if (isReleaseFile(link.url)) return this.fail('release');
    this.moved.set({ at: 'fetching', link, received: 0 });
    const calling = (this.fetching = new AbortController());
    try {
      const blob = await fetchFile(link.url, {
        maxBytes: MAX_SCENARIO_BYTES,
        signal: calling.signal,
        onProgress: (received) => this.moved.set({ at: 'fetching', link, received }),
      });
      const scenario = await readScenarioFile(blob, scenarioFileNameOf(link.url));
      const changed = link.sha256 !== undefined && (await calcSHA256Async(blob)) !== link.sha256;
      if (calling.signal.aborted) return;
      if (scenario) this.moved.set({ at: 'cover', scenario, changed });
      else this.fail('noScenario');
    } catch (reason) {
      if (calling.signal.aborted) return;
      this.fail(reason instanceof FetchFileError ? reason.problem : 'unread');
    }
  }

  /**
   * Sets the scenario's room out and puts its first scene on, with the reader as its game master. The table it takes
   * the place of is kept, for {@link putBack}; in a room in play the reader is asked first, as for any saved room.
   */
  async start(): Promise<void> {
    const state = this.state();
    if (state?.at !== 'cover' || !this.mayStart()) return;
    const { scenario } = state;
    this.moved.set({ at: 'starting', scenario });
    const inRoom = this.inRoom();
    try {
      const before = inRoom ? null : await this.tableAsItIs();
      this.roleBefore = PeerCursor.myRole;
      if (!inRoom) takeOwnRole(PeerRole.GameMaster);
      const { dataRead, declined } = await this.load(scenario.file, inRoom ? 'ask' : 'agreed');
      if (!dataRead) {
        if (!inRoom) takeOwnRole(this.roleBefore);
        if (declined) this.moved.set({ at: 'cover', scenario });
        else this.fail('unread');
        return;
      }
      await this.putOnFirstScene(scenario.about);
      this.running.set({ about: scenario.about, before });
      this.asking.settle();
      this.moved.set(null);
    } catch (reason) {
      Logger.error('[ScenarioDoor] could not set the scenario out', reason);
      this.fail('unread');
    }
  }

  /** Hands the scenario to the panel that adds parts of one to the room as it stands. */
  async addToRoom(): Promise<void> {
    const state = this.state();
    if (state?.at !== 'cover') return;
    const { file } = state.scenario;
    emitScenarioPackDropped({ entries: await readZipEntries(file), fileName: file.name });
    this.leave();
  }

  /** Puts back the table the scenario took the place of, and the reader in the role they had. */
  async putBack(): Promise<void> {
    const before = this.running()?.before;
    if (!before) return;
    const { dataRead } = await this.load(before, 'agreed');
    if (!dataRead) return;
    takeOwnRole(this.roleBefore);
    this.leave();
  }

  /** Turns the scenario down, calling off what is being fetched, or puts its first steps away. */
  leave(): void {
    this.fetching?.abort();
    this.fetching = null;
    this.moved.set(null);
    this.running.set(null);
    this.asking.settle();
    this.asking.standing.set(false);
  }

  private fail(problem: ScenarioProblem): void {
    this.moved.set({ at: 'failed', problem });
  }

  private load(file: File, check: 'ask' | 'agreed') {
    return this.archiver.load([file], undefined, { check, tellsItself: true });
  }

  private async tableAsItIs(): Promise<File> {
    const blob = await this.saves.createWholeRoomArchiveAsync();
    return new File([blob], 'before-scenario.zip', { type: 'application/zip' });
  }

  private async putOnFirstScene({ firstScene }: ScenarioAbout): Promise<void> {
    const scene = firstScene ? this.objectStore.get(firstScene) : null;
    if (scene instanceof BoardScene) (await this.scenes.load())?.apply(scene, { text: false });
  }
}
