import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { replayVideoFontFamily } from '@axe/application/replay/replay-video-production';
import { isHtmlTag } from '@axe/core/util/dom-node';
import { FetchFileError, type FetchFileProblem, streamFile } from '@axe/core/util/fetch-file';
import { replayVideoLayout } from '@axe/domain/replay/video/replay-video-layout';
import type { ReplayVideoSegment, ReplayVideoStyle } from '@axe/domain/replay/video/replay-video-timeline';
import { WATCH_SIZES, type WatchLook, type WatchWay } from '@axe/domain/replay/watch/watch-file';
import { MAX_WATCH_BYTES, parseWatchLink } from '@axe/domain/replay/watch/watch-link';
import { isReleaseFile, siteOf } from '@axe/domain/scenario-share/scenario-link';
import { WatchReader, WatchReadError, type WatchReadProblem } from '@axe/features/watch/watch-reader';
import { WatchSound } from '@axe/features/watch/watch-sound';
import { loadReplayFonts } from '@axe/infrastructure/replay/video/replay-fonts';
import { ReplayImageCache } from '@axe/infrastructure/replay/video/replay-image-cache';
import { ReplayVideoRenderer } from '@axe/infrastructure/replay/video/replay-video-renderer';
import { dismissLoadingScreen } from '@axe/infrastructure/ui/loading-screen';
import { TranslocoModule } from '@jsverse/transloco';

type Problem = FetchFileProblem | WatchReadProblem | 'unusable' | 'release' | 'broken';
type State = { readonly at: 'asking' | 'fetching' | 'showing' } | { readonly at: 'failed'; readonly problem: Problem };

const SPEEDS = [0.5, 1, 1.5, 2, 3] as const;
/** How far an arrow key goes, in milliseconds. */
const LEAP_MS = 5000;
/** How long the pictures of the moment it opens at are waited for before it is shown without them. */
const FIRST_PICTURES_MS = 4000;

/**
 * The page that shows a replay and does nothing else: no room, no menus, nothing kept and nobody spoken to but the site
 * the replay lies on, and that only once its reader has said so. The replay is drawn as a video of it would be, and
 * goes on while the rest of it still comes in.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'watch-page',
  templateUrl: './watch-page.component.html',
  imports: [TranslocoModule],
  host: { class: 'fixed inset-0 block bg-[#07080d] text-white', '(document:keydown)': 'onKey($event)' },
})
export class WatchPageComponent {
  private readonly stage = viewChild<ElementRef<HTMLElement>>('stage');
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');

  protected readonly url = parseWatchLink(location.hash);
  protected readonly site = this.url ? siteOf(this.url) : '';
  protected readonly speeds = SPEEDS;
  protected readonly state = signal<State>(openingState(this.url));
  protected readonly received = signal(0);
  protected readonly problem = computed(() => {
    const state = this.state();
    return state.at === 'failed' ? state.problem : 'broken';
  });
  protected readonly isThrough = signal(false);

  protected readonly title = signal('');
  protected readonly styles = signal<readonly ReplayVideoStyle[]>([]);
  protected readonly style = signal<ReplayVideoStyle | null>(null);
  private readonly way = signal<WatchWay>(wayOfScreen());
  protected readonly time = signal(0);
  protected readonly speed = signal(1);
  protected readonly isPlaying = signal(false);
  /** Whether it stands at its very beginning, where how it opens is shown with a button to begin it. */
  protected readonly isUnbegun = computed(() => this.time() === 0 && !this.isPlaying());
  protected readonly isSounding = signal(false);
  protected readonly hasSound = signal(false);
  protected readonly areMarksOpen = signal(false);

  private readonly reader = signal<WatchReader | null>(null);
  private readonly look = computed(() => {
    const reader = this.reader();
    const entry = reader?.head?.looks.find((one) => one.style === this.style() && one.way === this.way());
    return (entry && reader?.looks.get(entry.entry)) ?? null;
  });
  protected readonly size = computed(() => WATCH_SIZES[this.way()]);
  protected readonly duration = computed(() => this.look()?.totalMs ?? 0);
  protected readonly clock = computed(() => `${clockOf(this.time())} / ${clockOf(this.duration())}`);
  /** The marks put in the recording, to go to: each chapter by when it begins. */
  protected readonly marks = computed(() =>
    (this.look()?.segments ?? []).flatMap((segment) =>
      segment.kind === 'chapter' && segment.title.trim() ? [{ at: segment.startMs, name: segment.title }] : []
    )
  );
  /** The words being shown, for whoever has them read out. */
  protected readonly said = computed(() => {
    const at = this.time();
    const segment = lastOf(this.look(), ({ startMs }) => startMs <= at);
    return segment ? wordsOf(segment) : '';
  });

  private calling: AbortController | null = null;
  private renderer: ReplayVideoRenderer | null = null;
  private pictures: ReplayImageCache | null = null;
  private sound: WatchSound | null = null;
  private fontFamily = '';
  private frame = 0;
  private ticked = 0;

  constructor() {
    afterNextRender(() => dismissLoadingScreen());
    effect(() => {
      this.look();
      this.canvas();
      untracked(() => this.layOut());
    });
    const turned = () => this.turn();
    window.addEventListener('resize', turned);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('resize', turned);
      cancelAnimationFrame(this.frame);
      this.calling?.abort();
      this.sound?.dispose();
      this.renderer?.dispose();
      this.pictures?.dispose();
    });
  }

  /** Fetches the replay and shows it as soon as enough of it is here. Nothing is fetched before this. */
  protected async show(): Promise<void> {
    if (!this.url || this.state().at !== 'asking') return;
    this.state.set({ at: 'fetching' });
    this.calling = new AbortController();
    const reader = new WatchReader();
    const coming = streamFile(this.url, {
      maxBytes: MAX_WATCH_BYTES,
      signal: this.calling.signal,
      onBytes: (bytes, received) => {
        this.received.set(received);
        reader.push(bytes);
      },
    }).then(
      () => reader.end(),
      (reason: unknown) => {
        reader.giveUp(reason);
        throw reason;
      }
    );
    try {
      await Promise.race([reader.whenLaidOut, coming.then(() => reader.whenLaidOut)]);
      await this.open(reader);
      await coming;
    } catch (reason) {
      if (this.state().at !== 'showing') this.state.set({ at: 'failed', problem: problemOf(reason) });
    } finally {
      this.isThrough.set(true);
    }
  }

  protected toggle(): void {
    if (this.isPlaying()) {
      this.stop();
      return;
    }
    if (this.time() >= this.duration()) this.seek(0);
    this.isPlaying.set(true);
    this.ticked = performance.now();
    this.frame = requestAnimationFrame((now) => this.tick(now));
  }

  protected seek(ms: number): void {
    this.time.set(Math.min(this.duration(), Math.max(0, ms)));
    this.sound?.at(this.time(), false);
    this.paint();
  }

  protected goTo(ms: number): void {
    this.areMarksOpen.set(false);
    this.seek(ms);
  }

  protected setStyle(style: ReplayVideoStyle): void {
    this.changeLook(() => this.style.set(style));
  }

  protected toggleSound(): void {
    this.isSounding.update((on) => !on);
    this.sound?.turn(this.isSounding());
  }

  protected async toggleFull(): Promise<void> {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await this.stage()?.nativeElement.requestFullscreen?.();
  }

  protected onKey(event: KeyboardEvent): void {
    if (this.state().at !== 'showing' || isHtmlTag(event.target, 'input')) return;
    const isOnControl = isHtmlTag(event.target, 'button') || isHtmlTag(event.target, 'select');
    if (event.key === ' ' && !isOnControl) this.toggle();
    else if (event.key === 'ArrowRight') this.seek(this.time() + LEAP_MS);
    else if (event.key === 'ArrowLeft') this.seek(this.time() - LEAP_MS);
    else return;
    event.preventDefault();
  }

  private async open(reader: WatchReader): Promise<void> {
    const { head } = reader;
    if (!head) throw new WatchReadError('none');
    await loadReplayFonts();
    this.fontFamily = replayVideoFontFamily(head.lang);
    this.title.set(head.title);
    document.title = head.title || document.title;
    const styles = [...new Set(head.looks.map(({ style }) => style))];
    this.styles.set(styles);
    this.style.set(styles[0]);
    this.hasSound.set(Object.keys(head.sounds).length > 0);
    this.pictures = new ReplayImageCache(
      { get: async (identifier) => heldAs(await reader.image(identifier)) },
      1280,
      () => this.isPlaying() || this.paint()
    );
    this.reader.set(reader);
    const first = this.look()?.segments[0];
    if (first && 'stage' in first) {
      const wanted = [first.background, first.portrait, ...first.stage.map(({ imageIdentifier }) => imageIdentifier)];
      const late = new Promise<void>((resolve) => setTimeout(resolve, FIRST_PICTURES_MS));
      await Promise.race([this.pictures.ensure(wanted.filter(Boolean)), late]);
    }
    this.state.set({ at: 'showing' });
  }

  private layOut(): void {
    const look = this.look();
    const reader = this.reader();
    const style = this.style();
    if (!look || !reader || !style || !this.pictures) return;
    this.renderer?.dispose();
    const { width, height } = this.size();
    this.renderer = new ReplayVideoRenderer({
      timeline: { segments: look.segments, totalMs: look.totalMs, timeOfSeq: new Map(), imageIdentifiers: [] },
      layout: replayVideoLayout(width, height, style),
      boardAt: (applied) => reader.boards.get(applied) ?? null,
      assets: this.pictures,
      fontFamily: this.fontFamily,
    });
    if (this.sound) this.sound.follow(look.sound);
    else this.sound = new WatchSound(look.sound, (identifier) => reader.sound(identifier));
    this.sound.turn(this.isSounding());
    this.paint();
  }

  /** Lays the replay out for the way the screen is held now, going on from the same moment of it. */
  private turn(): void {
    const way = wayOfScreen();
    if (way !== this.way()) this.changeLook(() => this.way.set(way));
  }

  /** Changes how the replay is laid out, which times it otherwise, and goes on from the event it was at. */
  private changeLook(change: () => void): void {
    const seq = lastOf(this.look(), ({ startMs }) => startMs <= this.time())?.seq ?? 0;
    change();
    this.time.set(lastOf(this.look(), (segment) => segment.seq <= seq)?.startMs ?? 0);
  }

  private stop(): void {
    cancelAnimationFrame(this.frame);
    this.isPlaying.set(false);
    this.sound?.at(this.time(), false);
  }

  private tick(now: number): void {
    if (!this.isPlaying()) return;
    const passed = Math.min(250, now - this.ticked) * this.speed();
    this.ticked = now;
    const at = Math.min(this.duration(), this.time() + passed);
    this.time.set(at);
    this.sound?.at(at, true);
    this.paint();
    if (at >= this.duration()) this.stop();
    else this.frame = requestAnimationFrame((next) => this.tick(next));
  }

  /** Draws the moment the replay is at; before it is begun, how it opens once that has come out of the dark. */
  private paint(): void {
    const context = this.canvas()?.nativeElement.getContext('2d');
    if (!context) return;
    this.renderer?.paint(context, this.isUnbegun() ? (this.look()?.segments[0]?.durationMs ?? 0) / 2 : this.time());
  }
}

/** The last moment of a look that holds to something, or null where none does. */
function lastOf(look: WatchLook | null, holds: (segment: ReplayVideoSegment) => boolean): ReplayVideoSegment | null {
  const segments = look?.segments ?? [];
  for (let at = segments.length - 1; at >= 0; at--) if (holds(segments[at])) return segments[at];
  return null;
}

/** What a moment says, for whoever has it read out; empty for one that only moves the board. */
function wordsOf(segment: ReplayVideoSegment): string {
  const by = (speaker: string, words: string) => (speaker ? `${speaker}: ${words}` : words);
  switch (segment.kind) {
    case 'line':
      return by(segment.speaker, segment.pages.flatMap(({ lines }) => lines).join(''));
    case 'dice':
      return by(segment.speaker, [segment.comment, segment.result].filter(Boolean).join(' '));
    case 'banner':
      return segment.text;
    case 'chapter':
      return segment.title;
    default:
      return '';
  }
}

function openingState(url: string | null): State {
  if (!url) return { at: 'failed', problem: 'unusable' };
  return isReleaseFile(url) ? { at: 'failed', problem: 'release' } : { at: 'asking' };
}

function problemOf(reason: unknown): Problem {
  if (reason instanceof FetchFileError || reason instanceof WatchReadError) return reason.problem;
  return 'broken';
}

function heldAs(blob: Blob | null): { blob: Blob; url: string } | null {
  return blob && { blob, url: '' };
}

function wayOfScreen(): WatchWay {
  return window.innerHeight > window.innerWidth ? 'upright' : 'wide';
}

function clockOf(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const two = (value: number) => `${value}`.padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  return `${hours > 0 ? `${hours}:` : ''}${hours > 0 ? two(Math.floor(seconds / 60) % 60) : Math.floor(seconds / 60)}:${two(seconds % 60)}`;
}
