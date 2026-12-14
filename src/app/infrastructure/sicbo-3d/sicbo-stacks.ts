import type { SicboSpot } from '@axe/domain/sicbo/sicbo-rules';
import { chipsFor, lerp } from '@axe/infrastructure/minigame-3d/minigame-motion';
import { tagPicture, type TagTone } from '@axe/infrastructure/minigame-3d/minigame-pictures';
import { seeThroughCopy, spriteOf } from '@axe/infrastructure/minigame-3d/minigame-scene-kit';
import type { Kit } from '@axe/infrastructure/sicbo-3d/sicbo-kit';
import {
  CHIP_SCALE,
  DEALER_PILE,
  settleAt,
  SLIDE_MS,
  stackHop,
  stackSpot,
  stakeSliding,
} from '@axe/infrastructure/sicbo-3d/sicbo-motion';
import type { SicboSceneDraft, SicboSceneStake, SicboSceneState } from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';
import { type CanvasTexture, Group, type Material, type Object3D, type Sprite } from 'three/webgpu';

/** A bet's stack on a spot as drawn: its chips, the extra ones a win stacks on, and its tag. */
interface Stack {
  stake: SicboSceneStake;
  readonly index: number;
  readonly group: Group;
  readonly chips: readonly Object3D[];
  readonly extra: readonly Object3D[];
  readonly tag: Sprite;
}

/** This seat's chips laid on a spot but not yet bet, as drawn see-through: the stack and its tag. */
interface DraftStack {
  readonly draft: SicboSceneDraft;
  readonly index: number;
  readonly group: Group;
  readonly tag: Sprite;
}

/** How see-through the chips laid out but not yet bet are drawn. */
const DRAFT_OPACITY = 0.5;

/** What the stacks stand in: the scene's world, and the canvas textures it keeps by a name. */
export interface SicboStacksHost {
  /** What the tags stand in, over the stacks. */
  world(): Group;
  /** A canvas texture kept by a name, drawn the first time it is asked for. */
  texture(name: string, draw: () => HTMLCanvasElement | null): CanvasTexture | null;
}

/**
 * The chips on the sic bo table: a stack for each bet on a spot, with its tag, slid onto the spot as it
 * is bet, hopping as the dish is shaken, and settled as the throw is shown, the lost ones swept to the
 * dealer and the won ones grown; and this seat's chips laid out but not yet bet, see-through beside them.
 */
export class SicboStacks {
  /** What the stacks stand in. */
  readonly group = new Group();
  private readonly laid = new Map<string, Stack>();
  /** When each bet began to slide onto its spot, by its key. */
  private readonly slides = new Map<string, number>();
  private draftChip: Object3D | null = null;
  private readonly draftMaterials: Material[] = [];
  private readonly drafts = new Map<SicboSpot, DraftStack>();

  constructor(private readonly host: SicboStacksHost) {}

  /** Slides a bet onto its spot from a moment. */
  slide(key: string, now: number): void {
    this.slides.set(key, now);
  }

  /** Stands every bet on its spot at once, sliding none. */
  stopSliding(): void {
    this.slides.clear();
  }

  /** Readies the see-through chip this seat's chips laid out are drawn with, from a look's own. */
  takeChip(kit: Kit): void {
    this.draftChip = seeThroughCopy(kit.chip, DRAFT_OPACITY, this.draftMaterials);
  }

  /** Takes away every bet's stack, for them to be stood again in a new look. */
  dropStacks(): void {
    this.laid.forEach((stack) => this.dropStack(stack));
    this.laid.clear();
  }

  /** Takes away every stack, bet or laid out, and lets go of the see-through chip. */
  drop(): void {
    for (const stack of this.laid.values()) this.dropStack(stack);
    this.laid.clear();
    for (const draft of this.drafts.values()) this.dropDraft(draft);
    this.drafts.clear();
    this.draftChip = null;
    for (const material of this.draftMaterials) material.dispose();
    this.draftMaterials.length = 0;
  }

  /** Stands a stack for each bet on a spot, as many chips as it is large, with its tag, and takes away what is no longer bet. */
  lay(state: SicboSceneState, kit: Kit | null): void {
    if (!kit) return;
    const counts = new Map<SicboSpot, number>();
    const keep = new Set<string>();
    for (const stake of state.stakes) {
      const index = counts.get(stake.spot) ?? 0;
      counts.set(stake.spot, index + 1);
      keep.add(stake.key);
      const have = this.laid.get(stake.key);
      if (have && have.stake.amount === stake.amount && have.index === index) {
        this.retag(have, stake);
        continue;
      }
      if (have) this.dropStack(have);
      this.laid.set(stake.key, this.stackOf(kit, stake, index));
    }
    for (const [key, stack] of this.laid) {
      if (!keep.has(key)) {
        this.dropStack(stack);
        this.laid.delete(key);
        this.slides.delete(key);
      }
    }
  }

  private stackOf(kit: Kit, stake: SicboSceneStake, index: number): Stack {
    const group = new Group();
    group.scale.setScalar(CHIP_SCALE);
    const count = chipsFor(stake.amount);
    const chips: Object3D[] = [];
    const extra: Object3D[] = [];
    for (let i = 0; i < count * 2; i++) {
      const chip = kit.chip.clone();
      chip.position.set(Math.sin(i * 2.3 + index) * 0.012, i * kit.chipHeight, Math.cos(i * 1.7 + index) * 0.012);
      chip.rotation.y = Math.sin(i * 3.1 + index * 1.3) * 0.35;
      (i < count ? chips : extra).push(chip);
      group.add(chip);
    }
    const tag = spriteOf(null);
    tag.renderOrder = 11;
    this.host.world().add(tag);
    this.group.add(group);
    const stack = { stake, index, group, chips, extra, tag };
    this.retag(stack, stake);
    return stack;
  }

  private retag(stack: Stack, stake: SicboSceneStake): void {
    const tone: TagTone =
      stake.outcome === 'won' ? 'won' : stake.outcome === 'lost' ? 'lost' : stake.outcome === 'void' ? 'void' : 'plain';
    const name = `tag|${stake.label}|${stake.change ?? ''}|${tone}|${stake.mine}`;
    stack.tag.material.map = this.host.texture(name, () => tagPicture(stake.label, stake.change, tone, stake.mine));
    stack.tag.material.needsUpdate = true;
    stack.stake = stake;
  }

  private dropStack(stack: Stack): void {
    this.group.remove(stack.group);
    this.host.world().remove(stack.tag);
    stack.tag.material.dispose();
  }

  /**
   * Stands this seat's chips laid out but not yet bet see-through on their spots, beside the bets there,
   * each with a tag of how much, and takes away those no longer laid.
   */
  layDrafts(state: SicboSceneState, kit: Kit | null): void {
    const chip = this.draftChip;
    if (!kit || !chip) return;
    const keep = new Set<SicboSpot>();
    for (const draft of state.drafts) {
      keep.add(draft.spot);
      const index = state.stakes.filter((stake) => stake.spot === draft.spot).length;
      const have = this.drafts.get(draft.spot);
      if (have && have.index === index && sameDraft(have.draft, draft)) {
        continue;
      }
      if (have) this.dropDraft(have);
      this.drafts.set(draft.spot, this.draftOf(kit, chip, draft, index));
    }
    for (const [spot, draft] of this.drafts) {
      if (keep.has(spot)) continue;
      this.dropDraft(draft);
      this.drafts.delete(spot);
    }
  }

  private draftOf(kit: Kit, chip: Object3D, draft: SicboSceneDraft, index: number): DraftStack {
    const at = stackSpot(draft.spot, index);
    const group = new Group();
    group.scale.setScalar(CHIP_SCALE);
    group.position.set(at.x, 0, at.z);
    const count = chipsFor(draft.amount);
    for (let i = 0; i < count; i++) {
      const one = chip.clone();
      one.position.set(0, i * kit.chipHeight, 0);
      one.rotation.y = Math.sin(i * 3.1) * 0.35;
      group.add(one);
    }
    const name = `draft|${draft.label}|${draft.change}`;
    const tag = spriteOf(this.host.texture(name, () => tagPicture(draft.label, draft.change, 'draft', true)));
    tag.renderOrder = 11;
    tag.visible = true;
    tag.position.set(at.x, count * kit.chipHeight * CHIP_SCALE + 0.17, at.z);
    tag.scale.set(0.62, 0.62 * (150 / 640), 1);
    this.group.add(group);
    this.host.world().add(tag);
    return { draft, index, group, tag };
  }

  private dropDraft(draft: DraftStack): void {
    this.group.remove(draft.group);
    this.host.world().remove(draft.tag);
    draft.tag.material.dispose();
  }

  /** Stands the stacks and their tags where they are at a moment; whether any is still moving. */
  standAt(now: number, state: SicboSceneState, shake: number | null, reveal: number | null, kit: Kit): boolean {
    let moving = false;
    const hop = shake !== null ? stackHop(shake) : 0;
    const settled = reveal !== null ? settleAt(reveal) : state.phase === 'shown' ? 1 : 0;
    let lost = 0;
    for (const [key, stack] of this.laid) {
      const spot = stackSpot(stack.stake.spot, stack.index);
      let x = spot.x;
      let y = hop;
      let z = spot.z;
      const slideStart = this.slides.get(key);
      if (slideStart !== undefined) {
        const t = now - slideStart;
        if (t >= SLIDE_MS) this.slides.delete(key);
        else {
          ({ x, y, z } = stakeSliding(t, spot));
          moving = true;
        }
      }
      const outcome = state.phase === 'shown' ? stack.stake.outcome : null;
      if (outcome === 'lost') {
        const slot = lost++;
        x = lerp(spot.x, DEALER_PILE.x + ((slot % 4) - 1.5) * 0.09, settled);
        z = lerp(spot.z, DEALER_PILE.z + Math.floor(slot / 4) * 0.08, settled);
      }
      stack.group.position.set(x, y, z);
      const extraShown = outcome === 'won' ? Math.round(settled * stack.extra.length) : 0;
      stack.extra.forEach((chip, i) => (chip.visible = i < extraShown));
      const height = (stack.chips.length + extraShown) * kit.chipHeight * CHIP_SCALE;
      const away = outcome === 'lost' && settled > 0.5;
      stack.tag.visible = !away;
      stack.tag.position.set(spot.x, height + 0.17, spot.z);
      stack.tag.scale.set(0.62, 0.62 * (150 / 640), 1);
    }
    return moving;
  }
}

/** Whether two drafts stand the same stack under the same tag. */
function sameDraft(a: SicboSceneDraft, b: SicboSceneDraft): boolean {
  return a.amount === b.amount && a.label === b.label && a.change === b.change;
}
