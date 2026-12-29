/** The kinds of session a plan may be laid out for at once. */
export const STAGE_MODELS = ['murderMystery', 'secretHandouts', 'rivals'] as const;
export type StageModel = (typeof STAGE_MODELS)[number];

/** A step of a model, by the key its name is found under, how long it takes and whether those who play may draw apart. */
export interface StageModelStep {
  readonly key: string;
  readonly minutes: number;
  readonly talks?: boolean;
  readonly votes?: boolean;
}

/** The steps each model lays out, which the game master writes on from. */
export const STAGE_MODEL_STEPS: Readonly<Record<StageModel, readonly StageModelStep[]>> = {
  murderMystery: [
    { key: 'read', minutes: 10 },
    { key: 'introduce', minutes: 10 },
    { key: 'search1', minutes: 15 },
    { key: 'talk1', minutes: 15, talks: true },
    { key: 'search2', minutes: 15 },
    { key: 'talk2', minutes: 15, talks: true },
    { key: 'discuss', minutes: 25 },
    { key: 'vote', minutes: 5, votes: true },
    { key: 'solution', minutes: 0 },
  ],
  secretHandouts: [
    { key: 'read', minutes: 10 },
    { key: 'introduce', minutes: 15 },
    { key: 'explore', minutes: 60 },
    { key: 'talk1', minutes: 10, talks: true },
    { key: 'climax', minutes: 60 },
    { key: 'epilogue', minutes: 0 },
  ],
  rivals: [
    { key: 'read', minutes: 10 },
    { key: 'camp', minutes: 15, talks: true },
    { key: 'move', minutes: 30 },
    { key: 'talk1', minutes: 10, talks: true },
    { key: 'clash', minutes: 45 },
    { key: 'epilogue', minutes: 0 },
  ],
};
