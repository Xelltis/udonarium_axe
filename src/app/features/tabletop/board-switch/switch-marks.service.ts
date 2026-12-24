import { computed, inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { FaintConcealedService } from '@axe/application/tabletop/faint-concealed.service';
import { StandingGroundService } from '@axe/application/tabletop/standing-ground.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { EffectField } from '@axe/domain/effect/effect-field';
import { BlockFacePlane, blockFacePlanes } from '@axe/domain/tabletop/board-switch/block-face';
import { BoardSwitch, switchOf } from '@axe/domain/tabletop/board-switch/board-switch';
import { WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import {
  concealedMarkMiddleOf,
  hostStandsOn,
  switchHostMiddleOf,
  switchHostNameOf,
} from '@axe/domain/tabletop/board-switch/switch-host';
import { GridType } from '@axe/domain/tabletop/game-table';
import { PickPrism } from '@axe/domain/tabletop/pick/pick-geometry';
import { RangeArea } from '@axe/domain/tabletop/range';
import type { Vec3 } from '@axe/domain/tabletop/surface-space';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { BlockFaceService } from '@axe/features/tabletop/board-switch/block-face.service';

/** The master's mark of one switch: what it is called, and whether it is spent or stopped. */
export interface SwitchMark {
  /** The switch it marks. */
  readonly id: string;
  readonly label: string;
  /** Whether the switch does nothing now: pressed once where it works once, or stopped. */
  readonly faded: boolean;
}

/** The mark of a switch on a face of a block, and the face where the block stands now. */
export interface FaceMark extends SwitchMark {
  readonly face: BlockFacePlane;
}

/** The marks over one thing carrying a switch. */
export interface HostMarks {
  /** The thing carrying them. */
  readonly owner: string;
  /** The mark of the switch on the whole thing, hung under it, or none. */
  readonly whole: SwitchMark | null;
  /** The marks of the switches on the faces of a block, its top's first and then its sides'. */
  readonly faces: readonly FaceMark[];
  /**
   * For a thing the table draws no box round, as an effect left standing or the air over the table,
   * the middle of it to hang its mark at; none for the rest, whose mark hangs under the box.
   */
  readonly middle: Vec3 | null;
}

/**
 * The mark of a thing put out of sight that is drawn by no shape of its own, as a range standing up
 * off the table, a ruler, an effect left standing or a stretch of the air over the table is: shown
 * faint at its middle to a seat that draws what is out of sight faint (`FaintConcealedService`).
 */
export interface FaintMark {
  /** The thing put out of sight. */
  readonly owner: string;
  /** The mark of the switch on the whole of it, or one that names it where it carries none. */
  readonly mark: SwitchMark;
  /** Whether it carries a switch on the whole of it that a click on the mark presses. */
  readonly pressable: boolean;
  /** Where the mark hangs, in table pixels. */
  readonly middle: Vec3;
}

/**
 * The marks the master is shown over everything on the table in view carrying a switch, and over
 * each face of a block carrying one, unless the master hid them (`BoardSwitchService.marksShown`).
 *
 * A mark is the switch's label with the face it is on, faded where the switch does nothing now.
 * Painted ground is left out, since the label of its switch is already written across it.
 */
@Injectable({ providedIn: 'root' })
export class SwitchMarksService {
  private readonly switches = inject(BoardSwitchService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly tabletop = inject(TabletopService);
  private readonly pick = inject(TablePickService);
  private readonly ground = inject(StandingGroundService);
  private readonly blockFaces = inject(BlockFaceService);
  private readonly faint = inject(FaintConcealedService);
  private readonly pieces = inject(TablePiecesService);
  private readonly t = inject(TRANSLATE_FN);

  readonly marks = computed<readonly HostMarks[]>(() => {
    if (!this.switches.marksShown()) return [];
    this.objectChange.collectionOf(BoardSwitch.aliasName)();
    const table = this.tabletop.currentTableFields();
    const held = new Map<TabletopObject, BoardSwitch[]>();
    for (const each of this.objectStore.getObjects<BoardSwitch>(BoardSwitch.aliasName)) {
      this.objectChange.versionOf(each.identifier)();
      const host = each.parent;
      if (each.retired || !(host instanceof TabletopObject)) continue;
      this.objectChange.versionOf(host.identifier)();
      if (!hostStandsOn(host, table)) continue;
      held.set(host, [...(held.get(host) ?? []), each]);
    }
    if (held.size < 1) return [];
    this.ground.surface();
    return [...held].map(([host, switches]) => this.marksOf(host, switches, table.gridSize, table.gridType));
  });

  /**
   * The marks of the things put out of sight that this seat shows faint and that are drawn by no shape
   * of their own (see {@link FaintMark}), whether or not the master hid the marks of switches.
   */
  readonly faintMarks = computed<readonly FaintMark[]>(() => {
    const things = [
      ...this.faint.ranges().filter((range) => this.standsUp(range)),
      ...this.faint.rulers(),
      ...this.faint.effects(),
      ...this.faint.ambiences(),
    ];
    if (things.length < 1) return [];
    this.objectChange.collectionOf(BoardSwitch.aliasName)();
    const { gridSize } = this.tabletop.currentTableFields();
    return things.map((thing) => {
      this.objectChange.versionOf(thing.identifier)();
      const held = switchOf(thing);
      const whole = held && !held.retired ? held : null;
      const named = switchHostNameOf(thing).trim() || this.t('feature.boardSwitch.faintMark');
      return {
        owner: thing.identifier,
        mark: whole ? this.markOf(whole) : { id: `${thing.identifier}#faint`, label: named, faded: false },
        pressable: whole?.isPressable ?? false,
        middle: concealedMarkMiddleOf(thing, gridSize),
      };
    });
  });

  /** Whether a range stands up off the table where it stands, drawn as a solid rather than flat. */
  private standsUp(range: RangeArea): boolean {
    return range.isSolid && this.pieces.footOf(range).surface === 'floor';
  }

  private marksOf(
    host: TabletopObject,
    switches: readonly BoardSwitch[],
    gridSize: number,
    gridType: GridType
  ): HostMarks {
    const wholeSwitch = switches.find((each) => each.faceName === WHOLE_SWITCH_FACE);
    const onFaces = switches.filter((each) => each.faceName !== WHOLE_SWITCH_FACE);
    const solid = onFaces.length > 0 && host instanceof Terrain ? this.solidOf(host) : null;
    const planes = solid && host instanceof Terrain ? blockFacePlanes(host, gridSize, gridType, solid) : null;
    const faces: FaceMark[] = [];
    for (const [name, face] of planes ?? []) {
      for (const each of onFaces.filter((held) => held.faceName === name))
        faces.push({ ...this.markOf(each), label: this.blockFaces.withFace(this.switches.labelOf(each), name), face });
    }
    const boxless = host instanceof EffectField || host instanceof TableAmbience;
    return {
      owner: host.identifier,
      whole: wholeSwitch ? this.markOf(wholeSwitch) : null,
      faces,
      middle: boxless ? switchHostMiddleOf(host, gridSize) : null,
    };
  }

  private markOf(held: BoardSwitch): SwitchMark {
    const spent = held.def.repeat === 'once' && Boolean(held.spent);
    return { id: held.identifier, label: this.switches.labelOf(held), faded: spent || held.isDisabled };
  }

  /** The solid a block makes where it stands now, as the table picks it; none for one it does not pick. */
  private solidOf(terrain: Terrain): PickPrism | null {
    const shape = this.pick.targetsOf(new Set([terrain.identifier]))[0]?.shapes[0];
    return shape?.kind === 'prism' ? shape : null;
  }
}
