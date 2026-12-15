import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import type { SwitchHandoutPage } from '@axe/features/tabletop/board-switch/switch-handout.service';
import { SwitchHandoutDialogComponent } from '@axe/features/tabletop/board-switch/switch-handout-dialog.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchHandoutDialogComponent', () => {
  let resolve: ReturnType<typeof vi.fn>;
  let title: string;

  function open(page: Partial<SwitchHandoutPage> = {}): HTMLElement {
    resolve = vi.fn();
    TestBed.configureTestingModule({
      imports: [SwitchHandoutDialogComponent],
      providers: [
        ...TEST_PROVIDERS,
        {
          provide: ModalService,
          useValue: {
            option: { title: '古い地図', imageIdentifier: '', text: '北の塔に\n宝がある', ...page },
            resolve,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(SwitchHandoutDialogComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.autoDetectChanges();
    TestBed.tick();
    title = fixture.componentInstance.modalTitle;
    return fixture.nativeElement as HTMLElement;
  }

  function picture(host: HTMLElement): HTMLButtonElement | null {
    return host.querySelector<HTMLButtonElement>('[data-testid="switch-handout-image"]');
  }

  afterEach(() => {
    for (const host of document.body.querySelectorAll('switch-handout-dialog')) host.remove();
    ImageStorage.instance.delete('handout-dialog-map');
    ImageStorage.instance.delete('handout-dialog-late.png');
  });

  it('is titled with the note, keeps the lines of its words, and has no picture where it names none', () => {
    const host = open();

    expect(title).toBe('古い地図');
    expect(host.querySelector('[data-testid="switch-handout-text"]')!.textContent).toBe('北の塔に\n宝がある');
    expect(picture(host)).toBeNull();
    expect(document.activeElement).toBe(host.querySelector('[data-testid="switch-handout-dialog"]'));
  });

  it('shows the picture it names, which a press enlarges and a second press brings back', () => {
    const map = ImageStorage.instance.add('handout-dialog-map');
    const host = open({ imageIdentifier: map.identifier });
    const button = picture(host)!;
    const sheet = host.querySelector<HTMLElement>('[data-testid="switch-handout-dialog"]')!;

    expect(button.querySelector('img')!.getAttribute('src')).toBe(map.url);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(sheet.className).toContain('w-100');

    button.click();
    TestBed.tick();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(sheet.className).not.toContain('w-100');
    expect(button.querySelector('img')!.className).toContain('max-h-[75vh]');

    button.click();
    TestBed.tick();
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(sheet.className).toContain('w-100');
  });

  it('shows a picture still on its way once it arrives', () => {
    const host = open({ imageIdentifier: 'handout-dialog-late.png' });
    expect(picture(host)).toBeNull();

    TestBed.inject(ImageStorage).add('handout-dialog-late.png');
    TestBed.inject(ObjectChangeService).fileVersion.update((version) => version + 1);
    TestBed.tick();

    expect(picture(host)!.querySelector('img')!.getAttribute('src')).toBe('handout-dialog-late.png');
  });

  it('closes on Escape', () => {
    const host = open();

    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(resolve).toHaveBeenCalledWith(null);
  });
});
