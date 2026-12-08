import { afterNextRender, DestroyRef, effect, ElementRef, inject, Signal, WritableSignal } from '@angular/core';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { PieceFootprint } from '@axe/application/ui/tabletop-overlap.service';
import { GridSnapStyle } from '@axe/domain/tabletop/game-table';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { InputHandler } from '@axe/ui/directives/input-handler';
import { MovableOption } from '@axe/ui/directives/movable.directive';
import { RotableOption, RotableTabletopObject, TurnAbout } from '@axe/ui/directives/rotable.directive';
import { DoubleTap } from '@axe/ui/tabletop/double-tap';

export interface MovableSetup<T extends TabletopObject> {
  readonly target: Signal<T | null | undefined>;
  readonly collideLayers?: readonly string[];
  readonly snapStyle?: GridSnapStyle | ((t: T) => GridSnapStyle | undefined);
  readonly snapOrigin?: (t: T) => { x: number; y: number } | undefined;
  /** Where the piece goes when snapped from a place, ahead of the table's own snap; see {@link MovableOption}. */
  readonly snapToSquare?: (t: T, at: { x: number; y: number }) => { x: number; y: number } | null;
  readonly layerName?: string;
  /** How much of its face the piece covers; see {@link MovableOption}. */
  readonly footprint?: (t: T) => PieceFootprint;
  /** Whether the piece is put down wherever it is let go, off the table's grid; see `MovableOption.freeOfGrid`. */
  readonly freeOfGrid?: (t: T) => boolean;
  /** Where the piece turns about, for one that does not turn about its middle; see {@link RotableOption}. */
  readonly turnsAbout?: (t: T) => TurnAbout | null;
  /** Whether the piece lies on the floor alone; see `MovableOption.floorOnly`. */
  readonly floorOnly?: boolean;
}

function applyMovableOption<T extends TabletopObject>(
  signal: WritableSignal<MovableOption>,
  piece: T,
  opts: MovableSetup<T>
): void {
  const snapStyle = typeof opts.snapStyle === 'function' ? opts.snapStyle(piece) : opts.snapStyle;
  const snapOrigin = opts.snapOrigin?.(piece);
  signal.set({
    tabletopObject: piece,
    collideLayers: opts.collideLayers ? [...opts.collideLayers] : undefined,
    snapStyle,
    snapOrigin,
    snapToSquare: opts.snapToSquare ? (at) => opts.snapToSquare!(piece, at) : undefined,
    layerName: opts.layerName,
    footprint: opts.footprint ? () => opts.footprint!(piece) : undefined,
    freeOfGrid: opts.freeOfGrid ? () => opts.freeOfGrid!(piece) : undefined,
    floorOnly: opts.floorOnly,
  });
}

/**
 * Keeps a piece component's movable option in step with the piece it shows.
 *
 * Must be called in an injection context, since it registers an effect. Nothing is written
 * while there is no piece.
 */
export function setupMovableForPiece<T extends TabletopObject>(
  ctx: { readonly movableOption: WritableSignal<MovableOption> },
  opts: MovableSetup<T>
): void {
  effect(() => {
    const piece = opts.target();
    if (piece == null) return;
    applyMovableOption(ctx.movableOption, piece, opts);
  });
}

/**
 * Keeps a piece component's movable and rotable options in step with the piece it shows.
 *
 * Must be called in an injection context, since it registers an effect. Nothing is written
 * while there is no piece.
 */
export function setupMovableRotableForPiece<T extends RotableTabletopObject>(
  ctx: {
    readonly movableOption: WritableSignal<MovableOption>;
    readonly rotableOption: WritableSignal<RotableOption>;
  },
  opts: MovableSetup<T>
): void {
  const pieces = inject(TablePiecesService);
  effect(() => {
    const piece = opts.target();
    if (piece == null) return;
    applyMovableOption(ctx.movableOption, piece, opts);
    ctx.rotableOption.set({
      tabletopObject: piece,
      turnsAbout: () => (opts.turnsAbout ? opts.turnsAbout(piece) : pieces.turnAboutOf(piece)),
    });
  });
}

export interface InputHandlerSetup {
  readonly elementRef: ElementRef<HTMLElement>;
  readonly destroyRef: DestroyRef;
  readonly onStart?: (e: MouseEvent | TouchEvent) => void;
  readonly onMove?: (e: MouseEvent | TouchEvent) => void;
  readonly onEnd?: (e: MouseEvent | TouchEvent) => void;
}

export interface InputHandlerRef {
  current: InputHandler | null;
}

/**
 * Attaches an input handler to a component's host after its first render and destroys it with
 * the component.
 *
 * The returned reference holds nothing until that render, and nothing again once destroyed.
 */
export function setupInputHandler(opts: InputHandlerSetup): InputHandlerRef {
  const ref: InputHandlerRef = { current: null };
  afterNextRender(() => {
    const handler = new InputHandler(opts.elementRef.nativeElement);
    if (opts.onStart) handler.onStart = opts.onStart;
    if (opts.onMove) handler.onMove = opts.onMove;
    if (opts.onEnd) handler.onEnd = opts.onEnd;
    ref.current = handler;
  });
  opts.destroyRef.onDestroy(() => {
    ref.current?.destroy();
    ref.current = null;
  });
  return ref;
}

export interface DoubleTapSetup extends InputHandlerSetup {
  /** Runs on a second tap that landed where the first did. */
  readonly onDoubleTap: () => void;
}

export interface DoubleTapRef {
  /** The piece's input handler, which holds nothing before the first render or once destroyed. */
  readonly input: InputHandlerRef;
  /** Counts a press on the piece towards a double tap. */
  press(event: MouseEvent | TouchEvent): void;
}

/**
 * Attaches an input handler to a piece and watches the presses handed to `press` for a double tap.
 *
 * A second tap that strayed from the first runs nothing, and a tap still waited on is forgotten
 * with the component. With a finger, the second tap acts when it lifts.
 */
export function setupDoubleTap(opts: DoubleTapSetup): DoubleTapRef {
  const input = setupInputHandler(opts);
  const doubleTap = new DoubleTap(() => input.current);
  opts.destroyRef.onDestroy(() => doubleTap.cancel());
  return {
    input,
    press: (event) =>
      doubleTap.handle(event, () => {
        doubleTap.cancel();
        if (doubleTap.isInPlace()) opts.onDoubleTap();
      }),
  };
}
