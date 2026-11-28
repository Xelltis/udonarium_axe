import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ToolbarFoldService } from '@axe/application/ui/toolbar-fold.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { PlaceDockComponent } from '@axe/features/tabletop/place-dock/place-dock.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';

describe('PlaceDockComponent', () => {
  let fixture: ComponentFixture<PlaceDockComponent>;
  let root: HTMLElement;

  beforeEach(async () => {
    localStorage.removeItem(STORAGE_KEYS.toolbars);
    await TestBed.configureTestingModule({
      imports: [PlaceDockComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    fixture = TestBed.createComponent(PlaceDockComponent);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    localStorage.removeItem(STORAGE_KEYS.toolbars);
  });

  it('shows its tiles under its title, and marks itself for the light on a place', () => {
    const dock = root.querySelector('[data-testid="place-dock"]')!;

    expect(dock.textContent).toContain('置く');
    expect(dock.querySelector('place-tiles')).not.toBeNull();
    expect(dock.getAttribute('data-spot')).toBe('dock');
  });

  it('is a tool of the table, which gives the focus back to the page once the pointer has pressed it', () => {
    const tool = fixture.debugElement.query(By.directive(TableToolDirective));

    expect((tool.nativeElement as HTMLElement).dataset['testid']).toBe('place-dock');
  });

  it('folds down to its title and opens again, remembered with the toolbars', () => {
    const fold = () => root.querySelector<HTMLButtonElement>('[data-testid="place-dock-fold"]')!;

    fold().click();
    fixture.detectChanges();

    expect(root.querySelector('place-tiles')).toBeNull();
    expect(TestBed.inject(ToolbarFoldService).isFolded('dock')).toBe(true);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.toolbars) ?? '{}')).toMatchObject({ dock: true });

    fold().click();
    fixture.detectChanges();

    expect(root.querySelector('place-tiles')).not.toBeNull();
  });
});
