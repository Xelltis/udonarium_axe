import { computed, inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { SwitchFlagMove } from '@axe/domain/tabletop/board-switch/switch-effect-action';
import { flagNamed, flagValueAfter, SwitchFlag } from '@axe/domain/tabletop/board-switch/switch-flag';

/**
 * The room's flags (`SwitchFlag`): what each holds, and the changes the switches make to them.
 *
 * A flag a switch names that the room does not have yet is made as the switch first changes it, so
 * the master can write the switches first and never has to make the flags by hand. Asked about
 * before it is made, it holds nought.
 */
@Injectable({ providedIn: 'root' })
export class SwitchFlagService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);

  /** Every flag of the room, in the order they were made, followed as they come, go and change. */
  readonly flags = computed<readonly SwitchFlag[]>(() => {
    this.objectChange.collectionOf(SwitchFlag.aliasName)();
    const flags = this.objectStore.getObjects<SwitchFlag>(SwitchFlag);
    for (const flag of flags) this.objectChange.versionOf(flag.identifier)();
    return flags;
  });

  /** What the flag of a name holds now; nought where the room has none of that name. */
  valueOf(name: string): number {
    return flagNamed(this.objectStore.getObjects<SwitchFlag>(SwitchFlag), name)?.amount ?? 0;
  }

  /** Adds to, takes from or sets the flag of a name, making it where the room has none yet. */
  change(name: string, move: SwitchFlagMove, by: number): void {
    const called = name.trim();
    if (called.length < 1) return;
    const flag = flagNamed(this.objectStore.getObjects<SwitchFlag>(SwitchFlag), called) ?? this.make(called);
    const next = flagValueAfter(flag.amount, move, by);
    if (next !== flag.amount || flag.value !== next) flag.value = next;
  }

  /**
   * Makes a flag under the name given, holding nought, where the room has none of that name; null
   * where it has, as two flags of one name would leave the switches reading only the first.
   */
  create(name: string): SwitchFlag | null {
    const called = name.trim();
    if (called.length < 1 || flagNamed(this.objectStore.getObjects<SwitchFlag>(SwitchFlag), called)) return null;
    return this.make(called);
  }

  /**
   * Calls a flag by another name. Refused, answering false, for an empty name and for one another flag
   * of the room goes by, as the switches would then read only one of the two.
   */
  rename(flag: SwitchFlag, name: string): boolean {
    const called = name.trim();
    if (called.length < 1) return false;
    const other = flagNamed(this.objectStore.getObjects<SwitchFlag>(SwitchFlag), called);
    if (other && other !== flag) return false;
    if (flag.name !== called) flag.name = called;
    return true;
  }

  /** Sets what a flag holds, kept within the limit either way. */
  setValue(flag: SwitchFlag, value: number): void {
    const next = flagValueAfter(flag.amount, 'set', value);
    if (flag.value !== next) flag.value = next;
  }

  /** Sets every flag of the room back to nought, as a dungeon is set up again for the next party. */
  resetAll(): void {
    for (const flag of this.objectStore.getObjects<SwitchFlag>(SwitchFlag)) this.setValue(flag, 0);
  }

  /** Takes a flag out of the room. A switch that names it again makes it afresh, holding nought. */
  remove(flag: SwitchFlag): void {
    flag.destroy();
  }

  /** A name no flag of the room goes by, the next of the numbered ones the words given make. */
  freeName(numbered: (index: number) => string): string {
    const flags = this.objectStore.getObjects<SwitchFlag>(SwitchFlag);
    for (let index = flags.length + 1; ; index++) {
      const name = numbered(index);
      if (!flagNamed(flags, name)) return name;
    }
  }

  private make(name: string): SwitchFlag {
    const flag = new SwitchFlag();
    flag.name = name;
    flag.value = 0;
    flag.initialize();
    return flag;
  }
}
