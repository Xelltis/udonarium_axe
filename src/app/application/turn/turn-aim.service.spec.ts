import { TestBed } from '@angular/core/testing';
import { type TurnAiming, TurnAimService } from '@axe/application/turn/turn-aim.service';

describe('TurnAimService', () => {
  it('holds what somebody is being chosen for until it is taken back', () => {
    const aims = TestBed.inject(TurnAimService);
    const aiming: TurnAiming = { targets: new Map(), press: () => undefined, point: () => undefined };
    expect(aims.aiming()).toBeNull();
    aims.set(aiming);
    expect(aims.aiming()).toBe(aiming);
    aims.set(null);
    expect(aims.aiming()).toBeNull();
  });

  it('holds whose faces there are, and is the same for as long as they are', () => {
    const aims = TestBed.inject(TurnAimService);
    expect(aims.faces().size).toBe(0);
    aims.showFaces(['a', 'b']);
    const held = aims.faces();
    aims.showFaces(['b', 'a', 'b']);
    expect(aims.faces()).toBe(held);
    aims.showFaces(['b']);
    expect([...aims.faces()]).toEqual(['b']);
  });
});
