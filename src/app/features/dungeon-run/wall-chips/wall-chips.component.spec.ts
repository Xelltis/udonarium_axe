import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { HandWallService, type WallSpared, type WallStage } from '@axe/application/adventure/hand-wall.service';
import type { WallChoices, WallLifted } from '@axe/domain/rules5e/wall-hand';
import type { WallSide } from '@axe/domain/rules5e/walls';
import { WallChipsComponent } from '@axe/features/dungeon-run/wall-chips/wall-chips.component';
import { ADVENTURE_PROVIDERS } from '@axe/testing/adventure-room';

const PLAIN: WallChoices = {
  sides: [],
  isGate: false,
  lies: false,
  slopes: false,
  hangs: false,
  highest: 0,
  spares: false,
  isRound: false,
  turns: false,
};

describe('WallChipsComponent', () => {
  let fixture: ComponentFixture<WallChipsComponent>;
  const walls = {
    choices: signal<WallChoices | null>(null),
    side: signal<WallSide | null>(null),
    isFlat: signal(false),
    isRamp: signal(false),
    aloft: signal<string | null>(null),
    isHung: signal(false),
    up: signal(0),
    lifting: signal<readonly WallLifted[]>([]),
    stage: signal<WallStage | null>('start'),
    spared: signal<readonly WallSpared[]>([]),
    mayUndo: signal(false),
    turnTo: vi.fn(),
    layFlat: vi.fn(),
    slope: vi.fn(),
    hang: vi.fn(),
    raise: vi.fn(),
    lift: vi.fn(),
    press: vi.fn(),
    spare: vi.fn(),
    undo: vi.fn(),
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [WallChipsComponent],
      providers: [...ADVENTURE_PROVIDERS, { provide: HandWallService, useValue: walls }],
    });
    vi.clearAllMocks();
    walls.stage.set('start');
    walls.side.set(null);
    walls.isFlat.set(false);
    walls.isRamp.set(false);
    walls.aloft.set(null);
    walls.isHung.set(false);
    walls.up.set(0);
    walls.lifting.set([]);
    walls.mayUndo.set(false);
    walls.spared.set([]);
  });

  function shown(choices: Partial<WallChoices> | null): void {
    walls.choices.set(choices && { ...PLAIN, ...choices });
    fixture = TestBed.createComponent(WallChipsComponent);
    fixture.componentRef.setInput('nameOf', (who: string) => `<${who}>`);
    fixture.detectChanges();
  }

  const host = () => fixture.nativeElement as HTMLElement;
  const found = (id: string) => host().querySelector<HTMLButtonElement>(`[data-testid="turn-hand-wall-${id}"]`);
  const ids = () => [...host().querySelectorAll('button')].map((one) => one.dataset['testid']?.slice(15));

  it('lays out nothing for a wall alike on both sides, and nothing while none is laid', () => {
    shown({});
    expect(ids()).toEqual([]);
    walls.choices.set(null);
    fixture.detectChanges();
    expect(host().textContent!.trim()).toBe('');
  });

  it('has the side it burns on turned to the one pressed, the one it burns on pressed to no end', () => {
    walls.side.set('left');
    shown({ sides: ['left', 'right'] });
    expect(ids()).toEqual(['left', 'right']);
    expect([found('left')!, found('right')!].map((one) => one.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    found('left')!.click();
    found('right')!.click();
    expect(walls.turnTo.mock.calls).toEqual([['right']]);
  });

  it('takes one that floats up and down by five feet, from the floor as high as it may go', () => {
    shown({ highest: 10 });
    const told = () => [found('lower')!.disabled, found('up')!.textContent!.trim(), found('higher')!.disabled];
    expect(told()).toEqual([true, '床から', false]);
    found('higher')!.click();
    expect(walls.raise.mock.calls).toEqual([[5]]);
    walls.up.set(5);
    fixture.detectChanges();
    expect(told()).toEqual([false, '5フィート', false]);
    found('lower')!.click();
    expect(walls.raise.mock.calls).toEqual([[5], [-5]]);
    walls.up.set(10);
    fixture.detectChanges();
    expect(told()).toEqual([false, '10フィート', true]);
    shown({ highest: 0 });
    expect(found('higher')).toBeNull();
  });

  it('asks of each one a wall hung flat cuts to which side of it that one goes', () => {
    walls.lifting.set([{ who: 'ogre', offers: ['over', 'under'] }]);
    shown({ highest: 10 });
    const group = found('lift-ogre')!;
    expect(group.textContent).toContain('<ogre>');
    const [under, over] = [found('lift-under')!, found('lift-over')!];
    expect([under, over].map((one) => one.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
    over.click();
    under.click();
    expect(walls.lift.mock.calls).toEqual([['ogre', 'under']]);
  });

  it('calls the side of a gate its front', () => {
    walls.side.set('left');
    shown({ sides: ['left', 'right'], isGate: true });
    expect(host().querySelector('[role="group"]')!.getAttribute('aria-label')).toBe('表の側');
  });

  it('leaves out the front of a gate that lies flat, which is gone into from all about it', () => {
    walls.side.set('left');
    walls.isFlat.set(true);
    shown({ sides: ['left', 'right'], isGate: true, lies: true });
    expect(ids()).toEqual(['upright', 'flat']);
  });

  it('has a globe begun under somebody up in the air hung about them, or laid on the ground', () => {
    shown({ isRound: true, hangs: true });
    expect(ids()).toEqual([]);
    walls.aloft.set('G');
    walls.isHung.set(true);
    fixture.detectChanges();
    expect(ids()).toEqual(['aloft', 'grounded']);
    expect(host().querySelector('[role="group"]')!.getAttribute('aria-label')).toBe('球の中心');
    found('aloft')!.click();
    found('grounded')!.click();
    expect(walls.hang.mock.calls).toEqual([[false]]);
  });

  it('lays one flat that may lie so', () => {
    shown({ lies: true });
    expect(ids()).toEqual(['upright', 'flat']);
    found('flat')!.click();
    expect(walls.layFlat.mock.calls).toEqual([[true]]);
  });

  it('lays one of stone as a ramp where there is a pit for it, neither upright nor flat then', () => {
    shown({ lies: true, slopes: true });
    expect(ids()).toEqual(['upright', 'flat', 'ramp']);
    found('ramp')!.click();
    expect(walls.slope).toHaveBeenCalledTimes(1);
    walls.isRamp.set(true);
    fixture.detectChanges();
    const pressed = ['upright', 'flat', 'ramp'].map((id) => found(id)!.getAttribute('aria-pressed'));
    expect(pressed).toEqual(['false', 'false', 'true']);
    found('upright')!.click();
    expect(walls.layFlat.mock.calls).toEqual([[false]]);
  });

  it('has those it lets by picked by name, a foe among them only once it is let by', () => {
    const friend = { who: 'b', isFriend: true, isOn: true };
    walls.spared.set([friend, { who: 'G', isFriend: false, isOn: false }]);
    shown({ spares: true });
    expect(ids()).toEqual(['spares']);
    expect(found('spares')!.textContent).toContain('1');
    found('spares')!.click();
    expect(walls.spare.mock.calls).toEqual([[true]]);
    walls.stage.set('spare');
    fixture.detectChanges();
    expect(ids()).toEqual(['spares', 'spare-b']);
    walls.spared.set([friend, { who: 'G', isFriend: false, isOn: true }]);
    fixture.detectChanges();
    expect(found('spare-G')!.textContent).toContain('<G>');
    found('spare-G')!.click();
    expect(walls.press.mock.calls).toEqual([[{ who: 'G', cell: null }]]);
  });

  it('takes back what was pressed last, once anything has been', () => {
    shown({});
    expect(found('undo')).toBeNull();
    walls.mayUndo.set(true);
    fixture.detectChanges();
    found('undo')!.click();
    expect(walls.undo).toHaveBeenCalledTimes(1);
  });
});
