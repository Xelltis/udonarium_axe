import { bundledMapModelName, bundledModelName } from '@axe/core/storage/bundled-models';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import { lightOfPreset } from '@axe/domain/map-editor/thing-light';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import { openingStyleOf } from '@axe/domain/tabletop/opening-models';
import { type PlaceableModel, placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { floorShareOf } from '@axe/domain/tabletop/stood-within';
import { DoorStyle, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { LightPreset } from '@axe/domain/tabletop/vision-types';
import { hangsInWall } from '@axe/domain/tabletop/wall-look';

/** A thing in the hand, not set down yet: all of it but which it is and where it stands. */
export type ThingInHand = Omit<SceneThing, 'id' | 'x' | 'y'>;

/**
 * The bundled models made with a back to stand against a wall with: let go beside one they turn it to
 * the wall and go up to it. Any other is let stand where it is put.
 */
const BACKED: ReadonlySet<string> = new Set(
  `prop_alchemyTable prop_aquarium prop_arcadeCabinet prop_backBar prop_bed prop_bookshelf prop_boothSofa
prop_breadOven prop_bunkBed prop_canopyBed prop_chestWood prop_cupboard prop_desk prop_executiveDesk
prop_fireplace prop_forge prop_goodsShelf prop_jukebox prop_ladder prop_lever prop_potionShelf prop_safe
prop_shelfGoods prop_shrine prop_slotMachine prop_throneSigil prop_treasureChest prop_vendingMachine
prop_wardrobe prop_weaponRack prop_writingDesk prop_serverRacks prop_controlConsole prop_labBench prop_hydroponics
prop_crewBunks prop_cryoPod prop_specimenTank prop_tansu prop_tokonoma prop_kamado prop_blackboard
prop_shoeLockers prop_handWash prop_divan prop_clayOven prop_waterJars prop_whiteStove
prop_wallBench prop_woodRack prop_porchSteps prop_bambooBed prop_clayStove prop_bambooLadder prop_drawerWall
prop_openTubs prop_clothShelf prop_plateDresser prop_bellowsForge prop_potteryShelf prop_typeCase prop_hangingMeat
prop_drinkCooler prop_chilledCase prop_checkoutBack prop_magazineRack prop_cashMachine prop_ladderShelf prop_scrollRack
prop_tatamiCounter prop_hangingBaskets prop_paperbackShelf prop_hangingSweets prop_sampleCase prop_coffeeBooth prop_cupShelf
prop_mirrorMantel prop_kitchenRange prop_tallClock prop_highChair prop_landscapePicture prop_portico prop_wallIvy
prop_floweringVine prop_dartWall prop_ropeLadder prop_carvedStele
prop_vegetableCrates prop_candyCases prop_awningGreen prop_awningStripe prop_awningNavy
light_sconce`.split(/\s+/)
);

/**
 * What a model bundled with the app is called, by its own name or by the identifier a room holds it under, or as it
 * is given for any other.
 */
export function bundledNameOf(model: string): string {
  return bundledMapModelName(model) ?? bundledModelName(model) ?? model;
}

/** The bundled model a model is, by its name or by the identifier the room holds it under, or null for any other. */
export function bundledModelOf(model: string): PlaceableModel | null {
  return placeableModelOf(model) ?? placeableModelOf(bundledMapModelName(model) ?? '');
}

/** Whether a thing has a back it stands against a wall with. */
export function hasBack(thing: { readonly look: Pick<ThingLook, 'model'> }): boolean {
  // What has stood long in the dark, or was opened since, stands as what it is of does.
  return BACKED.has(bundledNameOf(thing.look.model).replace(/^aged_(\w+?)(_open)?$/, 'prop_$1'));
}

/** The models made as walls: a dungeon's kits, and the walls of a village and a fort, which join those beside them. */
const WALL_MODEL = /^wall_|_wall(_|$)|_parapet$/;

/**
 * Whether a thing is wall, which things with a back stand against: one drawn as a wall's model that is
 * neither a door nor an arch, or a plain block a cell tall at least that fills its cells and is walked round.
 */
export function isWall({ width, depth, look }: Pick<SceneThing, 'width' | 'depth' | 'look'>): boolean {
  if (look.doorStyle !== DoorStyle.NONE || look.wallLook === 'arch') return false;
  const model = look.model && (bundledMapModelName(look.model) ?? look.model);
  if (model) return WALL_MODEL.test(model);
  return look.blocksClimb && look.height >= 1 && Number.isInteger(width) && Number.isInteger(depth);
}

/** Whether a thing is a door hung in a wall, open or shut, and not a lid let into a floor. */
export function isWallDoor({ look }: Pick<SceneThing, 'look'>): boolean {
  return look.doorStyle !== DoorStyle.NONE && hangsInWall(look.height);
}

/** The cells of squares a thing standing square on them fills, as `col,row`. */
export function cellsFilledBy({ x, y, width, depth, turn }: SceneThing): string[] {
  const aside = turn % 180 !== 0;
  const [wide, deep] = aside ? [depth, width] : [width, depth];
  const left = Math.round(x - wide / 2);
  const top = Math.round(y - deep / 2);
  return Array.from({ length: Math.max(1, Math.round(wide)) * Math.max(1, Math.round(deep)) }, (_, index) => {
    const across = Math.max(1, Math.round(wide));
    return `${left + (index % across)},${top + Math.floor(index / across)}`;
  });
}

/**
 * The look of a thing drawn as a model: a block as tall as it stands with nothing on its faces, held
 * where it is so that a press meant for a piece among such things is not taken for one of them. One
 * that stands in the way is walked round, and one that does not is stepped up onto.
 */
export function modelledLook(
  model: string,
  name: string,
  height: number,
  blocksMove: boolean,
  blocksSight: boolean
): ThingLook {
  const { placement: _placement, altitude: _altitude, storey: _storey, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;
  return {
    ...plain,
    name,
    height,
    mode: blocksMove ? TerrainViewState.ALL : TerrainViewState.FLOOR,
    blocksSight: blocksMove && blocksSight,
    blocksLight: blocksMove && blocksSight,
    blocksClimb: blocksMove,
    locked: true,
    model,
  };
}

/**
 * The models stood in as much as beside: a piece walks into one at the height of the floor, rather than round it or up
 * onto it.
 */
const WALKED_INTO: ReadonlySet<string> = new Set([
  ...['prop_transporter', 'prop_torii', 'prop_soccerGoal', 'prop_mast', 'prop_mastFurled', 'prop_mastSails'],
  ...[
    'prop_shrouds',
    'prop_bowsprit',
    'prop_anchor',
    'prop_flagSkull',
    'prop_flagPlain',
    'prop_blackTent',
    'prop_shadeCloth',
    'prop_awningGreen',
    'prop_awningStripe',
    'prop_awningNavy',
    'prop_chandelier',
    'prop_landscapePicture',
    'prop_wallIvy',
    'prop_portico',
  ],
  ...['prop_wallTree', 'prop_rootCurtain', 'prop_floweringVine', 'prop_fernClump', 'prop_broadLeaves'],
  ...['prop_tangledVines', 'prop_digTrench', 'prop_ropeLadder'],
]);

/** Whether a thing may lie right before a door, for whoever comes through it to step onto: one that is a floor of its own. */
export function isSteppedOnto({ look }: Pick<SceneThing, 'look'>): boolean {
  return floorShareOf({ modelIdentifier: bundledNameOf(look.model) }) !== null;
}

/**
 * The models that hang on a wall or under a ceiling rather than stand on the floor, and how high over it, in cells, on
 * a wall two cells tall.
 */
const HANGS_AT: ReadonlyMap<string, number> = new Map([
  ...(['prop_awningGreen', 'prop_awningStripe', 'prop_awningNavy'] as const).map((id) => [id, 1.28] as const),
  ['prop_chandelier', 1.08],
  ['prop_landscapePicture', 0.96],
]);

/**
 * The models that give light where they stand, and the kind of lamp each is lit as; the lamp is put out or changed as
 * any other is.
 */
const GIVES_LIGHT: ReadonlyMap<string, LightPreset> = new Map([
  ...(
    ['prop_andon', 'prop_stoneLantern', 'prop_candelabra', 'prop_snowLamp', 'prop_kamakura', 'prop_longTable'] as const
  ).map((id) => [id, LightPreset.CANDLE] as const),
  ...(
    [
      'prop_streetLamp',
      'lamp_post',
      'prop_foodStall',
      'prop_workLight',
      'prop_sternLantern',
      'prop_lighthouse',
      'prop_floatingCrystal',
      'prop_chandelier',
      'prop_portico',
    ] as const
  ).map((id) => [id, LightPreset.LANTERN] as const),
  ...(
    [
      'prop_irori',
      'prop_kamado',
      'prop_clayOven',
      'prop_whiteStove',
      'prop_clayStove',
      'prop_fireplace',
      'prop_mirrorMantel',
      'prop_kitchenRange',
      'prop_forge',
      'prop_bellowsForge',
      'prop_potteryKiln',
      'prop_glassFurnace',
      'hearth',
    ] as const
  ).map((id) => [id, LightPreset.BRAZIER] as const),
]);

/** A bundled model as a thing to set down, called by a name: at its own size and in its own proportions. */
export function bundledThing(model: PlaceableModel, name: string): ThingInHand {
  const across = Math.max(model.made.wide, model.made.deep);
  const scale = across > 0 ? model.size / across : 1;
  const look = modelledLook(model.id, name, model.made.tall * scale, model.blocksMove, model.blocksSight);
  const lamp = GIVES_LIGHT.get(model.id);
  return {
    width: model.made.wide * scale,
    depth: model.made.deep * scale,
    turn: 0,
    lift: HANGS_AT.get(model.id) ?? 0,
    look: {
      ...look,
      doorStyle: openingStyleOf(model.id),
      ...(WALKED_INTO.has(model.id) ? { passage: 'open' } : {}),
      ...(lamp ? { light: lightOfPreset(lamp, look.light) } : {}),
    },
  };
}

/** A model held in the room as a thing to set down: a cell across and a cell tall, and in the way. */
export function roomModelThing(identifier: string, name: string): ThingInHand {
  return { width: 1, depth: 1, turn: 0, lift: 0, look: modelledLook(identifier, name, 1, true, false) };
}
