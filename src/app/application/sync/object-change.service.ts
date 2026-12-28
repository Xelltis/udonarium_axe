import { DestroyRef, inject, Injectable, Signal, signal, untracked, WritableSignal } from '@angular/core';
import {
  type CoinFlipEvent,
  type CursorMoveEvent,
  type FileSyncEvent,
  type HeartBeatEvent,
  type IdentifierEvent,
  type NetworkErrorEvent,
  type NetworkPeerEvent,
  type ObjectDeleteEvent,
  type PeerReconnectEvent,
  subscribeNetworkBindings,
  type WritingMessageEvent,
} from '@axe/application/sync/object-change-network-helpers';
import {
  alarmPop$,
  alarmTimeUp$,
  ccfoliaRoomDropped$,
  endOldVote$,
  fileLoaded$,
  fileResourceUpdated$ as domainFileResourceUpdated$,
  finishVote$,
  imageDropped$,
  loadConfig$,
  messageAdded$,
  portraitChosen$,
  selectFile$,
  soundOnlyCutIn$,
  startCutIn$,
  startVote$,
  stopCutIn$,
  stopCutInByBgm$,
  xmlLoaded$,
} from '@axe/core/event/domain-events';
import { EventChannel, heldBy, ReadableChannel } from '@axe/core/event/event-channel';
import { networkMessage$ } from '@axe/core/network/network-messaging';
import { peerStatsUpdated$ } from '@axe/core/network/peer-stats-events';
import {
  childrenChanged$,
  type ChildrenChangeEvent,
  membershipChanged$,
  objectChanged$,
  type ObjectChangeEvent,
} from '@axe/core/sync/object-event-extension';
import { ObjectNode } from '@axe/core/sync/object-node';
import { objectAdded$, objectRemoved$, type ObjectStoreEvent } from '@axe/core/sync/object-store-events';
import { debounce } from '@axe/core/util/debounce';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

export type {
  CoinFlipEvent,
  CursorMoveEvent,
  FileSyncEvent,
  HeartBeatEvent,
  IdentifierEvent,
  NetworkErrorEvent,
  NetworkPeerEvent,
  ObjectDeleteEvent,
  PeerReconnectEvent,
  WritingMessageEvent,
} from '@axe/application/sync/object-change-network-helpers';
export type {
  AlarmPopEvent,
  AlarmTimeUpEvent,
  CutInEvent,
  FileSelectedEvent,
  FinishVoteEvent,
  ImageDroppedEvent,
  LoadConfigEvent,
  MessageAddedEvent,
  XmlLoadedEvent,
} from '@axe/core/event/domain-events';
export type { ObjectChangeEvent } from '@axe/core/sync/object-event-extension';

/** One listener of `ObjectChangeService.onTreeChangedFor`, with the nodes it is asking about. */
interface TreeListener {
  readonly getIdentifiers: () => readonly string[];
  readonly listener: (identifier: string) => void;
}

@Injectable({
  providedIn: 'root',
})
export class ObjectChangeService {
  private readonly destroyRef = inject(DestroyRef);

  /**
   * The page's own channels, handed on so that whatever is subscribed through this service goes
   * when the service does, whether or not the subscriber gave a destroy handle of its own.
   */
  private held<T>(channel: ReadableChannel<T>): ReadableChannel<T> {
    return heldBy(channel, this.destroyRef);
  }

  /** Batched object change notifications (from both local and network sources) */
  readonly objectChanged$: ReadableChannel<ObjectChangeEvent> = this.held(objectChanged$);
  /** Batched children hierarchy change notifications */
  readonly childrenChanged$: ReadableChannel<ChildrenChangeEvent> = this.held(childrenChanged$);
  /** Emitted synchronously when an object is added to ObjectStore. */
  readonly objectAdded$: ReadableChannel<ObjectStoreEvent> = this.held(objectAdded$);
  /** Emitted synchronously when an object is removed from ObjectStore. */
  readonly objectRemoved$: ReadableChannel<ObjectStoreEvent> = this.held(objectRemoved$);

  private readonly _versions = new Map<string, WritableSignal<number>>();

  /**
   * A signal that moves each time the object changes, and for a node each time anything beneath it
   * does: a field written on a node however deep, or a node put under it, taken out, deleted or put
   * in another order, whether here or by a peer. A computation that reads a node and what is beneath
   * it follows the node's version alone, not every node under it.
   */
  versionOf(identifier: string): Signal<number> {
    let sig = this._versions.get(identifier);
    if (!sig) {
      sig = signal(0);
      this._versions.set(identifier, sig);
    }
    return sig.asReadonly();
  }

  private readonly _fieldVersions = new Map<string, WritableSignal<number>>();

  /**
   * A signal that moves each time a field of the object itself is written, here or by a peer, it is
   * changed by hand (`notifyChanged`), or it is taken out: not as anything beneath it changes, which
   * `versionOf` follows. A computation that reads only the fields of a node, as one that reads the grid
   * of a table does, follows this one, and is not worked out again as a block or the ground on the
   * table is painted.
   */
  fieldsVersionOf(identifier: string): Signal<number> {
    let sig = this._fieldVersions.get(identifier);
    if (!sig) {
      sig = signal(0);
      this._fieldVersions.set(identifier, sig);
    }
    return sig.asReadonly();
  }

  /** A field of the object itself changed: its fields version moves. */
  private fieldsChanged(identifier: string): void {
    this._fieldVersions.get(identifier)?.update((v) => v + 1);
  }

  private readonly _membershipVersions = new Map<string, WritableSignal<number>>();

  /**
   * A signal that moves each time a node is put directly under the node or taken out from under it,
   * here or by a peer, or the node itself is taken out: not as a field of one of them is written, nor
   * as anything further down comes or goes. A computation that finds the children of a node, as the
   * blocks of a table, and reads each child's own version, follows this one and the node's fields
   * version rather than `versionOf`.
   */
  membershipVersionOf(identifier: string): Signal<number> {
    let sig = this._membershipVersions.get(identifier);
    if (!sig) {
      sig = signal(0);
      this._membershipVersions.set(identifier, sig);
    }
    return sig.asReadonly();
  }

  /**
   * Follows a node's own fields and which children stand directly under it, and not what is written
   * on them: for a computation that finds the children of a node and reads each child's own version.
   */
  trackFieldsAndMembers(identifier: string): void {
    this.fieldsVersionOf(identifier)();
    this.membershipVersionOf(identifier)();
  }

  private readonly _treeListeners = new Set<TreeListener>();

  /**
   * Listens for every change that moves the version of one of the given nodes (`versionOf`): a field
   * of the node itself, or anything beneath it written, put there, taken out, deleted or put in another
   * order, here or by a peer. A change beneath is told as the node's own, once a batch, so nothing walks
   * the tree under it. `getIdentifiers` is asked on each change, so the nodes may move as a component's
   * input does.
   * @returns the unsubscribe function. Passing a `destroyRef` cleans it up automatically.
   */
  onTreeChangedFor(
    getIdentifiers: () => readonly string[],
    listener: (identifier: string) => void,
    destroyRef?: DestroyRef
  ): () => void {
    const entry: TreeListener = { getIdentifiers, listener };
    this._treeListeners.add(entry);
    const off = () => this._treeListeners.delete(entry);
    destroyRef?.onDestroy(off);
    return off;
  }

  /** A node's own fields or something beneath it changed: its version moves, and whoever listens for it is told. */
  private treeChanged(identifier: string): void {
    this._versions.get(identifier)?.update((v) => v + 1);
    if (this._treeListeners.size === 0) return;
    for (const entry of Array.from(this._treeListeners)) {
      if (this._treeListeners.has(entry) && entry.getIdentifiers().includes(identifier)) entry.listener(identifier);
    }
  }

  /** A coin you flipped starts spinning here, without waiting for the round trip. */
  notifyCoinFlipped(identifier: string, face: string): void {
    this._flipCoin$.emit({ identifier, face });
  }

  /** A die you threw starts rolling here, without waiting for the round trip. */
  notifyDiceRolled(identifier: string): void {
    this._rollDiceSymbol$.emit({ identifier });
  }

  /**
   * Moves the `versionOf` signal of an object by hand, for a change no sync var reports, and at once
   * that of every node it lies beneath, as a change beneath a node moves the node's own; whoever
   * listens for any of them (`onTreeChangedFor`) is told.
   *
   * Nothing is sent to other peers, and a version nothing has followed yet is left as it is.
   */
  notifyChanged(identifier: string): void {
    this.fieldsChanged(identifier);
    for (const at of [identifier, ...ObjectNode.ancestorIdentifiersOf(identifier)]) this.treeChanged(at);
  }

  private readonly _collections = new Map<string, WritableSignal<number>>();

  /**
   * Additions and removals bump it automatically.
   * An apparent change to a filtered collection, such as a move or a reparent, needs
   * notifyCollectionChanged() to bump it by hand.
   */
  collectionOf(aliasName: string): Signal<number> {
    let sig = this._collections.get(aliasName);
    if (!sig) {
      sig = signal(0);
      this._collections.set(aliasName, sig);
    }
    return sig.asReadonly();
  }

  /**
   * Bumps the `collectionOf` signal for an alias by hand, for a move or reparent that changes which
   * objects a filtered view holds.
   */
  notifyCollectionChanged(aliasName: string): void {
    this._collections.get(aliasName)?.update((v) => v + 1);
  }

  /**
   * Follow the cursor of whoever is reading, for anything that answers by their role.
   *
   * The cursor is a static that is absent until a room has been joined, so following only
   * the one that can be seen follows nothing at all while there is none. A computation that
   * did so kept the default role for as long as it held its answer, and never heard the
   * cursor arrive. The set of cursors is followed as well, which is how it hears.
   */
  trackMyCursor(): void {
    this.collectionOf(PeerCursor.aliasName)();
    const cursor = PeerCursor.myCursor;
    if (cursor) this.versionOf(cursor.identifier)();
  }

  /**
   * `getIdentifiers` runs on every event, so only changes to the current set reach the
   * listener. It is a callback so that the set can move, as it does when a component follows something.
   * @returns the unsubscribe function. Passing a `destroyRef` cleans it up automatically.
   */
  onObjectChangedFor(
    getIdentifiers: () => readonly string[],
    listener: (event: ObjectChangeEvent) => void,
    destroyRef?: DestroyRef
  ): () => void {
    return this.objectChanged$.subscribe((event) => {
      const ids = getIdentifiers();
      if (ids.includes(event.identifier)) listener(event);
    }, destroyRef);
  }

  /**
   * Listens for batched change events on objects of any of the given aliases.
   *
   * Returns the unsubscribe function; passing a `destroyRef` calls it automatically. For a single
   * fixed alias, `onObjectChangedForSingleAlias` dispatches without filtering each event.
   */
  onObjectChangedForAlias(
    aliasNames: readonly string[],
    listener: (event: ObjectChangeEvent) => void,
    destroyRef?: DestroyRef
  ): () => void {
    return this.objectChanged$.subscribe((event) => {
      if (aliasNames.includes(event.aliasName)) listener(event);
    }, destroyRef);
  }

  private readonly _listenersByIdentifier = new Map<string, Set<(event: ObjectChangeEvent) => void>>();
  private readonly _listenersByAlias = new Map<string, Set<(event: ObjectChangeEvent) => void>>();

  /**
   * An indexed subscription for one identifier. Unlike `onObjectChangedFor` there is no
   * per-event filtering, so dispatch is constant time. Use it when the identifier is fixed.
   */
  onObjectChangedForIdentifier(
    identifier: string,
    listener: (event: ObjectChangeEvent) => void,
    destroyRef?: DestroyRef
  ): () => void {
    let set = this._listenersByIdentifier.get(identifier);
    if (!set) {
      set = new Set();
      this._listenersByIdentifier.set(identifier, set);
    }
    set.add(listener);
    const off = () => {
      const s = this._listenersByIdentifier.get(identifier);
      if (!s) return;
      s.delete(listener);
      if (s.size === 0) this._listenersByIdentifier.delete(identifier);
    };
    destroyRef?.onDestroy(off);
    return off;
  }

  /**
   * An indexed subscription for one alias, the fixed-alias form of `onObjectChangedForAlias`.
   */
  onObjectChangedForSingleAlias(
    aliasName: string,
    listener: (event: ObjectChangeEvent) => void,
    destroyRef?: DestroyRef
  ): () => void {
    let set = this._listenersByAlias.get(aliasName);
    if (!set) {
      set = new Set();
      this._listenersByAlias.set(aliasName, set);
    }
    set.add(listener);
    const off = () => {
      const s = this._listenersByAlias.get(aliasName);
      if (!s) return;
      s.delete(listener);
      if (s.size === 0) this._listenersByAlias.delete(aliasName);
    };
    destroyRef?.onDestroy(off);
    return off;
  }

  private dispatchIndexed(event: ObjectChangeEvent): void {
    const idListeners = this._listenersByIdentifier.get(event.identifier);
    if (idListeners && idListeners.size > 0) {
      // Like the event channel, a listener unsubscribed mid-iteration is skipped
      const snapshot = Array.from(idListeners);
      for (const listener of snapshot) {
        if (idListeners.has(listener)) listener(event);
      }
    }
    const aliasListeners = this._listenersByAlias.get(event.aliasName);
    if (aliasListeners && aliasListeners.size > 0) {
      const snapshot = Array.from(aliasListeners);
      for (const listener of snapshot) {
        if (aliasListeners.has(listener)) listener(event);
      }
    }
  }

  private readonly _objectDeleted$ = new EventChannel<ObjectDeleteEvent>();
  private readonly _fileSyncList$ = new EventChannel<FileSyncEvent>();
  private readonly _fileResourceUpdated$ = new EventChannel<FileSyncEvent>();
  private readonly _peerConnect$ = new EventChannel<NetworkPeerEvent>();
  private readonly _peerDisconnect$ = new EventChannel<NetworkPeerEvent>();
  private readonly _peerReconnect$ = new EventChannel<PeerReconnectEvent>();
  private readonly _networkOpen$ = new EventChannel<NetworkPeerEvent>();
  private readonly _writingMessage$ = new EventChannel<WritingMessageEvent>();
  private readonly _shuffleCardStack$ = new EventChannel<IdentifierEvent>();
  private readonly _rollDiceSymbol$ = new EventChannel<IdentifierEvent>();
  private readonly _flipCoin$ = new EventChannel<CoinFlipEvent>();
  private readonly _cursorMove$ = new EventChannel<CursorMoveEvent>();
  private readonly _heartBeat$ = new EventChannel<HeartBeatEvent>();
  private readonly _eventActivity$ = new EventChannel<void>();
  private readonly _localObjectUpdated$ = new EventChannel<void>();
  private readonly _audioSyncList$ = new EventChannel<FileSyncEvent>();
  private readonly _networkError$ = new EventChannel<NetworkErrorEvent>();

  readonly objectDeleted$: ReadableChannel<ObjectDeleteEvent> = this._objectDeleted$;
  readonly fileSyncList$: ReadableChannel<FileSyncEvent> = this._fileSyncList$;
  readonly fileResourceUpdated$: ReadableChannel<FileSyncEvent> = this._fileResourceUpdated$;
  readonly peerConnect$: ReadableChannel<NetworkPeerEvent> = this._peerConnect$;
  readonly peerDisconnect$: ReadableChannel<NetworkPeerEvent> = this._peerDisconnect$;
  readonly peerReconnect$: ReadableChannel<PeerReconnectEvent> = this._peerReconnect$;
  readonly networkOpen$: ReadableChannel<NetworkPeerEvent> = this._networkOpen$;
  readonly writingMessage$: ReadableChannel<WritingMessageEvent> = this._writingMessage$;
  readonly shuffleCardStack$: ReadableChannel<IdentifierEvent> = this._shuffleCardStack$;
  readonly rollDiceSymbol$: ReadableChannel<IdentifierEvent> = this._rollDiceSymbol$;
  readonly flipCoin$: ReadableChannel<CoinFlipEvent> = this._flipCoin$;
  readonly selectFile$ = this.held(selectFile$);
  readonly cursorMove$: ReadableChannel<CursorMoveEvent> = this._cursorMove$;
  readonly heartBeat$: ReadableChannel<HeartBeatEvent> = this._heartBeat$;
  /** Fires on every networkMessage$ event (wildcard). Used for network activity monitoring. */
  readonly eventActivity$: ReadableChannel<void> = this._eventActivity$;
  readonly localObjectUpdated$: ReadableChannel<void> = this._localObjectUpdated$;
  readonly audioSyncList$: ReadableChannel<FileSyncEvent> = this._audioSyncList$;
  readonly networkError$: ReadableChannel<NetworkErrorEvent> = this._networkError$;

  readonly messageAdded$ = this.held(messageAdded$);
  readonly startCutIn$ = this.held(startCutIn$);
  readonly soundOnlyCutIn$ = this.held(soundOnlyCutIn$);
  readonly stopCutInByBgm$ = this.held(stopCutInByBgm$);
  readonly stopCutIn$ = this.held(stopCutIn$);
  readonly endOldVote$ = this.held(endOldVote$);
  readonly startVote$ = this.held(startVote$);
  readonly finishVote$ = this.held(finishVote$);
  readonly alarmTimeUp$ = this.held(alarmTimeUp$);
  readonly alarmPop$ = this.held(alarmPop$);
  readonly fileLoaded$ = this.held(fileLoaded$);
  readonly xmlLoaded$ = this.held(xmlLoaded$);
  readonly imageDropped$ = this.held(imageDropped$);
  readonly ccfoliaRoomDropped$ = this.held(ccfoliaRoomDropped$);
  readonly loadConfig$ = this.held(loadConfig$);
  readonly domainFileResourceUpdated$ = this.held(domainFileResourceUpdated$);

  /** Signal that updates when any file-related event occurs (throttled 100ms, leading + trailing). */
  readonly fileVersion = signal<number>(0);

  /** Signal that updates when network peer events occur (debounced 100ms). */
  readonly networkVersion = signal<number>(0);

  /** Signal that updates when WebRTC link statistics are refreshed (every 2-8s while connected). */
  readonly peerStatsVersion = signal<number>(0);

  constructor() {
    objectChanged$.subscribe((e) => {
      this.fieldsChanged(e.identifier);
      this.treeChanged(e.identifier);
      this.dispatchIndexed(e);
    }, this.destroyRef);

    childrenChanged$.subscribe((e) => this.treeChanged(e.identifier), this.destroyRef);
    portraitChosen$.subscribe((e) => this.notifyChanged(e.identifier), this.destroyRef);
    membershipChanged$.subscribe(
      (e) => this._membershipVersions.get(e.identifier)?.update((v) => v + 1),
      this.destroyRef
    );

    // An object may first be made by whatever reads it, as the room's config is, and so in the
    // middle of a computation; the word that it came is taken there too, apart from what that
    // computation follows, so that whatever else follows the collection is worked out again.
    objectAdded$.subscribe((e) => {
      untracked(() => this._collections.get(e.aliasName)?.update((v) => v + 1));
    }, this.destroyRef);

    // A removal bumps the collection and the object's own version, then drops the version entry.
    // The parent hears of it only on the next microtask, so this is what reaches a computation
    // that followed the object itself at once.
    objectRemoved$.subscribe((e) => {
      this._collections.get(e.aliasName)?.update((v) => v + 1);
      this._versions.get(e.identifier)?.update((v) => v + 1);
      this._versions.delete(e.identifier);
      this.fieldsChanged(e.identifier);
      this._fieldVersions.delete(e.identifier);
      this._membershipVersions.get(e.identifier)?.update((v) => v + 1);
      this._membershipVersions.delete(e.identifier);
    }, this.destroyRef);

    const offNetworkBindings = subscribeNetworkBindings(networkMessage$, {
      objectDeleted$: this._objectDeleted$,
      fileSyncList$: this._fileSyncList$,
      fileResourceUpdated$: this._fileResourceUpdated$,
      peerConnect$: this._peerConnect$,
      peerDisconnect$: this._peerDisconnect$,
      peerReconnect$: this._peerReconnect$,
      networkOpen$: this._networkOpen$,
      writingMessage$: this._writingMessage$,
      shuffleCardStack$: this._shuffleCardStack$,
      rollDiceSymbol$: this._rollDiceSymbol$,
      flipCoin$: this._flipCoin$,
      cursorMove$: this._cursorMove$,
      heartBeat$: this._heartBeat$,
      localObjectUpdated$: this._localObjectUpdated$,
      audioSyncList$: this._audioSyncList$,
      networkError$: this._networkError$,
      eventActivity$: this._eventActivity$,
    });
    this.destroyRef.onDestroy(offNetworkBindings);

    // Throttled at both ends over 100ms: file events are gathered into one bump.
    let fileTimer: ReturnType<typeof setTimeout> | null = null;
    let filePending = false;
    const flushFileVersion = () => {
      fileTimer = null;
      if (filePending) {
        filePending = false;
        this.fileVersion.update((v) => v + 1);
        fileTimer = setTimeout(flushFileVersion, 100);
      }
    };
    const bumpFileVersion = () => {
      if (fileTimer === null) {
        this.fileVersion.update((v) => v + 1);
        fileTimer = setTimeout(flushFileVersion, 100);
      } else {
        filePending = true;
      }
    };
    this._fileSyncList$.subscribe(bumpFileVersion, this.destroyRef);
    this._fileResourceUpdated$.subscribe(bumpFileVersion, this.destroyRef);
    fileLoaded$.subscribe(bumpFileVersion, this.destroyRef);
    this._audioSyncList$.subscribe(bumpFileVersion, this.destroyRef);
    domainFileResourceUpdated$.subscribe(bumpFileVersion, this.destroyRef);
    this.destroyRef.onDestroy(() => {
      if (fileTimer !== null) clearTimeout(fileTimer);
    });

    // Debounced over 100ms: peer events are gathered into one bump.
    const bumpNetworkVersion = debounce(() => this.networkVersion.update((v) => v + 1), 100);
    this._networkOpen$.subscribe(bumpNetworkVersion, this.destroyRef);
    this._peerConnect$.subscribe(bumpNetworkVersion, this.destroyRef);
    this._peerDisconnect$.subscribe(bumpNetworkVersion, this.destroyRef);
    this._peerReconnect$.subscribe(bumpNetworkVersion, this.destroyRef);
    this._networkError$.subscribe(bumpNetworkVersion, this.destroyRef);
    peerStatsUpdated$.subscribe(() => this.peerStatsVersion.update((v) => v + 1), this.destroyRef);
    this.destroyRef.onDestroy(() => bumpNetworkVersion.cancel());
  }
}
