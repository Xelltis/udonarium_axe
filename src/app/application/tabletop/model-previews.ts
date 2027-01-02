import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { bundledModelFileUrl, bundledModelName } from '@axe/core/storage/bundled-models';
import { MODEL_TYPE } from '@axe/core/storage/model-file';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { bundledModelUrl } from '@axe/domain/tabletop/bundled-model-url';

/**
 * The models shown to this seat before anything drawn as them is on the table: the room's own where it holds them,
 * and those bundled with the app read here for as long as whoever shows them stands, without the room being given
 * any. Provided with what shows them, one apiece.
 */
@Injectable()
export class ModelPreviews {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly modelStorage = inject(ModelStorage);
  private readonly read = signal<ReadonlyMap<string, string>>(new Map());
  private readonly asked = new Set<string>();
  private isGone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.isGone = true;
      for (const url of this.read().values()) URL.revokeObjectURL(url);
    });
  }

  /**
   * Where a model is read from, by its name or by the identifier the room holds it under; empty for one still to
   * come, which is asked for, and told of once it has.
   */
  urlOf(model: string): string {
    this.objectChange.fileVersion();
    const held = this.modelStorage.get(model)?.url;
    if (held) return held;
    const read = this.read().get(model);
    if (read === undefined) this.fetch(model);
    return read ?? '';
  }

  private fetch(model: string): void {
    const light = bundledModelName(model);
    const url = light ? bundledModelFileUrl(light) : bundledModelUrl(model);
    if (!url || this.asked.has(model)) return;
    this.asked.add(model);
    fetch(url)
      .then((response) => (response.ok ? response.blob() : Promise.reject(new Error(model))))
      .then((bytes) => {
        if (this.isGone) return;
        const read = URL.createObjectURL(new Blob([bytes], { type: MODEL_TYPE }));
        this.read.update((models) => new Map(models).set(model, read));
      })
      .catch(() => this.asked.delete(model));
  }
}
