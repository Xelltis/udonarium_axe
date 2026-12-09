import { TestBed } from '@angular/core/testing';
import { CharacterImportService } from '@axe/application/character/character-import.service';
import { IMPORT_DATA_TYPES, IMPORT_SOURCES } from '@axe/domain/character/import/import-capability';
import { ImportCharacterComponent } from '@axe/features/character/import-character/import-character.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

describe('ImportCharacterComponent', () => {
  function render(): HTMLElement {
    TestBed.configureTestingModule({
      imports: [ImportCharacterComponent],
      providers: [...TEST_PROVIDERS, provideTranslocoTesting(), { provide: CharacterImportService, useValue: {} }],
    });
    const fixture = TestBed.createComponent(ImportCharacterComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('lists, for a panel too narrow for the table, what every service brings in, as the table does', () => {
    const host = render();
    const list = host.querySelector('[data-testid="import-capability-list"]')!;
    const table = host.querySelector('table')!;

    expect(list.querySelectorAll('dt')).toHaveLength(IMPORT_SOURCES.length);
    for (const entries of list.querySelectorAll('dd')) {
      expect(entries.querySelectorAll('span')).toHaveLength(IMPORT_DATA_TYPES.length);
    }
    expect(list.querySelectorAll('dd span')).toHaveLength(table.querySelectorAll('td').length);
  });
});
