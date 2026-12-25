import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChatTabNameService } from '@axe/application/chat/chat-tab-name.service';
import { GameClockService } from '@axe/application/game-clock/game-clock.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { trackEvery } from '@axe/application/sync/track-every';
import { BoardSceneService } from '@axe/application/tabletop/board-scene.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { debounce } from '@axe/core/util/debounce';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import {
  type AmbienceKind,
  DEFAULT_AMBIENCE_DENSITY,
  SKY_AMBIENCE_GROUPS,
  SKY_AMBIENCE_KINDS_BY_GROUP,
} from '@axe/domain/effect/ambience/ambience-kind';
import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { AUDIO_TAG_BGS, AudioTag } from '@axe/domain/media/audio-tag';
import { CutIn } from '@axe/domain/media/cut-in';
import { Playlist } from '@axe/domain/media/playlist';
import { soundFileName } from '@axe/domain/media/preset-sound-labels';
import { encodeCutInIdentifiers, parseCutInIdentifiers } from '@axe/domain/media/table-cut-in';
import { BoardScene } from '@axe/domain/scene/board-scene';
import {
  BOARD_SCENE_PART_FIELDS,
  type BoardSceneFields,
  type BoardScenePart,
  SCENE_NO_PICTURE,
  SCENE_WALL_SIDES,
  sceneBgsOf,
  scenePartsOf,
  scenePeriodOf,
  scenePictureIn,
  sceneSkyKindOf,
  sceneToggleOf,
  sceneVoiceSpaceOf,
  type SceneWallSide,
  sceneWallsShownOf,
  sceneWeatherOf,
} from '@axe/domain/scene/board-scene-parts';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { foregroundFitOf, foregroundOpacityOf, TABLE_FOREGROUND_FITS } from '@axe/domain/tabletop/table-foreground';
import { TABLE_SKY_KINDS, tableSkyKindOf } from '@axe/domain/tabletop/table-sky';
import { FLOW_DIRECTIONS, nearestFlowDirection } from '@axe/domain/tabletop/water/water-flow';
import { DEFAULT_WEATHER_GROUND, DEFAULT_WEATHER_WIND } from '@axe/domain/tabletop/world/weather/weather-laid';
import { VOICE_ROOM_SPACES, type VoiceRoomSpace } from '@axe/domain/voice/voice-room-space';
import { ChatLineEditorComponent } from '@axe/features/chat/chat-line-editor/chat-line-editor.component';
import { SceneCastEditorComponent } from '@axe/features/scene/scene-cast-editor/scene-cast-editor.component';
import { scenePartLabelKey } from '@axe/features/scene/scene-part-label';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';
import { NgSelectWindowDirective } from '@axe/ui/directives/ng-select-window.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';
import { NgSelectModule } from '@ng-select/ng-select';

/** The weather of a scene as its fields show it, the usual where the scene leaves the table's as it is. */
interface ShownWeather {
  readonly kind: string;
  readonly color: string;
  readonly density: number;
  readonly ground: number;
  readonly wind: number;
}

/** The fields a scene names a picture in. */
const PICTURE_FIELDS = [
  'floorImageIdentifier',
  'backgroundImageIdentifier',
  'foregroundImageIdentifier',
  'northWallImageIdentifier',
  'eastWallImageIdentifier',
  'southWallImageIdentifier',
  'westWallImageIdentifier',
] as const;

type PictureField = (typeof PICTURE_FIELDS)[number];

/** How long after the last key the words of a scene are shared with the room. */
const WRITE_DELAY_MS = 400;

const WALL_PICTURE_FIELD: Record<SceneWallSide, PictureField> = {
  north: 'northWallImageIdentifier',
  east: 'eastWallImageIdentifier',
  south: 'southWallImageIdentifier',
  west: 'westWallImageIdentifier',
};

/**
 * The parts turned on and off with a box of their own, in the order they are listed: where the characters
 * stand comes right under the floor they are set out on.
 */
const SWITCHED_PARTS: readonly BoardScenePart[] = [
  'table',
  'floor',
  'cast',
  'background',
  'sky',
  'walls',
  'foreground',
  'weather',
  'darkness',
  'fog',
  'bgm',
  'bgs',
  ...(AXE_EXPERIMENTAL_VOICE ? (['voiceSpace'] as const) : []),
  'clock',
  'fade',
];

/**
 * Where a scene is put together, part by part: each part the scene changes has its box ticked
 * and is set below it, and a part left unticked is left as it is when the scene is put on. Ticking a
 * part fills it from the table as it stands and what the room hears, to be changed from there.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'scene-editor',
  templateUrl: './scene-editor.component.html',
  imports: [
    ChatLineEditorComponent,
    FormsModule,
    NgTemplateOutlet,
    NgSelectModule,
    NgSelectWindowDirective,
    SafePipe,
    SceneCastEditorComponent,
    TranslocoModule,
  ],
})
export class SceneEditorComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly audioStorage = inject(AudioStorage);
  private readonly imageService = inject(ImageService);
  private readonly modalService = inject(ModalService);
  private readonly scenes = inject(BoardSceneService);
  private readonly clock = inject(GameClockService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly tabNames = inject(ChatTabNameService);
  private readonly language = inject(LanguageService);

  readonly scene = input.required<BoardScene>();
  readonly canEdit = input(false);
  /** The scene is to be put on, as it stands. */
  readonly apply = output<void>();
  /** The table as it stands is to be written over the scene. */
  readonly overwrite = output<void>();

  private pendingText: { scene: BoardScene; words: string } | null = null;
  private readonly writeTextSoon = debounce(() => this.flushText(), WRITE_DELAY_MS);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.flushText());
  }

  protected readonly switchedParts = SWITCHED_PARTS;
  protected readonly partLabel = scenePartLabelKey;
  protected readonly wallSides = SCENE_WALL_SIDES;
  protected readonly wallPictureField = WALL_PICTURE_FIELD;
  protected readonly foregroundFits = TABLE_FOREGROUND_FITS;
  protected readonly skyKinds = TABLE_SKY_KINDS;
  protected readonly weatherGroups = SKY_AMBIENCE_GROUPS;
  protected readonly weatherKindsOf = SKY_AMBIENCE_KINDS_BY_GROUP;
  protected readonly windDirections = FLOW_DIRECTIONS;
  protected readonly noPicture = SCENE_NO_PICTURE;

  protected readonly fieldClass =
    'rounded-ui-sm border-ui-border-panel bg-ui-input text-ui-text focus:border-ui-accent box-border min-w-0 border border-solid px-2 py-1 text-[12px] transition-colors outline-none disabled:cursor-not-allowed disabled:opacity-50';
  protected readonly smallButtonClass =
    'rounded-ui-sm border-ui-border-panel bg-ui-input text-ui-muted hover:border-ui-accent hover:text-ui-accent m-0 inline-flex cursor-pointer items-center gap-1 border border-solid px-2 py-1 text-[11px] whitespace-nowrap transition-colors hover:shadow-none disabled:cursor-not-allowed disabled:opacity-50 [&_.material-icons]:text-[14px]!';
  protected readonly thumbClass =
    'rounded-ui-sm border-ui-border-panel bg-ui-input text-ui-dim hover:border-ui-accent flex h-12 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden border border-solid p-0 text-[10px] transition-colors hover:shadow-none';

  /**
   * The scene as it now stands, read again whenever anybody changes it. It is the same object
   * every time, so it always counts as changed, or nothing reading it would hear of a change.
   */
  protected readonly current = computed(
    () => {
      const scene = this.scene();
      this.objectChange.versionOf(scene.identifier)();
      return scene;
    },
    { equal: () => false }
  );

  /** The parts the scene changes. */
  protected readonly parts = computed<ReadonlySet<BoardScenePart>>(() => new Set(scenePartsOf(this.current())));

  protected readonly tables = computed(() => {
    this.objectChange.collectionOf(GameTable.aliasName)();
    return this.objectStore.getObjects(GameTable).map((table) => {
      this.objectChange.fieldsVersionOf(table.identifier)();
      return { identifier: table.identifier, name: table.name };
    });
  });

  /** Whether the table the scene shows is not here by its identifier, as after a save read back. */
  protected readonly tableMissing = computed(() => {
    const scene = this.current();
    return !this.tables().some((table) => table.identifier === scene.tableIdentifier);
  });

  /** The room's music, as the jukebox lists it: neither sound effects nor background sounds. */
  protected readonly musicTracks = computed(() => this.soundsTagged((tag) => tag !== 'SE' && tag !== AUDIO_TAG_BGS));
  protected readonly backgroundSounds = computed(() => this.soundsTagged((tag) => tag === AUDIO_TAG_BGS));

  protected readonly playlists = computed(() => {
    this.objectChange.collectionOf(Playlist.aliasName)();
    return Playlist.all().map((playlist) => {
      this.objectChange.versionOf(playlist.identifier)();
      const name = (playlist.name ?? '').trim();
      const label =
        name ||
        this.t(
          playlist.isDefault ? 'feature.media.jukebox.playlistDefaultName' : 'feature.media.jukebox.playlistUntitled'
        );
      return { identifier: playlist.identifier, name, label };
    });
  });

  protected readonly cutIns = computed(() => {
    this.objectChange.collectionOf(CutIn.aliasName)();
    return this.objectStore.getObjects(CutIn).map((cutIn) => ({ identifier: cutIn.identifier, name: cutIn.name }));
  });

  protected readonly chatTabs = computed(() => {
    this.objectChange.collectionOf('chat-tab')();
    return ChatTabList.instance.chatTabs.map((tab) => ({
      identifier: tab.identifier,
      name: this.tabNames.nameOf(tab),
    }));
  });

  protected readonly periods = this.clock.periods;
  protected readonly clockTellsHours = computed(() => this.clock.clock().mode === 'hours');

  /**
   * Whether one of the cut-ins chosen plays music of its own, which stops the room's: put on with
   * the scene's own music, it would cut that off.
   */
  protected readonly cutInStopsMusic = computed(() => {
    if (!this.parts().has('bgm')) return false;
    return parseCutInIdentifiers(this.current().cutInIdentifiers).some((identifier) => {
      const cutIn = this.objectStore.get<CutIn>(identifier);
      return cutIn instanceof CutIn && cutIn.tagName === '' && `${cutIn.audioIdentifier ?? ''}`.length > 0;
    });
  });

  protected isOn(part: BoardScenePart): boolean {
    return this.parts().has(part);
  }

  /**
   * Ticks a part, filling it from the table as it stands and what the room hears, or unticks it,
   * emptying it so the scene leaves it alone. Music and background sounds the room is not playing
   * start as silence.
   */
  protected setPart(part: BoardScenePart, on: boolean): void {
    if (!this.canEdit()) return;
    const fields = BOARD_SCENE_PART_FIELDS[part];
    if (!on) {
      this.write(Object.fromEntries(fields.map((field) => [field, ''])) as Partial<BoardSceneFields>);
      return;
    }
    if (part === 'cast') {
      this.scenes.takeCast(this.scene());
      return;
    }
    const now = this.scenes.capture();
    const taken: Partial<Record<keyof BoardSceneFields, unknown>> = {};
    for (const field of fields) if (now[field] !== undefined) taken[field] = now[field];
    if (part === 'bgm' && !now.bgm) taken.bgm = 'stop';
    if (part === 'bgs' && !now.bgs) taken.bgs = 'stop';
    if (part === 'voiceSpace' && !now.voiceSpace) taken.voiceSpace = 'none';
    if (part === 'clock') taken.clockPeriod = `${this.clock.clock().period}`;
    if (part === 'fade') taken.fade = 'true';
    if (part === 'table' && !now.tableIdentifier) return;
    this.write(taken as Partial<BoardSceneFields>);
  }

  protected rename(name: string): void {
    this.write({ name: name.trim() });
  }

  protected setTable(identifier: string): void {
    const table = this.objectStore.get<GameTable>(identifier);
    if (table instanceof GameTable) this.write({ tableIdentifier: table.identifier, tableName: table.name });
  }

  private readonly pictures = computed(() => {
    this.objectChange.fileVersion();
    const scene = this.current();
    const shown = {} as Record<PictureField, { url: string } | null>;
    for (const field of PICTURE_FIELDS) {
      const picture = scenePictureIn(scene[field]);
      const image = picture ? this.imageService.getEmptyOr(picture) : null;
      shown[field] = image ? { url: image.isEmpty ? '' : image.url } : null;
    }
    return shown;
  });

  /** What a scene puts in a picture's place, as shown: null for none taken away, else the picture. */
  protected pictureOf(field: PictureField): { url: string } | null {
    return this.pictures()[field];
  }

  /** Opens the image picker for a picture of the scene; the empty picture chosen takes the picture away. */
  protected pickPicture(field: PictureField): void {
    if (!this.canEdit()) return;
    void this.modalService.open<string>(FileSelecterComponent, { isAllowedEmpty: true }).then((value) => {
      if (!value) return;
      this.write({ [field]: value === 'null' ? SCENE_NO_PICTURE : value });
    });
  }

  protected clearPicture(field: PictureField): void {
    this.write({ [field]: SCENE_NO_PICTURE });
  }

  protected readonly backgroundFilter = computed(() => `${this.current().backgroundFilter ?? ''}` || 'none');

  private readonly wallsShown = computed(() => sceneWallsShownOf(this.current().wallsShown));

  protected wallShown(side: SceneWallSide): boolean {
    return this.wallsShown()[side] === true;
  }

  protected setWallShown(side: SceneWallSide, shown: boolean): void {
    this.write({ wallsShown: JSON.stringify({ ...sceneWallsShownOf(this.scene().wallsShown), [side]: shown }) });
  }

  protected readonly foregroundOpacity = computed(() =>
    Math.round(foregroundOpacityOf(this.current().foregroundOpacity) * 100)
  );

  protected setForegroundOpacity(percent: number): void {
    this.write({ foregroundOpacity: `${foregroundOpacityOf(Number(percent) / 100)}` });
  }

  protected readonly foregroundFit = computed<string>(() => foregroundFitOf(this.current().foregroundFit));

  protected readonly weather = computed(() => this.weatherOf(this.current()));

  private weatherOf(scene: BoardScene): ShownWeather {
    const weather = sceneWeatherOf(scene.weather);
    return {
      kind: weather?.kind ?? '',
      color: weather?.color ?? '',
      density: weather?.density ?? DEFAULT_AMBIENCE_DENSITY,
      ground: weather?.ground ?? DEFAULT_WEATHER_GROUND,
      wind: nearestFlowDirection(weather?.wind ?? DEFAULT_WEATHER_WIND),
    };
  }

  protected setWeather(change: Partial<ShownWeather>): void {
    this.write({ weather: JSON.stringify({ ...this.weatherOf(this.scene()), ...change }) });
  }

  protected weatherKindLabel(kind: AmbienceKind): string {
    return this.t(`feature.ambience.kind.${kind}`);
  }

  /** The sky the scene puts past the board, as the table's settings name it: empty for the background picture. */
  protected readonly skyKind = computed<string>(() => sceneSkyKindOf(this.current().skyKind) ?? '');

  protected setSkyKind(kind: string): void {
    this.write({ skyKind: tableSkyKindOf(kind) || SCENE_NO_PICTURE });
  }

  protected toggleOf(part: 'darkness' | 'fog'): string {
    return sceneToggleOf(this.current()[part]) ? 'on' : 'off';
  }

  /** The background sounds the scene leaves playing, the same list until the scene changes. */
  protected readonly bgsChoice = computed<string[]>(() => {
    const bgs = sceneBgsOf(this.current());
    return bgs?.mode === 'replace' ? [...bgs.identifiers] : [];
  });

  protected readonly voiceSpaces = VOICE_ROOM_SPACES;

  /** The space the scene has the voices of the call ring in, none where it names none. */
  protected readonly voiceSpace = computed<VoiceRoomSpace>(
    () => sceneVoiceSpaceOf(this.current().voiceSpace) ?? 'none'
  );

  protected setVoiceSpace(space: VoiceRoomSpace): void {
    this.write({ voiceSpace: space });
  }

  protected setBgsChoice(identifiers: readonly string[]): void {
    this.write(
      identifiers.length > 0
        ? { bgs: 'replace', bgsIdentifiers: encodeCutInIdentifiers(identifiers) }
        : { bgs: 'stop', bgsIdentifiers: '' }
    );
  }

  /** The playlist the scene plays, found as putting the scene on finds it, or null for none chosen. */
  protected readonly bgmPlaylist = computed<string | null>(() => {
    const scene = this.current();
    const found = findByReference(
      this.playlists(),
      `${scene.bgmPlaylistIdentifier ?? ''}`,
      `${scene.bgmPlaylistName ?? ''}`
    );
    return found?.thing.identifier ?? null;
  });

  protected setBgmPlaylist(identifier: string): void {
    const playlist = this.playlists().find((candidate) => candidate.identifier === identifier);
    if (playlist) this.write({ bgmPlaylistIdentifier: playlist.identifier, bgmPlaylistName: playlist.name });
  }

  /** The cut-ins the scene plays, the same list until the scene changes. */
  protected readonly cutInChoice = computed<string[]>(() => parseCutInIdentifiers(this.current().cutInIdentifiers));

  protected setCutInChoice(identifiers: readonly string[]): void {
    this.write({ cutInIdentifiers: encodeCutInIdentifiers(identifiers) });
  }

  protected readonly period = computed<number | null>(() => scenePeriodOf(this.current().clockPeriod));

  protected setPeriod(period: number): void {
    this.write({ clockPeriod: `${period}` });
  }

  /** Shares the scene's words with the room a moment after the last key, rather than at every key. */
  protected writeTextLater(scene: BoardScene, words: string): void {
    if (!this.canEdit()) return;
    if (this.pendingText && this.pendingText.scene !== scene) this.flushText();
    this.pendingText = { scene, words };
    this.writeTextSoon();
  }

  /** Shares words still waiting to be, as before the scene is put on, copied or written over. */
  flushText(): void {
    this.writeTextSoon.cancel();
    const pending = this.pendingText;
    if (!pending) return;
    this.pendingText = null;
    if (this.canEdit() && pending.scene.text !== pending.words) pending.scene.writeText(pending.words);
  }

  /** Writes fields of the scene, for a reader who may change it. */
  protected write(fields: Partial<BoardSceneFields>): void {
    if (!this.canEdit()) return;
    Object.assign(this.scene(), fields);
  }

  private soundsTagged(keep: (tag: string) => boolean): { identifier: string; name: string }[] {
    this.objectChange.fileVersion();
    trackEvery(this.objectChange, 'audio-tag');
    return this.audioStorage.audios
      .filter((audio) => !audio.isHidden && keep(AudioTag.get(audio.identifier)?.tag ?? 'BGM'))
      .map((audio) => ({ identifier: audio.identifier, name: soundFileName(audio.name) }))
      .sort((left, right) => left.name.localeCompare(right.name, this.language.currentLang()));
  }
}
