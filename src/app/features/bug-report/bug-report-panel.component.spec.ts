import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ClipboardService } from '@axe/application/ui/clipboard.service';
import { emitLoadConfig } from '@axe/core/event/domain-events';
import { forgetFaults, noteFault } from '@axe/core/logging/fault-log';
import { ObjectStore } from '@axe/core/sync/object-store';
import { HIDDEN } from '@axe/domain/fault-report/private-words';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { BugReportPanelComponent } from '@axe/features/bug-report/bug-report-panel.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { version as APP_VERSION } from '@pkg';

describe('BugReportPanelComponent', () => {
  let fixture: ComponentFixture<BugReportPanelComponent>;
  const copy = vi.fn(async (_text: string) => true);

  const all = (id: string): HTMLElement[] =>
    [...fixture.nativeElement.querySelectorAll(`[data-testid="${id}"]`)] as HTMLElement[];
  const one = (id: string): HTMLElement | null => all(id)[0] ?? null;

  function write(id: string, words: string): void {
    const field = one(id) as HTMLTextAreaElement;
    field.value = words;
    field.dispatchEvent(new Event('input'));
  }

  async function open(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [BugReportPanelComponent],
      providers: [...TEST_PROVIDERS, { provide: ClipboardService, useValue: { copy } }],
    }).compileComponents();
    fixture = TestBed.createComponent(BugReportPanelComponent);
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(all('bug-report-fact')).toHaveLength(5);
    });
  }

  beforeEach(() => {
    forgetFaults();
    copy.mockClear();
  });

  afterEach(() => {
    fixture?.destroy();
    forgetFaults();
  });

  it('asks what went wrong before it offers to report it, and says all that is told along with it', async () => {
    noteFault('error', '[Table] boom');
    await open();

    expect(one('bug-report-open')).toBeNull();
    expect((one('bug-report-copy') as HTMLButtonElement).disabled).toBe(true);
    expect(all('bug-report-fact')[0].textContent).toContain(APP_VERSION);
    expect(one('bug-report-fault')!.textContent).toContain('[Table] boom');

    write('bug-report-what', 'コマが消えた');
    await fixture.whenStable();

    const link = one('bug-report-open') as HTMLAnchorElement;
    const query = new URL(link.href).searchParams;
    expect(link.href).toMatch(/^https:\/\/github\.com\/Xelltis\/udonarium_axe\/issues\/new\?/);
    expect(link.rel).toContain('noopener');
    expect(query.get('summary')).toBe('コマが消えた');
    expect(query.get('version')).toBe(APP_VERSION);
    expect(query.get('actual')).toContain('[Table] boom');
  });

  it('leaves out of the report whatever is unticked', async () => {
    noteFault('error', '[Table] boom');
    await open();
    write('bug-report-what', 'コマが消えた');
    all('bug-report-fact')[0].querySelector('input')!.click();
    one('bug-report-fault')!.querySelector('input')!.click();
    await fixture.whenStable();

    const query = new URL((one('bug-report-open') as HTMLAnchorElement).href).searchParams;
    expect(query.has('version')).toBe(false);
    expect(query.has('actual')).toBe(false);
    expect(query.has('env')).toBe(true);
  });

  it('never tells the name of anyone in the room', async () => {
    const someone = new PeerCursor('bug-report-someone');
    someone.name = 'アキラ';
    ObjectStore.instance.add(someone);
    noteFault('warn', 'アキラ could not be reached');
    await open();

    expect(one('bug-report-fault')!.textContent).toContain(`${HIDDEN} could not be reached`);
    expect(fixture.nativeElement.textContent).not.toContain('アキラ');
    ObjectStore.instance.remove(someone);
  });

  it('takes in a fault brought about with the panel open, once asked to look again', async () => {
    await open();
    expect(all('bug-report-fault')).toHaveLength(0);
    noteFault('error', 'only now');
    one('bug-report-again')!.click();

    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(all('bug-report-fault')).toHaveLength(1);
    });
  });

  it('copies the whole of it as words', async () => {
    await open();
    write('bug-report-what', 'コマが消えた');
    await fixture.whenStable();
    one('bug-report-copy')!.click();
    await fixture.whenStable();

    expect(copy).toHaveBeenCalledOnce();
    expect(copy.mock.calls[0][0]).toContain('コマが消えた');
    expect(copy.mock.calls[0][0]).toContain(APP_VERSION);
  });

  it('offers only to copy where the deployment names no page to report to', async () => {
    emitLoadConfig({ config: { report: { url: '' } } });
    await open();
    write('bug-report-what', 'コマが消えた');
    await fixture.whenStable();

    expect(one('bug-report-open')).toBeNull();
    expect((one('bug-report-copy') as HTMLButtonElement).disabled).toBe(false);
  });

  it('opens the page a deployment names, copying the words to paste there', async () => {
    emitLoadConfig({ config: { report: { url: 'https://example.com/form' } } });
    await open();
    write('bug-report-what', 'コマが消えた');
    await fixture.whenStable();
    const link = one('bug-report-open') as HTMLAnchorElement;
    link.addEventListener('click', (event) => event.preventDefault());
    link.click();
    await fixture.whenStable();

    expect(link.href).toBe('https://example.com/form');
    expect(copy).toHaveBeenCalledOnce();
  });
});
