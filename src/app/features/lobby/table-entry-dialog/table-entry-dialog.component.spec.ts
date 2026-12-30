import { ComponentFixture, TestBed } from '@angular/core/testing';
import { type HeldPart, HeldTablePartsService } from '@axe/application/file/held-table-parts.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { TableEntryDialogComponent } from '@axe/features/lobby/table-entry-dialog/table-entry-dialog.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const PARTS: readonly HeldPart[] = [
  { kind: 'scene', identifier: 'scene', name: '入口', folder: '' },
  { kind: 'table', identifier: 'table', name: '前回の卓', folder: '' },
  {
    kind: 'other',
    identifier: 'coin',
    name: '',
    folder: '',
    all: { labelKey: 'feature.boardSwitch.thing.coin', count: 2 },
  },
];

describe('TableEntryDialogComponent', () => {
  let fixture: ComponentFixture<TableEntryDialogComponent>;
  let answered: ReturnType<typeof vi.spyOn>;
  const root = () => fixture.nativeElement as HTMLElement;
  const find = <T extends HTMLElement>(testId: string) => root().querySelector<T>(`[data-testid="${testId}"]`);
  const go = () => find<HTMLButtonElement>('table-entry-go')!;
  const box = (name: string) =>
    Array.from(root().querySelectorAll<HTMLElement>('[data-testid="tick-row"]'))
      .find((one) => one.textContent?.includes(name))!
      .querySelector('input')!;

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [TableEntryDialogComponent], providers: [...TEST_PROVIDERS] });
    vi.spyOn(TestBed.inject(HeldTablePartsService), 'open').mockReturnValue({
      parts: PARTS,
      usedIn: (identifier: string) => (identifier === 'scene' ? ['table'] : []),
      thingsOf: (parts: Iterable<string>) => [...parts].flatMap((part) => (part === 'coin' ? ['one', 'two'] : [part])),
    } as never);
    answered = vi.spyOn(TestBed.inject(ModalService), 'resolve').mockImplementation(() => undefined);
    fixture = TestBed.createComponent(TableEntryDialogComponent);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
  });

  afterEach(() => vi.restoreAllMocks());

  async function set(input: HTMLInputElement, on = true): Promise<void> {
    input.checked = on;
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  }

  it('opens on closing the table, with nothing of it to pick, and goes in with none of it', () => {
    expect(document.activeElement).toBe(find('table-entry-close'));
    expect(find('table-entry-parts')).toBeNull();
    go().click();
    expect(answered).toHaveBeenCalledWith([]);
  });

  it('goes in with what is picked, and what that uses, but not before anything is', async () => {
    await set(find<HTMLInputElement>('table-entry-pick')!);
    expect(go().disabled).toBe(true);

    await set(box('入口'));
    expect(box('前回の卓').checked).toBe(true);
    await set(box('コイン（2）'));
    expect(find('table-entry-count')?.textContent).toContain('4');
    go().click();
    expect(answered).toHaveBeenCalledWith(['scene', 'one', 'two', 'table']);
  });

  it('goes in with none of it once closing the table is chosen again', async () => {
    await set(find<HTMLInputElement>('table-entry-pick')!);
    await set(box('入口'));
    await set(find<HTMLInputElement>('table-entry-close')!);
    go().click();
    expect(answered).toHaveBeenCalledWith([]);
  });

  it('stays out on cancelling, and on Escape', () => {
    find('table-entry-stay')!.click();
    root().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(answered.mock.calls).toEqual([[null], [null]]);
  });
});
