import { MAX_EFFECT_LIGHTS } from '@axe/domain/effect/effect-light';
import { animationIntensity } from '@axe/domain/tabletop/vision-scene/light-flicker';
import { lightAxis } from '@axe/domain/tabletop/vision-scene/light-shape';
import { type SkyLight, skyLightAt } from '@axe/domain/tabletop/world/sky-light';
import { ConeLamp } from '@axe/infrastructure/table-3d/cone-lamp';
import { SHADOW_CASTERS_LAYER } from '@axe/infrastructure/table-3d/sprite-layer';
import type { Table3dEffectLight, Table3dShadowLight } from '@axe/infrastructure/table-3d/table-3d-port';
import { TABLE_3D_QUALITY } from '@axe/infrastructure/table-3d/table-3d-quality';
import { lampColour, NO_LIGHT, type SceneVeil } from '@axe/infrastructure/table-3d/veil';
import { MatteSkyLight } from '@axe/infrastructure/three-kit/matte-sky-light';
import { Color, DirectionalLight, PointLight, type Scene, Vector3 } from 'three/webgpu';

/**
 * How much stronger the lights are made than the shares of the sky's light they give: a surface the
 * library lights takes in its light shared out over the half of the sky it faces, a third of it
 * straight on, so a light of strength pi lights a white surface facing it white.
 */
const LIGHT_SCALE = Math.PI;

/**
 * How much harder the sun or the moon and the sky light the scene at the height of a lightning strike, over what they
 * light it.
 */
const FLASH_BOOST = 3;

/** How much the sky lights the scene at the height of a strike besides, under a sky lighting it with nothing. */
const FLASH_SKY = 0.8;

/** How far the light of a strike has to have changed before the scene is drawn again for it. */
const FLASH_STEP = 0.004;

/** How dark the ground is that the sky lights a surface facing down with, beside the sky itself. */
const GROUND_BOUNCE = 0.6;

/**
 * How far off the board's middle the sun and the moon are put, beside how far across the board is:
 * their light falls the same everywhere, and the shadows they throw are worked out from there.
 */
const SKY_DISTANCE_BOARDS = 1.5;
/** How many pixels a side the map of the shadows the sun and the moon throw is drawn in. */
const SKY_SHADOW_PX = 2048;
/**
 * How far the shadows the sun and the moon throw are pulled back from the faces that throw them,
 * in depth and then along their normals in table pixels, so a face does not shadow itself in stripes.
 */
const SKY_SHADOW_BIAS = -0.0005;
const SKY_SHADOW_NORMAL_BIAS = 1;
/** How many lights the scene lights itself with at the most, each throwing shadows of its own. */
export const SHADOW_LIGHTS = TABLE_3D_QUALITY.high.shadowedLights;
/** How many pixels a side each face of the map of a lamp's shadows is drawn in. */
const LAMP_SHADOW_PX = 512;
/** How far a lamp's shadows are pulled back in depth from the faces that throw them. */
const LAMP_SHADOW_BIAS = -0.002;
/**
 * How much further than its dim reach a lamp's light is let fall off to nothing: it falls off slowly
 * at first, so it is still nearly full at its bright reach.
 */
const LAMP_REACH = 1.1;

/** How much of the cone of a lamp thrown one way, from its edge in, its light fades over. */
const THROWN_LAMP_PENUMBRA = 0.3;
/** How far along its way the target a lamp thrown one way is aimed at stands from it, in table pixels; only the way matters. */
const THROWN_LAMP_AIM_PX = 100;

/** How long at least the shadows are left as they are after they were drawn again for pieces that moved, in milliseconds. */
const PIECE_SHADOWS_MS = 150;

/** How high anything on the table is reckoned to stand, for the shadows of the sun and the moon to reach it, in table pixels. */
export const TALLEST_PX = 2000;

/** What the lights of the table ask of whoever draws it. */
export interface TableLightsHost {
  /** Has the scene drawn again, as shadows held back while pieces moved have been drawn again since. */
  redraw(): void;
}

/** The box the board lies in across the floor, in table pixels. */
interface BoardBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The lights the table is lit by: the sun or the moon and the sky as the hour has them, the harder
 * as lightning strikes; the lamps of the slots, each throwing shadows of its own and flickering as
 * its light does; and the lights effects throw, which throw none. Every light stands in the scene
 * from the start and is left dark while nothing lights it, so the scene is not built again as
 * lights come and go. Each change it is asked for answers whether the scene wants drawing again.
 */
export class TableLights {
  /**
   * The lamps of the slots, each throwing its light all round or one way, so the scene never has to be built again as
   * lamps change.
   */
  readonly lamps = Array.from({ length: SHADOW_LIGHTS }, () => new ConeLamp(0xffffff, 0, 1, 0));
  private laidLamps: readonly Table3dShadowLight[] = [];
  /** How strong each lamp lights in its colour, written anew each time the lamps are lit. */
  private readonly lampStrengths = this.lamps.map(() => new Vector3());
  /**
   * The lights effects throw over the table, which throw no shadows: in the scene from the start and
   * left dark while no effect lights, so the scene is not built again as effects come and go.
   */
  private readonly effectLamps = Array.from({ length: MAX_EFFECT_LIGHTS }, () => new PointLight(0xffffff, 0, 1, 0));
  private laidEffectLights = '[]';
  private askedLamps: readonly Table3dShadowLight[] = [];
  /** How many lamps of each kind the quality the table is drawn at lets light the scene. */
  private lampSlots = -1;
  private readonly litLamps = new Set<ConeLamp>();
  /** What light each lamp was last stood for, whose shadows it holds as they were last drawn. */
  private readonly stoodFor = new Map<ConeLamp, string>();
  private shadowsDrawnAt = -Infinity;
  private shadowTimer: ReturnType<typeof setTimeout> | null = null;
  private flickeredAt = 0;
  /** The sun or the moon, whose light falls the same everywhere. */
  readonly sun = new DirectionalLight(0xffffff, 0);
  private readonly sky = new MatteSkyLight(0xffffff, 0xffffff, LIGHT_SCALE);
  private lastSkyLight = '';
  private lastSkyDirection: SkyLight['direction'] = { x: 0, y: 0, z: 1 };
  private lastSky: SkyLight = skyLightAt(0.5);
  /** The box of the board the sun and the moon are put off the middle of. */
  private boardBox: BoardBox = { x: 0, y: 0, width: 0, height: 0 };
  /** How hard lightning lights the scene now, from 0 to 1. */
  private flash = 0;

  constructor(
    private readonly veil: SceneVeil,
    private readonly host: TableLightsHost
  ) {
    this.sun.castShadow = true;
    this.sun.shadow.autoUpdate = false;
    this.sun.shadow.mapSize.set(SKY_SHADOW_PX, SKY_SHADOW_PX);
    this.sun.shadow.bias = SKY_SHADOW_BIAS;
    this.sun.shadow.normalBias = SKY_SHADOW_NORMAL_BIAS;
    this.sun.shadow.camera.layers.enable(SHADOW_CASTERS_LAYER);
    for (const lamp of this.lamps) {
      lamp.target.position.set(0, -1, 0);
      lamp.target.updateMatrixWorld();
      lamp.castShadow = true;
      lamp.shadow.autoUpdate = false;
      lamp.shadow.mapSize.set(LAMP_SHADOW_PX, LAMP_SHADOW_PX);
      lamp.shadow.bias = LAMP_SHADOW_BIAS;
      lamp.shadow.camera.layers.enable(SHADOW_CASTERS_LAYER);
    }
  }

  /**
   * Puts every light in the scene: the sun with its target and the sky, each lamp with its target, then the lights of
   * effects.
   */
  addTo(scene: Scene): void {
    scene.add(this.sun, this.sun.target, this.sky);
    for (const lamp of this.lamps) scene.add(lamp, lamp.target);
    for (const lamp of this.effectLamps) scene.add(lamp);
  }

  /** How many lamps light the scene now. */
  get shadowLights(): number {
    return this.laidLamps.length;
  }

  /** Whether shadows are held back for pieces that moved, to be drawn again in a moment. */
  get holdingShadows(): boolean {
    return this.shadowTimer !== null;
  }

  /**
   * Lets as many lamps light the scene as the quality the table is drawn at allows, up to the most it
   * ever lights, and has the sun or the moon throw shadows or not as it says; whether either changed.
   */
  setSlots(shadowedLights: number, skyShadows: boolean): boolean {
    const slots = Math.min(SHADOW_LIGHTS, shadowedLights);
    if (slots === this.lampSlots && this.sun.castShadow === skyShadows) return false;
    this.lampSlots = slots;
    this.lamps.forEach((lamp, index) => (lamp.visible = index < slots));
    this.sun.castShadow = skyShadows;
    this.sun.shadow.needsUpdate = true;
    this.laidLamps = this.askedLamps.slice(0, slots);
    this.lightLamps();
    return true;
  }

  /** Lights the lamps of the slots as the lights asked for are, as many as there are slots; whether any changed. */
  setShadowLights(lights: readonly Table3dShadowLight[]): boolean {
    this.askedLamps = lights;
    const laid = JSON.stringify(lights.slice(0, this.lampSlots));
    if (laid === JSON.stringify(this.laidLamps)) return false;
    this.laidLamps = lights.slice(0, this.lampSlots);
    this.lightLamps();
    return true;
  }

  /** Lights the lights of effects as asked, as many as there are; whether any changed. */
  setEffectLights(lights: readonly Table3dEffectLight[]): boolean {
    const laid = JSON.stringify(lights.slice(0, MAX_EFFECT_LIGHTS));
    if (laid === this.laidEffectLights) return false;
    this.laidEffectLights = laid;
    const strengths = this.effectLamps.map((lamp, index) => {
      const light = lights[index];
      lamp.intensity = light ? light.strength * LIGHT_SCALE : 0;
      if (!light) return NO_LIGHT;
      lamp.position.set(light.x, light.z, light.y);
      lamp.distance = Math.max(1, light.reachPx);
      lamp.color.set(light.color || '#ffffff');
      return lampColour(lamp.color, light.strength);
    });
    this.veil.setEffectLamps(lights, strengths);
    return true;
  }

  /** Lights the lamps as their lights flicker at a moment, in milliseconds; whether any of them flickers at all. */
  flicker(timeMs: number): boolean {
    if (!this.laidLamps.some((light) => light.animation && light.animation !== 'none')) return false;
    this.flickeredAt = timeMs;
    this.lightLamps();
    return true;
  }

  /** Lights the sky and then the lamps again, as strong as the dark over the table now leaves room for. */
  relight(): void {
    this.lightSky();
    this.lightLamps();
  }

  /**
   * Lights each lamp as strong as the dark leaves room for, so a board lit by one is as bright as the
   * dark would let a lamp make it, and stands it where its light is where that is another than it stood
   * for; a slot with no light in it is left dark, still in the scene, so the scene is not built again as
   * lamps come and go.
   */
  private lightLamps(): void {
    const room = Math.max(0, 1 - this.veil.ambient);
    const lamps = this.lampsOf(this.laidLamps);
    for (const lamp of this.lamps) lamp.intensity = 0;
    this.litLamps.clear();
    const strengths = this.laidLamps.map((light, index) => {
      const strength = room * animationIntensity(light.animation, this.flickeredAt);
      const lamp = lamps[index];
      if (!lamp) return NO_LIGHT;
      lamp.intensity = strength * LIGHT_SCALE;
      this.litLamps.add(lamp);
      const told = JSON.stringify(light);
      if (this.stoodFor.get(lamp) !== told) {
        this.stoodFor.set(lamp, told);
        this.placeLamp(lamp, light);
      }
      return lampColour(lamp.color, strength, this.lampStrengths[index]);
    });
    this.veil.setLamps(this.laidLamps, strengths);
  }

  /**
   * The lamp that lights each of some lights: the one that stood for it already, where there is one, and any left over for
   * the rest. Turning the view has one light after another taken for the next, and each lamp stood anew has all of its
   * shadows drawn again, six ways round it, which is far the dearest part of a picture they are drawn in.
   */
  private lampsOf(lights: readonly Table3dShadowLight[]): (ConeLamp | undefined)[] {
    const free = new Set(this.lamps.slice(0, this.lampSlots));
    const kept = lights.map((light) => {
      const told = JSON.stringify(light);
      const lamp = [...free].find((one) => this.stoodFor.get(one) === told);
      if (lamp) free.delete(lamp);
      return lamp;
    });
    const left = [...free];
    return kept.map((lamp) => lamp ?? left.shift());
  }

  /**
   * Stands a lamp where its light is, in its colour, reaching as far as its light dims, turned the
   * way it throws where it throws one way, with the box its shadows are worked out in set to its
   * reach, and has its shadows drawn again.
   */
  private placeLamp(lamp: ConeLamp, light: Table3dShadowLight): void {
    lamp.position.set(light.x, light.z, light.y);
    lamp.distance = Math.max(1, light.dimPx * LAMP_REACH);
    lamp.color.set(light.color || '#ffffff');
    if (light.angle < 360) {
      const axis = lightAxis(light);
      lamp.target.position.set(
        light.x + axis.x * THROWN_LAMP_AIM_PX,
        light.z + axis.z * THROWN_LAMP_AIM_PX,
        light.y + axis.y * THROWN_LAMP_AIM_PX
      );
      lamp.target.updateMatrixWorld();
      lamp.angle = ((light.angle / 2) * Math.PI) / 180;
      lamp.penumbra = THROWN_LAMP_PENUMBRA;
    } else {
      lamp.target.position.set(light.x, light.z - 1, light.y);
      lamp.target.updateMatrixWorld();
      lamp.angle = Math.PI;
      lamp.penumbra = 0;
    }
    const camera = lamp.shadow.camera;
    camera.near = 1;
    camera.far = lamp.distance;
    camera.updateProjectionMatrix();
    lamp.shadow.needsUpdate = true;
  }

  /**
   * Has the shadows drawn again for pieces that moved: at once where they were not drawn a moment
   * ago, and otherwise once that moment is out, so a piece dragged about has its shadow follow it a
   * few times a second rather than the whole board's shadows drawn again every frame.
   */
  piecesMoved(): void {
    const wait = this.shadowsDrawnAt + PIECE_SHADOWS_MS - performance.now();
    if (wait <= 0) {
      this.shadowsMoved();
      return;
    }
    this.shadowTimer ??= setTimeout(() => {
      this.shadowTimer = null;
      this.shadowsMoved();
      this.host.redraw();
    }, wait);
  }

  /**
   * Has the shadows of the sun, the moon and every lamp drawn again, as what throws them has moved. Those of a lamp left
   * dark are drawn as it is next lit, whatever light it is for.
   */
  shadowsMoved(): void {
    this.shadowsDrawnAt = performance.now();
    this.sun.shadow.needsUpdate = true;
    for (const lamp of this.lamps) {
      if (this.litLamps.has(lamp)) lamp.shadow.needsUpdate = true;
      else this.stoodFor.delete(lamp);
    }
  }

  /** Draws the shadows held back for pieces that moved at once; whether any were held back. */
  stopHoldingShadows(): boolean {
    if (this.shadowTimer === null) return false;
    clearTimeout(this.shadowTimer);
    this.shadowTimer = null;
    this.shadowsMoved();
    return true;
  }

  /** Puts the sun or the moon off the middle of the box the board now lies in (see `placeSun`). */
  standSunOver(box: BoardBox): void {
    this.boardBox = box;
    this.placeSun();
  }

  /**
   * Puts the sun or the moon off the board's middle the way its light comes from, with the box its
   * shadows are worked out in round the whole board, and has the shadows drawn again.
   */
  private placeSun(): void {
    const { x, y, z } = this.lastSkyDirection;
    const box = this.boardBox;
    const across = Math.max(1, Math.hypot(box.width, box.height));
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const distance = across * SKY_DISTANCE_BOARDS;
    this.sun.target.position.set(middle.x, 0, middle.y);
    this.sun.position.set(middle.x + x * distance, z * distance, middle.y + y * distance);
    this.sun.target.updateMatrixWorld();
    this.sun.updateMatrixWorld();
    const reach = across / 2 + TALLEST_PX;
    Object.assign(this.sun.shadow.camera, {
      left: -reach,
      right: reach,
      top: reach,
      bottom: -reach,
      near: 1,
      far: distance + reach,
    });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.needsUpdate = true;
  }

  /** Lights the scene from the sky as the hour has it, from where the sun or the moon stands; whether anything changed. */
  setSkyLight(light: SkyLight): boolean {
    const lit = JSON.stringify(light);
    if (lit === this.lastSkyLight) return false;
    this.lastSkyLight = lit;
    this.lastSkyDirection = light.direction;
    this.lastSky = light;
    this.placeSun();
    this.sun.color.set(light.colour);
    this.sky.color.set(light.skyColour);
    this.sky.groundColor.copy(new Color(light.skyColour).multiplyScalar(GROUND_BOUNCE));
    this.veil.setMoonlit(light.moonlit);
    this.lightSky();
    return true;
  }

  /**
   * Lights the scene as hard as lightning strikes it now, from 0 to 1; whether the light changed
   * enough to draw the scene again for, which it always has once a strike is over.
   */
  flashTo(power: number): boolean {
    if (Math.abs(power - this.flash) < FLASH_STEP && !(power === 0 && this.flash !== 0)) return false;
    this.flash = power;
    this.lightSky();
    return true;
  }

  /** Puts out the light of a strike at once, as the weather no longer flashes. */
  calm(): void {
    if (this.flash === 0) return;
    this.flash = 0;
    this.lightSky();
  }

  /** Sets how strong the sky's light is, as the hour has it, dimmed as the table is dark. */
  private lightSky(): void {
    const ambient = this.veil.ambient;
    const struck = 1 + this.flash * FLASH_BOOST;
    this.sun.intensity = this.lastSky.strength * LIGHT_SCALE * ambient * struck;
    this.sky.intensity = (this.lastSky.skyStrength * ambient * struck + this.flash * FLASH_SKY) * LIGHT_SCALE;
    this.veil.setSkyMirror(this.sky.color, struck + this.flash * FLASH_SKY, GROUND_BOUNCE);
  }

  /** Stops waiting to draw again the shadows held back for pieces that moved. */
  dispose(): void {
    if (this.shadowTimer !== null) clearTimeout(this.shadowTimer);
  }
}
