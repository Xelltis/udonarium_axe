/**
 * Whether this build carries the experimental voice features: calls, voice effects, transcription
 * and the voices kept in a replay.
 *
 * `define` in angular.json sets it: false for the builds Axe ships by default, true for the `voice`
 * configuration (`npm run build:experimental`, `npm run start:voice` and the specs). Code behind
 * `if (AXE_EXPERIMENTAL_VOICE)` is dropped from a build where it is false, the chunks it would load
 * included, so gate every way into the voice features on it directly rather than through a copy.
 * Put what loads them inside the `if`: a guard that throws or returns when it is false lets the
 * build keep what follows.
 */
declare const AXE_EXPERIMENTAL_VOICE: boolean;
