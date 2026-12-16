import { VoicePitchShifter } from '@axe/core/voice/voice-pitch-shifter';

/** The name the processor that moves a voice's pitch and formants registers under in the audio worklet. */
export const VOICE_EFFECTS_PROCESSOR = 'axe-voice-effects';

/**
 * The frame length the processor works in: about 43 ms at 48 kHz, long enough to tell a low voice's
 * harmonics apart, the voice coming out 32 ms late.
 */
export const VOICE_SHIFT_FRAME = 2048;
/** How many of the processor's frames lie over each sample. */
export const VOICE_SHIFT_OVERLAP = 4;

/** How far the processor moves a voice, as `VoicePitchShifter.setShift` takes it. */
export interface VoiceShiftOptions {
  readonly pitch: number;
  readonly body: number;
}

/** What the processor is told as it runs: to move the voice another way, or to stop for good. */
export type VoiceShifterMessage = VoiceShiftOptions | { readonly stop: true };

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: unknown): void;
declare const sampleRate: number;

/**
 * Registers the processor in the audio worklet's scope, where it runs from its source alone: it
 * reaches nothing but what it is handed and the scope's own names.
 */
function defineProcessor(Shifter: typeof VoicePitchShifter, name: string, frame: number, overlap: number): void {
  class VoiceEffectsProcessor extends AudioWorkletProcessor {
    private readonly shifter: VoicePitchShifter;
    private running = true;

    constructor(options: { processorOptions?: VoiceShiftOptions }) {
      super();
      this.shifter = new Shifter(frame, overlap, sampleRate);
      this.shifter.setShift(options.processorOptions?.pitch ?? 0, options.processorOptions?.body ?? 0);
      this.port.onmessage = (event: MessageEvent<VoiceShifterMessage>) => {
        const message = event.data;
        if ('stop' in message) this.running = false;
        else this.shifter.setShift(message.pitch, message.body);
      };
    }

    process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
      const output = outputs[0]?.[0];
      if (output) this.shifter.process(inputs[0]?.[0], output);
      return this.running;
    }
  }
  registerProcessor(name, VoiceEffectsProcessor);
}

/** The source of the audio worklet's module that registers the processor, to load as it is. */
export function voiceEffectsSource(): string {
  const args = [JSON.stringify(VOICE_EFFECTS_PROCESSOR), VOICE_SHIFT_FRAME, VOICE_SHIFT_OVERLAP].join(', ');
  return `const VoicePitchShifter = ${VoicePitchShifter.toString()};\n(${defineProcessor.toString()})(VoicePitchShifter, ${args});\n`;
}
