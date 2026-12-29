import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ReplayPlaybackService } from '@axe/application/replay/replay-playback.service';
import { ReplayWatchWriterService, type WatchChoice } from '@axe/application/replay/replay-watch-writer.service';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { parseWatchLink } from '@axe/domain/replay/watch/watch-link';
import { ReplayEditorService } from '@axe/features/replay/replay-editor.service';
import { ReplayWatchPanelComponent } from '@axe/features/replay/replay-watch-panel/replay-watch-panel.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ReplayWatchPanelComponent', () => {
  let fixture: ComponentFixture<ReplayWatchPanelComponent>;
  const write = vi.fn<ReplayWatchWriterService['write']>();

  beforeEach(() => {
    write.mockReset();
    write.mockResolvedValue(new Blob([new Uint8Array(1572864)]));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:replay');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    const actor = (name: string, role: PeerRole) => ({ id: `user-${name}`, name, role });
    TestBed.configureTestingModule({
      imports: [ReplayWatchPanelComponent],
      providers: [
        ...TEST_PROVIDERS,
        { provide: ReplayWatchWriterService, useValue: { write } },
        { provide: ReplayEditorService, useValue: { isEditing: signal(false), edited: signal([]) } },
        {
          provide: ReplayPlaybackService,
          useValue: {
            recordingId: signal(3),
            events: signal([]),
            manifest: signal({
              roomName: '第一夜',
              startedAt: 0,
              actors: [
                actor('アキラ', PeerRole.GameMaster),
                actor('ミナ', PeerRole.Player),
                actor('ミナ', PeerRole.Player),
                actor('ソウ', PeerRole.Player),
                actor(' ', PeerRole.Player),
              ],
            }),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(ReplayWatchPanelComponent);
    fixture.detectChanges();
    at('replay-watch')!.click();
    fixture.detectChanges();
  });
  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
  });

  const at = <T extends HTMLElement>(id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${id}"]`);

  async function writeIt(): Promise<WatchChoice> {
    at('replay-watch-write')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    return write.mock.calls.at(-1)![1];
  }

  it('tells everybody who was there by their part, once each, unless told otherwise', async () => {
    await fixture.whenStable();
    expect((await writeIt()).renames).toEqual([
      { from: 'アキラ', to: 'GM' },
      { from: 'ミナ', to: 'PL1' },
      { from: 'ソウ', to: 'PL2' },
    ]);

    at<HTMLInputElement>('replay-watch-renaming')!.click();
    fixture.detectChanges();
    expect((await writeIt()).renames).toEqual([]);
  });

  it('leaves the sound out unless it is asked for, warning of whose it is', async () => {
    const told = () => (fixture.nativeElement as HTMLElement).textContent!.length;
    expect((await writeIt()).withSound).toBe(false);
    const before = told();
    at<HTMLInputElement>('replay-watch-sound')!.click();
    fixture.detectChanges();
    expect(told()).toBeGreaterThan(before);
    expect((await writeIt()).withSound).toBe(true);
  });

  it('says how large the file came out', async () => {
    await writeIt();
    expect(at('replay-watch-written')!.textContent).toContain('1.5');
  });

  it('makes a link of where the file was put, and none of what is no address', async () => {
    const put = async (address: string) => {
      const field = at<HTMLInputElement>('replay-watch-address')!;
      field.value = address;
      field.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await put('port.axe-watch.zip');
    expect(at('replay-watch-copy')).toBeNull();
    await put('https://a.example/port.axe-watch.zip');
    const link = at('replay-watch-copy')!.getAttribute('data-link')!;
    expect(parseWatchLink(new URL(link).hash)).toBe('https://a.example/port.axe-watch.zip');
  });
});
