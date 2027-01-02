import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ImageTagLockService } from '@axe/application/file/image-tag-lock.service';
import { textureImagesOf } from '@axe/application/file/texture-images';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { FLOOR_SHELVES, type FloorShelf } from '@axe/domain/map-editor/floor-shelves';
import { NATURAL_GROUNDS } from '@axe/domain/map-editor/soft-paint';
import { TEXTURE_ASSET_URLS, TEXTURE_BASE_COLOR, TextureId, tileCellsOf } from '@axe/domain/media/texture-catalog';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { TextureIntakeService } from '@axe/features/map-editor/editor/texture-intake.service';
import { FileNamePipe } from '@axe/ui/pipes/file-name.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** Which floors are shown: every one, those of a kind, or the room's own pictures. */
type Kind = 'all' | FloorShelf | 'room';

/**
 * The textures to paint or stroke with: the swatches the tool is built with, kind by kind, the pictures the room
 * filed as textures, a button to take one in, and how large and how turned the texture is laid.
 */
@Component({
  selector: 'map-editor-texture-picker',
  templateUrl: './map-editor-texture-picker.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FileNamePipe, FormsModule, TranslocoModule],
  host: { class: 'contents' },
})
export class MapEditorTexturePickerComponent {
  protected readonly state = inject(MapEditorState);
  private readonly imageStorage = inject(ImageStorage);
  private readonly textureIntake = inject(TextureIntakeService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tagLock = inject(ImageTagLockService);

  private readonly textureFileInput = viewChild<ElementRef<HTMLInputElement>>('textureFileInput');

  protected readonly textureBaseColor = TEXTURE_BASE_COLOR;
  protected readonly textureAssetUrls = TEXTURE_ASSET_URLS;

  protected readonly kinds: readonly Kind[] = ['all', ...FLOOR_SHELVES.map(([kind]) => kind), 'room'];
  protected readonly kind = signal<Kind>('all');
  protected readonly sections = computed(() => {
    const kind = this.kind();
    return FLOOR_SHELVES.filter(([one]) => kind === 'all' || kind === one).map(([one, ids]) => ({ kind: one, ids }));
  });
  /** Whether the pictures of the room's own are shown, with the button that takes one in. */
  protected readonly showsRoom = computed(() => this.kind() === 'all' || this.kind() === 'room');

  protected readonly imageTextures = computed<ImageFile[]>(() => textureImagesOf(this.objectChange, this.tagLock));

  /** How large a floor is laid in its swatch: about two and a half cells of it, for one drawn wide to be told by its stones. */
  protected swatchSizeOf(id: TextureId): string {
    return `${Math.max(100, Math.round((tileCellsOf(id) / 2.5) * 100))}%`;
  }

  protected selectTexture(id: TextureId): void {
    this.state.textureId.set(id);
    this.state.fillMode.set('texture');
    // Grass and earth go into one another, and what is laid by hand keeps to the cells, until asked otherwise.
    this.state.paintsSoft.set(NATURAL_GROUNDS.has(id));
  }

  protected selectImageTexture(file: ImageFile): void {
    this.state.textureId.set('image:' + file.identifier);
    this.state.fillMode.set('texture');
  }

  protected isActiveImageTexture(file: ImageFile): boolean {
    return this.state.textureId() === 'image:' + file.identifier;
  }

  protected triggerTextureUpload(): void {
    this.textureFileInput()?.nativeElement.click();
  }

  protected async onTextureFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const imageFile = await this.textureIntake.takeIn(file);
    if (!imageFile) return;
    this.state.fillMode.set('texture');
    this.state.textureId.set('image:' + imageFile.identifier);
  }
}
