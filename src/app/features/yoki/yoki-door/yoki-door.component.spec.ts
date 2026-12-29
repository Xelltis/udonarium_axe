import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { YokiDoorService, type YokiDoorState } from '@axe/application/yoki/yoki-door.service';
import type { YokiSession } from '@axe/domain/yoki/yoki-session';
import { YokiDoorComponent } from '@axe/features/yoki/yoki-door/yoki-door.component';
import { type PrepareState, YokiPrepareService } from '@axe/features/yoki/yoki-prepare.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const session: YokiSession = {
  groupName: '',
  groupUrl: '',
  id: 'S012',
  name: '霧の館',
  system: '',
  at: null,
  end: '',
  members: ['あかり', 'みお'],
  slots: [],
  sheets: [{ member: 'あかり', pc: '三島', url: 'https://charasheet.vampire-blood.net/123' }],
};

describe('YokiDoorComponent', () => {
  const door = signal<YokiDoorState>({ at: 'waiting' });
  const prepared = signal<PrepareState>({ at: 'choosing', isUnread: false });
  const prepare = vi.fn();
  const leave = vi.fn();
  let fixture: ComponentFixture<YokiDoorComponent>;

  beforeEach(() => {
    door.set({ at: 'handed', session, origin: 'https://yoki.example' });
    prepared.set({ at: 'choosing', isUnread: false });
    prepare.mockReset();
    leave.mockReset();
    TestBed.configureTestingModule({
      imports: [YokiDoorComponent],
      providers: [
        ...TEST_PROVIDERS,
        { provide: YokiDoorService, useValue: { state: door, leave } },
        { provide: YokiPrepareService, useValue: { state: prepared, prepare, readAgain: vi.fn() } },
      ],
    });
  });

  const root = () => fixture.nativeElement as HTMLElement;
  const at = <T extends HTMLElement>(id: string) => root().querySelector<T>(`[data-testid="${id}"]`);

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(YokiDoorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('says whose page it came from, who has handed in no sheet, and which site would be asked', async () => {
    await open();
    expect(at('yoki-from')!.textContent).toContain('yoki.example');
    expect(at('yoki-people')!.querySelectorAll('li')).toHaveLength(2);
    expect(at('yoki-sites')!.textContent).toContain('charasheet.vampire-blood.net');
    root().querySelector<HTMLInputElement>('[name="yoki-pieces"]')!.click();
    fixture.detectChanges();
    expect(at('yoki-sites')!.textContent).not.toContain('charasheet.vampire-blood.net');
  });

  it('offers no date and no handouts where there are none, and lays out what is left', async () => {
    await open();
    for (const name of ['yoki-date', 'yoki-handouts']) {
      const box = root().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
      expect([box.disabled, box.checked]).toEqual([true, false]);
    }
    at('yoki-prepare')!.click();
    expect(prepare.mock.calls[0][1]).toMatchObject({ room: true, date: false, pieces: true, onto: null });
  });

  it('waits for the saved room to be picked before it goes on from one', async () => {
    await open();
    at<HTMLInputElement>('yoki-onto')!.click();
    fixture.detectChanges();
    expect(at<HTMLButtonElement>('yoki-prepare')!.disabled).toBe(true);
    expect(at('yoki-file')).not.toBeNull();
  });

  it('tells what came of each sheet, offering to read again only what may come of it', async () => {
    const [sheet] = session.sheets;
    prepared.set({
      at: 'done',
      roles: 0,
      sheets: [
        { sheet, came: 'fetch-failed', name: '三島' },
        { sheet: { ...sheet, pc: '東' }, came: 'unsupported', name: '東' },
      ],
    });
    await open();
    expect(
      [...root().querySelectorAll('[data-testid="yoki-sheet"]')].map((row) => !!row.querySelector('button'))
    ).toEqual([true, false]);
    expect(at('yoki-prepare')).toBeNull();
  });

  it('says why no session came, and is put away', async () => {
    door.set({ at: 'failed', problem: 'silent' });
    await open();
    expect(at('yoki-problem')!.textContent).toContain('Yoki');
    at('yoki-leave')!.click();
    expect(leave).toHaveBeenCalled();
  });
});
