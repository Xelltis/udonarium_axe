import type { AmbienceKind } from '@axe/domain/effect/ambience/ambience-kind';
import { fog, miasma, whirlwind } from '@axe/infrastructure/table-3d/areas/area-air';
import { hologram, spikes } from '@axe/infrastructure/table-3d/areas/area-devices';
import { blaze, lava, smoke, vent } from '@axe/infrastructure/table-3d/areas/area-fire';
import { bloom, briar, flowers, grass, insects, web } from '@axe/infrastructure/table-3d/areas/area-growth';
import { blood, frost, oil, quicksand, swamp } from '@axe/infrastructure/table-3d/areas/area-liquid';
import {
  barrier,
  circle,
  crystal,
  electric,
  holy,
  rift,
  shadowpool,
  wisps,
} from '@axe/infrastructure/table-3d/areas/area-magic';
import { mushrooms } from '@axe/infrastructure/table-3d/areas/area-mushrooms';
import type { AreaNodes, AreaPiece } from '@axe/infrastructure/table-3d/areas/area-nodes';
import type { Material } from 'three/webgpu';

/** What an area of a kind is drawn as. */
export interface AreaLook {
  readonly build: (nodes: AreaNodes, coverLit: (material: Material) => void) => AreaPiece[];
  /** Whether something of it goes too fast to be drawn as seldom as water is. */
  readonly fast?: boolean;
}

const LOOKS: Partial<Record<AmbienceKind, AreaLook>> = {
  blaze: { build: blaze },
  lava: { build: lava },
  vent: { build: vent },
  smoke: { build: smoke },
  swamp: { build: swamp },
  oil: { build: oil },
  blood: { build: blood },
  quicksand: { build: quicksand },
  frost: { build: frost },
  fog: { build: fog },
  miasma: { build: miasma },
  whirlwind: { build: whirlwind, fast: true },
  briar: { build: briar },
  web: { build: web },
  grass: { build: grass },
  flowers: { build: flowers },
  mushrooms: { build: mushrooms },
  insects: { build: insects, fast: true },
  bloom: { build: bloom },
  circle: { build: circle },
  barrier: { build: barrier },
  holy: { build: holy },
  shadowpool: { build: shadowpool },
  wisps: { build: wisps },
  rift: { build: rift },
  crystal: { build: crystal },
  electric: { build: electric, fast: true },
  hologram: { build: hologram },
  spikes: { build: spikes, fast: true },
};

/** What an area of a kind is drawn as, or null for a kind drawn elsewhere, as water is, or laid over whole maps alone. */
export function areaLookOf(kind: AmbienceKind): AreaLook | null {
  return LOOKS[kind] ?? null;
}
