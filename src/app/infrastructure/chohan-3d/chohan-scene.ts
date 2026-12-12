import { drawsWithoutGpu } from '@axe/core/util/graphics-acceleration';
import type { ChohanDice, ChohanSide } from '@axe/domain/chohan/chohan-rules';
import type { MinigameLook } from '@axe/domain/minigame/minigame-look';
import { CHOHAN_LIGHTING, type ChohanLighting } from '@axe/infrastructure/chohan-3d/chohan-lighting';
import {
  cameraJolt,
  chipsFor,
  type ChohanPose,
  type ChohanView,
  CUP_DOWN,
  cupAside,
  cupInReveal,
  cupInShake,
  cupResting,
  DEALER_PILE,
  DICE_LYING,
  DICE_SHOWN,
  diceToLay,
  DIE_SIZE,
  dieInShake,
  dieTurnFor,
  impactAt,
  lerp,
  NEAR_VIEW,
  OVERLAY_VIEW,
  PANEL_VIEW,
  REVEAL_CUES,
  REVEAL_MS,
  settleAt,
  SHAKE_CUES,
  SHAKE_MS,
  SLIDE_MS,
  splashAt,
  stackHop,
  stakeSliding,
  stakeSpot,
  stampAt,
  viewInReveal,
  viewInShake,
} from '@axe/infrastructure/chohan-3d/chohan-motion';
import {
  callPicture,
  puffPicture,
  ringPicture,
  rushPicture,
  sideNamePicture,
  splashPicture,
  stampPicture,
  tagPicture,
  type TagTone,
} from '@axe/infrastructure/chohan-3d/chohan-pictures';
import type {
  ChohanCueKind,
  ChohanScene,
  ChohanSceneOptions,
  ChohanSceneStake,
  ChohanSceneState,
} from '@axe/infrastructure/chohan-3d/chohan-scene-port';
import { type BakedLight, bakeLight } from '@axe/infrastructure/three-kit/baked-light';
import { createCanvasRenderer } from '@axe/infrastructure/three-kit/canvas-renderer';
import { disposeObject, letGoOfRenderer } from '@axe/infrastructure/three-kit/dispose';
import { cappedPixelRatio } from '@axe/infrastructure/three-kit/pixel-ratio';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { emissive, mrt, output, pass, vec4 } from 'three/tsl';
import {
  AdditiveBlending,
  Box3,
  CanvasTexture,
  Color,
  Fog,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  RenderPipeline,
  Scene,
  SpotLight,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  type WebGPURenderer,
} from 'three/webgpu';

/** Where each look's model is served from, alongside the app. */
function modelUrlOf(look: MinigameLook): string {
  return `assets/models/chohan/${look}.glb`;
}

/** How many samples each pixel is drawn with through the finishing. */
const SAMPLES = 4;
/** Where the stamp hangs over the throw, and the call under it. */
const STAMP_AT_POINT = { x: 0.5, y: 1.05, z: -0.95 } as const;
/** The moments told where nothing moves: the slam for a new round, the stamp and the settling for a throw. */
const STILL_SHAKE_CUES: readonly ChohanCueKind[] = ['slam'];
const STILL_REVEAL_CUES: readonly ChohanCueKind[] = ['stamp', 'settle'];
/** How many puffs of dust the cup throws up as it comes down. */
const DUST = 10;
/** The ghosts the cup leaves as it is shaken, how far behind it each trails and how faint. */
const GHOSTS = [
  { behind: 45, opacity: 0.32 },
  { behind: 95, opacity: 0.16 },
] as const;

/** The parts of a look's model: what stands still about the cloth, and what moves on it. */
interface Kit {
  readonly look: MinigameLook;
  /** The room, the table and what stands on and by it, with the look's lamps. */
  readonly set: Group;
  /** The room alone, left out where the table floats over the play table. */
  readonly room: Object3D | null;
  readonly cup: Object3D;
  readonly die: Object3D;
  readonly chip: Object3D;
  readonly chipHeight: number;
  readonly cupHeight: number;
  readonly cupRadius: number;
  /** What is see-through in the model, as it was made, for the lighter way to change and change back. */
  readonly seeThrough: readonly { readonly mesh: Mesh; readonly opacity: number }[];
}

/** A bet's stack as drawn: its chips, the extra ones a win stacks on, and its tag. */
interface Stack {
  stake: ChohanSceneStake;
  readonly index: number;
  readonly group: Group;
  readonly chips: readonly Object3D[];
  readonly extra: readonly Object3D[];
  readonly tag: Sprite;
}

/** What is being played: the shake of a new round or the reveal of its throw, from when. */
interface Playing {
  readonly kind: 'shake' | 'reveal';
  readonly start: number;
  readonly from: ChohanView;
}

let withoutGpu: boolean | null = null;

/** Whether this browser draws without the GPU, asked once, as the asking makes a context of its own. */
function drawingWithoutGpu(): boolean {
  withoutGpu ??= drawsWithoutGpu();
  return withoutGpu;
}

function textureOf(canvas: HTMLCanvasElement | null): CanvasTexture | null {
  if (!canvas) return null;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function spriteOf(texture: CanvasTexture | null, additive = false): Sprite {
  const material = new SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: additive ? AdditiveBlending : undefined,
  });
  const sprite = new Sprite(material);
  sprite.renderOrder = 10;
  sprite.visible = false;
  return sprite;
}

function place(object: Object3D, pose: ChohanPose): void {
  object.position.set(pose.x, pose.y, pose.z);
  object.rotation.set(pose.rx, pose.ry, pose.rz);
}

/** A small number of its own drawn from a round's name, for the dice of the round to lie turned alike everywhere. */
function turnOf(round: string, index: number): number {
  let hash = 7 + index * 31;
  for (const c of round) hash = (hash * 33 + c.charCodeAt(0)) % 100003;
  return ((hash % 1000) / 1000 - 0.5) * 0.9;
}

/**
 * The chō-han table drawn in 3D on a canvas: the look's room, table, cup, dice and stakes from its
 * model, lit and fogged as the look is, with the side's stamp and the tags over the stacks drawn on
 * canvases. It plays what happens as it is shown each new state, the cup shaken and slammed for a new
 * round, a bet slid onto its stack, the cup lifted off the throw and the bets settled, and draws only
 * while something moves.
 */
class ChohanScene3d implements ChohanScene {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(PANEL_VIEW.fov, 1.71, 0.1, 60);
  private readonly hemi = new HemisphereLight();
  private readonly key = new SpotLight(0xffffff, 30, 0, 0.75, 0.6, 2);
  private readonly world = new Group();
  private readonly cupHolder = new Group();
  private readonly dice: [Group, Group] = [new Group(), new Group()];
  private readonly stacksGroup = new Group();
  private readonly sideNames = new Group();
  private readonly ghosts: Group[] = [];
  private readonly ghostMaterials: Material[] = [];
  private readonly stamp = spriteOf(null);
  private readonly call = spriteOf(null);
  private readonly splash = spriteOf(null);
  private readonly rush = spriteOf(null, true);
  private readonly ring: Mesh;
  private readonly dust: Sprite[] = [];
  private readonly textures = new Map<string, CanvasTexture>();
  private readonly owned: { dispose(): void }[] = [];
  private readonly loader = new GLTFLoader();
  private readonly baked: BakedLight;
  private kit: Kit | null = null;
  private loading: MinigameLook | null = null;
  private state: ChohanSceneState | null = null;
  private stacks = new Map<string, Stack>();
  private playing: Playing | null = null;
  private readonly slides = new Map<string, number>();
  private view: ChohanView;
  private pipeline: RenderPipeline | null = null;
  private pipelineKey = '';
  private lite = false;
  private frame = 0;
  private disposed = false;
  private toldDrawn = false;
  private revealOnArrival: boolean;
  /** How far into what is playing its moments have been told. */
  private cuedTo = -1;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly canvas: HTMLCanvasElement,
    private readonly options: ChohanSceneOptions
  ) {
    this.view = options.overlay ? OVERLAY_VIEW : PANEL_VIEW;
    this.revealOnArrival = options.overlay;
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1;
    const pmrem = new PMREMGenerator(renderer);
    this.baked = bakeLight(pmrem, new RoomEnvironment(), 0.04);
    pmrem.dispose();
    this.scene.environment = this.baked.texture;
    this.key.target.position.set(0, 0, 0);
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.0004;
    this.scene.add(this.hemi, this.key, this.key.target, this.world, this.camera);
    this.world.add(this.cupHolder, this.stacksGroup, this.sideNames, ...this.dice);
    for (const sprite of [this.stamp, this.call, this.splash]) this.world.add(sprite);
    this.stamp.renderOrder = 13;
    this.call.renderOrder = 13;
    this.splash.renderOrder = 12;
    this.rush.material.map = this.texture('rush', () => rushPicture('#ffffff'));
    this.rush.position.set(0, 0, -1);
    this.rush.renderOrder = 14;
    this.camera.add(this.rush);
    const ringMaterial = new MeshBasicMaterial({
      map: this.texture('ring', () => ringPicture('rgba(255,244,220,0.9)')),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    this.ring = new Mesh(new PlaneGeometry(1, 1), ringMaterial);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.owned.push(ringMaterial, this.ring.geometry);
    this.world.add(this.ring);
    const puff = this.texture('puff', () => puffPicture('rgba(214,200,176,0.8)'));
    for (let i = 0; i < DUST; i++) {
      const sprite = spriteOf(puff);
      sprite.renderOrder = 9;
      sprite.material.depthTest = true;
      this.dust.push(sprite);
      this.world.add(sprite);
    }
    this.resize();
  }

  show(state: ChohanSceneState): void {
    if (this.disposed) return;
    const before = this.state;
    this.state = state;
    if (this.kit?.look !== state.look && this.loading !== state.look) void this.loadLook(state.look);
    const now = performance.now();
    if (!state.moving) {
      this.playing = null;
      this.slides.clear();
    }
    if (before && this.kit) {
      const opened = state.phase === 'open' && (before.phase !== 'open' || before.round !== state.round);
      if (opened) this.begin('shake', now, state);
      else if (state.phase === 'shown' && before.phase === 'open' && before.round === state.round) {
        this.begin('reveal', now, state);
      }
      const shaking = this.playing?.kind === 'shake' && now - this.playing.start < SHAKE_MS;
      if (state.phase === 'open' && !opened && !shaking) {
        for (const stake of state.stakes) {
          const was = before.stakes.find((one) => one.key === stake.key);
          if (was && was.side === stake.side) continue;
          if (state.moving) this.slides.set(stake.key, now);
          this.tell('slide', `${state.round}|${stake.key}`);
        }
      }
    }
    this.lighten(state.lite || drawingWithoutGpu());
    this.layStacks(state);
    this.laySideNames(state);
    this.layStamp(state);
    this.requestDraw();
  }

  resize(): void {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setPixelRatio(cappedPixelRatio());
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const tall = 2 * Math.tan((this.camera.fov * Math.PI) / 360);
    this.rush.scale.set(tall * this.camera.aspect, tall, 1);
    this.requestDraw();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.pipeline?.dispose();
    this.pipeline = null;
    this.dropKit();
    for (const texture of this.textures.values()) texture.dispose();
    this.textures.clear();
    for (const sprite of [this.stamp, this.call, this.splash, this.rush, ...this.dust]) sprite.material.dispose();
    for (const thing of this.owned) thing.dispose();
    this.baked.dispose();
    void letGoOfRenderer(this.renderer);
  }

  /** Fetches a look's model and stands its parts in the scene, in place of the look before. */
  private async loadLook(look: MinigameLook): Promise<void> {
    this.loading = look;
    let kit: Kit | null = null;
    try {
      const bytes = await (await fetch(modelUrlOf(look))).arrayBuffer();
      if (this.disposed || this.loading !== look) return;
      const gltf = await this.loader.parseAsync(bytes, '');
      if (this.disposed || this.loading !== look) {
        disposeObject(gltf.scene);
        return;
      }
      kit = kitOf(look, gltf.scene);
    } catch {
      if (this.loading === look) this.loading = null;
      return;
    }
    this.loading = null;
    this.dropKit();
    this.kit = kit;
    this.world.add(kit.set);
    this.cupHolder.add(kit.cup);
    this.dice.forEach((holder) => holder.add(kit.die.clone()));
    for (const { behind, opacity } of GHOSTS) {
      const ghost = this.ghostOf(kit.cup, behind, opacity);
      this.ghosts.push(ghost);
      this.world.add(ghost);
    }
    if (kit.room) kit.room.visible = !this.options.overlay;
    this.light(CHOHAN_LIGHTING[look]);
    this.stacks.forEach((stack) => this.stacksGroup.remove(stack.group));
    this.stacks.clear();
    const state = this.state;
    if (state) {
      this.lighten(state.lite || drawingWithoutGpu(), true);
      this.layStacks(state);
      this.laySideNames(state);
      this.layStamp(state);
      if (this.revealOnArrival && state.phase === 'shown') this.begin('reveal', performance.now(), state);
    }
    this.revealOnArrival = false;
    this.requestDraw();
  }

  /**
   * Plays the shake of a new round or the reveal of its throw from a moment, or, where nothing moves,
   * tells at once the moments a sound goes with: the slam, or the stamp and the settling.
   */
  private begin(kind: Playing['kind'], now: number, state: ChohanSceneState): void {
    if (state.moving) {
      this.playing = { kind, start: now, from: this.view };
      this.cuedTo = -1;
      return;
    }
    for (const cue of kind === 'shake' ? STILL_SHAKE_CUES : STILL_REVEAL_CUES) this.tell(cue, state.round);
  }

  /** Tells a moment of the round, with how the look puts its stamp down for the stamp's. */
  private tell(kind: ChohanCueKind, key: string): void {
    const look = this.kit?.look ?? this.state?.look;
    const stamp = kind === 'stamp' && look ? CHOHAN_LIGHTING[look].stamp : undefined;
    this.options.cue?.(stamp ? { kind, key, stamp } : { kind, key });
  }

  /** A faint copy of the cup that trails it by a while as it is shaken, in the cup's own colours. */
  private ghostOf(cup: Object3D, behind: number, opacity: number): Group {
    const ghost = new Group();
    const copy = cup.clone();
    copy.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      const material = (mesh.material as Material).clone();
      material.transparent = true;
      material.opacity = opacity;
      material.depthWrite = false;
      this.ghostMaterials.push(material);
      mesh.material = material;
      mesh.castShadow = false;
    });
    ghost.add(copy);
    ghost.userData['behind'] = behind;
    ghost.visible = false;
    return ghost;
  }

  /** Takes the look's parts out of the scene and lets go of them. */
  private dropKit(): void {
    const kit = this.kit;
    if (!kit) return;
    this.kit = null;
    this.world.remove(kit.set);
    this.cupHolder.remove(kit.cup);
    for (const holder of this.dice) holder.clear();
    for (const ghost of this.ghosts) this.world.remove(ghost);
    this.ghosts.length = 0;
    for (const material of this.ghostMaterials) material.dispose();
    this.ghostMaterials.length = 0;
    for (const stack of this.stacks.values()) this.stacksGroup.remove(stack.group);
    this.stacks.clear();
    disposeObject(kit.set);
    disposeObject(kit.cup);
    disposeObject(kit.die);
    disposeObject(kit.chip);
  }

  /** Lights and fogs the scene as the look is, and readies the glow it spills. */
  private light(lighting: ChohanLighting): void {
    const overlay = this.options.overlay;
    this.scene.background = overlay ? null : new Color(lighting.background);
    this.scene.fog = overlay ? null : new Fog(lighting.background, lighting.fog[0], lighting.fog[1]);
    this.hemi.color.set(lighting.sky);
    this.hemi.groundColor.set(lighting.ground);
    this.hemi.intensity = lighting.ambient;
    this.key.color.set(lighting.key);
    this.key.intensity = lighting.keyStrength;
    this.key.position.set(...lighting.keyAt);
    this.scene.environmentIntensity = lighting.reflections;
    this.pipelineKey = '';
  }

  /** Draws the lighter way or the full way: shadows, the glow spilled, what is see-through. */
  private lighten(lite: boolean, again = false): void {
    if (lite === this.lite && !again) return;
    this.lite = lite;
    this.renderer.shadowMap.enabled = !lite;
    this.key.castShadow = !lite;
    for (const { mesh, opacity } of this.kit?.seeThrough ?? []) {
      const material = mesh.material as Material;
      mesh.visible = !lite || opacity >= 0.5;
      material.transparent = !lite;
      material.opacity = lite ? 1 : opacity;
      material.needsUpdate = true;
    }
    this.pipelineKey = '';
  }

  /** The finishing the scene is drawn through: what glows spilling its light, unless drawn the lighter way. */
  private finishing(): RenderPipeline | null {
    const lighting = this.kit ? CHOHAN_LIGHTING[this.kit.look] : null;
    const key = this.lite || !lighting ? '' : `${lighting.glow}|${lighting.glowRadius}`;
    if (key === this.pipelineKey) return this.pipeline;
    this.pipelineKey = key;
    this.pipeline?.dispose();
    this.pipeline = null;
    if (!key || !lighting) return null;
    const scenePass = pass(this.scene, this.camera, { samples: SAMPLES });
    scenePass.setMRT(mrt({ output, glow: emissive }));
    const colour = scenePass.getTextureNode('output');
    const glow = bloom(scenePass.getTextureNode('glow'), lighting.glow, lighting.glowRadius, 0);
    const pipeline = new RenderPipeline(this.renderer);
    pipeline.outputNode = vec4(colour.rgb.add(glow.rgb), colour.a);
    this.pipeline = pipeline;
    return pipeline;
  }

  /** A canvas texture kept by a name, drawn the first time it is asked for. */
  private texture(name: string, draw: () => HTMLCanvasElement | null): CanvasTexture | null {
    const kept = this.textures.get(name);
    if (kept) return kept;
    const texture = textureOf(draw());
    if (texture) this.textures.set(name, texture);
    return texture;
  }

  /** Stands a stack for each bet, as many chips as it is large, with its tag, and takes away what is no longer bet. */
  private layStacks(state: ChohanSceneState): void {
    const kit = this.kit;
    if (!kit) return;
    const counts: Record<ChohanSide, number> = { cho: 0, han: 0 };
    const keep = new Set<string>();
    for (const stake of state.stakes) {
      const index = counts[stake.side]++;
      keep.add(stake.key);
      const have = this.stacks.get(stake.key);
      if (have && have.stake.side === stake.side && have.stake.amount === stake.amount && have.index === index) {
        this.retag(have, stake);
        continue;
      }
      if (have) this.dropStack(have);
      this.stacks.set(stake.key, this.stackOf(kit, stake, index));
    }
    for (const [key, stack] of this.stacks) {
      if (!keep.has(key)) {
        this.dropStack(stack);
        this.stacks.delete(key);
        this.slides.delete(key);
      }
    }
  }

  private stackOf(kit: Kit, stake: ChohanSceneStake, index: number): Stack {
    const group = new Group();
    const count = chipsFor(stake.amount);
    const chips: Object3D[] = [];
    const extra: Object3D[] = [];
    for (let i = 0; i < count * 2; i++) {
      const chip = kit.chip.clone();
      const level = i;
      chip.position.set(Math.sin(i * 2.3 + index) * 0.012, level * kit.chipHeight, Math.cos(i * 1.7 + index) * 0.012);
      chip.rotation.y = Math.sin(i * 3.1 + index * 1.3) * 0.35;
      (i < count ? chips : extra).push(chip);
      group.add(chip);
    }
    const tag = spriteOf(null);
    tag.renderOrder = 11;
    this.world.add(tag);
    this.stacksGroup.add(group);
    const stack = { stake, index, group, chips, extra, tag };
    this.retag(stack, stake);
    return stack;
  }

  private retag(stack: Stack, stake: ChohanSceneStake): void {
    const tone: TagTone =
      stake.outcome === 'won' ? 'won' : stake.outcome === 'lost' ? 'lost' : stake.outcome === 'void' ? 'void' : 'plain';
    const name = `tag|${stake.label}|${stake.change ?? ''}|${tone}|${stake.mine}`;
    stack.tag.material.map = this.texture(name, () => tagPicture(stake.label, stake.change, tone, stake.mine));
    stack.tag.material.needsUpdate = true;
    stack.stake = stake;
  }

  private dropStack(stack: Stack): void {
    this.stacksGroup.remove(stack.group);
    this.world.remove(stack.tag);
    stack.tag.material.dispose();
  }

  /** Writes each side's name faintly on its half of the cloth. */
  private laySideNames(state: ChohanSceneState): void {
    const kit = this.kit;
    if (!kit) return;
    const lighting = CHOHAN_LIGHTING[kit.look];
    const key = `${kit.look}|${state.sideNames.join('|')}`;
    if (this.sideNames.userData['key'] === key) return;
    this.sideNames.userData['key'] = key;
    for (const child of [...this.sideNames.children]) {
      this.sideNames.remove(child);
      const mesh = child as Mesh;
      (mesh.material as Material).dispose();
      mesh.geometry.dispose();
    }
    state.sideNames.forEach((name, index) => {
      const material = new MeshBasicMaterial({
        map: this.texture(`side|${name}|${lighting.sideInk}`, () => sideNamePicture(name, lighting.sideInk)),
        transparent: true,
        opacity: lighting.sideAlpha,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new Mesh(new PlaneGeometry(1.3, 1.0), material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(index === 0 ? -1.3 : 1.3, 0.004, 0.5);
      mesh.renderOrder = 1;
      this.sideNames.add(mesh);
    });
  }

  /** Readies the stamp of the side the throw fell on, the call under it and the ink it throws. */
  private layStamp(state: ChohanSceneState): void {
    const kit = this.kit;
    if (!kit || !state.stamp) return;
    const lighting = CHOHAN_LIGHTING[kit.look];
    const { glyph, call } = state.stamp;
    this.stamp.material.map = this.texture(`stamp|${glyph}|${kit.look}`, () =>
      stampPicture(glyph, lighting.stamp, lighting.ink)
    );
    this.call.material.map = this.texture(`call|${call}|${kit.look}`, () =>
      callPicture(call, lighting.stamp, lighting.ink)
    );
    this.splash.material.map = this.texture(`splash|${kit.look}`, () =>
      splashPicture(lighting.splash, glyph.charCodeAt(0))
    );
    this.splash.material.blending = lighting.stamp === 'light' ? AdditiveBlending : this.stamp.material.blending;
    for (const sprite of [this.stamp, this.call, this.splash]) sprite.material.needsUpdate = true;
  }

  private requestDraw(): void {
    if (this.frame || this.disposed || typeof requestAnimationFrame !== 'function') return;
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      this.draw(now);
    });
  }

  private draw(now: number): void {
    if (this.disposed) return;
    const moving = this.compose(now);
    const pipeline = this.finishing();
    if (pipeline) pipeline.render();
    else this.renderer.render(this.scene, this.camera);
    if (this.kit && !this.toldDrawn) {
      this.toldDrawn = true;
      this.options.drawn?.();
    }
    if (moving) this.requestDraw();
  }

  /** Stands everything where it is at a moment; whether anything is still moving. */
  private compose(now: number): boolean {
    const kit = this.kit;
    const state = this.state;
    if (!kit || !state) return false;
    let playing = this.playing;
    const t = playing ? now - playing.start : 0;
    if (playing) {
      for (const cue of playing.kind === 'shake' ? SHAKE_CUES : REVEAL_CUES) {
        if (this.cuedTo < cue.at && cue.at <= t) this.tell(cue.kind, state.round);
      }
      this.cuedTo = t;
    }
    if (playing && t >= (playing.kind === 'shake' ? SHAKE_MS : REVEAL_MS)) {
      this.playing = playing = null;
    }
    let moving = !!playing;
    const shake = playing?.kind === 'shake' ? t : null;
    const reveal = playing?.kind === 'reveal' ? t : null;

    const cup =
      shake !== null
        ? cupInShake(shake, kit.cupHeight)
        : reveal !== null
          ? cupInReveal(reveal, kit.cupRadius)
          : state.phase === 'open'
            ? CUP_DOWN
            : state.phase === 'shown'
              ? cupAside(kit.cupRadius)
              : cupResting(kit.cupHeight);
    place(this.cupHolder, cup);
    this.layGhosts(shake, kit);
    this.layDice(state, shake, reveal, kit);

    let view: ChohanView;
    if (this.options.overlay) view = OVERLAY_VIEW;
    else if (shake !== null && playing) view = viewInShake(shake, playing.from);
    else if (reveal !== null) view = viewInReveal(reveal);
    else view = state.phase === 'shown' ? NEAR_VIEW : PANEL_VIEW;
    this.view = view;
    const jolt = shake !== null ? cameraJolt(shake) : { dx: 0, dy: 0 };
    this.camera.position.set(view.at[0] + jolt.dx, view.at[1] + jolt.dy, view.at[2]);
    this.camera.lookAt(view.look[0] + jolt.dx * 0.5, view.look[1] + jolt.dy * 0.5, view.look[2]);
    if (this.camera.fov !== view.fov) {
      this.camera.fov = view.fov;
      this.camera.updateProjectionMatrix();
    }

    this.layImpact(shake, cup);
    if (this.layStacksAt(now, state, shake, reveal, kit)) moving = true;
    this.layStampAt(state, reveal);
    return moving;
  }

  private layGhosts(shake: number | null, kit: Kit): void {
    for (const ghost of this.ghosts) {
      const behind = ghost.userData['behind'] as number;
      const at = shake === null ? null : shake - behind;
      const shown = at !== null && !this.lite && at > 560 && at < 1060;
      ghost.visible = shown;
      if (shown && at !== null) place(ghost, cupInShake(at, kit.cupHeight));
    }
  }

  private layDice(state: ChohanSceneState, shake: number | null, reveal: number | null, kit: Kit): void {
    const lying = diceToLay(state.phase, state.dice, state.lastDice);
    this.dice.forEach((holder, index) => {
      const die = holder.children[0];
      if (!die) return;
      holder.scale.setScalar(DIE_SIZE);
      if (shake !== null) {
        const point = dieInShake(shake, index as 0 | 1, kit.cupHeight);
        holder.visible = point !== null;
        if (point) {
          holder.position.set(point.x, point.y, point.z);
          holder.rotation.set(shake * 0.012 * (index ? 1 : -1), shake * 0.008, shake * 0.01);
          die.rotation.set(0, 0, 0);
        }
        return;
      }
      const showing = reveal !== null ? reveal >= 180 && state.dice : lying;
      holder.visible = !!showing;
      const faces: ChohanDice | null = reveal !== null ? state.dice : lying;
      if (!faces) return;
      const spot = state.phase === 'idle' && reveal === null ? DICE_LYING[index] : DICE_SHOWN[index];
      const turn = dieTurnFor(faces[index], turnOf(state.round, index));
      holder.position.set(spot[0], DIE_SIZE / 2, spot[1]);
      holder.rotation.set(0, turn.yaw, 0);
      die.rotation.set(turn.face[0], turn.face[1], turn.face[2]);
    });
  }

  private layImpact(shake: number | null, cup: ChohanPose): void {
    const u = shake === null ? null : impactAt(shake);
    this.ring.visible = u !== null;
    this.rush.visible = u !== null && u < 0.7;
    for (const puff of this.dust) puff.visible = u !== null && !this.lite;
    if (u === null) return;
    const ringMaterial = this.ring.material as MeshBasicMaterial;
    this.ring.position.set(cup.x, 0.012, cup.z);
    this.ring.scale.setScalar(1.4 + 3.2 * u);
    ringMaterial.opacity = (1 - u) ** 1.5;
    this.rush.material.opacity = 0.75 * (1 - u / 0.7);
    this.dust.forEach((puff, i) => {
      const a = (i / DUST) * Math.PI * 2 + 0.3;
      const reach = 0.65 + 1.1 * u;
      puff.position.set(
        cup.x + Math.cos(a) * reach,
        0.06 + 0.32 * u * (0.6 + (i % 3) * 0.2),
        cup.z + Math.sin(a) * reach * 0.8
      );
      puff.scale.setScalar(0.35 + 0.7 * u);
      puff.material.opacity = 0.7 * (1 - u);
    });
  }

  /** Stands the stacks and their tags where they are at a moment; whether any is still moving. */
  private layStacksAt(
    now: number,
    state: ChohanSceneState,
    shake: number | null,
    reveal: number | null,
    kit: Kit
  ): boolean {
    let moving = false;
    const hop = shake !== null ? stackHop(shake) : 0;
    const settled = reveal !== null ? settleAt(reveal) : state.phase === 'shown' ? 1 : 0;
    for (const [key, stack] of this.stacks) {
      const spot = stakeSpot(stack.stake.side, stack.index);
      let x = spot.x;
      let y = hop;
      let z = spot.z;
      const slideStart = this.slides.get(key);
      if (slideStart !== undefined) {
        const t = now - slideStart;
        if (t >= SLIDE_MS) this.slides.delete(key);
        else {
          const sliding = stakeSliding(t, spot);
          ({ x, y, z } = sliding);
          moving = true;
        }
      }
      const outcome = state.phase === 'shown' ? stack.stake.outcome : null;
      if (outcome === 'lost') {
        x = lerp(spot.x, DEALER_PILE.x + ((stack.index % 3) - 1) * 0.1, settled);
        z = lerp(spot.z, DEALER_PILE.z + Math.floor(stack.index / 3) * 0.07, settled);
      }
      stack.group.position.set(x, y, z);
      const extraShown = outcome === 'won' ? Math.round(settled * stack.extra.length) : 0;
      stack.extra.forEach((chip, i) => (chip.visible = i < extraShown));
      const height = (stack.chips.length + extraShown) * kit.chipHeight;
      stack.tag.visible = true;
      stack.tag.position.set(spot.x, height + 0.24, spot.z);
      stack.tag.scale.set(0.95, 0.95 * (150 / 640), 1);
    }
    return moving;
  }

  private layStampAt(state: ChohanSceneState, reveal: number | null): void {
    const shown = state.phase === 'shown' && !!state.stamp;
    const drop = !shown ? null : reveal === null ? { scale: 1, opacity: 1 } : stampAt(reveal);
    const spread = !shown ? null : reveal === null ? 1 : splashAt(reveal);
    const { x, y, z } = STAMP_AT_POINT;
    this.stamp.visible = !!drop;
    this.call.visible = !!drop;
    if (drop) {
      this.stamp.position.set(x, y, z);
      this.stamp.scale.setScalar(1.15 * drop.scale);
      this.stamp.material.opacity = drop.opacity;
      this.call.position.set(x, y - 0.66, z);
      this.call.scale.set(1.5, 1.5 * (140 / 640), 1);
      this.call.material.opacity = drop.opacity;
    }
    this.splash.visible = spread !== null;
    if (spread !== null) {
      this.splash.position.set(x, y, z - 0.01);
      this.splash.scale.setScalar(0.8 + 1.4 * spread);
      this.splash.material.opacity = 0.9 - 0.2 * spread;
    }
  }
}

/** Takes a look's model apart into the parts the scene moves and what stands still, its lamps lit. */
function kitOf(look: MinigameLook, root: Object3D): Kit {
  const set = new Group();
  let room: Object3D | null = null;
  let cup: Object3D | null = null;
  let die: Object3D | null = null;
  let chip: Object3D | null = null;
  let chipHeight = 0.02;
  for (const child of [...root.children]) {
    const part = child.userData['part'];
    if (part === 'lamp') {
      const [r, g, b, intensity, distance] = child.userData['lamp'] as number[];
      const lamp = new PointLight(new Color(r, g, b), intensity, distance, 2);
      lamp.position.copy(child.position);
      set.add(lamp);
      continue;
    }
    root.remove(child);
    if (part === 'cup' || part === 'die' || part === 'chip') {
      child.position.set(0, 0, 0);
      child.rotation.set(0, 0, 0);
    }
    if (part === 'cup') cup = child;
    else if (part === 'die') die = child;
    else if (part === 'chip') {
      chip = child;
      chipHeight = Number(child.userData['height']) || chipHeight;
    } else {
      if (part === 'room') room = child;
      set.add(child);
    }
  }
  if (!cup || !die || !chip) throw new Error(`the ${look} model lacks a part`);
  const box = new Box3().setFromObject(cup);
  const seeThrough: { mesh: Mesh; opacity: number }[] = [];
  for (const [part, casts] of [
    [set, true],
    [cup, true],
    [die, true],
    [chip, true],
  ] as const) {
    part.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = casts && object.parent !== room;
      mesh.receiveShadow = true;
      const material = mesh.material as Material;
      if (material.transparent) seeThrough.push({ mesh, opacity: material.opacity });
    });
  }
  if (room) room.traverse((object) => ((object as Mesh).castShadow = false));
  return {
    look,
    set,
    room,
    cup,
    die,
    chip,
    chipHeight,
    cupHeight: box.max.y,
    cupRadius: Math.max(box.max.x, box.max.z, -box.min.x, -box.min.z),
    seeThrough,
  };
}

/**
 * Makes the chō-han table's scene on a canvas, or null where the browser cannot draw one. The scene is
 * handed back at once; its look's model is fetched as it is first shown.
 */
export async function createChohanScene(
  canvas: HTMLCanvasElement,
  options: ChohanSceneOptions
): Promise<ChohanScene | null> {
  try {
    const renderer = await createCanvasRenderer(canvas, { alpha: options.overlay });
    return new ChohanScene3d(renderer, canvas, options);
  } catch {
    return null;
  }
}
