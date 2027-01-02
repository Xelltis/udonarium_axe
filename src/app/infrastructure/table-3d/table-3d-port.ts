import type { DiceMaterial } from '@axe/domain/dice/dice-3d/dice-look';
import type { AmbienceKind } from '@axe/domain/effect/ambience/ambience-kind';
import type { EffectLight } from '@axe/domain/effect/effect-light';
import type { EffectFrame, EffectGround } from '@axe/domain/effect/scene/effect-scene';
import type { ModelAct } from '@axe/domain/tabletop/model-motions';
import type { PieceModel } from '@axe/domain/tabletop/piece-model';
import type { SceneLight } from '@axe/domain/tabletop/vision-scene';
import type { WaterSpout } from '@axe/domain/tabletop/water/water-falls';
import type { LowWalls } from '@axe/domain/tabletop/world/near-walls';
import type { SkyDome } from '@axe/domain/tabletop/world/sky-dome';
import type { SkyLight } from '@axe/domain/tabletop/world/sky-light';
import type { TableWorldSpellWall } from '@axe/domain/tabletop/world/spell-walls';
import type { EyeAxes } from '@axe/domain/tabletop/world/table-sprites';
import type { TableWorld } from '@axe/domain/tabletop/world/table-world';
import type { WeatherTint } from '@axe/domain/tabletop/world/weather/weather-air';
import type { ThrowToDraw } from '@axe/infrastructure/dice-3d/dice-3d-engine';
import type { Table3dQualityPlan } from '@axe/infrastructure/table-3d/table-3d-quality';

/**
 * The longest side of a picture sent to the graphics card, in pixels: the largest WebGPU promises on
 * any card. A picture sent any larger is refused there, and the frame it is in is drawn with nothing.
 */
export const LONGEST_PICTURE_PX = 8192;

/** How often a table drawn only for what moves slowly is drawn again, in milliseconds: thirty times a second. */
export const SLOW_MOTION_FRAME_MS = 1000 / 30;

/** How much sooner than asked a frame may come and still be drawn, against the clock the screen keeps, in milliseconds. */
export const FRAME_SLACK_MS = 4;

/** Which of the browser's graphics interfaces the table is drawn through. */
export type Table3dBackend = 'webgpu' | 'webgl2';

/** How the camera looks at the board, as the engine is told it. */
export interface Table3dCamera {
  /**
   * The board's points carried into the space the eye looks through, a column at a time
   * (`tableEyeMatrix`): pixels from the middle of the box, x to the right, y down and z out towards
   * the eye.
   */
  readonly eye: readonly number[];
  /** Which way the eye's right and up run on the board, which a sprite turned to the eye lies along. */
  readonly axes: EyeAxes;
  readonly orthographic: boolean;
  /** The box the camera looks through, in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /**
   * How far out along z the eye stands, in pixels: the table's own 3000 where none is given, and
   * less for an eye standing among the pieces, which sees wider.
   */
  readonly focalPx?: number;
  /** How near the eye anything is still drawn, in table pixels, for an eye standing among the pieces. */
  readonly nearPx?: number;
  /**
   * How far off, in table pixels, things have faded wholly into the dark, for an eye that sees into
   * the distance under no sky; none for the table's own camera.
   */
  readonly fadePx?: number;
}

/**
 * The grid, drawn by the page on a canvas of its own and laid over the board: where that canvas
 * lies on the board, in table pixels, how opaque it is shown, and a count that goes up each time
 * the page draws on it again.
 */
export interface Table3dGrid {
  readonly canvas: HTMLCanvasElement;
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly opacity: number;
  readonly revision: number;
}

/**
 * A canvas the page paints on and lays on the board, as where a piece may move: where it lies, in
 * table pixels, how high over the board, and a count that goes up each time the page paints it anew.
 */
export interface Table3dFloorCanvas {
  readonly id: string;
  readonly canvas: HTMLCanvasElement;
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly heightPx: number;
  readonly revision: number;
  /** Whether it lies level at its height over the board, as on the floor of an upper storey, rather than over the ground as it is shaped. */
  readonly isLevel?: boolean;
}

/**
 * The veil the page draws over what this seat cannot see well, the darkness and the fog and what is
 * only remembered, on a canvas of its own: where that canvas lies on the board, in table pixels, and a
 * count that goes up each time the page draws on it again. It is laid over everything standing in the
 * scene as the page lays it over its own drawing, in sRGB.
 */
export interface Table3dVeil {
  readonly canvas: HTMLCanvasElement;
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly revision: number;
}

/**
 * How dark the table is where no light reaches, and how much each point of the board is lifted out of
 * it, drawn by the page on a canvas of its own as a black veil with the light carved out of it: where
 * that canvas lies on the board, in table pixels, a count that goes up each time it is drawn again,
 * and how dark the board is with no light at all, from 0 to 1.
 */
export interface Table3dLightMap {
  readonly canvas: HTMLCanvasElement;
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly revision: number;
  readonly darkness: number;
}

/** A light an effect throws over the table for a while, which lights the scene without throwing shadows. */
export type Table3dEffectLight = EffectLight;

/** A light the scene lights itself with, throwing shadows of its own: where it stands, how far it reaches and in what colour. */
export type Table3dShadowLight = Pick<
  SceneLight,
  'x' | 'y' | 'z' | 'dimPx' | 'color' | 'animation' | 'angle' | 'direction' | 'pitch'
>;

/**
 * A sheet of the fog hanging in the air over ground nobody has walked to, as the page paints it on a
 * canvas: where the canvas lies over the board, in table pixels, how high it hangs and how thick it
 * is, and how it drifts to and fro, as the page drifts it.
 */
export interface Table3dFogAirSheet {
  readonly canvas: HTMLCanvasElement;
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly heightPx: number;
  readonly alpha: number;
  /** Seconds one drift takes, one way. */
  readonly durationSec: number;
  /** Where in its drift the sheet starts, as a negative delay, in seconds. */
  readonly delaySec: number;
  /** Goes up each time the page paints the sheets again. */
  readonly revision: number;
}

/** The weather over the whole board: its kind and how it is laid, and how high and how finely it is drawn. */
export interface Table3dWeather {
  readonly kind: AmbienceKind;
  /** How thick it is laid, how much it changes the ground, each from 0 to 1, and which way the wind blows, in degrees clockwise from the top of the table. */
  readonly density: number;
  readonly ground: number;
  readonly wind: number;
  readonly tint: WeatherTint;
  /** How high over the board it reaches, in table pixels. */
  readonly ceilingPx: number;
  /** Whether nothing of it may move, which leaves the ground as it is changed and the fog where it hangs. */
  readonly still: boolean;
}

/** An area of the board with a look laid over it, in table pixels. */
export interface Table3dArea {
  readonly identifier: string;
  readonly kind: AmbienceKind;
  /** The colour chosen for it in place of its kind's own, or null. */
  readonly colour: string | null;
  /** How thick it is laid, from 0 to 1. */
  readonly density: number;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** A number of its own, which sets its things out its own way. */
  readonly seed: number;
}

/** What the engine holds, counted. */
export interface Table3dStats {
  readonly chunks: number;
  /** The triangles of the grid over the board and over the tops that wear it, 0 where it is not shown. */
  readonly boardGridTriangles: number;
  readonly topsGridTriangles: number;
  /** The pictures and frames of the pieces drawn. */
  readonly sprites: number;
  /** The coins drawn. */
  readonly coins: number;
  /** The canvases the page paints on laid over the board. */
  readonly floorCanvases: number;
  /** The ranges standing up off the table drawn. */
  readonly solids: number;
  /** The walls of magic drawn. */
  readonly spellWalls: number;
  /** The pictures drawn drifting under and over the board, which is those whose pictures have come. */
  readonly layers: number;
  /** The pictures laid on the floor drawn, which is those whose pictures have come and that lie on the board. */
  readonly floorPictures: number;
  /** The parts of the water drawn: its surfaces, floors, sides and shore, each where there is any. */
  readonly waterParts: number;
  /** The sheets of fog hanging in the air. */
  readonly fogAirSheets: number;
  /** The things of the weather in the air now, a sheet of fog counted as one. */
  readonly weatherDrops: number;
  /** The kinds of look laid over parts of the board now, each colour of a kind counted apart. */
  readonly areas: number;
  /** Whether a sky is drawn past the board. */
  readonly sky: boolean;
  /** The pictures stood round the board behind everything, under a sky. */
  readonly backdrops: number;
  /** The pieces and blocks drawn as 3D models, read and stood. */
  readonly models: number;
  /** The rolls whose dice are on the table now. */
  readonly dice: number;
  /** The moving pictures, APNG and GIF, the table wears and moves frame by frame now. */
  readonly movingPictures: number;
  /** How many particles and marks on the floor the effects draw in the scene now. */
  readonly effects: number;
  /** How many meshes the models are drawn with, the copies of a model that plays no motion sharing theirs. */
  readonly modelMeshes: number;
  /** How many times the veil has been laid anew, 0 while there is none. */
  readonly veilRevision: number;
  /** How many times the light of a dark table has been laid anew, 0 while the table is not dark. */
  readonly lightMapRevision: number;
  /** How many lights the scene lights itself with now, throwing shadows of their own. */
  readonly shadowLights: number;
  /** How many times the glow of the lamps has been laid anew, 0 while there is none. */
  readonly glowRevision: number;
  /** How many standing pictures throw a shadow with boards of their own. */
  readonly shadowCasters: number;
  /** How many pieces' pictures shown, and pieces' models, are drawn with effects laid on the pictures. */
  readonly pictureEffects: number;
  /** How many times the scene has been drawn, which a table nothing changes on leaves where it is. */
  readonly draws: number;
  /** How many draw calls the last drawing took, its shadows and finishing among them. */
  readonly drawCalls: number;
}

/**
 * A roll's dice thrown on the table: the dice and their throw, where the tray lies on the board,
 * how far into the throw they are, and how far they have faded as they leave.
 */
export interface Table3dDiceThrow {
  readonly key: string;
  readonly draw: ThrowToDraw;
  /** From the tray's world to the board's, z up, as sixteen numbers in column order. */
  readonly model: readonly number[];
  readonly seconds: number;
  readonly opacity: number;
}

/** What draws the table on a canvas. It draws only when something it was told has changed. */
export interface Table3dEngine {
  readonly backend: Table3dBackend;
  setWorld(world: TableWorld): void;
  setCamera(camera: Table3dCamera): void;
  /** Lays the grid over the board, or takes it away with null. */
  setGrid(grid: Table3dGrid | null): void;
  /** Lays the canvases the page paints on over the board, as they are now. */
  setFloorCanvases(canvases: readonly Table3dFloorCanvas[]): void;
  /** Lays the veil over the scene, or takes it away with null. */
  setVeil(veil: Table3dVeil | null): void;
  /**
   * Has the engine tell where the spouts of the models it draws stand, the mouths water pours from:
   * at once as they stand now, and again whenever a model with one is read, laid, moved or taken away.
   */
  onSpouts(heard: (spouts: readonly WaterSpout[]) => void): void;
  /**
   * Lets the parts of the models made to turn, as the sails of a windmill are, turn, and the effects
   * laid on the pieces' pictures move them, or stands the parts as they were made and holds each
   * effect in its still look, as for a reader who asks for less motion.
   */
  setModelMotion(moving: boolean): void;
  /**
   * Draws the walls made to be joined low where they stand between the eye and the ground behind them,
   * sinking them into the floor a moment at a time, their shadows left as they fall; none with null.
   */
  setLowWalls(low: LowWalls | null): void;
  /** Hangs the sheets of fog in the air, drifting where things may move, or takes them away with none. */
  setFogAir(sheets: readonly Table3dFogAirSheet[], moving: boolean): void;
  /**
   * Stands these walls of magic on a board of cells so many pixels across, flickering and drifting where things may
   * move, and takes away those stood before that are not among them.
   */
  setSpellWalls(walls: readonly TableWorldSpellWall[], cellPx: number, moving: boolean): void;
  /**
   * Lets rain, a storm or snow fall through the air round where the camera looks, lightning lighting
   * the scene in a storm, or stops it with null.
   */
  setWeather(weather: Table3dWeather | null): void;
  /** Lays looks over parts of the board, moving where things may move. */
  setAreas(areas: readonly Table3dArea[], moving: boolean): void;
  /** Draws what the effects being played draw at a moment, among the pieces and the walls. */
  setEffects(frame: EffectFrame): void;
  /** Lays the marks effects leave on the floor over the ground as it rises and falls, or flat with null. */
  setEffectGround(ground: EffectGround | null): void;
  /** Puts the dice of the rolls thrown on the table where their trays lie, each as far into its throw as given. */
  setDice(throws: readonly Table3dDiceThrow[]): void;
  /** Builds the shaders of the dice of these materials ahead, so the first throw that wears one does not wait for them. */
  warmDice(materials: readonly DiceMaterial[]): void;
  /**
   * Lets the engine ready the graphics card, once it has drawn the table, for what nobody has asked for
   * yet: the effects and the dice warmed. Until then it readies only what the table shows, which the
   * loading screen waits for.
   */
  readyTheRest(): void;
  /** Lights the scene as the sky does at the story's hour. */
  setSkyLight(light: SkyLight): void;
  /**
   * Draws a sky past the board as it is at the story's hour, with the ground running out to the
   * horizon and a haze over what is far off, or none with null.
   */
  setSky(sky: SkyDome | null): void;
  /** Darkens the scene as the table is dark, lit where the page's lights reach, or lights it whole with null. */
  setLightMap(map: Table3dLightMap | null): void;
  /**
   * Draws the scene at a quality: as many lamps throwing shadows of their own as it allows, and the
   * sun's and the moon's shadows or none. Changing it has the scene built again once.
   */
  setQuality(plan: Table3dQualityPlan): void;
  /** Lights the scene with these lights itself, each throwing shadows of its own, as many as it has slots for. */
  setShadowLights(lights: readonly Table3dShadowLight[]): void;
  /** Brightens and dims the lights the scene lights itself with as they flicker at a moment, in milliseconds. */
  flicker(timeMs: number): void;
  /**
   * Lights the scene with the lights effects throw over the table now, as many as it has room for,
   * without shadows, over the lamps and the sky; none takes them all away.
   */
  setEffectLights(lights: readonly Table3dEffectLight[]): void;
  /**
   * Adds the glow of a dark table's lamps, in their colours, as the page draws it on a canvas of its
   * own, or takes it away with null.
   */
  setGlow(glow: Table3dVeil | null): void;
  /** Sizes the canvas's drawing to the box it covers, in CSS pixels, at the screen's pixel ratio. */
  resize(width: number, height: number, pixelRatio: number): void;
  /**
   * Moves what moves by itself, as a layer drifting past the board, to where it is at a moment, in
   * milliseconds; answers whether anything moves by itself, so the next frame is to be drawn too:
   * true for what moves fast, as a figure walking or rain falling, `'slowly'` where all that moves
   * drifts slowly, as water and fog do, which a frame now and then shows as well as every frame (see
   * `SLOW_MOTION_FRAME_MS`), and a moment, in the same milliseconds, where the next frame is wanted by
   * then, as the next frame of a moving picture is due.
   */
  advance(timeMs: number): boolean | 'slowly' | number;
  /** Draws the scene when anything changed since it was last drawn, and answers whether it drew. */
  renderIfChanged(): boolean;
  /** Calls back when something the engine was loading, such as a picture, has come and wants drawing. */
  onNeedsFrame(listener: () => void): void;
  /**
   * Calls back when a picture read from an address has come and is worn from the next frame on, that of the board among
   * them, which goes on wearing the one before it until then.
   */
  onPictureShown(listener: (url: string) => void): void;
  /** Whether the engine is still loading something it was told to draw, or holds something back to draw a moment later. */
  isLoading(): boolean;
  /**
   * How long, in milliseconds all told, the scene has stood still on the screen while the engine
   * readied the graphics card for something new in it, drawing nothing, or took long over a frame,
   * as on first drawing such a thing without readying it.
   */
  heldMs(): number;
  /**
   * The face a point of the page lands on first of the models drawn as copies of their own: the piece
   * it is drawn for, the mesh by its order in the model and the triangle by its order in the mesh;
   * null where it lands on none.
   */
  modelFaceAt(pageX: number, pageY: number): { owner: string; mesh: number; triangle: number } | null;
  /** Draws at once on the next frame what it holds back to draw a moment later, as the shadows of pieces that moved. */
  stopHoldingBack(): void;
  /**
   * Settles once the graphics card has done everything it was handed to draw. Through WebGPU the page
   * hands a frame over and goes on, and the card builds what is new to it and draws the frame after:
   * what a frame drawn at once does not wait for, which a picture of the page has to.
   */
  whenDrawn(): Promise<void>;
  /** How many of the frames handed to the graphics card it has not finished drawing yet. */
  framesInHand(): number;
  /** What the engine holds, counted, for the end-to-end specs to read. */
  stats(): Table3dStats;
  /**
   * Calls back once the graphics card lets the drawing go, as when the driver restarts; the engine
   * draws nothing from then on, and the canvas it drew on can be drawn on no more.
   */
  onLost(listener: () => void): void;
  dispose(): void;
}

export interface Table3dEngineOptions {
  /** Draws through WebGL2 even where WebGPU could be had, as a test does to hold the two side by side. */
  readonly forceWebGL: boolean;
}

/** The module the engine is made in, which the page loads only once the table is to be drawn on a canvas. */
export interface Table3dEngineModule {
  createTable3dEngine(canvas: HTMLCanvasElement, options: Table3dEngineOptions): Promise<Table3dEngine>;
}

/** A figure standing on a small stage an effect is played on, in table pixels from its middle. */
export interface EffectStageFigure {
  readonly x: number;
  readonly y: number;
  /** Whether it is drawn faint, as the one an aimed effect is fired from. */
  readonly dim: boolean;
}

/** How a small stage an effect is played on is laid out: its board, in cells, and who stands on it. */
export interface EffectStageOptions {
  readonly cellPx: number;
  readonly across: number;
  readonly down: number;
  readonly figures: readonly EffectStageFigure[];
  /** How much further off the camera stands than to fit the board, for a larger effect. */
  readonly zoomOut?: number;
}

/** A small stage apart from the table that an effect is played on, as an editor previews it. */
export interface EffectStage {
  /**
   * Draws what the effect draws at a moment: at once, or, where the effect is of a kind new to the
   * graphics card, once the card is readied for it.
   */
  show(frame: EffectFrame): void;
  /**
   * Whether what it was last asked to show is still to be drawn, the card being readied for it. What
   * plays is held meanwhile by whoever keeps its time, so that none of it passes unseen.
   */
  waiting(): boolean;
  /** Fits the drawing to the canvas as it is laid out now. */
  resize(): void;
  /** Stands the camera this much further off than to fit the board, for a larger effect to stay in sight. */
  zoom(out: number): void;
  dispose(): void;
}

/**
 * How a floor the page draws itself in 3D is seen, for effects drawn over it to stand where it does:
 * the floor tipped away about its own origin and grown, seen through the perspective of the box the
 * canvas fills, from the middle of that box.
 */
export interface EffectOverlayView {
  /** How large the canvas is laid out, in pixels of the page. */
  readonly width: number;
  readonly height: number;
  /** How far the eye is from the page, as the box's perspective says. */
  readonly perspectivePx: number;
  /** Where the floor's origin is, from the canvas's top left. */
  readonly originX: number;
  readonly originY: number;
  /** How much the floor is grown. */
  readonly scale: number;
  /** How far the floor is tipped away from facing the eye, in degrees. */
  readonly tiltDeg: number;
}

/** A see-through canvas over a floor the page draws, that effects are drawn on as if on that floor. */
export interface EffectOverlay {
  /** Draws what the effects draw at a moment, as the floor is seen now. */
  show(frame: EffectFrame, view: EffectOverlayView): void;
  dispose(): void;
}

/**
 * A piece's model stood on a stage apart from the table: the model, from where its bytes are read,
 * as its piece has it drawn and moved, fitted inside a box so wide and so tall with its foot on a
 * point, and turned so far clockwise, seen from above, from facing the eye.
 */
export interface StageFigure {
  /** What tells it from the others on the stage, as the identifier of its piece. */
  readonly key: string;
  /** Where the model's bytes are read from: an object URL for bytes held here. */
  readonly url: string;
  readonly model: PieceModel;
  /**
   * Where the middle of its foot stands. On a floor the page draws: x to the east, y to the south and
   * z up, in the floor's pixels. Seen from the front: x and y a point of the canvas from its top
   * left, in the canvas's own pixels, and z nothing.
   */
  readonly at: { readonly x: number; readonly y: number; readonly z: number };
  readonly widthPx: number;
  readonly heightPx: number;
  readonly turnDeg: number;
  /** Whether it walks. */
  readonly walking?: boolean;
  /** What it is asked to act now. */
  readonly act?: ModelAct;
  /** Whether it is speaking now, which moves its mouth where its model has a shape for one. */
  readonly speaking?: boolean;
}

/**
 * How a stage of figures is seen: as a floor the page draws in 3D is, for its figures to stand where
 * that floor does; or from the front and a little above, each figure where it is put on the canvas
 * and as tall there as it is asked to be, the canvas laid out so many pixels wide and high.
 */
export type FigureStageView =
  { readonly floor: EffectOverlayView } | { readonly front: { readonly width: number; readonly height: number } };

/**
 * A see-through canvas the models of pieces are stood on apart from the table, drawn and moved as the
 * table draws and moves them: for a fight played on a stage, a figure shown large, or one looked at
 * while it is set up. It goes on drawing by itself for as long as anything on it moves.
 */
export interface FigureStage {
  /** Stands these figures, seen so, in place of those before; one whose model is not read yet stands once it is. */
  show(figures: readonly StageFigure[], view: FigureStageView): void;
  /** Whether a figure's model has been read and stands on the stage. */
  stands(key: string): boolean;
  /** Calls back whenever a model has been read, or could not be, after which what {@link stands} may differ. */
  onArrival(listener: () => void): void;
  /** Sets whether the figures move of themselves: not for a reader who asks for less motion. */
  setMoving(moving: boolean): void;
  /** A picture of the stage as it stands now, or null where none can be taken. */
  picture(): Promise<Blob | null>;
  dispose(): void;
}

/** What the module that makes small stages gives, loaded only once something asks for one. */
export interface EffectStageModule {
  createEffectStage(canvas: HTMLCanvasElement, options: EffectStageOptions): Promise<EffectStage | null>;
  createEffectOverlay(canvas: HTMLCanvasElement): Promise<EffectOverlay | null>;
  createFigureStage(canvas: HTMLCanvasElement): Promise<FigureStage | null>;
}
