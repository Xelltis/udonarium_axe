import { computed, inject, Injectable, signal } from '@angular/core';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Table3dService } from '@axe/application/tabletop/table-3d.service';
import { TableAmbienceService } from '@axe/application/tabletop/table-ambience.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { sameList } from '@axe/core/util/same-list';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ambiencePalette } from '@axe/domain/effect/ambience/ambience-kind';
import { sceneSpeaksForLooks } from '@axe/domain/map-editor/table-apply';
import { LightSource } from '@axe/domain/tabletop/light-source';
import type { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { waterAreaOf } from '@axe/domain/tabletop/water/ambience-water';
import type { WaterArea } from '@axe/domain/tabletop/water/water-cells';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { faintFloorPicture, faintModel, faintSprite } from '@axe/domain/tabletop/world/faint-parts';
import type { TableWorld } from '@axe/domain/tabletop/world/table-world';
import { MapEditorFilesService } from '@axe/features/map-editor/editor/map-editor-files.service';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import type { MapGuest, MapLamp } from '@axe/infrastructure/map-editor/render-guests';

/** The lights a map may be seen in while it is made. */
export const LIGHTS_TO_SEE_IN = ['plain', 'table', 'dawn', 'noon', 'dusk', 'night'] as const;

export type SeenIn = (typeof LIGHTS_TO_SEE_IN)[number];

/** What of the table is shown in the editor beside what the map is made of. */
export type GuestWorld = Pick<TableWorld, 'sprites' | 'coins' | 'floorPictures' | 'water' | 'models' | 'solids'>;

/**
 * What stands and lies on the table that the map says nothing of, shown in the editor for the map to be made
 * round it: the pieces, faint, the water and what is laid over the ground, and the lamps. Nothing of it is for
 * the editor to touch, and none is shown over a map that is not the one the table was read as, or no longer as large.
 */
@Injectable()
export class MapEditorGuests {
  private readonly state = inject(MapEditorState);
  private readonly files = inject(MapEditorFilesService);
  private readonly tabletop = inject(TabletopService);
  private readonly table3d = inject(Table3dService);
  private readonly ambiences = inject(TableAmbienceService);
  private readonly images = inject(ImageService);
  private readonly objectChange = inject(ObjectChangeService);

  /** Whether the pieces and what lies over the ground of the table are shown. */
  readonly shown = signal(true);
  /** The light the map is seen in, three-dimensionally: clear daylight, the table's own with its weather, or an hour of the day. */
  readonly seenIn = signal<SeenIn>('plain');

  /** Whether the map lies over the table in view as it was read from it, cell on cell. */
  private readonly fits = computed(() => {
    this.state.sceneTick();
    if (this.files.onTable().floor === '') return false;
    const { cols, rows, cellPx, gridType } = this.state.current;
    const table = this.tabletop.currentTableFields();
    return table.width === cols && table.height === rows && table.gridSize === cellPx && table.gridType === gridType;
  });

  readonly isShown = computed(() => this.shown() && this.fits());
  /** The light it is seen in now: the table's own is none of its where it does not lie over it. */
  readonly light = computed<SeenIn>(() => (this.seenIn() === 'table' && !this.fits() ? 'plain' : this.seenIn()));

  /** The looks over the ground of the table that the map says nothing of: once it answers for looks, those it laid are its own. */
  private readonly looksOfTable = computed<readonly TableAmbience[]>(
    () => {
      this.state.sceneTick();
      const isOfMap = sceneSpeaksForLooks(this.state.whole);
      return this.ambiences.shown().filter((look) => !isOfMap || look.name.trim().length > 0);
    },
    { equal: sameList }
  );

  /** The bodies of water among them. */
  readonly waters = computed<readonly WaterArea[]>(() => {
    if (!this.isShown()) return [];
    const { cellPx } = this.state.current;
    return this.looksOfTable()
      .filter(({ kind }) => kind === 'water')
      .map((look) => waterAreaOf(look, cellPx));
  });

  /** What is drawn of the table in three dimensions; null while none of it is shown. */
  readonly world = computed<GuestWorld | null>(() => {
    if (!this.isShown()) return null;
    const { sprites, coins, floorPictures, water, models, solids } = this.table3d.world();
    return {
      // A board stood on the table is as large as a wall, and would stand before the map rather than on it.
      sprites: sprites.filter(({ kind }) => kind !== WhiteBoard.aliasName).map(faintSprite),
      coins,
      floorPictures: floorPictures.map(faintFloorPicture),
      water,
      models: models.filter(({ kind }) => kind !== Terrain.aliasName).map(faintModel),
      solids,
    };
  });

  /** The looks laid over the ground of the table, in three dimensions. */
  readonly areas = computed(() => {
    if (!this.isShown()) return [];
    const shown = new Set(this.looksOfTable().map(({ identifier }) => identifier));
    return this.table3d.areas().filter(({ identifier }) => shown.has(identifier));
  });

  /** The pieces of the table, and what lies over its ground, as they are drawn from straight above. */
  readonly fromAbove = computed<readonly MapGuest[]>(() => {
    if (!this.isShown()) return [];
    this.objectChange.fileVersion();
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    this.tabletop.currentTableMembers();
    const { cellPx } = this.state.current;
    const laid = this.looksOfTable().map((look): MapGuest => {
      this.objectChange.versionOf(look.identifier)();
      return {
        kind: 'patch',
        x: look.location.x / cellPx,
        y: look.location.y / cellPx,
        width: Math.max(1, look.width),
        depth: Math.max(1, look.height),
        colour: look.ambienceColor.trim() || ambiencePalette(look.kind).primary,
      };
    });
    const pieces = this.tabletop.characters.map((piece): MapGuest => {
      this.objectChange.versionOf(piece.identifier)();
      const url = piece.imageFile?.identifier ? this.images.urlOf(piece.imageFile.identifier) : '';
      return {
        kind: 'piece',
        x: piece.location.x / cellPx,
        y: piece.location.y / cellPx,
        width: piece.size,
        depth: piece.size,
        name: piece.name,
        url,
      };
    });
    return [...laid, ...pieces];
  });

  /** The lamps standing on the table, which are no thing of the map. */
  readonly lamps = computed<readonly MapLamp[]>(() => {
    if (!this.fits()) return [];
    this.objectChange.collectionOf(LightSource.aliasName)();
    const { cellPx } = this.state.current;
    return this.tabletop.lightSources
      .filter((lamp) => {
        this.objectChange.versionOf(lamp.identifier)();
        return lamp.lightEnabled;
      })
      .map((lamp) => ({
        x: lamp.location.x / cellPx + 0.5,
        y: lamp.location.y / cellPx + 0.5,
        bright: lamp.lightBrightRadius,
        dim: lamp.lightDimRadius,
      }));
  });
}
