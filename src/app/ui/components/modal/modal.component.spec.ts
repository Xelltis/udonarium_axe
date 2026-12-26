import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ModalComponent } from '@axe/ui/components/modal/modal.component';

/** The components with a template of their own under a directory. */
function componentsUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return componentsUnder(path);
    return path.endsWith('.component.ts') && existsSync(path.replace(/\.ts$/, '.html')) ? [path] : [];
  });
}

describe('ModalComponent', () => {
  let component: ModalComponent;
  let fixture: ComponentFixture<ModalComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ModalComponent],
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(ModalComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  describe('title getter', () => {
    it('reads its title from the modal service', () => {
      component.modalService.title = 'テストタイトル';
      expect(component.title).toBe('テストタイトル');
    });
  });

  describe('the close button', () => {
    it('is named, as it shows only a cross', () => {
      fixture.detectChanges();

      const close = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
      expect(close.title).toBe('閉じる');
      expect(close.getAttribute('aria-label')).toBe('閉じる');
    });
  });

  describe('the fitWidth option', () => {
    it('uses a fixed width by default', () => {
      fixture.detectChanges();
      const panel = fixture.nativeElement.querySelector('.animate-fly-in') as HTMLElement;
      expect(panel.classList.contains('w-200')).toBe(true);
      expect(panel.classList.contains('w-fit')).toBe(false);
    });

    it('lets the child decide the width when fitWidth is set', () => {
      vi.spyOn(component.modalService, 'option', 'get').mockReturnValue({ fitWidth: true });
      fixture.detectChanges();
      const panel = fixture.nativeElement.querySelector('.animate-fly-in') as HTMLElement;
      expect(panel.classList.contains('w-fit')).toBe(true);
      expect(panel.classList.contains('w-200')).toBe(false);
    });
  });

  describe('a content with a width of its own', () => {
    it('has the frame drawn as wide as it is', () => {
      component.modalService.fitsContent.set(true);
      fixture.detectChanges();
      const panel = fixture.nativeElement.querySelector('.animate-fly-in') as HTMLElement;
      expect(panel.classList.contains('w-fit')).toBe(true);
      expect(panel.classList.contains('w-200')).toBe(false);
    });

    it('says so, in every dialog that is given one', () => {
      const silent = componentsUnder('src/app').filter((path) => {
        const source = readFileSync(path, 'utf8');
        const root = /<(?:div|form)\b[^>]*>/.exec(readFileSync(path.replace(/\.ts$/, '.html'), 'utf8'))?.[0] ?? '';
        return (
          /dialog\.component\.ts$/.test(path) &&
          /\bmax-w-full\b/.test(root) &&
          /\bw-\d+/.test(root) &&
          !source.includes('modalFitsContent')
        );
      });

      expect(silent).toEqual([]);
    });
  });

  it('rotates a modal toward the direction inherited from its menu action', () => {
    component.modalService.rotationDegrees.set(270);
    fixture.detectChanges();

    const panel = fixture.nativeElement.querySelector('.animate-fly-in') as HTMLElement;
    expect(panel.style.rotate).toBe('270deg');
    expect(panel.dataset['modalRotation']).toBe('270');
    expect(panel.style.maxWidth).toBe('calc(100dvh - 10px)');
    expect(panel.style.maxHeight).toBe('calc(100vw - 10px)');
  });
});
