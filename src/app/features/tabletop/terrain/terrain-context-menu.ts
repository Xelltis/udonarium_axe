import { TranslateFn } from '@axe/application/i18n/translate.token';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import {
  ContextMenuAction,
  ContextMenuRadialGroup,
  ContextMenuSeparator,
} from '@axe/application/ui/context-menu.service';
import {
  buildAltitudeAction,
  buildCopyAction,
  buildDeleteAction,
  buildLockToggleAction,
  buildToggleAction,
} from '@axe/application/ui/tabletop-context-menu-actions';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { encodeTerrainPassage, TERRAIN_PASSAGES, terrainPassageOf } from '@axe/domain/tabletop/move/terrain-passage';
import { DOOR_STYLES, DoorStyle, Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { drawnSlopeSides, SlopeSide, SQUARE_SLOPE_SIDES } from '@axe/domain/tabletop/terrain-slope';
import { applyLightPreset, LightPreset } from '@axe/domain/tabletop/vision-types';
import { CreateObjectMenu } from '@axe/features/tabletop/create-menu/create-object-context-menu';

export interface TerrainContextMenuModel {
  actions: ContextMenuAction[];
  radialGroups: ContextMenuRadialGroup[];
}

/** What this seat may do by hand to a door, as `DoorService` answers, and how it does it. */
export interface TerrainDoorHands {
  /** Opens or shuts the door, where this seat's hand may; null where it may not. */
  toggle: (() => void) | null;
  /** Whether this seat's hand reaches the door and finds it locked, which is all it is told of the lock. */
  findsLocked: boolean;
  /** Locks the door with a key or unlocks it, where this seat may, which only the master does; null elsewhere. */
  setLocked: ((locked: boolean) => void) | null;
}

/** No hand on the door at all, as for a seat that may do nothing to it. */
const NO_DOOR_HANDS: TerrainDoorHands = { toggle: null, findsLocked: false, setLocked: null };

/**
 * The entries a door offers this seat's hand: opening or shutting it where the hand may, or, where it
 * finds the door locked, an entry that only says so; then locking it with a key or unlocking it, for
 * the master alone. A block that is no door offers none of them.
 */
function buildDoorHandEntries(terrain: Terrain, hands: TerrainDoorHands, t: TranslateFn): ContextMenuAction[] {
  if (!terrain.isDoor) return [];
  const { toggle, setLocked } = hands;
  const work: ContextMenuAction[] = toggle
    ? [
        {
          name: terrain.isDoorOpen
            ? t('feature.tabletop.contextMenu.doorClose')
            : t('feature.tabletop.contextMenu.doorOpen'),
          action: toggle,
        },
      ]
    : hands.findsLocked
      ? [{ name: t('feature.tabletop.contextMenu.doorLocked'), enabled: false }]
      : [];
  const lock: ContextMenuAction[] = setLocked
    ? [
        terrain.isDoorLocked
          ? { name: t('feature.tabletop.contextMenu.doorUnlock'), action: () => setLocked(false) }
          : { name: t('feature.tabletop.contextMenu.doorLock'), action: () => setLocked(true) },
      ]
    : [];
  return [...work, ...lock];
}

/**
 * The terrain's right-click menu, both as a flat list and grouped for the radial menu.
 *
 * It covers altitude and shadow, lock, slope, walls, climbing, doors, turning the block to glass,
 * texture tiling, shading, sight and light, edit, copy, delete and creating an object. Entries
 * for other pieces under the pointer lead the list, the master's entries for the block's switch
 * come just before editing it, and entries that move the terrain to another surface close it. A
 * copy is placed one cell down and to the right, unlocked. What a hand may do to a door is offered
 * as `doorHands` says, which `DoorService` answers for this seat (see {@link buildDoorHandEntries}).
 * Every entry that changes the block is marked with it, so that the menu offers those only to a
 * reader who may change the board (`ContextMenuAction.writes`); opening a door, the switch and
 * making something elsewhere are not changing it.
 */
export function buildTerrainContextMenuModel(
  terrain: Terrain,
  gridSize: number,
  objectPosition: PointerCoordinate,
  inventoryService: GameObjectInventoryService,
  createMenu: CreateObjectMenu,
  onEdit: (t: Terrain) => void,
  t: TranslateFn,
  overlapEntries: ContextMenuAction[] = [],
  surfaceEntries: ContextMenuAction[] = [],
  slopeSides: readonly SlopeSide[] = SQUARE_SLOPE_SIDES,
  switchEntries: ContextMenuAction[] = [],
  doorHands: TerrainDoorHands = NO_DOOR_HANDS
): TerrainContextMenuModel {
  const adjustedWidth = Math.max(0, terrain.width);
  const adjustedDepth = Math.max(0, terrain.depth);
  const slopesTo = drawnSlopeSides(terrain, slopeSides);
  const writing = (entry: ContextMenuAction): ContextMenuAction => ({ ...entry, writes: terrain });

  const altitudeAction = writing(
    buildAltitudeAction(terrain, t, {
      onChanged: () => inventoryService.notifyInventoryUpdate(),
      extraActions: [
        buildToggleAction(
          terrain.isDropShadow,
          (next) => (terrain.isDropShadow = next),
          {
            on: t('feature.tabletop.contextMenu.shadowShowOn'),
            off: t('feature.tabletop.contextMenu.shadowShowOff'),
          },
          () => inventoryService.notifyInventoryUpdate()
        ),
      ],
    })
  );
  const lockAction = writing(buildLockToggleAction(terrain.isLocked, (next) => (terrain.isLocked = next), t));
  const slopeAction: ContextMenuAction = {
    name: t('feature.tabletop.contextMenu.slope'),
    writes: terrain,
    action: undefined,
    subActions: [
      {
        name: `${slopesTo.length < 1 ? '◉' : '○'}  ${t('feature.tabletop.contextMenu.slopeNone')}`,
        action: () => (terrain.slopeSides = []),
      },
      ContextMenuSeparator,
      ...slopeSides.map((side) => ({
        name: `${slopesTo.includes(side) ? '☑' : '☐'} ${t(`feature.tabletop.contextMenu.slopeSide_${side}`)}`,
        action: () => {
          terrain.slopeSides = slopesTo.includes(side) ? slopesTo.filter((held) => held !== side) : [...slopesTo, side];
        },
      })),
      ContextMenuSeparator,
      {
        name: `${slopesTo.length === slopeSides.length ? '☑' : '☐'} ${t('feature.tabletop.contextMenu.slopeEverySide')}`,
        action: () => {
          terrain.slopeSides = slopesTo.length === slopeSides.length ? [] : [...slopeSides];
        },
      },
    ],
  };
  const wallAction: ContextMenuAction = terrain.hasWall
    ? {
        name: t('feature.tabletop.contextMenu.wallHide'),
        writes: terrain,
        action: () => {
          terrain.mode = TerrainViewState.FLOOR;
          if (adjustedDepth * adjustedWidth === 0) {
            terrain.width = adjustedWidth <= 0 ? 1 : adjustedWidth;
            terrain.depth = adjustedDepth <= 0 ? 1 : adjustedDepth;
          }
        },
      }
    : {
        name: t('feature.tabletop.contextMenu.wallShow'),
        writes: terrain,
        action: () => {
          terrain.mode = TerrainViewState.ALL;
        },
      };
  // Glass is what a block with no picture on it is, so turning one to glass is taking the
  // pictures off rather than a setting of its own. There is no way back from here without
  // choosing pictures again, which is what the sheet is for.
  const glassAction: ContextMenuAction = terrain.hasFaceImage
    ? {
        name: t('feature.tabletop.contextMenu.terrainToGlass'),
        writes: terrain,
        action: () => {
          terrain.clearFaceImages();
          SoundEffect.play(PresetSound.sweep);
        },
      }
    : {
        name: t('feature.tabletop.contextMenu.terrainDressGlass'),
        writes: terrain,
        action: () => {
          onEdit(terrain);
        },
      };
  const climbAction: ContextMenuAction = {
    name: (terrain.blocksClimb ? '☑ ' : '☐ ') + t('feature.tabletop.contextMenu.blocksClimb'),
    writes: terrain,
    action: () => {
      terrain.blocksClimb = !terrain.blocksClimb;
      SoundEffect.play(PresetSound.sweep);
    },
  };
  const passage = terrainPassageOf(terrain);
  const passageAction: ContextMenuAction = {
    name: t('feature.tabletop.contextMenu.passage'),
    writes: terrain,
    action: undefined,
    subActions: TERRAIN_PASSAGES.map((choice) => ({
      name: `${passage === choice ? '◉' : '○'} ${t(`feature.tabletop.contextMenu.passage_${choice}`)}`,
      action: () => {
        terrain.passage = encodeTerrainPassage(choice);
        SoundEffect.play(PresetSound.sweep);
      },
    })),
  };
  const doorHandActions = buildDoorHandEntries(terrain, doorHands, t);
  const doorStyleAction: ContextMenuAction = {
    name: t('feature.tabletop.contextMenu.doorStyle'),
    writes: terrain,
    action: undefined,
    subActions: [
      {
        name: `${terrain.doorStyle === DoorStyle.NONE ? '◉' : '○'} ${t('feature.tabletop.contextMenu.doorStyleNone')}`,
        action: () => {
          terrain.setDoor(DoorStyle.NONE);
        },
      },
      ...DOOR_STYLES.map((style) => ({
        name: `${terrain.doorStyle === style ? '◉' : '○'} ${t('feature.tabletop.contextMenu.doorStyle' + style[0].toUpperCase() + style.slice(1))}`,
        action: () => {
          terrain.setDoor(style);
        },
      })),
      ...(terrain.isDoor
        ? [
            ContextMenuSeparator,
            {
              name: t('feature.tabletop.contextMenu.doorFlip'),
              action: () => {
                terrain.doorMirrored = !terrain.doorMirrored;
              },
            },
          ]
        : []),
    ],
  };
  const tiledTextureAction = writing(
    buildToggleAction(terrain.isTiledTexture, (next) => (terrain.isTiledTexture = next), {
      on: t('feature.tabletop.contextMenu.tiledTextureOff'),
      off: t('feature.tabletop.contextMenu.tiledTextureOn'),
    })
  );
  const shadingAction: ContextMenuAction = terrain.isSurfaceShading
    ? {
        name: t('feature.tabletop.contextMenu.surfaceShadingOff'),
        writes: terrain,
        action: () => {
          terrain.isSurfaceShading = false;
          SoundEffect.play(PresetSound.sweep);
        },
      }
    : {
        name: t('feature.tabletop.contextMenu.surfaceShadingOn'),
        writes: terrain,
        action: () => {
          terrain.isSurfaceShading = true;
          SoundEffect.play(PresetSound.sweep);
        },
      };
  const shadowAction: ContextMenuAction = terrain.isDropShadow
    ? {
        name: t('feature.tabletop.contextMenu.shadowHide'),
        writes: terrain,
        action: () => {
          terrain.isDropShadow = false;
          SoundEffect.play(PresetSound.sweep);
        },
      }
    : {
        name: t('feature.tabletop.contextMenu.shadowShow'),
        writes: terrain,
        action: () => {
          terrain.isDropShadow = true;
          SoundEffect.play(PresetSound.sweep);
        },
      };
  const lightAction: ContextMenuAction = {
    name: t('feature.tabletop.contextMenu.lightSection'),
    writes: terrain,
    action: undefined,
    subActions: [
      {
        name: (terrain.blocksSight ? '☑ ' : '☐ ') + t('feature.tabletop.contextMenu.blocksSight'),
        action: () => {
          terrain.blocksSight = !terrain.blocksSight;
          SoundEffect.play(PresetSound.sweep);
        },
      },
      {
        name: (terrain.blocksLight ? '☑ ' : '☐ ') + t('feature.tabletop.contextMenu.blocksLight'),
        action: () => {
          terrain.blocksLight = !terrain.blocksLight;
          SoundEffect.play(PresetSound.sweep);
        },
      },
      ContextMenuSeparator,
      {
        name: (terrain.lightEnabled ? '☑ ' : '☐ ') + t('feature.tabletop.contextMenu.terrainGlow'),
        action: () => {
          terrain.lightEnabled = !terrain.lightEnabled;
          if (terrain.lightEnabled && terrain.lightDimRadius <= 0) applyLightPreset(terrain, LightPreset.TORCH);
          SoundEffect.play(PresetSound.sweep);
        },
      },
      {
        name: t('feature.light.contextMenu.preset'),
        action: undefined,
        subActions: Object.values(LightPreset).map((preset) => ({
          name: (terrain.lightPreset === preset ? '✔ ' : '') + t('feature.light.preset.' + preset),
          action: () => {
            applyLightPreset(terrain, preset);
            terrain.lightEnabled = true;
            SoundEffect.play(PresetSound.sweep);
          },
        })),
      },
    ],
  };
  const editAction: ContextMenuAction = {
    name: t('feature.tabletop.contextMenu.terrainEdit'),
    writes: terrain,
    action: () => {
      onEdit(terrain);
    },
  };
  const copyAction = buildCopyAction(terrain, gridSize, t, {
    sound: PresetSound.blockPut,
    afterClone: (clone) => (clone.isLocked = false),
  });
  const deleteAction = buildDeleteAction(terrain, t);
  const createAction: ContextMenuAction = {
    name: t('feature.tabletop.contextMenu.createObject'),
    action: undefined,
    makes: 'thing',
    subActions: createMenu.menuAt(objectPosition),
  };

  const shapeActions = [
    altitudeAction,
    slopeAction,
    wallAction,
    climbAction,
    passageAction,
    ...doorHandActions,
    doorStyleAction,
  ];
  const appearanceActions = [glassAction, tiledTextureAction, shadingAction, shadowAction, lightAction];
  const moveCreateActions = [...surfaceEntries, createAction];
  const objectActions = [...overlapEntries, lockAction, ...switchEntries, editAction, copyAction, deleteAction];
  const actions: ContextMenuAction[] = [
    ...(overlapEntries.length > 0 ? [...overlapEntries, ContextMenuSeparator] : []),
    altitudeAction,
    ContextMenuSeparator,
    lockAction,
    ContextMenuSeparator,
    slopeAction,
    wallAction,
    climbAction,
    passageAction,
    ...doorHandActions,
    doorStyleAction,
    glassAction,
    tiledTextureAction,
    shadingAction,
    shadowAction,
    ContextMenuSeparator,
    lightAction,
    ContextMenuSeparator,
    ...(switchEntries.length > 0 ? [...switchEntries, ContextMenuSeparator] : []),
    editAction,
    copyAction,
    deleteAction,
    ContextMenuSeparator,
    createAction,
    ...(surfaceEntries.length > 0 ? [ContextMenuSeparator, ...surfaceEntries] : []),
  ];

  return {
    actions,
    radialGroups: [
      {
        name: t('feature.tabletop.contextMenu.radialShape'),
        icon: 'landscape',
        actions: shapeActions,
      },
      {
        name: t('feature.tabletop.contextMenu.radialAppearance'),
        icon: 'visibility',
        actions: appearanceActions,
      },
      {
        name: t('feature.tabletop.contextMenu.radialMoveCreate'),
        icon: 'open_with',
        actions: moveCreateActions,
      },
      {
        name: t('feature.tabletop.contextMenu.radialObject'),
        icon: 'settings',
        actions: objectActions,
      },
    ],
  };
}
