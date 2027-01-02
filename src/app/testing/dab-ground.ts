import { TestBed } from '@angular/core/testing';
import { dabGround } from '@axe/application/tabletop/ground-stroke.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import type { GroundDab } from '@axe/domain/tabletop/ground/ground-brush';
import type { GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';

/** Lays a dab of the brush on the ground of the table in view, as the band of the brush does. */
export function dabGroundInView(dab: GroundDab): GroundChunkData[] {
  return dabGround(TestBed.inject(TabletopService).currentTable, dab);
}
