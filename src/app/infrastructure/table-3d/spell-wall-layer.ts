import {
  cloudAlpha,
  iceCrackAlpha,
  smoothFieldOf,
  streakAlpha,
  WATER_PATTERN_TILE_PX,
} from '@axe/domain/effect/ambience/water-patterns';
import { type SpellStuff, spellWallTriangles, type TableWorldSpellWall } from '@axe/domain/tabletop/world/spell-walls';
import { repeatingTile } from '@axe/infrastructure/table-3d/repeating-tile';
import {
  drawnStuff,
  MOVING_STUFFS,
  type SpellTiles,
  type StuffAt,
  TAKES_LIGHT,
} from '@axe/infrastructure/table-3d/spell-stuffs';
import type { DarknessTaking } from '@axe/infrastructure/table-3d/veil';
import { withoutGlow } from '@axe/infrastructure/table-3d/without-glow';
import { attribute, uniform, vec4 } from 'three/tsl';
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  type Material,
  Mesh,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  type Texture,
} from 'three/webgpu';

/**
 * Where the walls of magic come in the order things are drawn: after every piece standing and lying on the table, which
 * are seen through them, and before the ranges standing up off it. One of stone, which nothing is seen through, is
 * drawn among the blocks.
 */
const SPELL_WALL_ORDER = 790;

/** The seeds the clouds, the cracks and the streaks its stuffs are drawn from are made with. */
const CLOUD_SEED = 7321;
const CLOUD_WAVES = 22;
const CLOUD_FINEST = 5;

/** A wall drawn, and what it was drawn from, to tell when to draw it again. */
interface Drawn {
  readonly key: string;
  readonly mesh: Mesh;
  readonly stuff: SpellStuff;
}

/**
 * The walls of magic standing on the table: fire that flickers, ice, stone, thorns, whirling blades, force, wind, the
 * bands of a prismatic wall, a gate and a wave of water, each of a stuff of its own (see `spell-stuffs.ts`), and
 * fainter where it is only where one would stand. Each is built from its triangles (see `spellWallTriangles`), and
 * again only as it changes; those of one stuff share one material, so another of it asks for no new shader.
 */
export class SpellWallLayer {
  readonly group = new Group();
  private readonly seconds = uniform(0);
  private readonly cellPx = uniform(50);
  private readonly drawn = new Map<string, Drawn>();
  private readonly materials = new Map<string, Material>();
  private tiles: SpellTiles | null = null;
  private laid: readonly TableWorldSpellWall[] = [];
  private moving = false;
  private standing = true;
  private changed = false;

  constructor(private readonly dress: (material: Material, taking: DarknessTaking) => void) {}

  /** How many walls are drawn now. */
  get shown(): number {
    return this.drawn.size;
  }

  /**
   * Draws these walls, on a board of cells so many pixels across, and takes away any drawn before that are not among
   * them; they flicker and drift where things may move.
   */
  set(walls: readonly TableWorldSpellWall[], cellPx: number, moving: boolean): void {
    if (walls === this.laid && moving === this.moving && cellPx === this.cellPx.value) return;
    this.laid = walls;
    this.moving = moving;
    this.cellPx.value = cellPx;
    const wanted = new Set<string>();
    for (const wall of walls) {
      wanted.add(wall.id);
      const key = JSON.stringify(wall);
      const drawn = this.drawn.get(wall.id);
      if (drawn?.key === key) continue;
      if (drawn) this.drop(wall.id, drawn);
      this.draw(wall, key);
    }
    for (const [id, drawn] of this.drawn) if (!wanted.has(id)) this.drop(id, drawn);
    this.changed = true;
  }

  /** Lets what moves by itself move, as a table drawn in full does, or stand still, as one drawn sparingly does. */
  setStanding(standing: boolean): void {
    this.standing = standing;
  }

  /** Moves the walls to where they are at a moment, in milliseconds; answers whether any moves by itself. */
  advance(timeMs: number): boolean {
    if (!this.moving || !this.standing) return false;
    if (![...this.drawn.values()].some(({ stuff }) => MOVING_STUFFS.has(stuff))) return false;
    this.seconds.value = timeMs / 1000;
    this.changed = true;
    return true;
  }

  /** Whether anything was drawn, taken away or moved since this was last asked, which wants drawing. */
  takeChanged(): boolean {
    const changed = this.changed;
    this.changed = false;
    return changed;
  }

  /** Takes every wall away and lets go of what they are drawn with. */
  dispose(): void {
    for (const [id, drawn] of this.drawn) this.drop(id, drawn);
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
    for (const tile of Object.values(this.tiles ?? {}) as Texture[]) tile.dispose();
    this.tiles = null;
  }

  private draw(wall: TableWorldSpellWall, key: string): void {
    const mesh = new Mesh(geometryOf(wall), this.materialOf(wall));
    mesh.renderOrder = isSolid(wall) ? 0 : SPELL_WALL_ORDER;
    this.group.add(mesh);
    this.drawn.set(wall.id, { key, mesh, stuff: wall.stuff });
  }

  private drop(id: string, { mesh }: Drawn): void {
    this.group.remove(mesh);
    mesh.geometry.dispose();
    this.drawn.delete(id);
  }

  /** The material of a stuff, faint or not, made once and shared by every wall of it. */
  private materialOf(wall: TableWorldSpellWall): Material {
    const key = `${wall.stuff}/${wall.faint ? 'faint' : 'whole'}`;
    let material = this.materials.get(key);
    if (!material) {
      material = this.make(wall);
      this.materials.set(key, material);
    }
    return material;
  }

  private make(wall: TableWorldSpellWall): Material {
    const { stuff, faint } = wall;
    const solid = isSolid(wall);
    const looks = { transparent: !solid, depthWrite: solid, side: DoubleSide };
    const takes = TAKES_LIGHT[stuff];
    const material = takes === 'lit' ? new MeshLambertNodeMaterial(looks) : new MeshBasicNodeMaterial(looks);
    const run = attribute('run', 'vec2');
    const where = attribute('onWall', 'vec3');
    const at: StuffAt = {
      along: run.x.div(this.cellPx),
      up: run.y.div(this.cellPx),
      rise: where.x,
      across: where.y,
      cap: where.z,
      tint: attribute('tint', 'vec3'),
      seconds: this.seconds,
    };
    const { colour, alpha } = drawnStuff(stuff, at, this.tilesMade());
    material.colorNode = vec4(colour, solid ? 1 : alpha.mul(faint ? FAINT_SHARE : 1));
    material.mrtNode = withoutGlow();
    this.dress(material, takes);
    return material;
  }

  private tilesMade(): SpellTiles {
    this.tiles ??= {
      clouds: repeatingTile(
        cloudAlpha(smoothFieldOf(CLOUD_SEED, WATER_PATTERN_TILE_PX, CLOUD_WAVES, CLOUD_FINEST)),
        WATER_PATTERN_TILE_PX
      ),
      cracks: repeatingTile(iceCrackAlpha(CLOUD_SEED + 1), WATER_PATTERN_TILE_PX),
      streaks: repeatingTile(streakAlpha(CLOUD_SEED + 2), WATER_PATTERN_TILE_PX),
    };
    return this.tiles;
  }
}

/** How much of itself is left of a wall drawn faintly. */
const FAINT_SHARE = 0.5;

/** Whether nothing is seen through a wall: one of stone that stands, not one drawn faintly where it would. */
function isSolid({ stuff, faint }: TableWorldSpellWall): boolean {
  return stuff === 'stone' && !faint;
}

/** The colour a wall with no bands is tinted by: none. */
const UNTINTED = [1, 1, 1] as const;

/**
 * The shape of a wall, in the scene's own axes, with where each corner of it is on the wall and the colour of its band.
 */
function geometryOf(wall: TableWorldSpellWall): BufferGeometry {
  const { points, runs, rises, across, caps, bands } = spellWallTriangles(wall);
  const tints = wall.bands?.map((colour) => new Color(colour).toArray() as [number, number, number]);
  const placed = new Float32Array(points.length);
  const where = new Float32Array(points.length);
  const tint = new Float32Array(points.length);
  for (let corner = 0; corner * 3 < points.length; corner++) {
    const from = corner * 3;
    placed.set([points[from], points[from + 2], points[from + 1]], from);
    where.set([rises[corner], across[corner], caps[corner]], from);
    tint.set(tints?.[bands[corner]] ?? UNTINTED, from);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(placed, 3));
  geometry.setAttribute('run', new Float32BufferAttribute(runs, 2));
  geometry.setAttribute('onWall', new Float32BufferAttribute(where, 3));
  geometry.setAttribute('tint', new Float32BufferAttribute(tint, 3));
  geometry.computeVertexNormals();
  return geometry;
}
