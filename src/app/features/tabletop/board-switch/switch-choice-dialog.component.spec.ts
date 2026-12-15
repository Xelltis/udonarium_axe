import { TestBed } from '@angular/core/testing';
import { ModalService } from '@axe/application/ui/modal.service';
import { SwitchChoiceDialogComponent } from '@axe/features/tabletop/board-switch/switch-choice-dialog.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchChoiceDialogComponent', () => {
  let resolve: ReturnType<typeof vi.fn>;
  let title: string;

  function open(prompt = '古びた宝箱がある。どうする？'): HTMLElement {
    resolve = vi.fn();
    TestBed.configureTestingModule({
      imports: [SwitchChoiceDialogComponent],
      providers: [
        ...TEST_PROVIDERS,
        {
          provide: ModalService,
          useValue: { option: { title: '宝箱', prompt, labels: ['開ける', '調べる', 'やめる'] }, resolve },
        },
      ],
    });
    const fixture = TestBed.createComponent(SwitchChoiceDialogComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.autoDetectChanges();
    TestBed.tick();
    title = fixture.componentInstance.modalTitle;
    return fixture.nativeElement as HTMLElement;
  }

  function buttons(host: HTMLElement): HTMLButtonElement[] {
    return [...host.querySelectorAll<HTMLButtonElement>('[data-testid="switch-choice-option"]')];
  }

  afterEach(() => {
    for (const host of document.body.querySelectorAll('switch-choice-dialog')) host.remove();
  });

  it('is titled with the switch, asks what the master wrote, and offers a button for each answer', () => {
    const host = open();

    expect(title).toBe('宝箱');
    expect(host.textContent).toContain('古びた宝箱がある。どうする？');
    expect(buttons(host).map((button) => button.textContent!.trim())).toEqual(['開ける', '調べる', 'やめる']);
    expect(buttons(host)[0].className).toContain('bg-ui-accent-solid');
    expect(buttons(host)[1].className).not.toContain('bg-ui-accent-solid');
    expect(document.activeElement).toBe(buttons(host)[0]);
  });

  it('leaves the question out where the master wrote none', () => {
    const host = open('');

    expect(host.querySelector('p')).toBeNull();
    expect(buttons(host)).toHaveLength(3);
  });

  it('answers with where the chosen button stands, and with nothing on Escape', () => {
    const host = open();

    buttons(host)[1].click();
    expect(resolve).toHaveBeenCalledWith(1);

    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(resolve).toHaveBeenLastCalledWith(null);
  });
});
