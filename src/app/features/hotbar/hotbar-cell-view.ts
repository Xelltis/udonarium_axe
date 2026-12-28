import { GameCharacter } from '@axe/domain/character/game-character';
import { hotbarSlotColor, hotbarSlotIcon, hotbarSlotLabel } from '@axe/domain/hotbar/hotbar-appearance';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import { type HotbarSlotKind, hotbarSlotNeedsCharacter } from '@axe/domain/hotbar/hotbar-slot-kind';
import type { MenuMark } from '@axe/domain/ui/menu-command';
import { findSlotActorAmong } from '@axe/features/hotbar/hotbar-actor';

export interface HotbarCellView {
  slotIndex: number;
  slot: HotbarSlot | null;
  label: string;
  /** What is said of the slot beside its name: what it rolls, whose piece it works, or what sort of thing it is. */
  note: string;
  icon: string;
  /** The picture of the piece the slot names, shown in place of the icon; empty for one that wears its icon. */
  picture: string;
  color: string;
  needsCharacter: boolean;
  key: string;
  /** Who the slot acts as when it is fired, which is not always who it is named after. */
  actor: GameCharacter | null;
  actorName: string;
  /**
   * How the cell shows what the menu entry it presses leaves standing, as the menus show it (see
   * `MenuMark`); `none` for a slot that presses no menu entry.
   */
  mark: MenuMark;
  /** Whether what the mark stands for stands now: the panel open, the switch on, the tool in hand. */
  markOn: boolean;
}

/** What the bar has to look up for itself before a cell can be described. */
export interface HotbarCellContext {
  /** The pieces this reader may work, sifted once for the whole bar. */
  controllable: readonly GameCharacter[];
  /** Who a slot naming nobody acts as: whoever the chat is set to speak as. */
  speaker: GameCharacter | null;
  /** What a slot points at by identifier, named as it stands now, so a rename shows through. */
  referencedName(slot: HotbarSlot): string;
  /** The icon of what a slot points at, for a slot that wears it rather than its kind's. */
  referencedIcon?(slot: HotbarSlot): string;
  keyOf(slotIndex: number): string;
  /** What a slot does, in a word or two, for one that points at nothing with a name (see `hotbarDeedName`). */
  deedOf?(slot: HotbarSlot): { readonly name: string; readonly note: string };
  /** Where the picture of a piece is found; empty for a piece with none. */
  pictureOf?(piece: GameCharacter): string;
  /** The name a piece a slot acts as is shown by to this reader; its own where this is not told. */
  nameOf?(piece: GameCharacter): string;
  /** How a slot that presses a menu entry marks it, as the menus do; unmarked where this is not told. */
  markOf?(slot: HotbarSlot): Pick<HotbarCellView, 'mark' | 'markOn'>;
}

/** The kinds of slot told by whose piece they work rather than by what sort of thing they are. */
const TOLD_BY_PIECE: ReadonlySet<HotbarSlotKind> = new Set<HotbarSlotKind>([
  'diceDeploy',
  'diceRoll',
  'panel',
  'focus',
  'firstPerson',
  'appearance',
]);

/** Whether a slot names a piece of its own rather than acting as whoever is speaking. */
export function bindsCharacter(slot: HotbarSlot): boolean {
  return slot.characterIdentifier.trim().length > 0 || slot.characterName.trim().length > 0;
}

/** The piece a slot names for itself, found again by name in a room that brought new ones. */
export function namedCharacter(slot: HotbarSlot, controllable: readonly GameCharacter[]): GameCharacter | null {
  if (!bindsCharacter(slot)) return null;
  return findSlotActorAmong(slot, controllable)?.character ?? null;
}

/**
 * Describes a slot of the bar with nothing in it, keeping only where it is and the key that fires
 * it.
 */
export function emptyCellView(slotIndex: number, key: string): HotbarCellView {
  return {
    slotIndex,
    slot: null,
    label: '',
    note: '',
    icon: '',
    picture: '',
    color: '',
    needsCharacter: false,
    key,
    actor: null,
    actorName: '',
    mark: 'none',
    markOn: false,
  };
}

/**
 * Describes a slot of the bar for drawing: its label, icon and colour, whether it needs a
 * character, and who it acts as when fired.
 *
 * A slot that names a piece acts as that piece, or as nobody when the piece cannot be found among
 * those the reader may work. Only a slot that names nobody acts as whoever the chat is set to speak
 * as.
 */
export function hotbarCellView(slot: HotbarSlot | null, slotIndex: number, context: HotbarCellContext): HotbarCellView {
  const key = context.keyOf(slotIndex);
  if (!slot) return emptyCellView(slotIndex, key);

  const kind = slot.slotKind;
  const named = namedCharacter(slot, context.controllable);
  const deed = context.deedOf?.(slot) ?? { name: '', note: '' };
  const actorName = named ? (context.nameOf?.(named) ?? named.name) : slot.characterName;
  const label = hotbarSlotLabel(slot.argument, slot.label, context.referencedName(slot) || deed.name);
  const note = TOLD_BY_PIECE.has(kind) && actorName ? actorName : deed.note;
  return {
    slotIndex,
    slot,
    // One pointing at something no longer there has at least its sort to be told by.
    label: label || note,
    note: label ? note : '',
    picture: named && slot.icon.trim() === '' ? (context.pictureOf?.(named) ?? '') : '',
    icon: hotbarSlotIcon(kind, slot.argument, slot.icon, context.referencedIcon?.(slot) ?? ''),
    color: hotbarSlotColor(kind, slot.color),
    needsCharacter: hotbarSlotNeedsCharacter(kind),
    key,
    // A slot that names a piece acts as that piece or as nobody. Falling back to whoever the
    // chat is set to speak as would send someone else's attack under the reader's own name.
    actor: bindsCharacter(slot) ? named : context.speaker,
    actorName,
    ...(context.markOf?.(slot) ?? { mark: 'none', markOn: false }),
  };
}
