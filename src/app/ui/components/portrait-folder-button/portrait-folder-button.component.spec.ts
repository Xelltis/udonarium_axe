import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import type { PortraitShelf } from '@axe/domain/character/portrait-shelf';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { PortraitFolderButtonComponent } from '@axe/ui/components/portrait-folder-button/portrait-folder-button.component';

function shelf(folder: string, folders = ['通常', '戦闘']): PortraitShelf {
  return { choices: [], folders, folder };
}

describe('PortraitFolderButtonComponent', () => {
  let fixture: ComponentFixture<PortraitFolderButtonComponent>;
  let turned: string[];

  function setup(portraits: PortraitShelf): void {
    fixture = TestBed.createComponent(PortraitFolderButtonComponent);
    fixture.componentRef.setInput('shelf', portraits);
    turned = [];
    fixture.componentInstance.picked.subscribe((name) => turned.push(name));
    fixture.detectChanges();
  }

  const button = () => fixture.nativeElement.querySelector('button') as HTMLButtonElement | null;
  const turnWheel = (deltaY: number) => button()!.dispatchEvent(new WheelEvent('wheel', { deltaY, cancelable: true }));

  beforeEach(() =>
    TestBed.configureTestingModule({ imports: [PortraitFolderButtonComponent], providers: [...TEST_PROVIDERS] })
  );
  afterEach(() => vi.restoreAllMocks());

  it('is not there for a character with no folders', () => {
    setup(shelf('', []));

    expect(button()).toBeNull();
    expect(fixture.nativeElement.classList).toContain('hidden');
  });

  it('says the folder in use, or that all of the portraits are', () => {
    setup(shelf('戦闘'));
    expect(button()!.textContent).toContain('戦闘');

    setup(shelf(''));
    expect(button()!.textContent).toContain('すべて');
  });

  it('lists the folders on a press, the one in use marked, and turns to the one chosen', () => {
    setup(shelf('戦闘'));
    const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);

    button()!.click();

    const [, actions] = open.mock.calls[0];
    expect(actions.map(({ name }) => name)).toEqual(['○ すべて', '○ 通常', '◉ 戦闘']);
    actions[2].action!();
    actions[0].action!();
    expect(turned).toEqual(['']);
  });

  it('turns to the folder before or after with the wheel, no further than either end', () => {
    setup(shelf('通常'));

    turnWheel(100);
    turnWheel(-100);
    expect(turned).toEqual(['戦闘', '']);

    setup(shelf('戦闘'));
    turnWheel(100);
    expect(turned).toEqual([]);
  });

  it('only says the folder to a seat that may not turn to another', () => {
    setup(shelf('通常'));
    fixture.componentRef.setInput('changeable', false);
    fixture.detectChanges();

    turnWheel(100);

    expect(button()!.disabled).toBe(true);
    expect(turned).toEqual([]);
  });
});
