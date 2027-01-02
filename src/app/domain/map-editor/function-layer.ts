import { ambienceColorOf, ambienceKindOf } from '@axe/domain/effect/ambience/ambience-kind';
import { FunctionSpec, MAP_FUNCTION_ROLES, MapFunctionRole } from '@axe/domain/tabletop/function-paint';

export type {
  BlockChange,
  FunctionPaintPlan,
  FunctionSpec,
  MapFunctionRole,
} from '@axe/domain/tabletop/function-paint';
export {
  asFunctionRole,
  DEFAULT_FUNCTION_ROLE,
  DEFAULT_FUNCTION_SPEC,
  lookKey,
  MAP_FUNCTION_ROLES,
  sanitizeFunctionLayerLook,
  sanitizeFunctionSpec,
} from '@axe/domain/tabletop/function-paint';

/** How each role is shown while it is being worked on, which is never how it is exported. */
export const FUNCTION_ROLE_INK: Record<MapFunctionRole, string> = {
  moveCost: 'rgba(110, 155, 90, 0.42)',
  hazard: 'rgba(150, 90, 150, 0.42)',
  terrain: 'rgba(120, 100, 80, 0.45)',
  object: 'rgba(60, 140, 120, 0.42)',
  mask: 'rgba(70, 70, 90, 0.45)',
  trigger: 'rgba(200, 80, 40, 0.42)',
  ambience: 'rgba(94, 196, 232, 0.5)',
};

/** What ground nobody may enter is inked in, which is the one value a role's own ink cannot say. */
export const BLOCKED_INK = 'rgba(220, 60, 60, 0.38)';

/**
 * The ink a layer is drawn in while it is being worked on.
 *
 * One brush paints everything movement has to reckon with, so what a layer costs decides its
 * colour rather than its role alone: shut ground reads red, and ground with a price on it reads
 * in the colour of the role. A look over the ground is inked in the colour it is laid in.
 */
export function functionInkOf(role: MapFunctionRole, spec: FunctionSpec): string {
  if (role === 'moveCost' && spec.moveCost.blocks) return BLOCKED_INK;
  if (role === 'ambience')
    return `${ambienceColorOf(ambienceKindOf(spec.ambience.kind, 'water'), spec.ambience.color)}99`;
  return FUNCTION_ROLE_INK[role];
}

/** The i18n key naming a function role in the layer drawer. */
export function functionRoleLabelKey(role: MapFunctionRole): string {
  return `feature.mapEditor.function.role_${role}`;
}

/**
 * The roles a layer is painted for by hand, in the order they are offered. What stands on the ground, a wall or a
 * model, is set down as a thing and no longer painted; a map saved with such layers has them made into things. Water
 * and what else is laid over the ground is chosen by its look, with a tool of its own.
 */
export const PAINTED_BY_HAND: readonly MapFunctionRole[] = MAP_FUNCTION_ROLES.filter(
  (role) => role !== 'terrain' && role !== 'object' && role !== 'ambience'
);
