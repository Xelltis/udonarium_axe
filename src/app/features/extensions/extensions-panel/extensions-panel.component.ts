import { ChangeDetectionStrategy, Component, computed, ElementRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ExtensionRulesService } from '@axe/application/extension/extension-rules.service';
import {
  type ExtensionProblem,
  ExtensionShelfService,
  type HeldExtension,
} from '@axe/application/extension/extension-shelf.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { isReadOnlyTool } from '@axe/core/agent/agent-tools';
import { EXTENSION_MODES, type ExtensionMode } from '@axe/domain/extension/extension-rules';
import { toolsAskedFor } from '@axe/features/extensions/extension-runner.service';
import { spotAlongside } from '@axe/ui/panel-spot';
import { TranslocoModule } from '@jsverse/transloco';

/** How large the panel of an extension opens. */
const EXTENSION_SIZE = { width: 420, height: 480 };

/** A tool or a site an extension asks for, as the reader lets it or not. */
interface Leave {
  readonly id: string;
  readonly isWriting: boolean;
}

/**
 * The reader's own extensions: brought from where their writer put them, looked over before they are let in, and each let
 * do no more than the reader ticks. What only reads is ticked to begin with, and what changes anything is not.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'extensions-panel',
  templateUrl: './extensions-panel.component.html',
  imports: [FormsModule, TranslocoModule],
  host: { class: 'block p-3' },
})
export class ExtensionsPanelComponent {
  protected readonly shelf = inject(ExtensionShelfService);
  protected readonly rules = inject(ExtensionRulesService);
  private readonly panels = inject(PanelService);
  private readonly confirm = inject(ConfirmService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly modes = EXTENSION_MODES;
  protected readonly address = signal('');
  protected readonly isBusy = signal(false);
  protected readonly problem = signal<ExtensionProblem | ''>('');
  /** The extension whose leave is being given, on the shelf already or about to be put there. */
  protected readonly looked = signal<HeldExtension | null>(null);
  protected readonly ticked = signal<ReadonlySet<string>>(new Set());
  protected readonly isNew = computed(() => !this.shelf.extensions().some(({ id }) => id === this.looked()?.id));

  protected readonly tools = computed<readonly Leave[]>(() =>
    toolsAskedFor(this.looked()?.manifest.tools ?? []).map((tool) => ({
      id: tool.name,
      isWriting: !isReadOnlyTool(tool),
    }))
  );
  /** The tools it asks for that this Axe has none of, or gives to no extension. */
  protected readonly unknown = computed(() => {
    const known = this.tools().map(({ id }) => id);
    return (this.looked()?.manifest.tools ?? []).filter((tool) => !known.includes(tool));
  });

  /** Those the game master may name for the room: their own, and those named already by whoever had them. */
  protected readonly listable = computed(() => {
    const own = this.shelf.extensions().map(({ id, manifest }) => ({ id, name: manifest.name }));
    const others = this.rules.rules().listed.filter((id) => !own.some((one) => one.id === id));
    return [...own, ...others.map((id) => ({ id, name: id }))];
  });

  protected async bring(): Promise<void> {
    if (this.isBusy() || !this.address().trim()) return;
    await this.lookOver(() => this.shelf.bring(this.address()));
  }

  protected async open(input: HTMLInputElement): Promise<void> {
    const [zip] = input.files ?? [];
    input.value = '';
    if (zip) await this.lookOver(() => this.shelf.open(zip));
  }

  /** Brings an extension again from where it came from, to be looked over anew where it asks for more. */
  protected async renew({ url }: HeldExtension): Promise<void> {
    await this.lookOver(() => this.shelf.bring(url));
  }

  protected giveLeave(extension: HeldExtension): void {
    this.problem.set('');
    this.looked.set(extension);
    this.ticked.set(new Set([...extension.granted, ...extension.hosts]));
  }

  protected tick(id: string, isTicked: boolean): void {
    this.ticked.update((ticked) => new Set(isTicked ? [...ticked, id] : [...ticked].filter((one) => one !== id)));
  }

  protected async keep(): Promise<void> {
    const extension = this.looked();
    if (!extension) return;
    const granted = this.tools().flatMap(({ id }) => (this.ticked().has(id) ? [id] : []));
    const hosts = extension.manifest.hosts.filter((host) => this.ticked().has(host));
    if (!(await this.shelf.keep({ ...extension, granted, hosts }))) return this.problem.set('noRoom');
    this.looked.set(null);
    this.address.set('');
  }

  protected putBack(): void {
    this.looked.set(null);
  }

  /** Opens an extension in a panel of its own, beside this one, so that what lets it and stops it stays in sight. */
  protected start(extension: HeldExtension): void {
    this.panels.openLazy(
      () =>
        import('@axe/features/extensions/extension-host/extension-host.component').then(
          (m) => m.ExtensionHostComponent
        ),
      { title: extension.manifest.name, ...EXTENSION_SIZE, ...this.spot(), single: `extension ${extension.id}` },
      (host) => host.extensionId.set(extension.id)
    );
  }

  /** Where a panel beside this one stands; anywhere for one opened from a window of its own. */
  private spot(): { left?: number; top?: number } {
    const panel = this.element.closest('[data-testid="ui-panel"]');
    if (!panel || this.element.ownerDocument !== document) return {};
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    return spotAlongside(panel.getBoundingClientRect(), EXTENSION_SIZE, viewport);
  }

  protected async remove(extension: HeldExtension): Promise<void> {
    const words = this.t('feature.extensions.removeAsk', { name: extension.manifest.name });
    if (await this.confirm.ask(words)) await this.shelf.remove(extension.id);
  }

  protected setMode(mode: ExtensionMode): void {
    this.rules.rule({ ...this.rules.rules(), mode });
  }

  protected list(id: string, isListed: boolean): void {
    const { mode, listed } = this.rules.rules();
    this.rules.rule({ mode, listed: [...listed.filter((one) => one !== id), ...(isListed ? [id] : [])] });
  }

  private async lookOver(bring: () => Promise<HeldExtension | ExtensionProblem>): Promise<void> {
    this.problem.set('');
    this.isBusy.set(true);
    const brought = await bring();
    this.isBusy.set(false);
    if (typeof brought === 'string') return this.problem.set(brought);
    const held = this.shelf.extensions().find(({ id }) => id === brought.id);
    this.looked.set(brought);
    const reading = this.tools().flatMap(({ id, isWriting }) => (isWriting ? [] : [id]));
    this.ticked.set(new Set(held ? [...held.granted, ...held.hosts] : [...reading, ...brought.manifest.hosts]));
  }
}
