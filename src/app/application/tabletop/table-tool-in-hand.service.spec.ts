import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CardTargetService } from '@axe/application/card/card-target.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { GroundBrushService } from '@axe/application/tabletop/ground-brush.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { TableToolInHandService } from '@axe/application/tabletop/table-tool-in-hand.service';

describe('TableToolInHandService', () => {
  const ruler = signal(false);
  const brush = signal(false);
  const mayShape = signal(true);
  const placing = signal<object | null>(null);
  const planning = signal(false);
  const aiming = signal(false);
  const pointing = signal(false);

  beforeEach(() => {
    for (const one of [ruler, brush, planning, aiming, pointing]) one.set(false);
    mayShape.set(true);
    placing.set(null);
    TestBed.configureTestingModule({
      providers: [
        { provide: RulerService, useValue: { inHand: ruler } },
        { provide: GroundBrushService, useValue: { active: brush } },
        { provide: RolePermissionService, useValue: { canEditShared: mayShape } },
        { provide: PlacingService, useValue: { armed: placing } },
        { provide: MovePlannerService, useValue: { isPlanning: planning } },
        { provide: EffectTargetingService, useValue: { isPicking: aiming } },
        { provide: CardTargetService, useValue: { isPicking: pointing } },
      ],
    });
  });

  it('has none in hand while none is taken up', () => {
    expect(TestBed.inject(TableToolInHandService).isInHand()).toBe(false);
  });

  it.each([
    ['the ruler', () => ruler.set(true)],
    ['the brush of the ground', () => brush.set(true)],
    ['a thing to put down', () => placing.set({})],
    ['a move being worked out', () => planning.set(true)],
    ['an effect picking its targets', () => aiming.set(true)],
    ['a card picking its target', () => pointing.set(true)],
  ])('has %s in hand', (_, takeUp) => {
    const { isInHand } = TestBed.inject(TableToolInHandService);
    expect(isInHand()).toBe(false);
    takeUp();
    expect(isInHand()).toBe(true);
  });

  it('has no brush in hand for a seat that may not shape the ground', () => {
    brush.set(true);
    mayShape.set(false);
    expect(TestBed.inject(TableToolInHandService).isInHand()).toBe(false);
  });
});
