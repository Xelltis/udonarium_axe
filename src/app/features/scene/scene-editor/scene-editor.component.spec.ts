import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ModalService } from '@axe/application/ui/modal.service';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { CutIn } from '@axe/domain/media/cut-in';
import { Jukebox } from '@axe/domain/media/jukebox';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { sceneCastOf } from '@axe/domain/scene/scene-cast';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { ChatLineEditorComponent } from '@axe/features/chat/chat-line-editor/chat-line-editor.component';
import { SceneEditorComponent } from '@axe/features/scene/scene-editor/scene-editor.component';
import { installVoiceWords } from '@axe/features/voice/voice-words';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { TranslocoService } from '@jsverse/transloco';

describe('SceneEditorComponent', () => {
  let fixture: ComponentFixture<SceneEditorComponent>;
  let scene: BoardScene;
  let village: GameTable;

  function open(canEdit = true): HTMLElement {
    fixture = TestBed.createComponent(SceneEditorComponent);
    fixture.componentRef.setInput('scene', scene);
    fixture.componentRef.setInput('canEdit', canEdit);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  async function redraw(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function tick(root: HTMLElement, part: string, on = true): void {
    const box = root.querySelector<HTMLInputElement>(`[data-testid="scene-part-toggle-${part}"]`)!;
    box.checked = on;
    box.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.configureTestingModule({ imports: [SceneEditorComponent], providers: [...TEST_PROVIDERS] });
    village = new GameTable();
    village.name = '村';
    village.imageIdentifier = 'day';
    village.initialize();
    expect(TableSelecter.instance).toBeTruthy();
    emitSelectGameTable({ identifier: village.identifier });
    new Jukebox('Jukebox').initialize();
    scene = new BoardScene();
    scene.initialize();
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
  });

  it('fills a part ticked from the board as it stands, and empties it again unticked', async () => {
    const root = open();

    tick(root, 'floor');
    tick(root, 'darkness');
    await redraw();
    expect(scene.floorImageIdentifier).toBe('day');
    expect(scene.darkness).toBe('off');
    expect(root.querySelector('[data-testid="scene-picture-floorImageIdentifier"]')).not.toBeNull();

    tick(root, 'floor', false);
    await redraw();
    expect(scene.floorImageIdentifier).toBe('');
    expect(root.querySelector('[data-testid="scene-picture-floorImageIdentifier"]')).toBeNull();
  });

  it('takes the weather of the board with its ground and its wind, and writes a change to one of them alone', async () => {
    const root = open();
    tick(root, 'weather');
    await redraw();
    const kinds = root.querySelector<HTMLSelectElement>('[data-testid="scene-weather"]')!;
    kinds.selectedIndex = [...kinds.options].findIndex((option) => option.textContent?.trim() === '吹雪');
    kinds.dispatchEvent(new Event('change'));
    await redraw();
    const ground = root.querySelector<HTMLInputElement>('[data-testid="scene-weather-ground"]')!;
    ground.value = '80';
    ground.dispatchEvent(new Event('input'));

    expect(JSON.parse(scene.weather)).toMatchObject({ kind: 'blizzard', density: 0.6, ground: 0.8, wind: 90 });
  });

  it('offers the system tab for the words under its name in the reader language', async () => {
    const system = ChatTabList.instance.ensureSystemTab();
    try {
      TestBed.inject(TranslocoService).setActiveLang('en');
      const root = open();
      await redraw();

      const offered = [...root.querySelectorAll('option')].map((option) => option.textContent?.trim());
      expect(offered).toContain('System');
      expect(offered).not.toContain('システム');
    } finally {
      system.destroy();
    }
  });

  it('takes the characters out on the board as it is ticked, and lets go of them unticked', async () => {
    const mira = GameCharacter.create('ミラ', 1, '');
    try {
      const root = open();
      expect(root.querySelector('[data-testid="scene-cast"]')).toBeNull();

      tick(root, 'cast');
      await redraw();
      expect(sceneCastOf(scene.castMembers)?.map(({ key }) => key)).toEqual([mira.sceneKey]);
      expect(root.querySelector('[data-testid="scene-cast"]')).not.toBeNull();
      scene.castKeeps = 'true';

      tick(root, 'cast', false);
      expect([scene.castMembers, scene.castKeeps]).toEqual(['', '']);
    } finally {
      mira.destroy();
    }
  });

  it('darkens every screen while the scene changes, where its box is ticked', () => {
    const root = open();

    tick(root, 'fade');

    expect(scene.fade).toBe('true');
  });

  it('starts the music and background sounds as silence while the room plays none', () => {
    const root = open();

    tick(root, 'bgm');
    tick(root, 'bgs');

    expect([scene.bgm, scene.bgs]).toEqual(['stop', 'stop']);
  });

  it('has the voices of the call ring in the space the room rings in, or in none, and in the one chosen', async () => {
    const stopWords = installVoiceWords(TestBed.inject(TranslocoService));
    try {
      Config.instance.voiceRoomSpace = 'hall';
      const root = open();
      tick(root, 'voiceSpace');
      await redraw();
      expect(scene.voiceSpace).toBe('hall');
      expect(root.querySelector('[data-testid="scene-part-voiceSpace"]')!.textContent).toContain('場の響き');

      const space = root.querySelector<HTMLSelectElement>('[data-testid="scene-voice-space"]')!;
      expect([...space.options].map((option) => option.textContent?.trim())).toEqual([
        'なし',
        '部屋',
        '広間',
        '洞窟',
        '聖堂',
        '山びこ',
      ]);
      space.selectedIndex = 4;
      space.dispatchEvent(new Event('change'));
      expect(scene.voiceSpace).toBe('chapel');

      tick(root, 'voiceSpace', false);
      Config.instance.voiceRoomSpace = 'none';
      tick(root, 'voiceSpace');
      expect(scene.voiceSpace).toBe('none');
    } finally {
      stopWords();
      Config.instance.voiceRoomSpace = 'none';
    }
  });

  it('keeps the music ticked as a track or a playlist is chosen to put on, for one to be picked', async () => {
    const root = open();
    tick(root, 'bgm');
    await redraw();

    const mode = root.querySelector<HTMLSelectElement>('[data-testid="scene-bgm-mode"]')!;
    mode.selectedIndex = 1;
    mode.dispatchEvent(new Event('change'));
    await redraw();

    expect(scene.bgm).toBe('track');
    expect(root.querySelector<HTMLInputElement>('[data-testid="scene-part-toggle-bgm"]')!.checked).toBe(true);
    expect(root.querySelector('[data-testid="scene-bgm-track"]')).not.toBeNull();
  });

  describe('sharing the scene’s words', () => {
    /** Types into the field of the scene's words, as the field tells the editor of each key. */
    function type(words: string): void {
      const field = fixture.debugElement.query(By.directive(ChatLineEditorComponent))
        .componentInstance as ChatLineEditorComponent;
      field.draftChange.emit(words);
    }

    beforeEach(async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      open();
      await redraw();
    });

    afterEach(() => vi.useRealTimers());

    it('shares them at once when asked to, as before the scene is put on', () => {
      type('夜が来た ［月:image:moon］');
      expect(scene.text).toBe('');

      fixture.componentInstance.flushText();

      expect([scene.text, scene.stamps]).toEqual(['夜が来た ［月:image:moon］', 'image:moon']);
    });

    it('shares them a moment after the last key rather than at every key', () => {
      type('夜');
      vi.advanceTimersByTime(300);
      type('夜が来た');
      vi.advanceTimersByTime(300);
      expect(scene.text).toBe('');

      vi.advanceTimersByTime(100);

      expect(scene.text).toBe('夜が来た');
    });

    it('writes nothing more once the words were shared ahead of the wait', () => {
      type('夜が来た');
      fixture.componentInstance.flushText();
      scene.writeText('別の席が書いた');

      vi.advanceTimersByTime(1000);

      expect(scene.text).toBe('別の席が書いた');
    });

    it('shares what is still waiting as the editor goes', () => {
      type('夜が来た');

      fixture.destroy();

      expect(scene.text).toBe('夜が来た');
    });
  });

  it('shows the table chosen, by identifier and name', async () => {
    const cave = new GameTable();
    cave.name = '洞窟';
    cave.initialize();
    const root = open();
    tick(root, 'table');
    await redraw();

    const select = root.querySelector<HTMLSelectElement>('[data-testid="scene-table"]')!;
    select.selectedIndex = Array.from(select.options).findIndex((option) => option.textContent?.trim() === '洞窟');
    select.dispatchEvent(new Event('change'));

    expect([scene.tableIdentifier, scene.tableName]).toEqual([cave.identifier, '洞窟']);
  });

  it('takes a picture away where the empty picture is chosen', async () => {
    scene.floorImageIdentifier = 'night';
    vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue('null');
    const root = open();

    root.querySelector<HTMLButtonElement>('[data-testid="scene-picture-floorImageIdentifier"]')!.click();
    await redraw();

    expect(scene.floorImageIdentifier).toBe('none');
  });

  it('warns that a cut-in with music of its own cuts the scene’s music off', async () => {
    const loud = new CutIn();
    loud.audioIdentifier = 'fanfare';
    loud.initialize();
    scene.bgm = 'stop';
    scene.cutInIdentifiers = loud.identifier;

    const root = open();
    await redraw();

    expect(root.querySelector('[data-testid="scene-cut-in-music"]')).not.toBeNull();
  });

  it('changes nothing for a reader who may not change scenes', () => {
    const root = open(false);

    tick(root, 'floor');

    expect(scene.floorImageIdentifier).toBe('');
    expect(root.querySelector<HTMLInputElement>('[data-testid="scene-name"]')!.disabled).toBe(true);
  });
});
