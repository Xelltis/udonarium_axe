import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { SafetyService } from '@axe/application/safety/safety.service';
import { SafetyButtonComponent, standing } from '@axe/features/safety/safety-button/safety-button.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SafetyButtonComponent', () => {
  let fixture: ComponentFixture<SafetyButtonComponent>;
  let safety: SafetyService;

  const shown = (testId: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SafetyButtonComponent], providers: TEST_PROVIDERS })
      .overrideProvider(RolePermissionService, {
        useValue: { isGameMaster: () => true, canEditTabletop: () => true },
      })
      .compileComponents();
    safety = TestBed.inject(SafetyService);
    fixture = TestBed.createComponent(SafetyButtonComponent);
    await fixture.whenStable();
  });

  it('offers the three signals and says that no name goes with them, with no way to go on while nothing is stopped', () => {
    expect(['stop', 'soften', 'rest'].map((one) => shown(`safety-give-${one}`) !== null)).toEqual([true, true, true]);
    expect([shown('safety-stopped'), shown('safety-resume-later')]).toEqual([null, null]);
  });

  it('says so while the table is stopped, with the way to go on beside it for whoever may have it do so', async () => {
    const resume = vi.spyOn(safety, 'resume').mockReturnValue(undefined);
    safety.isStopped.set(true);
    await fixture.whenStable();
    expect(shown('safety-stopped')).not.toBeNull();
    expect(shown('safety')!.hasAttribute('data-stopped')).toBe(true);
    shown('safety-resume-later')!.click();
    expect(resume).toHaveBeenCalledTimes(1);

    fixture.destroy();
    fixture = TestBed.createComponent(SafetyButtonComponent);
    vi.spyOn(safety, 'mayResume').mockReturnValue(false);
    await fixture.whenStable();
    expect([shown('safety-stopped') !== null, shown('safety-resume-later')]).toEqual([true, null]);
  });

  it('starts over the switch of the ways to look at the table, and clear of the dock of things to place on a low one', () => {
    const element = { offsetWidth: 108, offsetHeight: 44 } as HTMLElement;
    const range = (width: number, height: number) => ({ left: 0, top: 0, right: width, bottom: height, width, height });
    const at = (width: number, height: number) => standing(element, range(width, height) as never);

    expect(at(1440, 900)).toEqual({ left: 1440 - 108 - 8, top: 900 - 44 - 62 });
    expect(at(1366, 700)).toEqual({ left: 1366 - 108 - 164, top: 700 - 44 - 62 });
    expect(at(390, 800)).toEqual({ left: 390 - 108 - 8, top: 800 * 0.42 });
  });
});
