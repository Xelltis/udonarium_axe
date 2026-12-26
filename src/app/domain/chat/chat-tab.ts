import { emitMessageAdded } from '@axe/core/event/domain-events';
import { Attributes } from '@axe/core/sync/attributes';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectNode } from '@axe/core/sync/object-node';
import { InnerXml, ObjectSerializer, SavedAttributes } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pictureLookOf } from '@axe/domain/character/picture-look-of';
import { ChatMessage, ChatMessageContext } from '@axe/domain/chat/chat-message';
import { SYSTEM_CHAT_TAB_IDENTIFIER } from '@axe/domain/chat/constants';
import { recipientsOf, writeRecipients } from '@axe/domain/chat/whisper-recipients';
import { CutInLauncher } from '@axe/domain/media/cut-in-launcher';

const PORTRAIT_SLOT_COUNT = 12;
const DEFAULT_IMAGE_IDENTIFIERS: readonly string[] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'];

/** Who said it and when, as one key, joined on a character no name of anybody can hold. */
function speakerMomentKey(from: string, timestamp: number): string {
  return `${timestamp}\0${from}`;
}

/**
 * The effects a line keeps a copy of: those the picture of the piece it is said as shows as it is
 * said. None for a notice from the tool, a dice bot's answer among them, and none for a line said as
 * no piece, as by somebody under their own name.
 */
function pictureLookSaidIn(line: ChatMessage): string {
  if (line.isSystem || line.isSystemMessage) return '';
  const speaker = ObjectStore.instance.get(`${line.sendFrom ?? ''}`);
  return speaker instanceof GameCharacter ? pictureLookOf(speaker) : '';
}

@SyncObject('chat-tab')
export class ChatTab extends ObjectNode implements InnerXml {
  @SyncVar() name = 'タブ';

  /** Whether it is the tab for the system messages. It cannot be deleted and stays out of an export of every tab. */
  get isSystemTab(): boolean {
    return this.identifier === SYSTEM_CHAT_TAB_IDENTIFIER;
  }

  @SyncVar() plCanView = true;
  @SyncVar() plCanSpeak = true;
  @SyncVar() guestCanView = true;
  @SyncVar() guestCanSpeak = false;
  /**
   * The user ids chosen one by one to read and speak in the tab, written as `writeRecipients` writes
   * them; read by `canViewTab` and `canSpeakInTab`. Choosing them closes the tab to the roles as well,
   * so that a version that does not know of them keeps the tab from everyone but the game master
   * rather than showing it to all.
   *
   * Left without an initialiser, as `pinnedTargetNumber` is: only a tab with readers chosen writes it.
   */
  @SyncVar() readers: string;
  /**
   * The name each chosen reader goes by, by user id, as a JSON object, to say who one was once they
   * have left; read with `readerNameOf`. Left without an initialiser, as `readers` is.
   */
  @SyncVar() readerNames: string;

  @SyncVar() pos_num = -1;
  @SyncVar() imageIdentifier: string[] = [...DEFAULT_IMAGE_IDENTIFIERS];
  @SyncVar('imageCharactorName') imageCharacterName: string[] = Array.from(
    { length: PORTRAIT_SLOT_COUNT },
    (_, i) => `#${i}`
  );
  @SyncVar() imageIdentifierZpos: number[] = Array.from({ length: PORTRAIT_SLOT_COUNT }, (_, i) => i);

  /**
   * When novel mode was last asked to clear the portraits standing on this tab.
   *
   * The stage is worked out from the log rather than kept anywhere, so clearing it is a line
   * drawn across the log: nothing said before this stands on the stage while the reader is
   * looking at anything said after it. It lives on the tab because a room read back from a
   * file makes its tabs afresh, and a note kept elsewhere under a tab's identifier would be
   * orphaned by that. Deliberately without an initialiser, so it is written only once asked
   * for. See `toStageResetAt`.
   */
  @SyncVar() vnPortraitResetAt: number;
  /**
   * The answer of a roll somebody set as the number to beat for every `{目標値}` said in the tab, by
   * identifier, until it is taken off or another is set: as the one roll of a spell cast at everyone
   * it reaches, which each of them resists in turn. Empty for none. See `findTargetNumber`.
   *
   * Left without an initialiser, as `vnPortraitResetAt` is: only a tab given one writes it.
   */
  @SyncVar() pinnedTargetNumber: string;

  @SyncVar() count = 0;
  @SyncVar() imageIdentifierDummy = 'test';

  /** The room's cut-in launcher, looked up in the object store, or null when there is none. */
  get cutInLauncher(): CutInLauncher | null {
    return ObjectStore.instance.get<CutInLauncher>('CutInLauncher');
  }

  /** The name a chosen reader goes by, or went by as they left; empty where none was kept. */
  readerNameOf(userId: string): string {
    return this.keptReaderNames()[userId] ?? '';
  }

  /** Keeps the name a chosen reader goes by, where it is not the one kept already. */
  noteReaderName(userId: string, name: string): void {
    const names = this.keptReaderNames();
    if (names[userId] === name || !recipientsOf(this.readers).includes(userId)) return;
    this.readerNames = JSON.stringify({ ...names, [userId]: name });
  }

  /** Lets a user read and speak in the tab, and closes it to everyone who had only their role to let them. */
  chooseReader(userId: string, name: string): void {
    GameObject.batch(() => {
      this.closeToRoles();
      this.writeReaders([...recipientsOf(this.readers), userId], { ...this.keptReaderNames(), [userId]: name });
    });
  }

  /** Keeps the tab from a chosen reader again. With the last one gone it is the game master's alone. */
  dropReader(userId: string): void {
    this.writeReaders(
      recipientsOf(this.readers).filter((reader) => reader !== userId),
      this.keptReaderNames()
    );
  }

  /** Puts another user in a chosen reader's place, as when they came back as somebody else. */
  passReading(fromUserId: string, toUserId: string, name: string): void {
    this.writeReaders(
      recipientsOf(this.readers).map((reader) => (reader === fromUserId ? toUserId : reader)),
      { ...this.keptReaderNames(), [toUserId]: name }
    );
  }

  /**
   * Leaves who reads the tab to the roles again, still closed to them: what was said to those chosen is
   * shown to a role only once it is let in on purpose.
   */
  leaveToRoles(): void {
    GameObject.batch(() => {
      this.closeToRoles();
      this.writeReaders([], {});
    });
  }

  private closeToRoles(): void {
    this.plCanSpeak = false;
    this.plCanView = false;
    this.guestCanSpeak = false;
    this.guestCanView = false;
  }

  /** Writes the readers, and the names of those alone. */
  private writeReaders(readers: readonly string[], names: Readonly<Record<string, string>>): void {
    const written = writeRecipients(readers);
    const kept = Object.fromEntries(recipientsOf(written).map((userId) => [userId, names[userId] ?? '']));
    GameObject.batch(() => {
      this.readers = written;
      this.readerNames = written ? JSON.stringify(kept) : '';
    });
  }

  private keptReaderNames(): Readonly<Record<string, string>> {
    const raw = `${this.readerNames ?? ''}`;
    if (!raw.startsWith('{')) return {};
    try {
      const kept = JSON.parse(raw) as Record<string, unknown>;
      return Object.fromEntries(
        Object.entries(kept).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
      );
    } catch {
      return {};
    }
  }

  private _displayableMessageNum = 0;
  /**
   * How many lines the local user may see have arrived in this tab, counted in this browser as they
   * are added.
   */
  displayableMessagesLength(): number {
    return this._displayableMessageNum;
  }

  /**
   * How many lines the local user is shown in the tab, counted now rather than as they arrived.
   *
   * {@link displayableMessagesLength} is a tally kept as lines come in, which is what the
   * scrollbar is sized from and is near enough for that. This walks the tab instead, so a log
   * that has been cleared, or a line pseudo-deleted, says so rather than going on reporting what
   * it once held.
   */
  countDisplayableMessages(): number {
    let count = 0;
    for (const message of this.chatMessages) {
      if (message instanceof ChatMessage && message.isShownInChat) count++;
    }
    return count;
  }

  /**
   * Clears every portrait standing on the tab, returning each slot to its placeholder and the
   * stacking to its default order.
   */
  portraitReset() {
    this.imageIdentifier = [...DEFAULT_IMAGE_IDENTIFIERS];
    this.imageCharacterName = Array.from({ length: PORTRAIT_SLOT_COUNT }, (_, i) => `#${i}`);
    this.imageIdentifierZpos = Array.from({ length: PORTRAIT_SLOT_COUNT }, (_, i) => i);
    this.imageIdentifierDummy = 'test';
  }

  imageDispFlag: boolean[] = Array(PORTRAIT_SLOT_COUNT).fill(true) as boolean[];

  /** The lines in this tab, in the order they were placed. */
  get chatMessages(): readonly ChatMessage[] {
    return this.children as readonly ChatMessage[];
  }

  /** The lines by who said them and when; see `findRollSource`. */
  private linesBySpeakerAndMoment: Map<string, ChatMessage> | null = null;

  /**
   * The line a dice result answers: said by whoever rolled, the moment before the result.
   *
   * Lines are looked up by who said them and when, so the line is found wherever it sits, a
   * kept-back line disclosed after its result included, and a log holding many results that answer
   * no line in it is read once rather than once for each of them. The lookup is built on the first
   * search after a line joins or leaves the tab; where two lines share a speaker and a moment, the
   * one placed first is found.
   */
  findRollSource(dice: ChatMessage): ChatMessage | null {
    const said = dice.timestamp - 1;
    const line = this.lineIndex().get(speakerMomentKey(dice.originFrom ?? '', said));
    return line && line.parent === this ? line : null;
  }

  private lineIndex(): Map<string, ChatMessage> {
    if (this.linesBySpeakerAndMoment) return this.linesBySpeakerAndMoment;
    const index = new Map<string, ChatMessage>();
    for (const message of this.chatMessages) {
      if (typeof message.from !== 'string') continue;
      const key = speakerMomentKey(message.from, message.timestamp);
      if (!index.has(key)) index.set(key, message);
    }
    this.linesBySpeakerAndMoment = index;
    return index;
  }

  /** A copy of the stacking order of the portrait slots, bottom first. */
  get imageZposList(): number[] {
    const ret: number[] = this.imageIdentifierZpos.slice();
    return ret;
  }

  /** The portrait slot a speaker of that name stands in, or -1 when they stand in none. */
  portraitSlotOf(name: string) {
    for (let i = 0; i < this.imageCharacterName.length; i++) {
      if (name === this.imageCharacterName[i]) {
        return i;
      }
    }
    return -1;
  }

  /**
   * Hides the portrait in that slot in this browser, until a line said to everyone stands someone
   * there again.
   */
  hidePortraitPos(pos: number) {
    this.imageDispFlag[pos] = false;
    this.update();
  }

  /** Whether the portrait in that slot is showing in this browser. */
  isPortraitPosVisible(pos: number): boolean {
    return this.imageDispFlag[pos];
  }

  /**
   * The stacking level of a portrait slot, higher drawn on top, or -1 for a slot not in the order.
   */
  portraitZIndex(toppos: number): number {
    const index = this.imageIdentifierZpos.indexOf(Number(toppos));
    return index;
  }

  private _chatSimpleDispFlag = 0;
  /**
   * Whether the tab shows its lines in the compact layout; 0 is off. Kept in this browser; setting
   * it announces a change to the tab.
   */
  get chatSimpleDispFlag(): number {
    return this._chatSimpleDispFlag;
  }
  set chatSimpleDispFlag(v: number) {
    this._chatSimpleDispFlag = v;
    this.update();
  }

  private _portraitDisplayFlag = 1;
  /**
   * Whether the tab shows speakers' portraits; 0 hides them. Kept in this browser; setting it
   * announces a change to the tab.
   */
  get portraitDisplayFlag(): number {
    return this._portraitDisplayFlag;
  }
  set portraitDisplayFlag(v: number) {
    this._portraitDisplayFlag = v;
    this.update();
  }

  /**
   * Brings a portrait slot to the top of the stacking order. Nothing changes for a slot not in the
   * order.
   */
  replacePortraitZIndex(toppos: number) {
    const index = this.imageIdentifierZpos.indexOf(Number(toppos));
    if (index >= 0) {
      this.imageIdentifierZpos.splice(index, 1);
      this.imageIdentifierZpos.push(Number(toppos));
    }
  }

  private _dispCharctorIcon = true;
  /** Whether the tab shows the speaker's icon beside each line. Kept in this browser alone. */
  get dispCharctorIcon(): boolean {
    return this._dispCharctorIcon;
  }
  set dispCharctorIcon(flag: boolean) {
    this._dispCharctorIcon = flag;
  }

  private _unreadLength = 0;
  /** How many lines the local user may see have arrived since the tab was last marked read. */
  get unreadLength(): number {
    return this._unreadLength;
  }
  /** Whether any line the local user may see has arrived since the tab was last marked read. */
  get hasUnread(): boolean {
    return this.unreadLength > 0;
  }

  /** When the last line in the tab was placed, or 0 for an empty tab. */
  get latestTimeStamp(): number {
    const lastIndex = this.chatMessages.length - 1;
    return lastIndex < 0 ? 0 : this.chatMessages[lastIndex].placedAt;
  }

  /**
   * Counts a new line the local user is shown as unread, shows the portrait slot it speaks from
   * again when it is said to everyone, and announces the message as added. A line that arrives
   * deleted, as one in a room read back may, is passed over like a whisper to somebody else.
   */
  override onChildAdded(child: ObjectNode) {
    super.onChildAdded(child);
    this.linesBySpeakerAndMoment = null;
    if (child.parent === this && child instanceof ChatMessage && child.isShownInChat) {
      if (this.children.length === 1) {
        this._unreadLength = 1;
        this._displayableMessageNum = 1;
      } else {
        this._unreadLength++;
        this._displayableMessageNum++;
      }

      if (child.to == null || child.to === '') {
        this.imageDispFlag[child.imagePos] = true;
      }

      emitMessageAdded({ tabIdentifier: this.identifier, messageIdentifier: child.identifier });
    }
  }

  /** Forgets the lookup of lines by speaker and moment, which a line leaving the tab makes stale. */
  override onChildRemoved(child: ObjectNode) {
    super.onChildRemoved(child);
    this.linesBySpeakerAndMoment = null;
  }

  /** Keeps the lines read back from saved data in the order they were saved; see {@link keepInOrder}. */
  protected override onChildrenRead(children: readonly ObjectNode[]) {
    super.onChildrenRead(children);
    this.keepInOrder(children.filter((child): child is ChatMessage => child instanceof ChatMessage));
  }

  /**
   * Puts the lines given that share a moment in the order given, as lines read back or moved in
   * together stood before. A line's place among those of its moment is a fraction that is not saved,
   * and one drawn at random as it joins the tab, so each such run of lines is spread evenly over its
   * moment in turn: drawn at random again, two could come out the same beside a time this large.
   * Lines of different moments, and lines of the tab not given, keep their places.
   */
  keepInOrder(lines: readonly ChatMessage[]): void {
    const byMoment = new Map<number, ChatMessage[]>();
    for (const line of lines) {
      if (line.parent !== this) continue;
      const run = byMoment.get(line.placedAt);
      if (run) run.push(line);
      else byMoment.set(line.placedAt, [line]);
    }
    for (const run of byMoment.values()) {
      if (run.length < 2) continue;
      run.forEach((line, turn) => line.placeWithinMoment(turn / run.length));
    }
  }

  /**
   * Adds a line to the tab from a message context and returns it.
   *
   * A line said to everyone that names a portrait slot stands its speaker's portrait there, moving
   * it out of any slot they held before and raising it to the top. Fields left empty are not copied
   * onto the line.
   */
  addMessage(message: ChatMessageContext): ChatMessage {
    message.tabIdentifier = this.identifier;

    const chat = this.createMessage(message);
    const pos = message.imagePos as unknown;
    if (pos != null && pos !== '' && (message.to == null || message.to === '')) {
      this.pos_num = pos as number;
      if (this.pos_num >= 0 && this.pos_num < this.imageIdentifier.length) {
        const oldpos = this.portraitSlotOf(message.name ?? '');
        if (oldpos >= 0) {
          this.imageIdentifier[oldpos] = '';
          this.imageCharacterName[oldpos] = '';
          this.imageDispFlag[oldpos] = false;
        }

        if (message.imageIdentifier !== '') {
          this.imageIdentifier[this.pos_num] = message.imageIdentifier ?? '';
          this.imageCharacterName[this.pos_num] = message.name ?? '';
          this.replacePortraitZIndex(this.pos_num);
          this.imageDispFlag[this.pos_num] = true;

          chat.imagePos = pos as number;
        }
        this.imageIdentifierDummy = message.imageIdentifier ?? '';
      }
    }
    chat.initialize();
    this.appendChild(chat);
    return chat;
  }

  /**
   * A line built from a message context, not yet in the store nor in this tab: for a line somebody
   * else will place, such as the room server rolling its dice. Fields left empty are not copied,
   * and the portrait slot is left for addMessage to fill.
   *
   * Every line is made here, whatever said it, so here a line said as a piece takes a copy of the
   * effects its picture shows (see `pictureLookSaidIn`). A context that names the effects itself, as
   * a line copied from another tab does, keeps those, an empty one keeping none.
   */
  createMessage(message: ChatMessageContext): ChatMessage {
    const chat = new ChatMessage();
    for (const key of Object.keys(message as Record<string, unknown>)) {
      if (key === 'identifier' || key === 'tabIdentifier' || key === 'imagePos') continue;
      const value = (message as Record<string, unknown>)[key];

      if (key === 'text') {
        chat.value = value as string;
        continue;
      }
      if (value == null || value === '') continue;

      if (key === 'timestamp') {
        chat.setAttribute(key, value as string | number);
      } else {
        (chat as unknown as Record<string, unknown>)[key] = value;
      }
    }
    if (!Object.hasOwn(message, 'pictureEffects')) {
      const look = pictureLookSaidIn(chat);
      if (look) chat.pictureEffects = look;
    }
    return chat;
  }

  /** Reserved tabs keep their identity through room save/load instead of becoming ordinary tabs. */
  override toAttributes(): Attributes {
    const attributes = { ...ObjectSerializer.toAttributes(this.attributes as Attributes) };
    attributes['identifier'] = this.identifier;
    return attributes;
  }

  /**
   * Reads the tab back, taking a saved identifier as its own so a reserved tab such as the system
   * tab keeps its identity.
   */
  override parseAttributes(attributes: SavedAttributes): void {
    ObjectSerializer.parseAttributes(this.attributes, attributes);
    const persistedIdentifier = this.attributes['identifier'];
    if (typeof persistedIdentifier === 'string' && persistedIdentifier.length > 0) {
      this.takeIdentifier(persistedIdentifier);
      delete (this.attributes as Record<string, unknown>)['identifier'];
    }
  }

  /** Marks every line in the tab as read in this browser. */
  markForRead() {
    this._unreadLength = 0;
  }

  /**
   * What goes into room data: the tab's lines, leaving out direct lines the local user may not see.
   */
  override innerXml(): string {
    let xml = '';
    for (const child of this.children) {
      if (child instanceof ChatMessage && !child.isDisplayable) continue;
      xml += ObjectSerializer.instance.toXml(child);
    }
    return xml;
  }
}
