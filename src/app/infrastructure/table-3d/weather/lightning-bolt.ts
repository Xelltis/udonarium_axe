import { seededRandom } from '@axe/core/util/seeded-random';
import type { WeatherStrike } from '@axe/domain/tabletop/world/weather/weather-strike';
import type { WeatherNodes } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import { abs, attribute, float, mix, smoothstep, uniform } from 'three/tsl';
import { BufferAttribute, BufferGeometry, type Mesh, Vector3 } from 'three/webgpu';

/** The most straight stretches a stroke and its forks are drawn with. */
const MOST_STRETCHES = 160;
/** How many stretches a stroke is long, how wide it starts, in table pixels, and how often it forks. */
const STROKE_STRETCHES = 22;
const STROKE_WIDTH_PX = 13;
const FORKS = 0.24;
/** How far a stretch strays to the side and how far it falls, in table pixels, over a board of the breadth they were laid out for. */
const STRAYS_PX = 95;
const FALLS_PX = 50;
const LAID_OUT_FOR_PX = 1600;
/** How far past the far edge of the board it stands, in table pixels, behind the walls there. */
const PAST_BOARD_PX = 150;
/** How narrow a stroke has to be not to fork again. */
const FORKS_ABOVE_PX = 9;

const UP = new Vector3(0, 1, 0);

/** The box of the board lightning strikes past, in table pixels. */
interface StruckOver {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * A stroke of lightning standing beyond the far side of the board, laid out afresh for each strike and
 * forking on its way down. It stands off the board, so it is not taken for a spell that struck a piece.
 */
export class LightningBolt {
  readonly mesh: Mesh;
  private readonly power = uniform(0);
  private readonly points = new BufferAttribute(new Float32Array(MOST_STRETCHES * 4 * 3), 3);
  private nth = -1;
  private stretches = 0;

  constructor(nodes: WeatherNodes, order: number) {
    const geometry = new BufferGeometry();
    const sides = new Float32Array(MOST_STRETCHES * 4).map((_, corner) => (corner % 2 ? 1 : -1));
    const triangles = Array.from({ length: MOST_STRETCHES }, (_, at) =>
      [0, 1, 2, 1, 3, 2].map((corner) => at * 4 + corner)
    ).flat();
    geometry.setAttribute('position', this.points);
    geometry.setAttribute('side', new BufferAttribute(sides, 1));
    geometry.setIndex(triangles);
    const out = abs(attribute<'float'>('side', 'float'));
    this.mesh = nodes.mesh(
      geometry,
      order,
      {
        colour: mix(nodes.colour('#8fb4ff'), nodes.colour('#ffffff'), smoothstep(0.55, 0.05, out)),
        opacity: smoothstep(1, 0, out).mul(this.power).mul(float(1)),
      },
      { alight: true, glow: 1.2 }
    );
    this.mesh.visible = false;
    this.mesh.userData['bolt'] = this;
  }

  /** Shows a strike as hard as it flashes now, laid out as the eye sees it where it is a new one, or nothing between strikes. */
  strike({ nth, power }: WeatherStrike, eye: Vector3, far: Vector3, board: StruckOver): void {
    this.power.value = power;
    this.mesh.visible = power > 0.01;
    if (!this.mesh.visible || nth === this.nth) return;
    this.nth = nth;
    this.lay(nth, eye, far, board);
  }

  private lay(nth: number, eye: Vector3, far: Vector3, board: StruckOver): void {
    const random = seededRandom(nth * 7919 + 3);
    const scale = Math.max(board.width, board.height) / LAID_OUT_FOR_PX;
    const across = new Vector3().crossVectors(far, UP);
    const reach = (Math.abs(far.x) * board.width + Math.abs(far.z) * board.height) / 2;
    const top = new Vector3(board.x + board.width / 2, 1000 * scale, board.y + board.height / 2)
      .addScaledVector(across, (random() - 0.5) * 1100 * scale)
      .addScaledVector(far, reach + PAST_BOARD_PX * scale);
    this.stretches = 0;
    const run = (from: Vector3, steps: number, widthPx: number, strays: number, falls: number) => {
      let at = from.clone();
      for (let step = 0; step < steps; step++) {
        const next = at.clone().addScaledVector(across, (random() - 0.5) * strays);
        next.y -= falls * (0.6 + random() * 0.8);
        this.stretch(at, next, widthPx * (1 - (step / steps) * 0.45) * scale, eye);
        if (widthPx > FORKS_ABOVE_PX && random() < FORKS) {
          run(next, 5 + Math.floor(random() * 6), widthPx * 0.42, strays * 1.25, falls * 0.6);
        }
        at = next;
      }
    };
    run(top, STROKE_STRETCHES, STROKE_WIDTH_PX, STRAYS_PX * scale, FALLS_PX * scale);
    this.points.array.fill(0, this.stretches * 12);
    this.points.needsUpdate = true;
  }

  /** Lays one straight stretch as a strip facing the eye. */
  private stretch(from: Vector3, to: Vector3, widthPx: number, eye: Vector3): void {
    if (this.stretches >= MOST_STRETCHES) return;
    const side = to.clone().sub(from).cross(eye.clone().sub(from)).normalize().multiplyScalar(widthPx);
    const at = this.stretches * 4;
    [from.clone().sub(side), from.clone().add(side), to.clone().sub(side), to.clone().add(side)].forEach(
      (corner, index) => this.points.setXYZ(at + index, corner.x, corner.y, corner.z)
    );
    this.stretches++;
  }
}
