import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { ImageTagLockService } from '@axe/application/file/image-tag-lock.service';
import { textureImagesOf } from '@axe/application/file/texture-images';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import {
  TEXTURE_ASSET_URLS,
  TEXTURE_BASE_COLOR,
  TEXTURE_IDS,
  WALL_TEXTURE_ASSET_URLS,
  WALL_TEXTURE_BASE_COLOR,
  WALL_TEXTURE_IDS,
} from '@axe/domain/media/texture-catalog';
import { TERRAIN_FACE_KEYS, type TerrainFaceImages } from '@axe/domain/tabletop/function-paint';
import { TextureIntakeService } from '@axe/features/map-editor/editor/texture-intake.service';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';
import { TranslocoModule } from '@jsverse/transloco';

type Face = keyof TerrainFaceImages;

/**
 * The pictures the faces of a block wear, each chosen among the stone and the ground bundled with the app,
 * the textures of the room, its whole library of images, or a file read in there and then.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-face-pictures',
  templateUrl: './map-editor-face-pictures.component.html',
  host: { class: 'flex flex-col gap-1' },
  imports: [TranslocoModule],
})
export class MapEditorFacePicturesComponent {
  private readonly imageStorage = inject(ImageStorage);
  private readonly dungeonBuild = inject(DungeonBuildService);
  private readonly textureIntake = inject(TextureIntakeService);
  private readonly tagLock = inject(ImageTagLockService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly modalService = inject(ModalService);

  /** The picture of each face, by the identifier the room holds it under; empty for none. */
  readonly images = input.required<TerrainFaceImages>();
  /** The pictures as one face of them was changed. */
  readonly changed = output<TerrainFaceImages>();

  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');

  protected readonly faces = TERRAIN_FACE_KEYS;
  protected readonly wallTextureIds = WALL_TEXTURE_IDS;
  protected readonly wallTextureAssetUrls = WALL_TEXTURE_ASSET_URLS;
  protected readonly wallTextureBaseColor = WALL_TEXTURE_BASE_COLOR;
  protected readonly groundTextureIds = TEXTURE_IDS;
  protected readonly textureAssetUrls = TEXTURE_ASSET_URLS;
  protected readonly textureBaseColor = TEXTURE_BASE_COLOR;
  protected readonly roomTextures = computed<ImageFile[]>(() => textureImagesOf(this.objectChange, this.tagLock));

  /** The face whose pictures are laid open to choose among; empty for none. */
  protected readonly open = signal<Face | ''>('');
  /** The face the file asked for is to be worn by. */
  private awaiting: Face | null = null;

  protected urlOf(face: Face): string | null {
    this.objectChange.fileVersion();
    const id = this.images()[face];
    return id ? (this.imageStorage.get(id)?.url ?? null) : null;
  }

  protected toggle(face: Face): void {
    this.open.update((held) => (held === face ? '' : face));
  }

  protected wear(face: Face, identifier: string): void {
    this.changed.emit({ ...this.images(), [face]: identifier });
    this.open.set('');
  }

  /** Dresses a face in a picture that ships with the app, the way the dungeons are built. */
  protected wearBundled(face: Face, url: string): void {
    const identifier = this.dungeonBuild.registerAsset(url);
    if (identifier.length > 0) this.wear(face, identifier);
  }

  /** Has the picture of a face chosen from the whole image library. */
  protected async chooseFromLibrary(face: Face): Promise<void> {
    const id = await this.modalService.open<string>(FileSelecterComponent, { isAllowedEmpty: true }).catch(() => null);
    if (id !== null) this.wear(face, id);
  }

  protected askForFile(face: Face): void {
    this.awaiting = face;
    this.fileInput()?.nativeElement.click();
  }

  protected async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const face = this.awaiting;
    this.awaiting = null;
    if (!file || !face) return;
    const imageFile = await this.textureIntake.takeIn(file);
    if (imageFile) this.wear(face, imageFile.identifier);
  }
}
