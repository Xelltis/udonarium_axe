import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Card, CardState } from '@axe/domain/card/card';
import { DataElement } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SheetCardFormComponent } from '@axe/features/character/game-character-sheet/sheet-card-form.component';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SheetCardFormComponent', () => {
  let fixture: ComponentFixture<SheetCardFormComponent>;
  let component: SheetCardFormComponent;

  function root(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SheetCardFormComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(SheetCardFormComponent);
    component = fixture.componentInstance;
  });

  it('passes its buttons on to the sheet: editing, either face, copying and saving', () => {
    const card = Card.create('Buttons', 'front.png', 'back.png');
    fixture.componentRef.setInput('card', card);
    const pressed: string[] = [];
    component.editToggled.subscribe(() => pressed.push('edit'));
    component.imagePick.subscribe((face) => pressed.push(face));
    component.copyPressed.subscribe(() => pressed.push('copy'));
    component.savePressed.subscribe(() => pressed.push('save'));

    try {
      fixture.detectChanges();
      const buttons = [...root().querySelectorAll<HTMLButtonElement>('button')];
      for (const button of buttons) button.click();

      expect(pressed).toEqual(['edit', 'copy', 'save', 'front', 'back']);
    } finally {
      card.destroy();
    }
  });

  it('offers to add game data only while the sheet is being edited', () => {
    const card = Card.create('Editing', 'front.png', 'back.png');
    fixture.componentRef.setInput('card', card);
    let added = 0;
    component.addPressed.subscribe(() => added++);

    try {
      fixture.detectChanges();
      const before = root().querySelectorAll('button').length;

      fixture.componentRef.setInput('isEdit', true);
      fixture.detectChanges();
      const buttons = [...root().querySelectorAll<HTMLButtonElement>('button')];
      expect(buttons.length).toBeGreaterThan(before);
      buttons[buttons.length - 1].click();

      expect(added).toBe(1);
    } finally {
      card.destroy();
    }
  });

  it('writes the name and the size, the size rounded and held between 1 and 20', () => {
    const card = Card.create('Named', 'front.png', 'back.png');
    fixture.componentRef.setInput('card', card);

    try {
      fixture.detectChanges();
      const name = root().querySelector<HTMLInputElement>('input[type="text"]')!;
      name.value = 'Renamed';
      name.dispatchEvent(new Event('change'));
      const size = root().querySelector<HTMLInputElement>('input[type="number"][max="20"]')!;
      size.value = '99';
      size.dispatchEvent(new Event('change'));

      expect(card.name).toBe('Renamed');
      expect(card.size).toBe(20);
    } finally {
      card.destroy();
    }
  });

  it('holds the popup the card opens to the sizes a popup may have', () => {
    const card = Card.create('Popup', 'front.png', 'back.png');
    fixture.componentRef.setInput('card', card);

    try {
      fixture.detectChanges();
      const width = root().querySelector<HTMLInputElement>('input[name="card-overview-width-number"]')!;
      width.value = '5000';
      width.dispatchEvent(new Event('change'));
      const height = root().querySelector<HTMLInputElement>('input[name="card-overview-height-number"]')!;
      height.value = '10';
      height.dispatchEvent(new Event('change'));

      expect(card.overViewWidth).toBe(800);
      expect(card.overViewMaxHeight).toBe(250);
    } finally {
      card.destroy();
    }
  });

  it('writes face text still waiting when the form is taken away', () => {
    vi.useFakeTimers();
    const card = Card.create('Leaving', 'front.png', 'back.png');
    fixture.componentRef.setInput('card', card);
    const textarea = document.createElement('textarea');
    textarea.value = 'Left behind';

    try {
      component.setCardOwnFaceText(card, { target: textarea } as unknown as Event);
      fixture.destroy();

      expect(card.faceText).toBe('Left behind');
    } finally {
      vi.useRealTimers();
      card.destroy();
    }
  });

  it('debounces card face text while typing and flushes it on request', () => {
    vi.useFakeTimers();
    const card = Card.create('Information', 'front.png', 'back.png');
    fixture.componentRef.setInput('card', card);
    const textarea = document.createElement('textarea');
    textarea.value = 'First draft';

    try {
      component.setCardOwnFaceText(card, { target: textarea } as unknown as Event);
      expect(card.faceText).toBe('');

      vi.advanceTimersByTime(65);
      expect(card.faceText).toBe('');
      vi.advanceTimersByTime(1);
      expect(card.faceText).toBe('First draft');

      textarea.value = 'Final draft';
      component.setCardOwnFaceText(card, { target: textarea } as unknown as Event);
      component.flushCardOwnText();
      expect(card.faceText).toBe('Final draft');
    } finally {
      vi.useRealTimers();
      card.destroy();
    }
  });

  it('takes a new font size as it is typed rather than waiting for the field to be left', () => {
    const card = Card.create('Sized card', 'front.png', 'back.png');
    fixture.componentRef.setInput('card', card);

    try {
      fixture.detectChanges();
      const field = fixture.nativeElement.querySelector('input[type="number"][max="120"]') as HTMLInputElement;
      expect(field.value).toBe(`${Card.DEFAULT_FACE_FONT_SIZE}`);

      field.value = '1';
      field.dispatchEvent(new Event('input'));
      expect(card.faceFontSize).toBe(1);
    } finally {
      card.destroy();
    }
  });

  it('lets a colour be picked for the face text and keeps it from a hidden card', () => {
    const card = Card.create('Coloured card', 'front.png', 'back.png');
    fixture.componentRef.setInput('card', card);
    const picker = document.createElement('input');
    picker.type = 'color';
    picker.value = '#ff8800';

    try {
      component.setCardOwnFaceFontColor(card, { target: picker } as unknown as Event);
      expect(card.faceFontColor).toBe('#ff8800');
      expect(component.cardOwnFaceFontColor(card)).toBe('#ff8800');

      card.state = CardState.BACK;
      card.owner = 'another-user';
      expect(component.cardOwnFaceFontColor(card)).toBe(Card.DEFAULT_FACE_FONT_COLOR);

      picker.value = '#00ff00';
      component.setCardOwnFaceFontColor(card, { target: picker } as unknown as Event);
      expect(card.faceFontColor).toBe('#ff8800');
    } finally {
      card.destroy();
    }
  });

  it('writes the back text once typing settles, from the field under the face text', () => {
    vi.useFakeTimers();
    const card = Card.create('Back', 'front.png', 'back.png');
    fixture.componentRef.setInput('card', card);

    try {
      fixture.detectChanges();
      const fields = [...root().querySelectorAll('textarea')];
      const field = root().querySelector('[data-testid="card-back-text"]') as HTMLTextAreaElement;
      expect(fields.indexOf(field)).toBe(fields.length - 1);
      expect(field.value).toBe('');

      field.value = '罠';
      field.dispatchEvent(new Event('input'));
      expect(card.backText).toBe('');
      vi.advanceTimersByTime(66);

      expect(card.backText).toBe('罠');
      expect(card.faceText).toBe('');
    } finally {
      vi.useRealTimers();
      card.destroy();
    }
  });

  it('writes face text still waiting before back text typed next, each to its own side', () => {
    vi.useFakeTimers();
    const card = Card.create('Both', 'front.png', 'back.png');
    fixture.componentRef.setInput('card', card);
    const typed = (value: string) => ({ target: Object.assign(document.createElement('textarea'), { value }) });

    try {
      component.setCardOwnFaceText(card, typed('表の文') as unknown as Event);
      component.setCardOwnBackText(card, typed('裏の文') as unknown as Event);
      expect(card.faceText).toBe('表の文');
      expect(card.backText).toBe('');

      component.flushCardOwnText();

      expect(card.backText).toBe('裏の文');
      expect(card.faceText).toBe('表の文');
    } finally {
      vi.useRealTimers();
      card.destroy();
    }
  });

  it('shows and writes the back text of a card whose front is kept from the seat, which everyone is handed', () => {
    vi.useFakeTimers();
    const card = Card.create('Hidden back', 'front.png', 'back.png');
    card.backText = 'イベント';
    card.state = CardState.BACK;
    card.owner = 'another-user';
    fixture.componentRef.setInput('card', card);

    try {
      fixture.detectChanges();
      const field = root().querySelector('[data-testid="card-back-text"]') as HTMLTextAreaElement;
      expect(field.value).toBe('イベント');

      component.setCardOwnBackText(card, { target: Object.assign(field, { value: '罠' }) } as unknown as Event);
      component.flushCardOwnText();

      expect(card.backText).toBe('罠');
    } finally {
      vi.useRealTimers();
      card.destroy();
    }
  });

  it('switches the face text and the back text each between as typed and formatted, the words left as they were', () => {
    const card = Card.create('Formatted', 'front.png', 'back.png');
    card.faceText = '# 宝';
    fixture.componentRef.setInput('card', card);
    const press = (testId: string) => {
      root().querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!.click();
      fixture.detectChanges();
    };

    try {
      fixture.detectChanges();
      press('card-face-format-formatted');
      expect([card.faceTextFormatted, card.backTextFormatted, card.faceText]).toEqual([true, false, '# 宝']);
      expect(root().querySelector('[data-testid="card-face-format-formatted"]')!.getAttribute('aria-checked')).toBe(
        'true'
      );

      press('card-back-format-formatted');
      press('card-face-format-plain');
      expect([card.faceTextFormatted, card.backTextFormatted]).toEqual([false, true]);
    } finally {
      card.destroy();
    }
  });

  it('keeps the switch for the face text from a seat that may not read the face, and takes no change from it', () => {
    const card = Card.create('Hidden format', 'front.png', 'back.png');
    card.state = CardState.BACK;
    card.owner = 'another-user';
    fixture.componentRef.setInput('card', card);

    try {
      fixture.detectChanges();
      expect(root().querySelector('[data-testid="card-face-format-formatted"]')).toBeNull();
      expect(root().querySelector('[data-testid="card-back-format-formatted"]')).not.toBeNull();

      component.setCardFaceFormatted(card, true);
      expect(card.faceTextFormatted).toBe(false);
    } finally {
      card.destroy();
    }
  });

  it('does not put a hidden card face text into the editing DOM', () => {
    const card = Card.create('Hidden card', 'front.png', 'back.png');
    card.faceText = 'secret text';
    card.state = CardState.BACK;
    card.owner = 'another-user';
    fixture.componentRef.setInput('card', card);

    try {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('[data-card-face-locked]')).toBeTruthy();
      expect(fixture.nativeElement.querySelector('textarea:not([data-testid="card-back-text"])')).toBeNull();
      expect(fixture.nativeElement.textContent).not.toContain('secret text');
      expect(component.cardOwnFaceText(card)).toBe('');
    } finally {
      card.destroy();
    }
  });

  it('ignores text updates while the card face is hidden', () => {
    const card = Card.create('Hidden card', 'front.png', 'back.png');
    card.faceText = 'original secret';
    card.state = CardState.BACK;
    card.owner = 'another-user';
    fixture.componentRef.setInput('card', card);
    const textarea = document.createElement('textarea');
    textarea.value = 'attempted overwrite';

    try {
      component.setCardOwnFaceText(card, { target: textarea } as unknown as Event);
      expect(card.faceText).toBe('original secret');
    } finally {
      card.destroy();
    }
  });

  it('keeps another users claimed face out of the editor even if its state is front', () => {
    const card = Card.create('Claimed card', 'front.png', 'back.png');
    card.faceText = 'claimed secret';
    card.owner = 'another-user';
    fixture.componentRef.setInput('card', card);

    try {
      expect(component.canReadCardFace(card)).toBe(false);
      expect(component.cardOwnFaceText(card)).toBe('');
    } finally {
      card.destroy();
    }
  });

  describe('the front of a card turned face down while the sheet is open', () => {
    let card: Card;

    beforeEach(() => {
      beMyself('me');
      PeerCursor.createMyCursor();
      PeerCursor.myCursor.userId = 'me';
      card = Card.create('秘密の鍵', 'front.png', 'back.png');
      card.location.name = 'table';
      card.detailDataElement!.appendChild(DataElement.create('効果', '地下室を開ける'));
      fixture.componentRef.setInput('card', card);
    });

    afterEach(() => {
      card.destroy();
      PeerCursor.myCursor = null!;
    });

    async function shown(): Promise<{ front: boolean; name: boolean; data: boolean }> {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return {
        front: root().querySelector('[data-card-front-locked]') === null,
        name: root().querySelector('input[type="text"]') !== null,
        data: root().querySelector('[game-data-element]') !== null,
      };
    }

    it('is kept from a player, picture, name and game data, and takes no new name', async () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      expect(await shown()).toEqual({ front: true, name: true, data: true });

      card.faceDown();
      expect(await shown()).toEqual({ front: false, name: false, data: false });
      const typed = document.createElement('input');
      typed.value = '偽物';
      component.setCardOwnName(card, { target: typed } as unknown as Event);
      expect(card.name).toBe('秘密の鍵');
    });

    it('is shown whole to the game master', async () => {
      PeerCursor.myCursor.role = PeerRole.GameMaster;
      card.state = CardState.BACK;
      card.owner = 'another-user';

      expect(await shown()).toEqual({ front: true, name: true, data: true });
    });
  });
});
