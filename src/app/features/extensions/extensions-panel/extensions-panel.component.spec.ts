import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ExtensionShelfService, type HeldExtension } from '@axe/application/extension/extension-shelf.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ExtensionsPanelComponent } from '@axe/features/extensions/extensions-panel/extensions-panel.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const BROUGHT: HeldExtension = {
  id: 'a',
  manifest: {
    id: 'a',
    name: '命中表',
    version: '1.0',
    description: '成功率',
    author: 'ノア',
    entry: 'index.html',
    tools: ['send_chat', 'get_room', 'wait_for_events'],
    hosts: ['https://api.example.com'],
  },
  url: 'https://example.com/a.zip',
  files: {},
  granted: [],
  hosts: [],
  addedAt: 0,
};

describe('ExtensionsPanelComponent', () => {
  let fixture: ComponentFixture<ExtensionsPanelComponent>;
  const extensions = signal<readonly HeldExtension[]>([]);
  const shelf = {
    extensions,
    bring: vi.fn(),
    open: vi.fn(),
    keep: vi.fn(async (extension: HeldExtension) => {
      extensions.set([extension]);
      return true;
    }),
    remove: vi.fn(async () => extensions.set([])),
  };

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.extensionsStopped);
    extensions.set([]);
    vi.clearAllMocks();
    shelf.bring.mockResolvedValue(BROUGHT);
    TestBed.configureTestingModule({
      imports: [ExtensionsPanelComponent],
      providers: [...TEST_PROVIDERS, { provide: ExtensionShelfService, useValue: shelf }],
    });
    PeerCursor.createMyCursor().role = PeerRole.Player;
    Config.instance.extensionRules = { mode: 'any', listed: [] };
    fixture = TestBed.createComponent(ExtensionsPanelComponent);
    fixture.detectChanges();
  });
  afterEach(() => localStorage.removeItem(STORAGE_KEYS.extensionsStopped));

  const at = <T extends HTMLElement>(id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${id}"]`);
  const boxes = () =>
    Object.fromEntries(
      [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLInputElement>('fieldset input')].map((box) => [
        box.name,
        box,
      ])
    );
  async function press(id: string): Promise<void> {
    at(id)!.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  async function bring(): Promise<void> {
    await fixture.whenStable();
    const field = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#extension-address')!;
    field.value = BROUGHT.url;
    field.dispatchEvent(new Event('input'));
    field.closest('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('asks what a new extension may do before it is put on the shelf, with nothing that changes the room ticked', async () => {
    await bring();
    expect(shelf.bring).toHaveBeenCalledWith(BROUGHT.url);
    expect(shelf.keep).not.toHaveBeenCalled();
    expect(boxes()['get_room'].checked).toBe(true);
    expect(boxes()['send_chat'].checked).toBe(false);
    expect(at('extension-unknown')!.textContent).toContain('wait_for_events');

    boxes()['send_chat'].checked = true;
    boxes()['send_chat'].dispatchEvent(new Event('change'));
    boxes()['https://api.example.com'].checked = false;
    boxes()['https://api.example.com'].dispatchEvent(new Event('change'));
    await press('extension-keep');
    expect(shelf.keep).toHaveBeenCalledWith({ ...BROUGHT, granted: ['get_room', 'send_chat'], hosts: [] });
    expect(at('extension-held')!.textContent).toContain('命中表');
  });

  it('keeps what was let as an extension is brought again, and lets nothing it asks for anew', async () => {
    extensions.set([{ ...BROUGHT, granted: ['send_chat'], hosts: [] }]);
    await bring();
    expect(boxes()['send_chat'].checked).toBe(true);
    expect(boxes()['get_room'].checked).toBe(false);
    expect(boxes()['https://api.example.com'].checked).toBe(false);
  });

  it('says why one cannot be brought', async () => {
    shelf.bring.mockResolvedValue('tooLarge');
    await bring();
    expect(at('extension-problem')).not.toBeNull();
    expect(at('extension-look')).toBeNull();
  });

  it('starts one only where the room and the reader let it', async () => {
    extensions.set([BROUGHT]);
    fixture.detectChanges();
    const open = vi.spyOn(TestBed.inject(PanelService), 'openLazy').mockImplementation(() => {});
    await press('extension-start');
    expect(open).toHaveBeenCalledOnce();
    Config.instance.extensionRules = { mode: 'listed', listed: ['b'] };
    await fixture.whenStable();
    fixture.detectChanges();
    expect(at<HTMLButtonElement>('extension-start')!.disabled).toBe(true);
    expect(at('extension-rules')).toBeNull();
  });

  it('lets the game master say which the room uses', async () => {
    extensions.set([BROUGHT]);
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    fixture = TestBed.createComponent(ExtensionsPanelComponent);
    fixture.detectChanges();
    const modes = [...at('extension-rules')!.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    modes.find(({ value }) => value === 'listed')!.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(at<HTMLButtonElement>('extension-start')!.disabled).toBe(true);
    const listed = at('extension-listed')!.querySelector('input')!;
    listed.checked = true;
    listed.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(Config.instance.extensionRules).toEqual({ mode: 'listed', listed: ['a'] });
    expect(at<HTMLButtonElement>('extension-start')!.disabled).toBe(false);
  });

  it('takes one off the shelf once the reader is sure', async () => {
    extensions.set([BROUGHT]);
    fixture.detectChanges();
    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(false);
    await press('extension-remove');
    expect(shelf.remove).not.toHaveBeenCalled();
    ask.mockResolvedValue(true);
    await press('extension-remove');
    expect(shelf.remove).toHaveBeenCalledWith('a');
  });
});
