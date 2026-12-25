import { TestBed } from '@angular/core/testing';
import { ModalService } from '@axe/application/ui/modal.service';
import { Network } from '@axe/core/network/network';
import { ExpelDialogComponent } from '@axe/features/lobby/peer-menu/expel-dialog.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ExpelDialogComponent', () => {
  const resolve = vi.fn<(answer: unknown) => void>();

  async function open(authority: string | null = null): Promise<HTMLElement> {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue(authority);
    const modal = { option: { title: '退室させる', name: '通りすがり' }, resolve };
    TestBed.configureTestingModule({
      imports: [ExpelDialogComponent],
      providers: [...TEST_PROVIDERS, { provide: ModalService, useValue: modal }],
    });
    const fixture = TestBed.createComponent(ExpelDialogComponent);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => {
    resolve.mockReset();
    vi.restoreAllMocks();
  });

  const press = (root: HTMLElement, testId: string) =>
    root.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!.click();

  it('keeps somebody out unless the tick is taken off', async () => {
    const root = await open();
    expect(root.textContent).toContain('通りすがり');
    press(root, 'expel-confirm');
    expect(resolve).toHaveBeenLastCalledWith({ bar: true });

    const tick = root.querySelector('input')!;
    tick.checked = false;
    tick.dispatchEvent(new Event('change'));
    press(root, 'expel-confirm');
    expect(resolve).toHaveBeenLastCalledWith({ bar: false });

    press(root, 'expel-cancel');
    expect(resolve).toHaveBeenLastCalledWith(null);
  });

  it('says how far keeping somebody out goes, among peers and on a room server', async () => {
    expect((await open()).textContent).toContain('新しく開き直すと');
    TestBed.resetTestingModule();
    expect((await open('@authority')).textContent).toContain('ログインしていない人は');
  });
});
