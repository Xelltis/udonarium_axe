import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AssetOwnershipService } from '@axe/application/file/asset-ownership.service';
import { AssetRemovalService } from '@axe/application/file/asset-removal.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { PersonalVolumeService } from '@axe/application/media/personal-volume.service';
import { RoomVolumeService } from '@axe/application/media/room-volume.service';
import { roomSoundKindRow, soundKindRow } from '@axe/application/media/sound-kind-rows';
import { ReportService } from '@axe/application/moderation/report.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { trackEvery } from '@axe/application/sync/track-every';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { buildReorderContextMenu } from '@axe/application/ui/reorder-context-menu';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { AssetHttpStore } from '@axe/core/storage/asset-http-store';
import { AudioFile } from '@axe/core/storage/audio-file';
import { VolumeType } from '@axe/core/storage/audio-output';
import { AudioPlayer } from '@axe/core/storage/audio-player';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { SoundEffects } from '@axe/core/storage/sound-effects';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { AUDIO_TAG_BGS, AudioTag } from '@axe/domain/media/audio-tag';
import { Jukebox } from '@axe/domain/media/jukebox';
import { Playlist } from '@axe/domain/media/playlist';
import { BackgroundSoundPlaybackService } from '@axe/features/media/background-sound-playback.service';
import {
  buildLibraryTrackMenu,
  buildPlaylistTrackMenu,
  PlaylistTarget,
} from '@axe/features/media/jukebox/playlist-context-menu';
import { JukeboxPlaybackService, PlaylistView } from '@axe/features/media/jukebox-playback.service';
import { JukeboxSeekBar } from '@axe/features/media/jukebox-seek-bar';
import { ReportDialogComponent } from '@axe/features/moderation/report-dialog/report-dialog.component';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { UiEmptyActionComponent } from '@axe/ui/components/empty-state/empty-action.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { UiTickBarComponent } from '@axe/ui/components/tick-bar/tick-bar.component';
import { TickList } from '@axe/ui/components/tick-bar/tick-list';
import { UiVolumeRowComponent } from '@axe/ui/components/volume-row/volume-row.component';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/** The kinds of the listener's own volumes the jukebox panel lists, in its order. */
const JUKEBOX_VOLUME_KINDS = ['audition', 'bgm', 'se', 'background'] as const;

/** The kinds of the room's volumes the jukebox panel lists under the room's overall one. */
const JUKEBOX_ROOM_VOLUME_KINDS = ['bgm', 'se', 'background'] as const;

/** What the jukebox panel calls each kind it lists, as a translation key. */
const JUKEBOX_VOLUME_LABELS: Readonly<Record<(typeof JUKEBOX_VOLUME_KINDS)[number], string>> = {
  audition: 'feature.media.jukebox.auditionLabel',
  bgm: 'feature.media.jukebox.bgmLabel',
  se: 'feature.media.jukebox.seLabel',
  background: 'feature.media.jukebox.bgsLabel',
};

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'jukebox',
  templateUrl: './jukebox.component.html',
  host: { class: 'block' },
  providers: [JukeboxSeekBar],
  imports: [
    TextTooltipDirective,
    FormsModule,
    TranslocoModule,
    UiVolumeRowComponent,
    UiEmptyStateComponent,
    UiEmptyActionComponent,
    UiTickBarComponent,
  ],
})
export class JukeboxComponent {
  protected readonly isCompact = inject(ViewportService).isCompact;
  private readonly modalService = inject(ModalService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly panelService = inject(PanelService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly objectStore = inject(ObjectStore);
  private readonly audioStorage = inject(AudioStorage);
  private readonly fileArchiver = inject(FileArchiver);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirm = inject(ConfirmService);
  private readonly t = inject(TRANSLATE_FN);
  protected readonly playback = inject(JukeboxPlaybackService);
  protected readonly backgroundSounds = inject(BackgroundSoundPlaybackService);
  protected readonly personalVolumes = inject(PersonalVolumeService);
  protected readonly roomVolumes = inject(RoomVolumeService);
  private readonly assetRemoval = inject(AssetRemovalService);
  private readonly ownership = inject(AssetOwnershipService);
  private readonly snackbar = inject(SnackbarService);

  /** Whether this player may change what the room plays, which a guest may not. */
  readonly canOperate = this.playback.canOperate;

  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  /** Opens the same file picker the drop zone under the library opens. */
  protected chooseFiles(): void {
    this.fileInput()?.nativeElement.click();
  }

  /** Whether this player may turn shuffle and repeat, which only the game master may. */
  readonly canChangeModes = this.playback.canChangeModes;

  /** Whether this seat may report a sound to the room server's operator, as anyone in its room may. */
  readonly canReport = inject(ReportService).canReport;

  /** Whether this seat may remove any sound from the room, as the game master may. */
  readonly canRemove = computed(() => this.rolePermission.canEditShared());

  /** Whether this seat may remove a sound: the game master any, a player one they added. */
  mayRemove(audio: AudioFile): boolean {
    this.ownership.track();
    return this.canRemove() || this.assetRemoval.mayRemove(audio.identifier);
  }

  /**
   * This player's own volumes as the panel lists them, the ones the music it plays goes through.
   * The sound settings panel holds the rest. Each is heard at once scaled by the room's volume, and
   * is remembered in this browser and never shared.
   */
  protected readonly ownVolumeRows = JUKEBOX_VOLUME_KINDS.map((kind) => ({
    ...soundKindRow(kind),
    label: JUKEBOX_VOLUME_LABELS[kind],
  }));

  /**
   * The room's volumes as the panel lists them under its overall one. They live in the room's synced
   * config, so moving one changes what everyone hears, and only the game master may.
   */
  protected readonly roomVolumeRows = JUKEBOX_ROOM_VOLUME_KINDS.map((kind) => ({
    ...roomSoundKindRow(kind),
    label: JUKEBOX_VOLUME_LABELS[kind],
  }));

  /** Opens the panel holding every one of this player's sound settings, beside the pointer. */
  openSoundSettings(): void {
    const coordinate = this.pointerDeviceService.pointers[0];
    this.roomPanels.open('soundSettings', { left: coordinate.x + 25, top: coordinate.y + 25 });
  }

  readonly audios = computed(() => {
    this.objectChange.fileVersion();
    trackEvery(this.objectChange, 'audio-tag');
    this.objectChange.versionOf('Jukebox')();
    const all = this.listable();
    const tag = this.selectTag();
    if (tag === null) return all;
    return all.filter((audio) => {
      const audioTag = AudioTag.get(audio.identifier);
      const t = audioTag?.tag || 'BGM';
      return t === tag;
    });
  });

  /**
   * The library's rows: each file listed with the tag it is filed under, looked up once per change,
   * and whether it is music, which may also be played as a jingle, rather than an effect or a
   * background sound.
   */
  protected readonly rows = computed(() =>
    this.audios().map((audio) => {
      const filed = AudioTag.get(audio.identifier);
      if (filed) this.objectChange.versionOf(filed.identifier)();
      const tag = filed?.tag || 'BGM';
      const isBackgroundSound = tag === AUDIO_TAG_BGS;
      return { audio, tag, isBackgroundSound, isMusic: tag !== 'SE' && !isBackgroundSound };
    })
  );

  /** Every file the library lists with no tag picked. */
  private listable(): AudioFile[] {
    return this.audioStorage.audios.filter((audio) => !audio.isHidden);
  }

  /** The files ticked in the library, for what is done to several at once. */
  protected readonly ticks = new TickList(
    () => this.audios().map((audio) => audio.identifier),
    () => this.listable().map((audio) => audio.identifier)
  );

  /** What the button ticking all listed calls them by: the tag picked, or null for every file. */
  protected readonly tickScope = computed(() => {
    const tag = this.selectTag();
    return tag === null ? null : this.playback.tagLabel(tag);
  });

  /** Whether this seat may remove any of the files listed. */
  protected readonly mayRemoveListed = computed(() => this.audios().some((audio) => this.mayRemove(audio)));

  /**
   * Ticks or unticks a file from its place at the head of the row, all from the last one pressed with
   * Shift held. The press is taken here rather than by the box, which some browsers leave alone when
   * its label is pressed with a key held.
   */
  protected tick(audio: AudioFile, event: MouseEvent): void {
    event.preventDefault();
    this.ticks.toggle(audio.identifier, event.shiftKey);
  }

  /** The tag the library is narrowed to, or null to list every file. */
  readonly selectTag = signal<string | null>(null);

  readonly viewMode = signal<'library' | 'playlist'>('library');

  private readonly chosenPlaylist = signal<string | null>(null);

  /**
   * The playlist the playlist tab shows and the library adds to: the one picked in the tab, or the
   * one the room plays through until one is picked or the picked one is deleted.
   */
  readonly viewedPlaylist = computed<PlaylistView | null>(() => {
    const playlists = this.playback.playlists();
    const chosen = this.chosenPlaylist();
    return (
      playlists.find((playlist) => playlist.identifier === chosen) ??
      playlists.find((playlist) => playlist.isActive) ??
      playlists[0] ??
      null
    );
  });

  readonly playlistAudios = computed(() => {
    this.objectChange.fileVersion();
    this.objectChange.versionOf('Jukebox')();
    const viewed = this.viewedPlaylist();
    if (viewed) this.objectChange.versionOf(viewed.identifier)();
    const entries = this.playlist?.entries ?? [];
    return entries.map((id) => this.audioStorage.get(id)).filter((a): a is AudioFile => a !== null && !a.isHidden);
  });

  /** Every track that is on some playlist, which keeps its tag. */
  private readonly tracksOnPlaylists = computed(() => {
    const held = new Set<string>();
    for (const view of this.playback.playlists()) {
      for (const identifier of this.playback.playlistOf(view.identifier)?.entries ?? []) held.add(identifier);
    }
    return held;
  });

  /** The seek bar over the room's track, with the drag on it that is this panel's own. */
  readonly seekBar = inject(JukeboxSeekBar);

  /**
   * The position and length of the room's track, read out as `1:23 / 4:56`. Empty while nothing is
   * held, leaving the space it takes so the seek bar keeps its length when a track starts.
   */
  readonly timeDisplay = computed(() => this.seekBar.time() ?? '');

  /** Whether the seek bar is locked for the whole room. */
  readonly isSeekLocked = this.playback.isSeekLocked;

  private dragFromIndex: number | null = null;

  readonly tagList = computed((): string[] => {
    this.objectChange.fileVersion();
    trackEvery(this.objectChange, 'audio-tag');
    const tags = new Set<string>(JukeboxComponent.PRESET_TAGS);
    for (const audio of this.audioStorage.audios) {
      if (audio.isHidden) continue;
      const audioTag = AudioTag.get(audio.identifier);
      const t = audioTag?.tag || 'BGM';
      tags.add(t);
    }
    return [...tags].sort();
  });

  static readonly PRESET_TAGS = ['BGM', 'SE', AUDIO_TAG_BGS];

  /** The tag a track is filed under, which is BGM for a track that was never tagged. */
  getTagOf(audio: AudioFile): string {
    return AudioTag.get(audio.identifier)?.tag || 'BGM';
  }

  /** Whether a track is tagged to loop underneath the music as a background sound. */
  isBackgroundSound(audio: AudioFile): boolean {
    return this.getTagOf(audio) === AUDIO_TAG_BGS;
  }

  /** Lets this player hear a background sound's room volume while its slider is dragged. */
  onBackgroundVolumeInput(audioIdentifier: string, event: Event): void {
    this.backgroundSounds.previewVolume(audioIdentifier, (event.target as HTMLInputElement).valueAsNumber);
  }

  /** Sets a background sound's volume for the whole room where its slider was let go. */
  onBackgroundVolumeChange(audioIdentifier: string, event: Event): void {
    this.backgroundSounds.commitVolume(audioIdentifier, (event.target as HTMLInputElement).valueAsNumber);
  }

  /**
   * Files a track under a tag, from the tag dropdown in the library.
   *
   * The tag is a synced object, so the room sees the change. A track in the playlist keeps its tag.
   */
  setTagOf(audio: AudioFile, tag: string) {
    if (!this.canOperate() || this.isOnAnyPlaylist(audio)) return;
    this.fileUnder([audio.identifier], tag);
  }

  private fileUnder(identifiers: readonly string[], tag: string): void {
    GameObject.batch(() => {
      for (const identifier of identifiers) (AudioTag.get(identifier) ?? AudioTag.create(identifier)).tag = tag;
    });
    this.objectChange.notifyCollectionChanged('audio-tag');
  }

  /** Offers the tags to file the ticked files under, below the button pressed. */
  protected openTickedTagMenu(event: Event): void {
    if (!this.canOperate() || this.ticks.acted().length === 0) return;
    const button = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const actions = this.tagList().map((tag) => ({
      name: this.playback.tagLabel(tag),
      action: () => this.tagTicked(tag),
    }));
    this.contextMenuService.open(
      { x: button.left, y: button.bottom },
      actions,
      this.t('feature.media.jukebox.tagTicked')
    );
  }

  /**
   * Files the ticked files under a tag, and says how many. Those on a playlist keep theirs, as they do
   * one by one, which is said too. Files the change takes out of the list are unticked, being done with.
   */
  tagTicked(tag: string): void {
    if (!this.canOperate()) return;
    const acted = this.ticks.acted();
    const free = acted.filter((identifier) => !this.tracksOnPlaylists().has(identifier));
    if (free.length > 0) this.fileUnder(free, tag);
    const shown = this.selectTag();
    if (shown !== null && shown !== tag) this.ticks.untick(free);
    this.tell([
      ['tagTickedDone', free.length, this.playback.tagLabel(tag)],
      ['tagTickedKept', acted.length - free.length],
    ]);
  }

  /** Puts the ticked files that are music on the playlist shown, and says how many and how many it left out. */
  addTickedToPlaylist(): void {
    const playlist = this.playlist;
    if (!playlist || !this.canOperate()) return;
    const acted = this.ticks.acted();
    const music = acted.filter((identifier) => (AudioTag.get(identifier)?.tag || 'BGM') === 'BGM');
    const fresh = music.filter((identifier) => !playlist.hasEntry(identifier));
    GameObject.batch(() => fresh.forEach((identifier) => playlist.addEntry(identifier)));
    const name = this.playback.labelOf(playlist);
    this.tell([
      ['addTickedDone', fresh.length, name],
      ['addTickedAlready', fresh.length === 0 ? music.length : 0, name],
      ['addTickedOthers', acted.length - music.length],
    ]);
  }

  /** Says what came of acting on several, leaving out what counts nothing. */
  private tell(outcomes: readonly (readonly [word: string, count: number, name?: string])[]): void {
    const told = outcomes
      .filter(([, count]) => count > 0)
      .map(([word, count, name]) => this.t(`feature.media.jukebox.${word}`, { count, name, tag: name }));
    if (told.length > 0) this.snackbar.show(told.join('\n'));
  }

  /**
   * Removes the ticked files from the whole room, once whoever asked has said so, stops the one being
   * tried here if it was among them, and unticks them.
   */
  async removeTicked(): Promise<void> {
    if (!this.mayRemoveListed()) return;
    const acted = this.ticks.acted();
    if ((await this.assetRemoval.removeAfterAsking('audio', acted)) < 1) return;
    this.ticks.untick(acted);
    const tried = this.auditionPlayer.audio;
    if (tried && acted.includes(tried.identifier) && this.mayRemove(tried)) this.stop();
  }

  /** Whether a track is on the playlist shown; false while there is none. */
  isInPlaylist(audio: AudioFile): boolean {
    return this.playlist?.hasEntry(audio.identifier) ?? false;
  }

  /** Whether a track is on any of the room's playlists, which keeps its tag from being changed. */
  isOnAnyPlaylist(audio: AudioFile): boolean {
    return this.tracksOnPlaylists().has(audio.identifier);
  }

  /** Adds a BGM track to the playlist shown. */
  addToPlaylist(audio: AudioFile): void {
    if (!this.canOperate()) return;
    this.playlist?.addEntry(audio.identifier);
  }

  /** Takes a track off the playlist shown. */
  removeFromPlaylist(audio: AudioFile): void {
    if (!this.canOperate()) return;
    this.playlist?.removeEntry(audio.identifier);
  }

  /** Shows a playlist in the playlist tab, which is also where the library adds tracks. */
  choosePlaylist(identifier: string): void {
    this.chosenPlaylist.set(identifier);
  }

  /** Makes a new, empty playlist for the room and shows it. */
  createPlaylist(): void {
    if (!this.canOperate()) return;
    const count = this.playback.playlists().length;
    const playlist = Playlist.create(this.t('feature.media.jukebox.playlistNewName', { number: count + 1 }));
    this.chosenPlaylist.set(playlist.identifier);
    this.viewMode.set('playlist');
  }

  /** Renames the playlist shown. An empty name puts back the stand-in it goes by. */
  renamePlaylist(name: string): void {
    if (!this.canOperate()) return;
    const playlist = this.playlist;
    const next = name.trim();
    if (playlist && playlist.name !== next) playlist.name = next;
  }

  /**
   * Deletes the playlist shown, once whoever asked has said they mean it. The room's first playlist
   * cannot be deleted.
   *
   * The track playing goes on. When it was the playlist the room plays through, the room goes on
   * through its first playlist after that track.
   */
  async deletePlaylist(): Promise<void> {
    const playlist = this.playlist;
    if (!playlist || playlist.isDefault || !this.canOperate()) return;
    const label = this.playback.labelOf(playlist);
    if (!(await this.confirm.ask(this.t('feature.media.jukebox.deletePlaylistConfirm', { name: label })))) return;
    if (this.jukebox?.playlistIdentifier === playlist.identifier) this.jukebox.playlistIdentifier = '';
    this.chosenPlaylist.set(null);
    playlist.destroy();
  }

  /** Starts the playlist shown from its first track for the whole room. */
  playViewedPlaylist(): void {
    const viewed = this.viewedPlaylist();
    if (viewed) this.playback.playPlaylist(viewed.identifier);
  }

  /** Plays a track of the playlist shown for the whole room, and goes on through that playlist. */
  playFromPlaylist(audio: AudioFile): void {
    const playlist = this.playlist;
    if (playlist) this.playback.playFromPlaylist(playlist, audio);
  }

  /** Every playlist as somewhere a track could go, marked where it is already. */
  private targetsFor(audio: AudioFile): PlaylistTarget[] {
    return this.playback.playlists().map((view) => ({
      identifier: view.identifier,
      label: view.label,
      holdsTrack: this.playback.playlistOf(view.identifier)?.hasEntry(audio.identifier) ?? false,
    }));
  }

  /** Puts a library track on a playlist or takes it off, from its menu. Only music goes on a playlist. */
  onLibraryContextMenu(event: MouseEvent, audio: AudioFile): void {
    if (this.getTagOf(audio) !== 'BGM' || !this.canOperate() || !this.pointerDeviceService.isAllowedToOpenContextMenu)
      return;
    const actions = buildLibraryTrackMenu(
      this.targetsFor(audio),
      {
        addTo: (identifier) => this.playback.playlistOf(identifier)?.addEntry(audio.identifier),
        removeFrom: (identifier) => this.playback.playlistOf(identifier)?.removeEntry(audio.identifier),
      },
      this.t
    );
    if (actions.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.contextMenuService.open(this.pointerDeviceService.pointers[0], actions, audio.name);
  }

  /** Remembers which playlist row a drag started from. */
  onPlaylistDragStart(index: number): void {
    if (!this.canOperate()) return;
    this.dragFromIndex = index;
  }

  /**
   * Moves the dragged track to the row it passes over, so the list reorders while dragging.
   *
   * Each move is written to the synced playlist, and the dragged row's index follows it.
   */
  onPlaylistDragOver(event: DragEvent, index: number): void {
    event.preventDefault();
    if (this.dragFromIndex === null || this.dragFromIndex === index) return;
    this.playlist?.moveEntry(this.dragFromIndex, index);
    this.dragFromIndex = index;
  }

  /** Forgets the dragged row once the drag ends. */
  onPlaylistDragEnd(): void {
    this.dragFromIndex = null;
  }

  /**
   * Moves a track of the playlist from its menu, opened by a right click or a press held on it.
   *
   * The playlist is otherwise put in order by dragging, which a touch screen may not start. A
   * track is moved beside the one shown next to it, since tracks that are hidden or not here yet
   * stand in the list without being shown.
   */
  onPlaylistContextMenu(event: MouseEvent, audio: AudioFile): void {
    const playlist = this.playlist;
    if (!playlist || !this.canOperate() || !this.pointerDeviceService.isAllowedToOpenContextMenu) return;
    const shown = this.playlistAudios();
    const index = shown.indexOf(audio);
    if (index < 0) return;
    const moveOnto = (neighbor: AudioFile) =>
      playlist.moveEntry(playlist.entries.indexOf(audio.identifier), playlist.entries.indexOf(neighbor.identifier));
    const reorder = buildReorderContextMenu(
      { index, count: shown.length },
      {
        moveToTop: () => moveOnto(shown[0]),
        moveUp: () => moveOnto(shown[index - 1]),
        moveDown: () => moveOnto(shown[index + 1]),
        moveToBottom: () => moveOnto(shown[shown.length - 1]),
      },
      this.t
    );
    const actions = buildPlaylistTrackMenu(
      reorder,
      this.targetsFor(audio).filter((target) => target.identifier !== playlist.identifier),
      {
        moveTo: (identifier) => {
          this.playback.playlistOf(identifier)?.addEntry(audio.identifier);
          playlist.removeEntry(audio.identifier);
        },
        copyTo: (identifier) => this.playback.playlistOf(identifier)?.addEntry(audio.identifier),
      },
      this.t
    );
    if (actions.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    this.contextMenuService.open(this.pointerDeviceService.pointers[0], actions, audio.name);
  }
  /** The room's synced jukebox, which plays BGM and sound effects for everyone. */
  get jukebox(): Jukebox | null {
    return this.objectStore.get<Jukebox>('Jukebox') ?? null;
  }

  /** The track the room is set to, or null when none is set or the room has no jukebox yet. */
  get nowPlaying(): AudioFile | null {
    return this.jukebox?.audio ?? null;
  }

  /** The playlist the playlist tab shows, or null before the room has one. */
  get playlist(): Playlist | null {
    const viewed = this.viewedPlaylist();
    return viewed ? this.playback.playlistOf(viewed.identifier) : null;
  }

  readonly auditionPlayer: AudioPlayer = new AudioPlayer();

  private readonly seTick = signal(0);

  readonly nowPlayingArtwork = computed(() => {
    this.playback.clock();
    this.objectChange.versionOf('Jukebox')();
    return this.nowPlaying?.artworkUrl ?? null;
  });

  constructor() {
    queueMicrotask(() => (this.modalService.title = this.panelService.title = this.t('feature.media.jukebox.title')));
    this.auditionPlayer.volumeType = VolumeType.AUDITION;
    this.destroyRef.onDestroy(() => this.stop());
    this.destroyRef.onDestroy(SoundEffects.onChange(() => this.seTick.update((count) => count + 1)));
  }

  /** Previews a track for this player only, from its audition button. */
  play(audio: AudioFile) {
    this.auditionPlayer.play(audio);
  }

  /** Stops this player's preview; also called when the panel closes. */
  stop() {
    this.auditionPlayer.stop();
  }

  /** Whether a sound is one that may be reported: one a person added, named by its hash. */
  isReportable(audio: AudioFile): boolean {
    return AssetHttpStore.isAssetId(audio.identifier);
  }

  /** Asks the reader why they report a sound to the room server's operator, and sends it. */
  reportAudio(audio: AudioFile): void {
    if (!this.canReport()) return;
    void this.modalService.open(ReportDialogComponent, {
      target: 'asset',
      assetId: audio.identifier,
      name: audio.name,
    });
  }

  /**
   * Removes a sound from the whole room, once the game master has said so, and stops it here if it
   * was being tried.
   */
  async removeAudio(audio: AudioFile): Promise<void> {
    if (!this.mayRemove(audio)) return;
    if ((await this.assetRemoval.removeAfterAsking('audio', [audio.identifier])) < 1) return;
    if (this.auditionPlayer.audio === audio) this.stop();
  }

  /**
   * Plays a track for the whole room, from its play button.
   *
   * Cut-ins with no tag are stopped first. A track tagged SE sounds once as an effect; any other
   * becomes the room's BGM.
   */
  playBGM(audio: AudioFile) {
    this.playback.play(audio);
  }

  /**
   * Plays a track once for the whole room as a jingle, from its jingle button: the music playing is
   * held where it is and goes on from there once the jingle is over.
   */
  playJingle(audio: AudioFile): void {
    this.playback.playJingle(audio);
  }

  /** Stops the room's BGM, but only if this track is the one playing. */
  stopBGM(audio: AudioFile) {
    if (this.nowPlaying === audio) this.playback.stop();
  }

  /** Stops a sound effect for the whole room. */
  stopSE(audio: AudioFile) {
    if (!this.canOperate()) return;
    this.jukebox?.stopSE(audio.identifier);
  }

  /** Whether a sound effect is sounding on this player's side, which swaps its play button for stop. */
  isSePlaying(audio: AudioFile): boolean {
    this.seTick();
    return SoundEffects.isPlaying(audio.identifier);
  }

  /**
   * Loads the audio files chosen in the file input into the room.
   *
   * A role that may not edit the table loads nothing. The input is cleared either way, so the same
   * file can be chosen again.
   */
  handleFileSelect(event: Event) {
    const input = event.target as HTMLInputElement;
    if (!this.rolePermission.canEditTabletop()) {
      input.value = '';
      return;
    }
    const files = input.files;
    if (files && files.length) this.fileArchiver.load(files);
    input.value = '';
  }

  /** Opens the cut-in list panel beside the pointer. */
  openCutInList() {
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = { left: coordinate.x + 25, top: coordinate.y + 25, width: 980, height: 760 };
    this.roomPanels.open('cutInList', option);
  }
}
