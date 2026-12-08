import { AudioFile } from '@axe/core/storage/audio-file';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';

/**
 * The tag of a sound that loops underneath the music as a background sound, such as rain or a crowd.
 *
 * It is kept the same in every language and shown translated, as 環境音 in Japanese.
 */
export const AUDIO_TAG_BGS = 'BGS';

@SyncObject('audio-tag')
export class AudioTag extends ObjectNode {
  @SyncVar() audioIdentifier: string = '';
  @SyncVar() tag: string = 'BGM';

  /**
   * The sound's reading — its loudness, the silence around it and its beat — as text for
   * `readAudioAnalysis`. Empty until it has been read, and on a tag made by an older version.
   *
   * It and the two below are given no starting value, so a tag is made without writing them: a
   * tag carries them only once it has them, and making one changes no more than it used to.
   */
  @SyncVar() analysis!: string;

  /** The sound's beats as set by hand, as text for `readBeatGrid`; empty while the reading's are used. */
  @SyncVar() beatGrid!: string;

  /** The places marked in the sound to jump to, as text for `readCuePoints`; empty for none. */
  @SyncVar() cues!: string;

  /** Whether every one of the words appears somewhere in the tag. No words at all matches every tag. */
  containsWords(words: string[]): boolean {
    return words.every((word) => this.tag.includes(word));
  }

  /** The sounds whose tag contains every search word, leaving out any whose file is not in storage. */
  static searchAudios(searchWords: string[]): AudioFile[] {
    return ObjectStore.instance
      .getObjects<AudioTag>(AudioTag)
      .filter((tag) => tag.containsWords(searchWords))
      .map((tag) => AudioStorage.instance.get(tag.audioIdentifier))
      .filter((audio): audio is AudioFile => audio !== null);
  }

  /** Whether a sound is tagged to play as a background sound. */
  static isBackgroundSound(audioIdentifier: string): boolean {
    return AudioTag.get(audioIdentifier)?.tag === AUDIO_TAG_BGS;
  }

  /**
   * Whether a sound plays as music, which may also be played once as a jingle: anything not tagged as a
   * sound effect or a background sound, an untagged one included.
   */
  static isMusic(audioIdentifier: string): boolean {
    const tag = AudioTag.get(audioIdentifier)?.tag ?? '';
    return tag !== 'SE' && tag !== AUDIO_TAG_BGS;
  }

  /** The tag of a sound, or null when the sound has never been tagged. */
  static get(audioIdentifier: string): AudioTag | null {
    return ObjectStore.instance.get<AudioTag>(`audiotag_${audioIdentifier}`);
  }

  /** Makes a tag for a sound, tagged as BGM, and adds it to the room under the identifier `get` looks for. */
  static create(audioIdentifier: string) {
    const object: AudioTag = new AudioTag(`audiotag_${audioIdentifier}`);

    object.audioIdentifier = audioIdentifier;

    object.initialize();
    return object;
  }

  /**
   * Copies a tag read from a file onto the sound's own tag, then destroys the copy that was read.
   *
   * The tag is made first when the sound has none, and the change is shared with the room.
   */
  override parseInnerXml(_element: Element) {
    let audioTag = AudioTag.get(this.audioIdentifier);
    if (!audioTag) audioTag = AudioTag.create(this.audioIdentifier);
    const context = audioTag.toContext();
    context.syncData = this.toContext().syncData;
    audioTag.apply(context);
    audioTag.update();
    this.destroy();
  }
}
