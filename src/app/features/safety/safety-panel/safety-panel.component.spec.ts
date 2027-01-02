import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { SafetyLine } from '@axe/domain/safety/safety-line';
import { SafetyPanelComponent } from '@axe/features/safety/safety-panel/safety-panel.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SafetyPanelComponent', () => {
  let fixture: ComponentFixture<SafetyPanelComponent>;

  const shown = <T extends HTMLElement>(testId: string): T =>
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);
  const write = async (words: string): Promise<void> => {
    const field = shown<HTMLInputElement>('safety-words');
    field.value = words;
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const lines = (): [string, string][] =>
    ObjectStore.instance.getObjects(SafetyLine).map(({ words, treated }) => [words, treated]);

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SafetyPanelComponent], providers: TEST_PROVIDERS })
      .overrideProvider(RolePermissionService, {
        useValue: { isGameMaster: () => true, canEditTabletop: () => true },
      })
      .compileComponents();
    fixture = TestBed.createComponent(SafetyPanelComponent);
    await fixture.whenStable();
  });

  afterEach(() => {
    for (const line of ObjectStore.instance.getObjects(SafetyLine)) ObjectStore.instance.remove(line);
    ObjectStore.instance.clearDeleteHistory();
  });

  it('writes what was written down as it is pressed to be treated, and leaves it out on Enter', async () => {
    await write('insects');
    shown('safety-add-avoid').click();
    await fixture.whenStable();
    expect(shown<HTMLInputElement>('safety-words').value).toBe('');
    await write('blood');
    shown('safety-add-veil').click();
    await write('drowning');
    fixture.nativeElement.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));

    expect(lines()).toEqual([
      ['insects', 'avoid'],
      ['blood', 'veil'],
      ['drowning', 'avoid'],
    ]);
  });

  it('offers neither way while nothing is written', () => {
    const ways = ['avoid', 'veil'].map((one) => shown<HTMLButtonElement>(`safety-add-${one}`).disabled);
    expect(ways).toEqual([true, true]);
  });
});
