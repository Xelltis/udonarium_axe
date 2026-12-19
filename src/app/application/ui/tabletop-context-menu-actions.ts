import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { isWithheldHere } from '@axe/domain/tabletop/withheld';

/**
 * The lock or unlock entry for a piece, whichever undoes its current state, playing the matching
 * sound.
 */
export function buildLockToggleAction(
  isLocked: boolean,
  setLocked: (next: boolean) => void,
  t: TranslateFn
): ContextMenuAction {
  return isLocked
    ? {
        name: t('feature.tabletop.contextMenu.unlock'),
        action: () => {
          setLocked(false);
          SoundEffect.play(PresetSound.unlock);
        },
      }
    : {
        name: t('feature.tabletop.contextMenu.lock'),
        action: () => {
          setLocked(true);
          SoundEffect.play(PresetSound.lock);
        },
      };
}

/** An entry that only flips something on or off. Beyond the label, they all behave alike. */
export function buildToggleAction(
  isOn: boolean,
  setOn: (next: boolean) => void,
  labels: { on: string; off: string },
  onChanged?: () => void
): ContextMenuAction {
  return {
    name: isOn ? labels.on : labels.off,
    action: () => {
      setOn(!isOn);
      SoundEffect.play(PresetSound.sweep);
      onChanged?.();
    },
  };
}

export interface BulkToggleOptions {
  /** Called once after a press has set every one. */
  onChanged?: () => void;
  /** Sets it without a sound, for an entry whose counterpart for one thing makes none. */
  silent?: boolean;
}

/**
 * An entry that flips something on or off for several things at once, named as `labels.on` while it
 * is on for every one of them, as `labels.off` while it is off for every one, and as `labels.off` with
 * its empty box filled while it is on for some alone. A press turns it off for all where it was on for
 * all, and on for all otherwise, sounding once as an entry for one thing does.
 */
export function buildBulkToggleAction<T>(
  items: readonly T[],
  isOn: (item: T) => boolean,
  setOn: (item: T, next: boolean) => void,
  labels: { on: string; off: string },
  options: BulkToggleOptions = {}
): ContextMenuAction {
  const onFor = items.filter((item) => isOn(item)).length;
  const allOn = items.length > 0 && onFor === items.length;
  return {
    name: allOn ? labels.on : onFor === 0 ? labels.off : partlyOnLabel(labels.off),
    action: () => {
      for (const item of items) if (isOn(item) === allOn) setOn(item, !allOn);
      if (!options.silent) SoundEffect.play(PresetSound.sweep);
      options.onChanged?.();
    },
  };
}

/** The name of an entry for something on for some things alone: its name while off, with the box filled. */
function partlyOnLabel(offLabel: string): string {
  return offLabel.startsWith('☐') ? `■${offLabel.slice(1)}` : `■ ${offLabel}`;
}

export interface AltitudeActionOptions {
  /** Reset the altitude only, leaving the offset from the board alone. */
  keepPosZ?: boolean;
  onChanged?: () => void;
  /** Entries only this object needs, such as turning its shadow on and off. */
  extraActions?: ContextMenuAction[];
}

/** Height works the same for a piece as for terrain: reset it, or show the number. */
export function buildAltitudeAction(
  target: TabletopObject,
  t: TranslateFn,
  options: AltitudeActionOptions = {}
): ContextMenuAction {
  return {
    name: t('feature.tabletop.contextMenu.altitudeSetting'),
    action: undefined,
    subActions: [
      {
        name: t('feature.tabletop.contextMenu.altitudeZero'),
        action: () => {
          if (target.altitude === 0 && (options.keepPosZ || target.posZ === 0)) return;
          target.altitude = 0;
          if (!options.keepPosZ) target.posZ = 0;
          SoundEffect.play(PresetSound.sweep);
        },
        altitudeHandle: target,
      },
      buildToggleAction(
        target.isAltitudeIndicate,
        (next) => (target.isAltitudeIndicate = next),
        {
          on: t('feature.tabletop.contextMenu.altitudeShowOn'),
          off: t('feature.tabletop.contextMenu.altitudeShowOff'),
        },
        options.onChanged
      ),
      ...(options.extraActions ?? []),
    ],
  };
}

/**
 * The height entries of {@link buildAltitudeAction} for several things at once: setting every one
 * back to the floor, and showing its height or not for all of them (see {@link buildBulkToggleAction}).
 */
export function buildBulkAltitudeAction(
  targets: readonly TabletopObject[],
  t: TranslateFn,
  options: Pick<AltitudeActionOptions, 'onChanged' | 'extraActions'> = {}
): ContextMenuAction {
  return {
    name: t('feature.tabletop.contextMenu.altitudeSetting'),
    action: undefined,
    subActions: [
      {
        name: t('feature.tabletop.contextMenu.altitudeZero'),
        action: () => {
          const raised = targets.filter((target) => target.altitude !== 0 || target.posZ !== 0);
          if (raised.length === 0) return;
          for (const target of raised) {
            target.altitude = 0;
            target.posZ = 0;
          }
          SoundEffect.play(PresetSound.sweep);
        },
      },
      buildBulkToggleAction(
        targets,
        (target) => target.isAltitudeIndicate,
        (target, next) => (target.isAltitudeIndicate = next),
        {
          on: t('feature.tabletop.contextMenu.altitudeShowOn'),
          off: t('feature.tabletop.contextMenu.altitudeShowOff'),
        },
        { onChanged: options.onChanged }
      ),
      ...(options.extraActions ?? []),
    ],
  };
}

export interface CopyActionOptions<T extends TabletopObject> {
  readonly sound?: string;
  readonly afterClone?: (clone: T) => void;
}

/** A copy of a piece, put down one cell along from it and hung where the original hangs. */
export function copyBeside<T extends TabletopObject>(obj: T, gridSize: number, afterClone?: (clone: T) => void): T {
  const copy = obj.clone();
  if (copy.location) {
    copy.location.x += gridSize;
    copy.location.y += gridSize;
  }
  afterClone?.(copy);
  // A copy is built from the original's own xml, which says nothing of what it hangs from.
  // Anything the table keeps as a child of its own is nowhere until it is hung there too.
  obj.parent?.appendChild(copy);
  copy.update();
  copyPartsAlong(obj, copy);
  return copy;
}

/**
 * Copies the parts that stand with a piece onto its copy, so a creature of many parts is copied whole
 * rather than as a body alone. Nothing for anything else.
 *
 * Each part's copy is set where the part stood against the piece and put where the copy is, stood on
 * it where it comes there from somewhere else, as from the graveyard a copy is set out from. It is put
 * there before the next part is copied: the numbering a copy is named by passes over the graveyard, so
 * parts of one name left there until all were copied would take the same number.
 */
export function copyPartsAlong(original: TabletopObject, copy: TabletopObject): void {
  if (!(original instanceof GameCharacter) || !(copy instanceof GameCharacter)) return;
  for (const part of original.partsAlong()) {
    const partCopy = part.clone();
    partCopy.ridingOn = copy.identifier;
    partCopy.location.x = copy.location.x + (part.location.x - original.location.x);
    partCopy.location.y = copy.location.y + (part.location.y - original.location.y);
    part.parent?.appendChild(partCopy);
    partCopy.setLocation(copy.location.name);
  }
}

/**
 * The copy entry for a piece, which puts a copy down one cell along and plays a sound, the
 * piece-put sound unless told otherwise. It is greyed out for a piece a room server withholds part
 * of from this user, whose copy would carry the withheld shape to everyone, and marked with the piece
 * it copies and with the thing it makes, so that a menu offers it only to a reader who may handle that
 * and may make things (`ContextMenuAction.writes`, `ContextMenuAction.makes`).
 */
export function buildCopyAction<T extends TabletopObject>(
  obj: T,
  gridSize: number,
  t: TranslateFn,
  options: CopyActionOptions<T> = {}
): ContextMenuAction {
  const { sound = PresetSound.piecePut, afterClone } = options;
  return {
    name: t('feature.tabletop.contextMenu.copy'),
    enabled: !isWithheldHere(obj),
    writes: obj,
    makes: 'thing',
    action: () => {
      copyBeside(obj, gridSize, afterClone);
      SoundEffect.play(sound);
    },
  };
}

/**
 * The delete entry for a piece, which takes it off the table and plays the sweep, marked with the
 * piece, so that a menu offers it only to a reader who may handle that (`ContextMenuAction.writes`).
 */
export function buildDeleteAction(obj: TabletopObject, t: TranslateFn): ContextMenuAction {
  return {
    name: t('feature.tabletop.contextMenu.delete'),
    writes: obj,
    action: () => {
      obj.destroy();
      SoundEffect.play(PresetSound.sweep);
    },
  };
}
