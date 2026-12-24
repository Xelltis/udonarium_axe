import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import type { BattlefieldTownStyleId } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import {
  BATTLEFIELD_COMPOSITION_IDS,
  BATTLEFIELD_COMPOSITIONS,
  type BattlefieldMakeup,
} from '@axe/domain/tabletop/battlefield/battlefield-request';
import { BattlefieldMakeupComponent } from '@axe/features/dungeon-generator/battlefield-makeup.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

@Component({
  selector: 'test-makeup-host',
  template: '<battlefield-makeup [(makeup)]="makeup" [(townStyle)]="townStyle" />',
  imports: [BattlefieldMakeupComponent],
})
class MakeupHostComponent {
  readonly makeup = signal<BattlefieldMakeup>(BATTLEFIELD_COMPOSITIONS.coast);
  readonly townStyle = signal<BattlefieldTownStyleId>('tiled');
}

describe('BattlefieldMakeupComponent', () => {
  let fixture: ComponentFixture<MakeupHostComponent>;
  let host: MakeupHostComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [MakeupHostComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(MakeupHostComponent);
    host = fixture.componentInstance;
    fixture.detectChanges();
  });

  const find = (selector: string) => (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const amount = (part: string, word: string) =>
    find(`[data-testid="amount-${part}"] [data-amount="${word}"]`) as HTMLButtonElement;
  const press = (button: HTMLElement | null) => {
    button!.click();
    fixture.detectChanges();
  };
  const pressed = (selector: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector)].filter(
      (button) => button.getAttribute('aria-pressed') === 'true'
    );
  /** The amount each part is marked at. */
  const marked = () =>
    Object.fromEntries(
      pressed('[data-amount]').map((button) => [
        button.closest<HTMLElement>('[data-testid]')!.dataset['testid']!.replace('amount-', ''),
        button.dataset['amount'],
      ])
    );

  it('offers the six boards by name, the one it is made up as marked, and lays another as it is pressed', () => {
    const names = BATTLEFIELD_COMPOSITION_IDS.map((id) => find(`[data-testid="composition-${id}"] span`)?.textContent);
    expect(names).toEqual(['町だけ', '町・森・海岸', '平原と川', '山あいの砦', '港町', '森と湖']);
    expect(pressed('[data-testid^="composition-"]').map((button) => button.dataset['testid'])).toEqual([
      'composition-coast',
    ]);

    press(find('[data-testid="composition-fort"]'));

    expect(host.makeup()).toEqual(BATTLEFIELD_COMPOSITIONS.fort);
    expect(pressed('[data-testid^="composition-"]').map((button) => button.dataset['testid'])).toEqual([
      'composition-fort',
    ]);
  });

  it('marks how much there is of each part, one amount to each', () => {
    expect(marked()).toEqual({
      towns: 'onePlace',
      forest: 'normal',
      mountain: 'none',
      river: 'none',
      lake: 'none',
      coast: 'normal',
      harbour: 'none',
      forts: 'none',
    });
  });

  it('changes that part alone, and says it is a board of one’s own until it is a named one again', () => {
    expect(find('[data-testid="composition-own"]')).toBeNull();

    press(amount('forest', 'many'));

    expect(host.makeup()).toEqual({ ...BATTLEFIELD_COMPOSITIONS.coast, forest: 'many' });
    expect(find('[data-testid="composition-own"]')?.textContent).toBe('自分で決める');
    expect(pressed('[data-testid^="composition-"]')).toEqual([]);

    press(amount('forest', 'normal'));

    expect(find('[data-testid="composition-own"]')).toBeNull();
  });

  it('sets the number of towns and forts, and whether there is a harbour', () => {
    press(amount('towns', 'twoPlaces'));
    press(amount('forts', 'oneFort'));
    press(amount('harbour', 'some'));

    expect(host.makeup()).toMatchObject({ towns: 2, forts: 1, harbour: true });
  });

  it('lets a harbour be chosen only while there are a town and a coast, saying what it wants', () => {
    press(find('[data-testid="composition-port"]'));
    expect(amount('harbour', 'some').disabled).toBe(false);
    expect(marked()['harbour']).toBe('some');

    press(amount('coast', 'none'));

    expect(amount('harbour', 'some').disabled).toBe(true);
    expect(marked()['harbour']).toBe('none');
    expect(find('[data-testid="amount-harbour"]')?.title).toBe('港は、町と海岸があるときに選べます');

    press(amount('coast', 'many'));

    expect(marked()['harbour']).toBe('some');
    expect(find('[data-testid="amount-harbour"]')?.title).toBe('');
  });

  it('asks what the towns are built as only where there are any', () => {
    press(find('[data-testid="town-style-sf"]'));
    expect(host.townStyle()).toBe('sf');
    expect(pressed('[data-testid^="town-style-"]').map((button) => button.dataset['testid'])).toEqual([
      'town-style-sf',
    ]);

    press(find('[data-testid="composition-lake"]'));

    expect(find('[data-testid^="town-style-"]')).toBeNull();
  });
});
