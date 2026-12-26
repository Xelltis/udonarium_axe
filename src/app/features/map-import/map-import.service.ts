import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { type UvttBuildOptions, UvttBuildService } from '@axe/application/tabletop/uvtt-build.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { MAX_LOADED_IMAGE_BYTES } from '@axe/core/storage/file-archiver';
import { shrinkFileToFit } from '@axe/core/storage/image-shrink';
import { imageTypeOf } from '@axe/core/storage/image-sniff';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { readUvtt, type UvttMap } from '@axe/domain/map-import/uvtt';
import { fileUntaggedImage } from '@axe/domain/media/image-tagging';
import { MapImportDialogComponent } from '@axe/features/map-import/map-import-dialog.component';

/** What is asked of a map, everything but its picture as the room comes to hold it. */
export type MapImportChoice = Omit<UvttBuildOptions, 'imageIdentifier'>;

/** What the box that asks is given. */
export interface MapImportQuestion {
  readonly title: string;
  readonly map: UvttMap;
  readonly name: string;
  /** The picture of the map, or null for one written without any that can be read. */
  readonly picture: File | null;
}

/** Makes a table of a map file: reads it, asks what of it is wanted, takes its picture in and builds it. */
@Injectable({ providedIn: 'root' })
export class MapImportService {
  private readonly modal = inject(ModalService);
  private readonly snackbar = inject(SnackbarService);
  private readonly builder = inject(UvttBuildService);
  private readonly images = inject(ImageStorage);
  private readonly t = inject(TRANSLATE_FN);

  async take(file: File): Promise<void> {
    const name = file.name.replace(/\.[^.]+$/, '');
    const map = readUvtt(await file.text());
    if (!map) {
      this.snackbar.show(this.t('feature.mapImport.unreadable', { name: file.name }));
      return;
    }
    const picture = await pictureOf(map, name);
    const question: MapImportQuestion = { title: this.t('feature.mapImport.title'), map, name, picture };
    const choice = await this.modal.open<MapImportChoice | null>(MapImportDialogComponent, question);
    if (choice) await this.make(map, picture, choice);
  }

  private async make(map: UvttMap, picture: File | null, choice: MapImportChoice): Promise<void> {
    this.snackbar.show(this.t('feature.mapImport.making', { name: choice.name }));
    try {
      const imageIdentifier = picture ? await this.takeIn(picture) : '';
      if (imageIdentifier === null) {
        this.snackbar.show(this.t('feature.mapImport.pictureTooLarge'));
        return;
      }
      const table = await this.builder.build(map, { ...choice, imageIdentifier });
      this.snackbar.show(this.t('feature.mapImport.made', { name: table.name }), {
        action: {
          label: this.t('feature.mapImport.goTo'),
          run: () => emitSelectGameTable({ identifier: table.identifier }),
        },
      });
    } catch (reason) {
      Logger.error('[MapImportService] 地図からテーブルを作れませんでした', reason);
      this.snackbar.show(this.t('feature.mapImport.failed'));
    }
  }

  /** Takes the picture of a map into the room, made to fit; answers its identifier, or null where it cannot be. */
  private async takeIn(picture: File): Promise<string | null> {
    const fitting = await shrinkFileToFit(picture, MAX_LOADED_IMAGE_BYTES);
    const image = fitting ? await this.images.addAsync(fitting, { putBack: true }) : null;
    if (!image) return null;
    fileUntaggedImage(image.identifier, this.t('feature.mapImport.tag'));
    return image.identifier;
  }
}

/** The picture a map file holds, as a file of the kind its bytes say; null where it holds none, or no bytes of one. */
async function pictureOf(map: UvttMap, name: string): Promise<File | null> {
  if (!map.picture) return null;
  try {
    const bytes = Uint8Array.from(atob(map.picture.replace(/\s/g, '')), (char) => char.charCodeAt(0));
    const type = await imageTypeOf(new Blob([bytes]));
    return type.startsWith('image/') ? new File([bytes], name, { type }) : null;
  } catch {
    return null;
  }
}
