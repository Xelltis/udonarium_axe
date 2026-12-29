import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ExtensionRulesService } from '@axe/application/extension/extension-rules.service';
import { ExtensionShelfService, type HeldExtension } from '@axe/application/extension/extension-shelf.service';
import { ExtensionHostComponent } from '@axe/features/extensions/extension-host/extension-host.component';
import { ExtensionRunnerService } from '@axe/features/extensions/extension-runner.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const HELD: HeldExtension = {
  id: 'a',
  manifest: {
    id: 'a',
    name: '命中表',
    version: '',
    description: '',
    author: '',
    entry: 'index.html',
    tools: ['get_room'],
    hosts: ['https://api.example.com', 'https://other.example.com'],
  },
  url: '',
  files: { 'index.html': { words: '<p>表</p>' }, 'data.json': { words: '[1]' } },
  granted: ['get_room'],
  hosts: ['https://api.example.com'],
  addedAt: 0,
};

describe('ExtensionHostComponent', () => {
  const isLet = signal(true);
  const extensions = signal<readonly HeldExtension[]>([]);
  const call = vi.fn();
  let fixture: ComponentFixture<ExtensionHostComponent>;
  let said: Record<string, unknown>[];

  beforeEach(() => {
    isLet.set(true);
    said = [];
    call.mockReset().mockResolvedValue({ outcome: { ok: true, value: 'room' }, isWild: false });
    TestBed.configureTestingModule({
      imports: [ExtensionHostComponent],
      providers: [
        ...TEST_PROVIDERS,
        { provide: ExtensionRulesService, useValue: { mayRun: () => isLet() } },
        { provide: ExtensionShelfService, useValue: { extensions } },
        { provide: ExtensionRunnerService, useValue: { call } },
      ],
    });
    open(HELD);
  });

  function open(extension: HeldExtension): void {
    extensions.set([extension]);
    fixture = TestBed.createComponent(ExtensionHostComponent);
    fixture.componentInstance.extensionId.set(extension.id);
    fixture.detectChanges();
    TestBed.tick();
  }
  const root = () => fixture.nativeElement as HTMLElement;
  const frame = () => root().querySelector('iframe');
  /** Has the frame say something, as its own window or as another's. */
  function say(data: unknown, source: unknown = undefined): void {
    const inner = { postMessage: (message: Record<string, unknown>) => said.push(message) };
    if (frame()) Object.defineProperty(frame()!, 'contentWindow', { configurable: true, value: inner });
    window.dispatchEvent(Object.assign(new Event('message'), { data, source: source ?? inner }));
  }

  it('runs an extension in a frame of no origin of ours, that reaches only the sites it was let reach', () => {
    expect(frame()!.getAttribute('sandbox')).toBe('allow-scripts allow-forms');
    expect(frame()!.srcdoc).toContain('connect-src https://api.example.com;');
    expect(frame()!.srcdoc).not.toContain('https://other.example.com');
  });

  it('answers what the extension asks, and nobody else', async () => {
    say({ type: 'axe:call', id: 1, tool: 'get_room', args: {} });
    await vi.waitFor(() => expect(said).toEqual([{ type: 'axe:answer', id: 1, ok: true, value: 'room' }]));
    expect(call).toHaveBeenCalledWith(HELD, 'get_room', {}, expect.any(AbortSignal));
    say({ type: 'axe:call', id: 2, tool: 'get_room', args: {} }, window);
    say({ type: 'axe:call', tool: 'get_room' });
    say(null);
    expect(call).toHaveBeenCalledOnce();
    say({ type: 'axe:file', id: 3, path: 'data.json' });
    say({ type: 'axe:file', id: 4, path: '../secret' });
    expect(said.slice(1).map(({ id, ok }) => [id, ok])).toEqual([
      [3, true],
      [4, false],
    ]);
  });

  it('is taken away once it goes wild, with a way to begin again', async () => {
    call.mockResolvedValue({ outcome: { ok: false, error: { code: 'not_allowed', message: '' } }, isWild: true });
    say({ type: 'axe:call', id: 1, tool: 'send_chat', args: {} });
    await vi.waitFor(() => expect(frame()).toBeNull());
    fixture.detectChanges();
    root().querySelector<HTMLButtonElement>('[data-testid="extension-stopped"] button')!.click();
    expect(frame()).not.toBeNull();
  });

  it('is taken away the moment it may not run, and as its panel closes, whatever it is doing', () => {
    let isAborted = false;
    call.mockImplementation((_extension, _tool, _args, signal: AbortSignal) => {
      signal.addEventListener('abort', () => (isAborted = true));
      return new Promise(() => {});
    });
    say({ type: 'axe:call', id: 1, tool: 'get_room', args: {} });
    isLet.set(false);
    fixture.detectChanges();
    TestBed.tick();
    expect([frame(), isAborted]).toEqual([null, true]);
    expect(root().querySelector('[data-testid="extension-not-let"]')).not.toBeNull();
    isLet.set(true);
    fixture.detectChanges();
    TestBed.tick();
    expect(frame()).not.toBeNull();
    fixture.destroy();
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('goes at once by what its reader lets it do now, and goes with the extension as it is taken off the shelf', () => {
    const before = frame();
    extensions.set([{ ...HELD, granted: [], hosts: [] }]);
    TestBed.tick();
    expect(frame()).not.toBe(before);
    expect(frame()!.srcdoc).toContain("connect-src 'none'");
    say({ type: 'axe:call', id: 1, tool: 'get_room', args: {} });
    expect(call.mock.calls[0][0]).toMatchObject({ granted: [] });
    extensions.set([]);
    TestBed.tick();
    expect(frame()).toBeNull();
  });

  it('says so where its page cannot be read', () => {
    fixture.destroy();
    open({ ...HELD, files: {} });
    fixture.detectChanges();
    expect(frame()).toBeNull();
    expect(root().querySelector('[data-testid="extension-stopped"]')).not.toBeNull();
  });
});
