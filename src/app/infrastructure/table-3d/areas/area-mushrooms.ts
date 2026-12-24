import { pick, woodFloor } from '@axe/infrastructure/table-3d/areas/area-growth';
import { type AreaNodes, type AreaPiece } from '@axe/infrastructure/table-3d/areas/area-nodes';
import { MUSHROOM_PART, mushroomShape } from '@axe/infrastructure/table-3d/areas/area-shapes';
import type { Setting } from '@axe/infrastructure/table-3d/areas/area-spread';
import type { Num, Vec2, Vec3 } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import {
  abs,
  attribute,
  clamp,
  cos,
  cross,
  dot,
  exp,
  float,
  floor,
  fract,
  length,
  max,
  min,
  mix,
  normalize,
  positionGeometry,
  pow,
  sign,
  sin,
  smoothstep,
  step,
  transformNormalToView,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  DoubleSide,
  InstancedBufferGeometry,
  type Material,
  Mesh,
  MeshStandardNodeMaterial,
  PlaneGeometry,
} from 'three/webgpu';

/** Mushrooms stand in clumps, the largest nearest the middle of each. */
const CLUMPS: Setting = { as: 'clumps', perCell: 3.6, cellsPerClump: 4.6, reachPx: 62 };
/** The most mushrooms drawn over all the areas of them together, each far more than a sheet to draw. */
const MOST_MUSHROOMS = 900;
/** The kinds of mushroom are told by their clump: brown ones, red ones with white warts and thin ones that crowd. */
const RED_FROM = 0.4;
const THIN_FROM = 0.66;

/** What each mushroom is: its kind, how large its cap is and how far from the middle of its clump it stands. */
function mushroom(n: AreaNodes) {
  const { spot, own4 } = n;
  const clump = attribute<'vec4'>('clump', 'vec4');
  const thin = step(THIN_FROM, clump.x);
  const red = step(RED_FROM, clump.x).mul(float(1).sub(thin));
  const size = n.apart(13.7);
  const stout = mix(float(25), float(6), pow(clump.y, float(0.6))).mul(size.mul(0.6).add(0.65));
  return { red, thin, cap: pick(stout, size.mul(4).add(5), thin), key: spot.w, own: own4 };
}

/** Lays the colour of a mushroom's parts, how rough each is and the light that comes through its cap. */
function skinOf(
  n: AreaNodes,
  at: { along: Num; turn: Num; part: Num; key: Num; red: Num; thin: Num }
): { colour: Vec3; roughness: Num; through: Vec3 } {
  const { along: t, turn, part, key, red, thin } = at;
  const isCap = step(0.5, part).mul(step(part, 1.5));
  const isGill = step(1.5, part);
  const onCap: Vec2 = vec2(cos(turn), sin(turn)).mul(float(1).sub(t));
  const mottled = n.cloudsAt(onCap.mul(0.21).add(key.mul(7))).g;
  const fine = n.cloudsAt(onCap.mul(0.7).add(key.mul(3))).b;
  const streaks = n.cloudsAt(vec2(turn.mul(0.9).add(key.mul(5)), t.mul(0.35))).b;

  const brown = mix(
    mix(n.colour('#b98a52'), n.colour('#7a4a24'), smoothstep(0.02, 0.45, t)),
    n.colour('#4e2c14'),
    smoothstep(0.45, 1, t)
  )
    .mul(mottled.mul(0.55).add(0.68))
    .mul(streaks.mul(0.22).add(0.88));
  const scarlet = mix(n.colour('#e2662a'), n.colour('#b0140f'), smoothstep(0, 0.4, t)).mul(mottled.mul(0.35).add(0.8));
  const patch = onCap.mul(4.6).add(key.mul(9));
  const cell = floor(patch);
  const from = fract(patch)
    .sub(0.5)
    .sub(vec2(n.chance(cell.x, cell.y).sub(0.5), n.chance(cell.y, cell.x.add(3)).sub(0.5)).mul(0.5));
  const wart = smoothstep(0.3, 0.2, length(from).add(fine.sub(0.5).mul(0.25)))
    .mul(step(0.28, n.chance(cell.x.add(5), cell.y)))
    .mul(smoothstep(0.03, 0.12, t));
  const warted = mix(scarlet, n.colour('#f1e7d2').mul(fine.mul(0.3).add(0.8)), wart);
  const tan = mix(n.colour('#dcc08e'), n.colour('#8a5a2c'), smoothstep(0.15, 0.95, t)).mul(streaks.mul(0.35).add(0.8));
  const cap = mix(mix(brown, warted, red), tan, thin);

  const blade = abs(fract(turn.mul(mix(float(9.5), float(6.4), thin))).sub(0.5)).mul(2);
  const gills = mix(n.colour('#6b5236'), n.colour('#efe2c4'), smoothstep(0.15, 0.75, blade)).mul(
    mix(float(0.92), float(0.42), smoothstep(0.1, 1, t))
  );
  const fibres = n.cloudsAt(vec2(turn.mul(1.6).add(key.mul(9)), t.mul(0.5))).b;
  const stem = mix(mix(n.colour('#e6d8b8'), n.colour('#f4eee0'), red), n.colour('#c9a878'), thin)
    .mul(fibres.mul(0.42).add(0.7))
    .mul(mix(vec3(0.42, 0.34, 0.26), vec3(1, 1, 1), smoothstep(0, 0.24, t)))
    .mul(mix(float(1), float(0.6), smoothstep(0.62, 1, t)));

  const colour = mix(mix(stem, cap, isCap), gills, isGill);
  return {
    colour,
    roughness: mix(mix(float(0.8), mix(float(0.5), float(0.34), red), isCap), float(0.9), isGill).add(
      wart.mul(isCap).mul(red).mul(0.35)
    ),
    through: colour.mul(0.1).add(
      colour
        .mul(isCap)
        .mul(pow(float(1).sub(t), float(3)))
        .mul(0.12)
    ),
  };
}

/**
 * Mushrooms in clumps on the floor of a wood: brown ones, red ones with white warts and thin ones that
 * crowd together. Each is bent out of one shape into a mushroom of its own, its cap uneven at the rim and
 * gilled beneath, its stem swelling at the foot and leaning, and is lit as the models on the table are.
 */
export function mushrooms(n: AreaNodes, cover: (material: Material) => void): AreaPiece[] {
  const { spot } = n;
  const { red, thin, cap, key } = mushroom(n);
  const tall = n.apart(29.1);
  const deep = n.apart(37.7);
  const high = cap.mul(pick(pick(tall.mul(0.5).add(1.15), tall.mul(0.5).add(1.6), red), tall.mul(2.2).add(3.6), thin));
  const dome = cap.mul(
    pick(pick(deep.mul(0.22).add(0.6), deep.mul(0.35).add(0.36), red), deep.mul(0.4).add(0.75), thin)
  );
  const stemHalf = cap.mul(pick(pick(0.36, 0.2, red), 0.17, thin));
  const own = key.mul(40);
  const leans = own.mul(1.7);
  const bend = cap.mul(pick(0.34, 1.5, thin)).mul(n.apart(71.3).mul(0.9).add(0.25));

  const part = positionGeometry.z;
  const isCap = step(0.5, part).mul(step(part, 1.5));
  const isGill = step(MUSHROOM_PART.gills - 0.5, part);
  const cornerAt = (t: Num, turn: Num): Vec3 => {
    const uneven = sin(turn.mul(3).add(own))
      .mul(0.045)
      .add(sin(turn.mul(5).add(own.mul(2.1))).mul(0.028))
      .add(sin(turn.mul(9).add(own.mul(0.7))).mul(0.012));
    const rim = float(1).sub(t);
    const stemOut = stemHalf
      .mul(
        float(1.08)
          .sub(t.mul(0.28))
          .add(exp(t.mul(-6)).mul(0.62))
      )
      .mul(uneven.mul(0.9).add(1));
    const rise = t.mul(Math.PI / 2);
    const capOut = cap.mul(pow(max(cos(rise), 0), float(0.72))).mul(uneven.mul(rim).add(1));
    const wave = dome.mul(uneven).mul(1.2).mul(rim);
    const capUp = high
      .add(dome.mul(sin(rise)))
      .sub(dome.mul(pow(rim, float(7)).mul(0.2)))
      .add(wave);
    const gillOut = mix(cap.mul(0.985).mul(uneven.add(1)), stemHalf.mul(0.8), t);
    const gillUp = high
      .sub(dome.mul(0.2))
      .add(dome.mul(0.34).mul(smoothstep(0, 0.35, t)))
      .add(wave);
    const out = mix(mix(stemOut, capOut, isCap), gillOut, isGill);
    const up = mix(mix(t.mul(high).mul(1.02), capUp, isCap), gillUp, isGill);
    const share = clamp(up.div(high), 0, 1.3);
    const off = bend.mul(share.mul(share));
    const tips = sin(own.mul(3.3)).mul(0.24).mul(max(isCap, isGill));
    return vec3(
      cos(turn).mul(out).add(cos(leans).mul(off)),
      up.add(cos(turn.sub(leans)).mul(out).mul(tips)),
      sin(turn).mul(out).add(sin(leans).mul(off))
    );
  };

  // The point of a cap has no way round it, so how it faces is told a little short of it.
  const [t, turn] = [positionGeometry.x, positionGeometry.y];
  const short = min(t, 0.955);
  const near = cornerAt(short, turn);
  const along = cornerAt(short.add(0.02), turn).sub(near);
  const round = cornerAt(short, turn.add(0.04)).sub(near);
  const faces = normalize(cross(round, along).add(vec3(0, 0.0001, 0)));
  const outward = vec3(cos(turn), mix(float(0.35), float(-0.8), isGill), sin(turn));
  const normal = varying(faces.mul(sign(dot(faces, outward).add(0.0001))), 'mushroomNormal');

  const skin = skinOf(n, {
    along: n.told(t),
    turn: n.told(turn),
    part: n.told(part),
    key: n.told(key),
    red: n.told(red),
    thin: n.told(thin),
  });
  const material = new MeshStandardNodeMaterial({ side: DoubleSide, metalness: 0 });
  material.positionNode = spot.xyz.add(vec3(0, 1.5, 0)).add(cornerAt(t, turn));
  material.normalNode = normalize(transformNormalToView(normal));
  material.colorNode = vec4(skin.colour, 1);
  material.roughnessNode = skin.roughness;
  material.emissiveNode = skin.through;
  cover(material);
  const mesh = new Mesh(new InstancedBufferGeometry(), material);
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // The dark at its foot, which the shadows of the sun are too coarse to draw under so small a thing.
  const foot = n.things(
    CLUMPS,
    {
      at: spot.xyz
        .add(vec3(cap.mul(0.5), 2.2, cap.mul(0.25)))
        .add(vec3(positionGeometry.x.mul(cap).mul(3.4), 0, positionGeometry.y.mul(cap).mul(2.7))),
      colour: vec3(0.002, 0.0015, 0.0006),
      opacity: smoothstep(1, 0.15, n.outwards()).mul(0.62),
    },
    { order: 0.97 },
    new PlaneGeometry(1, 1),
    MOST_MUSHROOMS
  );
  return [
    ...woodFloor(n),
    foot,
    { on: 'spots', mesh, shape: mushroomShape(26, 28), setting: CLUMPS, most: MOST_MUSHROOMS },
    n.motes({
      setting: { as: 'strewn', perCell: 3.6 },
      sizePx: 5,
      highPx: 120,
      rate: 0.05,
      swayPx: 30,
      colours: ['#fff3cf', '#e9f2c4'],
      opacity: 0.55,
      blink: 0.8,
    }),
  ];
}
