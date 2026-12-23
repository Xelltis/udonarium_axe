/** What the place somebody is in is like, where it is any harder on them than others are. */
export interface Clime {
  /** Whether it is as cold there as freezes anybody not dressed for it, or as hot as bakes them. */
  readonly cold?: true;
  readonly heat?: true;
  /** Whether it lies so high up that the air is thin, and more thinly than anybody but those born there gets used to. */
  readonly heights?: true | 'highest';
  /** Whether there is no water to drink about, but what stands or runs there to be seen. */
  readonly dry?: true;
}

/** The weather over a place out of doors, where it is any harder on those in it than none at all. */
export interface Weather {
  /** What falls there in masses: rain, or snow. */
  readonly falls?: 'rain' | 'snow';
  /** Whether a strong wind blows there, and whether that drives sand before it. */
  readonly wind?: true;
  readonly sand?: true;
}
