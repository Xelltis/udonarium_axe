import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import type { PartTurns } from '@axe/domain/tabletop/ride/ride-rules';

/** What a piece's menu says of the parts of others: the body it is a part of, or those it could be made one of. */
export interface PartMenuModel {
  /** The name of the piece this one is a part of, or null where it is a part of none. */
  readonly body: string | null;
  /** The pieces standing where this one stands that it could be made a part of. */
  readonly bodies: readonly { readonly id: string; readonly name: string }[];
  /** Whether the piece has parts of its own, whose look over it may be worked on. */
  readonly hasParts?: boolean;
  /** Whether the reader may work on how the parts look. */
  readonly canEditLook?: boolean;
  /**
   * How the parts of the body this piece is or has take their turns, and whether somebody in the room
   * runs a version that has them act in the body's turn whatever is set; none where the reader may not set it.
   */
  readonly partTurns?: { readonly turns: PartTurns; readonly heldBack: boolean } | null;
}

/** What the part entries of a piece's menu do. */
export interface PartMenuCallbacks {
  attach(bodyId: string): void;
  /** Takes the piece off its body; none for a reader who may not, who is not offered it. */
  detach?(): void;
  /** Opens the panel the parts of the body are made and set in; none for a piece that may have none. */
  setUp?(): void;
  /** Opens where the parts are drawn on their body's picture worked on. */
  editLook?(): void;
  /** Has the parts of the body act in its turn, or each take a turn of their own. */
  setPartTurns?(turns: PartTurns): void;
}

/**
 * The entries of a piece's menu about being a part of another, offered beside getting on and off a
 * mount: the panel the parts of the body are made and set in, taking the piece off the body it is a part of, or making it a part of one it stands on, and
 * for a body and for each of its parts alike, how the parts take their turns.
 */
export function buildPartContextMenu(
  model: PartMenuModel,
  callbacks: PartMenuCallbacks,
  t: TranslateFn
): ContextMenuAction[] {
  const isOfBody = model.body !== null || model.hasParts === true;
  const look: ContextMenuAction[] =
    model.canEditLook && callbacks.editLook && isOfBody
      ? [{ name: t('feature.ride.part.editLook'), action: () => callbacks.editLook?.() }]
      : [];
  const setUp = callbacks.setUp;
  const panel: ContextMenuAction[] = setUp ? [{ name: t('feature.ride.part.setup.open'), action: () => setUp() }] : [];
  const after = [...(isOfBody ? partTurnsEntries(model, callbacks, t) : []), ...look];
  if (model.body !== null) {
    const detach = callbacks.detach;
    return [
      ...panel,
      ...(detach ? [{ name: t('feature.ride.part.detach', { body: model.body }), action: () => detach() }] : []),
      ...after,
    ];
  }
  return [
    ...panel,
    ...model.bodies.map((body) => ({
      name: t('feature.ride.part.attach', { body: body.name }),
      action: () => callbacks.attach(body.id),
    })),
    ...after,
  ];
}

/** The two ways the parts of a body may take their turns, the one taken marked, where the reader may set it. */
function partTurnsEntries(model: PartMenuModel, callbacks: PartMenuCallbacks, t: TranslateFn): ContextMenuAction[] {
  const set = callbacks.setPartTurns;
  const now = model.partTurns;
  if (!set || !now) return [];
  const own = now.turns === 'own' ? (now.heldBack ? 'ownHeld' : 'ownOn') : 'ownOff';
  return [
    {
      name: t(`feature.ride.part.turns.${now.turns === 'together' ? 'togetherOn' : 'togetherOff'}`),
      action: () => set('together'),
    },
    { name: t(`feature.ride.part.turns.${own}`), action: () => set('own') },
  ];
}
