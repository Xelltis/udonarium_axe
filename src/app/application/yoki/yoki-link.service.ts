import { computed, inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';
import type { YokiLink } from '@axe/domain/yoki/yoki-link';

/** The session of Yoki this room was laid out for, read again as the settings of the room change. */
@Injectable({ providedIn: 'root' })
export class YokiLinkService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);

  readonly link = computed<YokiLink | null>(() => {
    this.objectChange.versionOf('Config')();
    return this.objectStore.get<Config>('Config')?.yokiLink ?? null;
  });
}
