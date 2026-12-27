import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  type ChatPaletteHandle,
  ChatPaletteRegistryService,
} from '@axe/application/chat/chat-palette-registry.service';
import { NpcBarService } from '@axe/application/ui/npc-bar.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { NpcBarComponent } from '@axe/features/gm-tools/npc-bar/npc-bar.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function makeCharacter(name: string, opts: { isNpc?: boolean; location?: string } = {}): GameCharacter {
  const character = GameCharacter.create(name, 1, '');
  character.isNpc = opts.isNpc ?? false;
  character.location.name = opts.location ?? 'table';
  return character;
}

interface NpcBarInternals {
  select(npc: GameCharacter): void;
  unregister(npc: GameCharacter): void;
}

describe('NpcBarComponent', () => {
  let component: NpcBarComponent;
  let fixture: ComponentFixture<NpcBarComponent>;
  let panelStub: { openLazy: ReturnType<typeof vi.fn>; open: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    panelStub = { openLazy: vi.fn(), open: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [NpcBarComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    TestBed.overrideProvider(PanelService, { useValue: panelStub });
    TestBed.overrideProvider(ChatPaletteRegistryService, { useValue: new ChatPaletteRegistryService() });
    fixture = TestBed.createComponent(NpcBarComponent);
    component = fixture.componentInstance;
  });

  it('lists the non-player characters, leaving out the graveyard', () => {
    makeCharacter('モンスターA', { isNpc: true });
    makeCharacter('モンスターB', { isNpc: true });
    makeCharacter('プレイヤー', { isNpc: false });
    makeCharacter('退場NPC', { isNpc: true, location: 'graveyard' });

    const names = component
      .npcs()
      .map((c) => c.name)
      .sort();
    expect(names).toEqual(['モンスターA', 'モンスターB']);
  });

  it('gets the palette of the character out in the window showing palettes used last', () => {
    const registry = TestBed.inject(ChatPaletteRegistryService);
    const handle: ChatPaletteHandle = {
      kind: 'chat',
      openPalette: vi.fn(() => true),
      showsPalette: () => false,
      goesAlong: () => false,
      putPaletteAway: vi.fn(),
      bringForward: vi.fn(),
    };
    registry.register(handle);
    const npc = makeCharacter('A', { isNpc: true });

    (component as unknown as NpcBarInternals).select(npc);

    expect(handle.openPalette).toHaveBeenCalledWith(npc.identifier);
    expect(handle.bringForward).toHaveBeenCalled();
    expect(panelStub.openLazy).not.toHaveBeenCalled();
  });

  it('opens one when none is', () => {
    const npc = makeCharacter('B', { isNpc: true });

    (component as unknown as NpcBarInternals).select(npc);

    expect(panelStub.openLazy).toHaveBeenCalledTimes(1);
  });

  it('takes a character off the list', () => {
    const character = makeCharacter('D', { isNpc: true });
    expect(component.npcs()).toContain(character);

    (component as unknown as NpcBarInternals).unregister(character);

    expect(character.isNpc).toBe(false);
  });

  it('narrows the strip by a word in the name', () => {
    makeCharacter('ゴブリンA', { isNpc: true });
    makeCharacter('ゴブリンB', { isNpc: true });
    makeCharacter('村長', { isNpc: true });

    expect(component.filteredNpcs()).toHaveLength(3);

    component.search.set('ゴブリン');

    expect(component.filteredNpcs().map((npc) => npc.name)).toEqual(['ゴブリンA', 'ゴブリンB']);
  });

  it('folds width so a full-width search still finds a half-width name', () => {
    makeCharacter('HPポーション', { isNpc: true });

    component.search.set('ＨＰ');

    expect(component.filteredNpcs()).toHaveLength(1);
  });

  it('says nothing matched rather than that there are none', () => {
    makeCharacter('ゴブリン', { isNpc: true });
    TestBed.inject(NpcBarService).open();
    component.search.set('zzz');
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('一致する NPC がいません');
  });

  describe('the scope it lists', () => {
    function pressScope(scope: string): void {
      const button = fixture.nativeElement.querySelector(`[data-scope="${scope}"]`) as HTMLButtonElement;
      button.click();
      fixture.detectChanges();
    }

    beforeEach(() => {
      makeCharacter('卓のゴブリン', { isNpc: true });
      makeCharacter('共有のオーク', { isNpc: true, location: 'common' });
      makeCharacter('個人のボス', { isNpc: true, location: 'peer-1' });
      TestBed.inject(NpcBarService).open();
      fixture.detectChanges();
    });

    it('lists every NPC to begin with, and counts each scope on its button', () => {
      expect(component.filteredNpcs()).toHaveLength(3);
      const counts = [...fixture.nativeElement.querySelectorAll('[data-scope]')].map((button: HTMLElement) => [
        button.dataset['scope'],
        button.querySelector('span')?.textContent,
      ]);
      expect(counts).toEqual([
        ['all', '3'],
        ['table', '1'],
        ['away', '2'],
      ]);
    });

    it('lists those on the table alone, or those kept elsewhere alone, as its buttons are pressed', () => {
      pressScope('table');
      expect(component.filteredNpcs().map((npc) => npc.name)).toEqual(['卓のゴブリン']);

      pressScope('away');
      expect(
        component
          .filteredNpcs()
          .map((npc) => npc.name)
          .sort()
      ).toEqual(['個人のボス', '共有のオーク']);

      pressScope('all');
      expect(component.filteredNpcs()).toHaveLength(3);
    });

    it('follows a piece brought onto the table', async () => {
      pressScope('table');
      const boss = component.npcs().find((npc) => npc.name === '個人のボス')!;

      boss.setLocation('table');
      await Promise.resolve();

      expect(
        component
          .filteredNpcs()
          .map((npc) => npc.name)
          .sort()
      ).toEqual(['個人のボス', '卓のゴブリン']);
    });

    it('searches within the scope picked', () => {
      pressScope('away');
      component.search.set('ゴブリン');
      fixture.detectChanges();

      expect(component.filteredNpcs()).toHaveLength(0);
      expect(fixture.nativeElement.textContent).toContain('一致する NPC がいません');
    });

    it('says the scope holds nobody rather than that nothing is registered', () => {
      for (const npc of component.npcs()) {
        npc.location.name = 'common';
        npc.update();
      }
      pressScope('table');

      expect(fixture.nativeElement.textContent).toContain('テーブルにいるNPCがいません');
    });

    it('keeps the scope picked for the next time the bar is made', () => {
      pressScope('table');

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });

      expect(TestBed.inject(NpcBarService).scope()).toBe('table');
    });
  });
});
