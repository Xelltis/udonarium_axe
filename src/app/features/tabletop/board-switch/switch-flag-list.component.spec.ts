import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { defaultSwitchDefinition, newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchFlag } from '@axe/domain/tabletop/board-switch/switch-flag';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { SwitchFlagListComponent } from '@axe/features/tabletop/board-switch/switch-flag-list.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SwitchFlagListComponent', () => {
  let fixture: ComponentFixture<SwitchFlagListComponent>;
  let flags: SwitchFlagService;

  function all<T extends HTMLElement>(testId: string): T[] {
    return Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`));
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function render(): void {
    fixture = TestBed.createComponent(SwitchFlagListComponent);
    fixture.detectChanges();
  }

  function flagged(name: string, value: number): SwitchFlag {
    const flag = flags.create(name)!;
    flags.setValue(flag, value);
    return flag;
  }

  function leverOn(block: Terrain, flagName: string): BoardSwitch {
    const lever = new BoardSwitch();
    lever.initialize();
    const definition = defaultSwitchDefinition();
    lever.write({ ...definition, actions: [{ ...newSwitchAction('flag'), name: flagName }] });
    block.appendChild(lever);
    return lever;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchFlagListComponent], providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    flags = TestBed.inject(SwitchFlagService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  it('lists each flag with what it holds and how many switches read or change it', () => {
    flagged('レバー', 2);
    flagged('鐘の数', 0);
    const hall = Terrain.create('大広間', 1, 1, 1, 'wall.png', 'floor.png');
    hall.initialize();
    leverOn(hall, 'レバー');
    leverOn(hall, 'レバー');
    render();

    expect(all<HTMLInputElement>('switch-flag-name').map((field) => field.value)).toEqual(['レバー', '鐘の数']);
    expect(all<HTMLInputElement>('switch-flag-value').map((field) => field.value)).toEqual(['2', '0']);
    expect(all('switch-flag-uses').map((cell) => cell.textContent?.trim())).toEqual(['2', '0']);
    expect(all('switch-flag-uses')[0].title).toBe('大広間\n大広間');
  });

  it('adds a flag under the next free number, and sets every flag back to nought', async () => {
    flagged('レバー', 5);
    render();

    all<HTMLButtonElement>('switch-flag-add')[0].click();
    await settle();
    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(false);
    all<HTMLButtonElement>('switch-flag-reset-all')[0].click();
    await settle();
    expect(flags.flags().map((flag) => flag.amount)).toEqual([5, 0]);

    ask.mockResolvedValue(true);
    all<HTMLButtonElement>('switch-flag-reset-all')[0].click();
    await settle();

    expect(all<HTMLInputElement>('switch-flag-name').map((field) => field.value)).toEqual(['レバー', 'フラグ2']);
    expect(flags.flags().map((flag) => flag.amount)).toEqual([0, 0]);
  });

  it('turns away a name another flag goes by, putting the old one back and saying why', async () => {
    flagged('レバー', 0);
    const bell = flagged('鐘の数', 0);
    render();

    const name = all<HTMLInputElement>('switch-flag-name')[1];
    name.value = ' レバー ';
    name.dispatchEvent(new Event('change'));
    await settle();

    expect(bell.name).toBe('鐘の数');
    expect(name.value).toBe('鐘の数');
    expect(all('switch-flag-name-taken')).toHaveLength(1);

    name.value = '鐘';
    name.dispatchEvent(new Event('change'));
    await settle();

    expect(bell.name).toBe('鐘');
    expect(all('switch-flag-name-taken')).toHaveLength(0);
  });

  it('writes what a flag holds as a whole number within the limit, and takes a flag out', async () => {
    const lever = flagged('レバー', 0);
    render();

    const value = all<HTMLInputElement>('switch-flag-value')[0];
    value.value = '2.6';
    value.dispatchEvent(new Event('change'));
    expect(lever.amount).toBe(3);
    expect(value.value).toBe('3');

    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'askToDelete').mockResolvedValue(false);
    all<HTMLButtonElement>('switch-flag-remove')[0].click();
    await settle();
    expect(ask).toHaveBeenCalledWith('レバー');
    expect(flags.flags()).toEqual([lever]);

    ask.mockResolvedValue(true);
    all<HTMLButtonElement>('switch-flag-remove')[0].click();
    await settle();

    expect(flags.flags()).toEqual([]);
    expect(fixture.nativeElement.textContent).toContain('まだフラグはありません');
  });

  it('shows a player nothing of the flags', () => {
    flagged('レバー', 1);
    PeerCursor.myCursor.role = PeerRole.Player;
    render();

    expect(all('switch-flag-list')).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('GM だけ');
  });
});
