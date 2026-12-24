import {
  abs,
  attribute,
  cameraPosition,
  cameraViewMatrix,
  cross,
  dot,
  float,
  length,
  max,
  mix,
  normalize,
  pow,
  reflect,
  select,
  smoothstep,
  texture,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import {
  AdditiveBlending,
  BackSide,
  DoubleSide,
  MeshBasicNodeMaterial,
  type Texture,
  type UniformNode,
} from 'three/webgpu';

/*
 * How the solid things effects throw are shaded: by a light that goes with the eye, over its left
 * shoulder, so that a blade glints as it turns whichever way the table is looked at from, on a bright
 * table, on a dark one and on the small stage of a preview alike, with a dark outline round them.
 */

/** Where the light the things are shaded by stands, as the eye sees it: to its left, over it and behind it. */
const LIGHT = vec3(-0.46, 0.72, 0.52);
const INK = vec3(0.018, 0.013, 0.012);
/** How wide the outline is, against how far off the eye is, and how much of the size of the thing it may be. */
const OUTLINE = 0.0015;
const OUTLINE_MOST = 0.03;
/** How wide the line round a board cut to a picture is, against the picture. */
const BOARD_LINE = 0.014;
/** How near the eye a thing may come before it thins for an eye among the effects, as many times its own size. */
const FILLS_VIEW_WITHIN = 0.5;
const CLEAR_OF_VIEW_BEYOND = 1.4;

/** Where a corner of a thing is drawn, turned as the thing is, and the ways it looks there. */
function placed() {
  const at = attribute<'vec4'>('at', 'vec4');
  const heading = attribute<'vec4'>('heading', 'vec4');
  const facing = attribute<'vec4'>('facing', 'vec4');
  const along = normalize(heading.xyz);
  const across = normalize(cross(facing.xyz, along));
  const off = cross(along, across);
  const turned = (name: string) => {
    const own = attribute<'vec3'>(name, 'vec3');
    return along.mul(own.x).add(across.mul(own.y)).add(off.mul(own.z));
  };
  return { at, heading, facing, turned, spot: at.xyz.add(turned('position').mul(at.w)) };
}

/** How much of a thing is seen by an eye among the effects: less as it comes close enough to fill the view. */
function seenBy(fromWithin: UniformNode<'float'>) {
  const at = attribute<'vec4'>('at', 'vec4');
  const closeness = length(cameraPosition.sub(at.xyz)).div(max(at.w, 1));
  return select(fromWithin.greaterThan(0.5), smoothstep(FILLS_VIEW_WITHIN, CLEAR_OF_VIEW_BEYOND, closeness), float(1));
}

/** A thing itself, shaded: matt or metal by its finish, the parts of it that take the colour of the effect in that colour. */
export function thingMaterial(fromWithin: UniformNode<'float'>): MeshBasicNodeMaterial {
  const { heading, facing, turned, spot } = placed();
  const seen = varying(cameraViewMatrix.mul(vec4(turned('normal'), 0)).xyz, 'thingLooks');
  const toEye = varying(cameraViewMatrix.mul(vec4(cameraPosition.sub(spot), 0)).xyz, 'thingToEye');
  const eye = normalize(toEye);
  const facingEye = normalize(seen);
  const looks = facingEye.mul(select(dot(facingEye, eye).lessThan(0), float(-1), float(1)));
  const light = normalize(LIGHT);
  const dye = attribute<'vec3'>('dye', 'vec3');
  const finish = attribute<'vec2'>('finish', 'vec2');
  const base = attribute<'vec3'>('paint', 'vec3').mul(mix(vec3(1, 1, 1), dye, finish.y));

  const lit = dot(looks, light);
  const matt = base.mul(mix(vec3(0.3, 0.27, 0.36), vec3(1.12, 1.08, 1), smoothstep(-0.25, 0.6, lit)));
  // Metal shows what is about it: a dark ground, a bright sky and a band of light where the two meet.
  const mirrored = reflect(eye.negate(), looks);
  const sky = smoothstep(-0.1, 0.12, mirrored.y);
  const about = mix(vec3(0.2, 0.19, 0.24), vec3(0.98, 1.04, 1.12), sky).add(smoothstep(0.75, 1, mirrored.y).mul(0.35));
  const steel = base.mul(about).add(base.mul(max(lit, 0)).mul(0.35));
  const glint = pow(max(dot(looks, normalize(light.add(eye))), 0), float(42));
  const rim = pow(float(1).sub(abs(dot(looks, eye))), float(3));
  const shaded = mix(matt, steel, finish.x)
    .add(vec3(1, 0.98, 0.92).mul(glint.mul(finish.x.mul(1.5).add(0.18))))
    .add(dye.mul(rim.mul(0.4)));
  const burning = mix(dye, vec3(1, 1, 1), smoothstep(0.1, 0.9, float(1).sub(rim)).mul(0.75)).mul(1.25);

  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: true, side: DoubleSide });
  material.positionNode = spot;
  material.colorNode = vec4(mix(shaded, burning, facing.w), 1);
  material.opacityNode = heading.w.mul(seenBy(fromWithin));
  return material;
}

/**
 * A board cut to a picture: the picture on both its sides, a little brighter turned to the light, with a
 * dark line let out round it as the other things have, and its edge as dark.
 */
export function boardMaterial(fromWithin: UniformNode<'float'>, picture: Texture): MeshBasicNodeMaterial {
  const { heading, facing, turned, spot } = placed();
  const seen = normalize(varying(cameraViewMatrix.mul(vec4(turned('normal'), 0)).xyz, 'boardLooks'));
  const lit = abs(dot(seen, normalize(LIGHT)));
  const dye = attribute<'vec3'>('dye', 'vec3');
  const drawn = texture(picture, uv());
  const round = [0, 1, 2, 3, 4, 5, 6, 7].map((at) => {
    const turn = (at / 8) * Math.PI * 2;
    return texture(picture, uv().add(vec2(Math.cos(turn) * BOARD_LINE, Math.sin(turn) * BOARD_LINE))).a;
  });
  const letOut = round.reduce((most, one) => max(most, one), drawn.a);
  const painted = mix(INK, drawn.rgb.mul(lit.mul(0.35).add(0.92)), smoothstep(0.2, 0.6, drawn.a));
  const shaded = mix(painted, INK.add(drawn.rgb.mul(0.12)), attribute<'float'>('edge', 'float'));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: true, side: DoubleSide, alphaTest: 0.3 });
  material.positionNode = spot;
  material.colorNode = vec4(mix(shaded, mix(dye, vec3(1, 1, 1), 0.6), facing.w), 1);
  material.opacityNode = letOut.mul(heading.w).mul(seenBy(fromWithin));
  material.alphaTestNode = heading.w.mul(0.3);
  return material;
}

/** The after-image of a board cut to a picture: its outline in light of the colour of the effect. */
export function boardGhostMaterial(fromWithin: UniformNode<'float'>, picture: Texture): MeshBasicNodeMaterial {
  const { heading, spot } = placed();
  const drawn = texture(picture, uv());
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });
  material.positionNode = spot;
  material.colorNode = vec4(mix(attribute<'vec3'>('dye', 'vec3'), drawn.rgb, 0.35), 1);
  material.opacityNode = drawn.a
    .mul(heading.w)
    .mul(float(1).sub(attribute<'float'>('edge', 'float')))
    .mul(seenBy(fromWithin));
  return material;
}

/** The dark line round a thing: the thing let out a little, its far side alone. */
export function outlineMaterial(fromWithin: UniformNode<'float'>): MeshBasicNodeMaterial {
  const { at, heading, facing, turned, spot } = placed();
  const dye = attribute<'vec3'>('dye', 'vec3');
  const wide = length(cameraPosition.sub(spot)).mul(OUTLINE).min(at.w.mul(OUTLINE_MOST));
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: BackSide });
  material.positionNode = spot.add(turned('swell').mul(wide));
  material.colorNode = vec4(mix(INK, dye.mul(0.55), facing.w), 1);
  material.opacityNode = heading.w.mul(seenBy(fromWithin));
  return material;
}

/** The after-image of a thing gone by: its shape in light of the colour of the effect, seen through. */
export function ghostMaterial(fromWithin: UniformNode<'float'>): MeshBasicNodeMaterial {
  const { heading, turned, spot } = placed();
  const eye = normalize(varying(cameraPosition.sub(spot), 'ghostToEye'));
  const looks = normalize(varying(turned('normal'), 'ghostLooks'));
  const dye = attribute<'vec3'>('dye', 'vec3');
  const edge = float(1).sub(abs(dot(looks, eye)));
  const material = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });
  material.positionNode = spot;
  material.colorNode = vec4(mix(dye, vec3(1, 1, 1), edge.mul(0.5)), 1);
  material.opacityNode = heading.w.mul(edge.mul(0.5).add(0.5)).mul(seenBy(fromWithin));
  return material;
}
