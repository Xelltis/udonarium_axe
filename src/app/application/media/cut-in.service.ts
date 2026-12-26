import { DestroyRef, inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { lineAudienceOf } from '@axe/domain/chat/line-audience';
import { missingDefaultCutInIdentifiers, restoreDefaultCutIns } from '@axe/domain/media/builtin-cut-ins';
import { CutIn } from '@axe/domain/media/cut-in';
import { readCutInChatTail } from '@axe/domain/media/cut-in-chat-tail';
import { CutInLauncher } from '@axe/domain/media/cut-in-launcher';
import { CutInLayer } from '@axe/domain/media/cut-in-layer';
import { portraitFitFor } from '@axe/domain/media/cut-in-portrait-fit';
import { CutInScene } from '@axe/domain/media/cut-in-scene';
import type { CutInSpeaker } from '@axe/domain/media/cut-in-speaker';
import { Jukebox } from '@axe/domain/media/jukebox';
import { parseCutInIdentifiers, pickCutInIdentifier, rollCutIn } from '@axe/domain/media/table-cut-in';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { GameTable } from '@axe/domain/tabletop/game-table';

/**
 * How lately a line has to have been said for its cut-in to still be meant.
 *
 * Joining a room and loading one from a file both hand every line that was ever said to the
 * same event a new line arrives on. Without this, walking in would set off every cut-in the
 * evening has named, and since starting one is spoken to the whole room, everybody would see them.
 */
const JUST_SAID_MS = 30_000;

@Injectable({ providedIn: 'root' })
export class CutInService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly audioStorage = inject(AudioStorage);
  private readonly imageStorage = inject(ImageStorage);

  constructor() {
    this.objectChange.messageAdded$.subscribe((event) => {
      const message = this.objectStore.get<ChatMessage>(event.messageIdentifier);
      if (!message || message.tags.includes('secret')) return;
      // Only the end that said it starts the cut-in. Every end hears the line, and starting
      // one is spoken to the whole room, so one line would otherwise start it once per person.
      if (!message.isSendFromSelf) return;
      // A line older than this arrived by sync or by loading a room, and was not just said.
      if (Date.now() - message.timestamp > JUST_SAID_MS) return;
      const sendTo = lineAudienceOf(message) === 'sender' ? message.from : (message.to ?? '');
      this.activateFromChatText(message.text, sendTo, this.speakerOf(message));
    }, this.destroyRef);
  }

  /**
   * Who a line was said by, for a cut-in it sets off to be played for: the character or the
   * person speaking, with the portrait the line was said with and how the character set it in a
   * portrait slot.
   */
  speakerOf(message: ChatMessage): CutInSpeaker {
    const speaker = this.objectStore.get(message.sendFrom);
    const isCharacter = speaker instanceof GameCharacter;
    const name = isCharacter ? saidNameOf(speaker) : speaker instanceof PeerCursor ? speaker.name : message.name;
    const imageIdentifier = message.imageIdentifier ?? '';
    return {
      characterId: isCharacter ? speaker.identifier : '',
      imageIdentifier,
      name: name ?? '',
      fit: isCharacter ? portraitFitFor(speaker.cutInPortraitFits, imageIdentifier) : null,
    };
  }

  /**
   * Starts the cut-in named by the last word of a chat line.
   *
   * Only cut-ins set to start from chat answer, and a last word written with `@` plays the cut-in's
   * sound alone. `sendTo` holds the user ids a direct line was sent to, as the line keeps them, or is
   * empty for a line to everyone. It goes onto the launcher, so the other peers leave the cut-in to
   * those users, while this peer plays it as well. The cut-in is played for `speaker` where given.
   */
  activateFromChatText(text: string, sendTo: string, speaker: CutInSpeaker | null = null): void {
    const tail = readCutInChatTail(text);
    if (!tail) return;

    const launcher = this.objectStore.get<CutInLauncher>('CutInLauncher');
    if (!launcher) return;

    const target = this.objectStore.getObjects(CutIn).find((c) => c.chatActivate && c.name === tail.name);
    if (!target) return;

    if (tail.soundOnly) {
      this.launchSoundOnly(target, sendTo);
    } else {
      this.launch(target, sendTo, speaker);
    }
  }

  /**
   * Plays what the table asks for on being chosen, drawing one when it names several.
   *
   * The draw happens here, on the machine that changed the table, and reaches everyone
   * else as the launcher's own update — so the whole room sees the same cut-in.
   */
  launchForTable(table: GameTable, roll: (count: number) => number = rollCutIn): boolean {
    const identifiers = parseCutInIdentifiers(table.cutInIdentifiers);
    const picked = pickCutInIdentifier(identifiers, (id) => this.objectStore.get<CutIn>(id) != null, roll);
    if (!picked) return false;

    const cutIn = this.objectStore.get<CutIn>(picked);
    return cutIn ? this.launch(cutIn) : false;
  }

  /**
   * Plays a cut-in for everyone, handling the music the same way a chat-started one does, for
   * `speaker` where given. A guest on a room server plays none, since the server would take back
   * the launcher and the music and the cut-in would only play here.
   */
  launch(cutIn: CutIn, sendTo = '', speaker: CutInSpeaker | null = null): boolean {
    const launcher = this.objectStore.get<CutInLauncher>('CutInLauncher');
    if (!launcher || PeerCursor.isMyselfKeptOffTable) return false;

    if (this.isCutInBgmUploaded(cutIn.audioIdentifier) && cutIn.tagName === '') {
      this.objectStore.get<Jukebox>('Jukebox')?.stop();
    }
    launcher.startCutIn(cutIn, sendTo, speaker);
    return true;
  }

  /**
   * Plays only what a cut-in sounds like, the way a chat line ending in `@` asks for; as with
   * `launch`, not for a guest on a room server.
   */
  launchSoundOnly(cutIn: CutIn, sendTo = ''): boolean {
    const launcher = this.objectStore.get<CutInLauncher>('CutInLauncher');
    if (!launcher || PeerCursor.isMyselfKeptOffTable) return false;

    launcher.startSoundOnlyCutIn(cutIn, sendTo);
    return true;
  }

  /**
   * How many of the samples a room starts with have lost something that {@link restoreSamples} puts
   * back: a sample taken away, or a layer taken out of one. Read in a computed, it follows cut-ins,
   * scenes and layers coming and going.
   */
  missingSampleCount(): number {
    this.objectChange.collectionOf(CutIn.aliasName)();
    this.objectChange.collectionOf(CutInScene.aliasName)();
    this.objectChange.collectionOf(CutInLayer.aliasName)();
    return missingDefaultCutInIdentifiers().length;
  }

  /**
   * Puts back what the samples a room starts with have lost: a sample taken away comes back whole, and a
   * layer taken out of one still here comes back at its place. What the room has made of a sample, and
   * every cut-in of its own, stay as they are. What comes back is said to be coming back first, as every
   * other seat and a room server would delete it again. Answers how many cut-ins and layers it made.
   */
  restoreSamples(): number {
    this.objectStore.announceComingBack(missingDefaultCutInIdentifiers());
    return restoreDefaultCutIns(this.imageStorage);
  }

  private isCutInBgmUploaded(audioIdentifier: string): boolean {
    return this.audioStorage.get(audioIdentifier) !== null;
  }
}
