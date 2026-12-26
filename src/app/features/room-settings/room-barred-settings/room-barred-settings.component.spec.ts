import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type BarredMember, ExpelService } from '@axe/application/lobby/expel.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { RoomBarredSettingsComponent } from '@axe/features/room-settings/room-barred-settings/room-barred-settings.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('RoomBarredSettingsComponent', () => {
  it('lists those kept out to the game master alone, each to be let back in', async () => {
    const barred = signal<readonly BarredMember[]>([]);
    const admit = vi.fn<(member: BarredMember) => void>();
    const isMaster = signal(true);
    TestBed.configureTestingModule({
      imports: [RoomBarredSettingsComponent],
      providers: [...TEST_PROVIDERS, { provide: ExpelService, useValue: { barred, admit } }],
    });
    vi.spyOn(TestBed.inject(RolePermissionService), 'isGameMaster').mockImplementation(() => isMaster());
    const fixture = TestBed.createComponent(RoomBarredSettingsComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.textContent?.trim()).toBe('');

    const member = { key: 'a', name: '通りすがり', barredAt: 0 };
    barred.set([member]);
    await fixture.whenStable();
    expect(root.textContent).toContain('通りすがり');
    root.querySelector<HTMLButtonElement>('[data-testid="room-barred-admit"]')!.click();
    expect(admit).toHaveBeenCalledWith(member);

    isMaster.set(false);
    await fixture.whenStable();
    expect(root.textContent?.trim()).toBe('');
    vi.restoreAllMocks();
  });
});
