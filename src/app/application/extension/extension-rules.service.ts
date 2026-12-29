import { computed, inject, Injectable, signal } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { type ExtensionRules, mayUseExtension } from '@axe/domain/extension/extension-rules';
import { Config } from '@axe/domain/peer/config';

/** Whether extensions run here: as the game master lets them in the room, and as the reader has them all stopped or not. */
@Injectable({ providedIn: 'root' })
export class ExtensionRulesService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly stopped = signal(readLocal(STORAGE_KEYS.extensionsStopped) === 'on');

  /** Whether the reader has all of theirs stopped on this screen. */
  readonly areStopped = this.stopped.asReadonly();
  readonly rules = computed<ExtensionRules>(() => {
    this.objectChange.versionOf('Config')();
    return Config.instance.extensionRules;
  });
  readonly mayRule = computed(() => {
    this.objectChange.trackMyCursor();
    return this.permission.isGameMaster();
  });

  mayRun(id: string): boolean {
    return !this.areStopped() && mayUseExtension(this.rules(), id);
  }

  stopAll(areStopped: boolean): void {
    this.stopped.set(areStopped);
    writeLocal(STORAGE_KEYS.extensionsStopped, areStopped ? 'on' : '');
  }

  rule(rules: ExtensionRules): void {
    if (this.permission.isGameMaster()) Config.instance.extensionRules = rules;
  }
}
