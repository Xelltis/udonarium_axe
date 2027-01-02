import type { CreatureSize, DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';

/** The sizes of what stands loose about a place, or is small enough to lie about any. */
export type ObjectSize = Extract<CreatureSize, 'tiny' | 'small' | 'medium' | 'large' | 'huge'>;

/** A thing with no magic to it that stands about a place, which magic may put life into (see `objectsWithin`). */
export interface ObjectAbout {
  /** What it goes by where it stands. */
  readonly id: string;
  /** What kind of thing it is, one of those {@link looseMade} knows. */
  readonly kind: string;
  /** The cells it stands on, and the square of them it takes, the first of them at its top left. */
  readonly cells: readonly number[];
  readonly at: number;
  readonly span: number;
  /** What it makes of the ground it stands on, as the ground is told of (see `GROUND`). */
  readonly bars: number;
  /** The name it may be struck by, where it is one of those that may be (see `fixtureIdOf`). */
  readonly struckAs?: string;
  /** The hit points it has lost. */
  readonly harm?: number;
}

/** What a loose thing is, for the life magic puts into it. */
interface LooseMade {
  readonly size: ObjectSize;
  /** The hit points it has as a thing. */
  readonly hp: number;
  /** Whether it is fast to the wall, the floor or anything larger than itself. */
  readonly isFixed?: true;
  /** Whether it has legs or anything else to go about on. */
  readonly hasLegs?: true;
  /** What a blow of it does, where that is not to crush. */
  readonly deals?: DamageKind;
}

const small: LooseMade = { size: 'small', hp: 10 };
const medium: LooseMade = { size: 'medium', hp: 18 };
const large: LooseMade = { size: 'large', hp: 27 };
const smallOnLegs: LooseMade = { ...small, hasLegs: true };
const mediumOnLegs: LooseMade = { ...medium, hasLegs: true };
const largeOnLegs: LooseMade = { ...large, hasLegs: true };

/** What stands about the places there are that is neither magic nor built into them. */
const LOOSE: Readonly<Partial<Record<string, LooseMade>>> = {
  stool: smallOnLegs,
  chairWood: smallOnLegs,
  candelabra: smallOnLegs,
  bench: mediumOnLegs,
  desk: mediumOnLegs,
  writingDesk: mediumOnLegs,
  tableWood: mediumOnLegs,
  barTable: mediumOnLegs,
  lowTable: mediumOnLegs,
  bed: mediumOnLegs,
  cauldron: mediumOnLegs,
  telescope: mediumOnLegs,
  pew: largeOnLegs,
  boothSofa: largeOnLegs,
  executiveDesk: largeOnLegs,
  gamingTable: largeOnLegs,
  rouletteTable: largeOnLegs,
  alchemyTable: largeOnLegs,
  tortureRack: largeOnLegs,
  bunkBed: largeOnLegs,
  canopyBed: largeOnLegs,
  mineCart: largeOnLegs,
  cart: largeOnLegs,
  market_stall_cloth: largeOnLegs,
  market_stall_fruit: largeOnLegs,
  market_stall_pottery: largeOnLegs,
  treasureChest: small,
  chestWood: small,
  bookPile: small,
  flourSacks: small,
  plant: small,
  planter: small,
  speaker: small,
  storageJars: { ...small, hp: 3 },
  lectern: medium,
  crate: medium,
  barrel: medium,
  safe: medium,
  bookshelf: medium,
  wardrobe: medium,
  cupboard: medium,
  goodsShelf: medium,
  shelfGoods: medium,
  potionShelf: medium,
  weaponRack: { ...medium, deals: 'slashing' },
  anvil: medium,
  gargoyle: medium,
  jukebox: medium,
  slotMachine: medium,
  arcadeCabinet: medium,
  vendingMachine: medium,
  coffin: medium,
  hay: medium,
  junk_drums: medium,
  pilotSeat: medium,
  cargoPod: medium,
  fuelCanisters: medium,
  serverRacks: large,
  labBench: largeOnLegs,
  hydroponics: largeOnLegs,
  crewBunks: large,
  andon: small,
  futon: medium,
  tansu: medium,
  byobu: medium,
  schoolDesk: mediumOnLegs,
  teacherDesk: medium,
  blackboard: mediumOnLegs,
  vaultingBox: medium,
  ballCart: mediumOnLegs,
  zataku: largeOnLegs,
  chartTable: largeOnLegs,
  netsBarrels: medium,
  shoeLockers: large,
  grandPiano: largeOnLegs,
  containerRed: large,
  containerBlue: large,
  containerGreen: large,
  sarcophagus: large,
  hangingChains: { ...medium, isFixed: true },
  divan: large,
  brassTray: small,
  rugStack: medium,
  waterJars: medium,
  clayOven: large,
  wallBench: largeOnLegs,
  sledge: medium,
  bambooBed: largeOnLegs,
  bambooTable: largeOnLegs,
  clayStove: mediumOnLegs,
  vegetableCrates: large,
  hangingBaskets: mediumOnLegs,
  paperbackShelf: large,
  bookIsland: large,
  bookWagon: mediumOnLegs,
  candyCases: large,
  hangingSweets: large,
  bottleCooler: medium,
  sampleCase: medium,
  coffeeCounter: large,
  cupShelf: large,
  goodsGondola: large,
  chilledCase: large,
  drinkCooler: large,
  checkout: large,
  checkoutBack: large,
  magazineRack: medium,
  cashMachine: medium,
  scaleCounter: large,
  paperCounter: large,
  openTubs: medium,
  clothShelf: large,
  plateDresser: large,
  slackTub: medium,
  joinersBench: largeOnLegs,
  pottersWheel: mediumOnLegs,
  potteryShelf: large,
  typeCase: mediumOnLegs,
  tailorsTable: largeOnLegs,
  scrollRack: large,
  floatingCrystal: medium,
  piledDesks: large,
  tallClock: medium,
  highChair: small,
  longTable: largeOnLegs,
  billiardTable: largeOnLegs,
  toppledShelf: large,
  ironBed: largeOnLegs,
  wheelchair: mediumOnLegs,
  medicineCabinet: medium,
  receptionDesk: large,
  morgueDrawers: large,
  waitingBench: largeOnLegs,
  brokenJar: medium,
  censerStand: medium,
};

/** What a kind of thing is, where magic may put life into one, or nothing for any other. */
export function looseMade(kind: string): LooseMade | undefined {
  return Object.hasOwn(LOOSE, kind) ? LOOSE[kind] : undefined;
}

/** What one thing of a size counts for against the most a spell puts life into, by either edition. */
const COUNTS_FOR: Readonly<Record<RulesEdition, Readonly<Record<ObjectSize, number>>>> = {
  '5.1': { tiny: 1, small: 1, medium: 2, large: 4, huge: 8 },
  '5.2.1': { tiny: 1, small: 1, medium: 1, large: 2, huge: 3 },
};

/** What a thing of a kind counts for against the most a spell puts life into. */
export function countsFor(edition: RulesEdition, kind: string): number {
  return COUNTS_FOR[edition][looseMade(kind)?.size ?? 'tiny'];
}

/** The kind of thing a living tree is while magic has it go about, which stands there again however it was harmed. */
export const WALKING_TREE = 'walkingTree';

/** The harm that leaves nothing of anything, as being turned to dust does. */
export const TO_DUST = 9999;

/** Whether so much harm has a thing of a kind be broken for good, as nothing short of dust has a tree be. */
export function isBrokenBy(kind: string, harm: number): boolean {
  return harm >= (kind === WALKING_TREE ? TO_DUST : (looseMade(kind)?.hp ?? 1));
}
