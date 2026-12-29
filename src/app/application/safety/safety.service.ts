import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { PersonalVolumeService } from '@axe/application/media/personal-volume.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ProtocolMarksService } from '@axe/application/sync/protocol-marks.service';
import {
  callSafetyLinesAsked,
  callSafetyResumed,
  callSafetySignal,
  safetyResumed$,
  type SafetySignal,
  safetySignaled$,
} from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { linesByWords, LineTreatment, MAX_LINE_WORDS, SafetyLine } from '@axe/domain/safety/safety-line';

/** How long a seat waits before it may give a signal again. */
export const SIGNAL_REST_MS = 30_000;

/**
 * The signal any player may give, that the table is to stop, go more lightly or rest, and what the table agreed
 * beforehand to leave out. Neither says who: no name is shown, none is written in the chat, a recording or a save, and
 * the service hands on none.
 */
@Injectable({ providedIn: 'root' })
export class SafetyService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly volumes = inject(PersonalVolumeService);
  private readonly protocolMarks = inject(ProtocolMarksService);

  private readonly shown = signal<SafetySignal | null>(null);
  /** The signal given and not yet put away at this seat. */
  readonly card = this.shown.asReadonly();
  /** Whether the table is stopped, which the sound stays off for on past the card being put away. */
  readonly isStopped = signal(false);
  /** The lines written at this seat since the page was opened, which it may take back. */
  private readonly written = signal<ReadonlySet<string>>(new Set());
  private restsUntil = 0;

  /** Whether the room uses the signal, as its game master has it. */
  readonly isOn = computed(() => {
    this.objectChange.versionOf('Config')();
    return this.objectStore.get<Config>('Config')?.safetySignal ?? false;
  });
  /** Whether this seat has the button: whoever plays in a room that uses it, its game master among them. */
  readonly mayGive = computed(() => {
    this.objectChange.trackMyCursor();
    return this.isOn() && this.permission.canEditTabletop();
  });
  /** Whether this seat may have the table go on: the game master, or anyone who plays where there is none. */
  readonly mayResume = computed(() => {
    this.objectChange.networkVersion();
    this.objectChange.trackMyCursor();
    return this.permission.isGameMaster() || (this.permission.canEditTabletop() && !hasGameMaster());
  });

  /** Whether not even the traffic tells the others who gave a signal, as a room server hands it on as its own. */
  readonly isUntraced = computed(() => {
    this.objectChange.networkVersion();
    return Network.transport === 'server';
  });

  /** The names of the others whose version shows no signal, for the game master to know the word may not reach them. */
  readonly unawareSeats = computed(() =>
    this.protocolMarks.seatsWithout('safetyProtocol').map((cursor) => cursor.name || cursor.userId.slice(0, 6))
  );

  readonly lines = computed(
    () => {
      this.objectChange.collectionOf(SafetyLine.aliasName)();
      const lines = this.objectStore.getObjects(SafetyLine);
      for (const line of lines) this.objectChange.versionOf(line.identifier)();
      return linesByWords(lines);
    },
    { equal: () => false }
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    safetySignaled$.subscribe(({ signal: given }) => this.take(given), destroyRef);
    safetyResumed$.subscribe(({ from }) => {
      if (maySayResume(from)) this.goOn();
    }, destroyRef);
  }

  /** Whether the reader may set the signal up for the room. */
  maySetUp(): boolean {
    this.objectChange.trackMyCursor();
    return this.permission.isGameMaster();
  }

  setOn(on: boolean): void {
    const config = this.objectStore.get<Config>('Config');
    if (!config || !this.maySetUp()) return;
    config.safetySignal = on;
    this.objectChange.notifyChanged(config.identifier);
  }

  /** Gives a signal to the whole table. Answers whether it went out: one straight after another does not. */
  give(given: SafetySignal, now = Date.now()): boolean {
    if (!this.mayGive() || now < this.restsUntil) return false;
    this.restsUntil = now + SIGNAL_REST_MS;
    callSafetySignal(given);
    return true;
  }

  /** Puts the card away at this seat alone. */
  putAway(): void {
    this.shown.set(null);
  }

  /** Has the whole table go on, its cards put away and its sound back. */
  resume(): void {
    if (this.mayResume()) callSafetyResumed();
  }

  /** Asks everybody to read the lines, which only the game master may. */
  askToRead(): void {
    if (this.maySetUp()) callSafetyLinesAsked();
  }

  mayWrite(): boolean {
    this.objectChange.trackMyCursor();
    return this.permission.canEditTabletop();
  }

  /** Writes a line for the whole table, saying nothing of who did; one that stands there already is not written twice. */
  addLine(words: string, treatment: LineTreatment): boolean {
    const told = words.trim().slice(0, MAX_LINE_WORDS);
    if (!told || !this.mayWrite()) return false;
    if (this.objectStore.getObjects(SafetyLine).some((line) => line.words === told && line.treated === treatment)) {
      return true;
    }
    const line = new SafetyLine();
    line.words = told;
    line.treatment = treatment;
    line.initialize();
    this.written.update((written) => new Set([...written, line.identifier]));
    return true;
  }

  /** Whether this seat may take a line off: the game master any, and anyone else what they wrote just now. */
  mayTakeOff(line: SafetyLine): boolean {
    if (this.permission.isGameMaster()) return true;
    // A room server keeps no word of who wrote which, and leaves taking one off to the game master.
    return Network.transport !== 'server' && this.written().has(line.identifier) && this.mayWrite();
  }

  takeOff(line: SafetyLine): void {
    if (this.mayTakeOff(line)) line.destroy();
  }

  /** Shows a signal that came in. One to stop takes the place of any other; else the first stands until it is put away. */
  private take(given: SafetySignal): void {
    if (!this.isOn()) return;
    if (given !== 'stop' && this.shown() !== null) return;
    this.shown.set(given);
    if (given === 'stop') this.hush(true);
  }

  private goOn(): void {
    this.shown.set(null);
    this.hush(false);
  }

  private hush(on: boolean): void {
    this.isStopped.set(on);
    this.volumes.hush(on);
  }
}

function hasGameMaster(): boolean {
  return PeerCursor.linkedCursors().some((cursor) => cursor.isGameMaster);
}

/** Whether a seat's word has the table go on, by the same rule its own button is offered by. */
function maySayResume(peerId: string): boolean {
  const cursor = PeerCursor.findByPeerId(peerId);
  if (!cursor) return false;
  return cursor.isGameMaster || (cursor.isPlayer && !hasGameMaster());
}
