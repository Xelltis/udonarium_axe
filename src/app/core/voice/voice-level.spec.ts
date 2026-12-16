import { meterOf, rmsOf, VoiceActivityGate } from '@axe/core/voice/voice-level';

describe('the level of a voice', () => {
  it('measures the root mean square of the samples, and 0 for none', () => {
    expect(rmsOf(new Float32Array([]))).toBe(0);
    expect(rmsOf(new Float32Array([0, 0, 0]))).toBe(0);
    expect(rmsOf(new Float32Array([0.5, -0.5, 0.5, -0.5]))).toBeCloseTo(0.5, 6);
    expect(rmsOf(new Float32Array([1, 0]))).toBeCloseTo(Math.SQRT1_2, 6);
  });

  it('shows -70 dB and below as 0, -10 dB and above as 100, and the decibels between evenly', () => {
    expect(meterOf(0)).toBe(0);
    expect(meterOf(Number.NaN)).toBe(0);
    expect(meterOf(10 ** (-80 / 20))).toBe(0);
    expect(meterOf(10 ** (-70 / 20))).toBeCloseTo(0, 6);
    expect(meterOf(10 ** (-40 / 20))).toBeCloseTo(50, 6);
    expect(meterOf(10 ** (-10 / 20))).toBeCloseTo(100, 6);
    expect(meterOf(1)).toBe(100);
  });

  it('puts a spoken voice well above the hum of a quiet room', () => {
    const hum = meterOf(10 ** (-62 / 20));
    const voice = meterOf(10 ** (-28 / 20));

    expect(voice - hum).toBeGreaterThan(50);
  });
});

describe('the gate that tells a voice is heard', () => {
  it('opens as soon as the level reaches the threshold', () => {
    const gate = new VoiceActivityGate();

    expect(gate.update(20, 35, 0)).toBe(false);
    expect(gate.update(35, 35, 20)).toBe(true);
    expect(gate.open).toBe(true);
  });

  it('stays open through 0.4 seconds below the threshold, and closes after', () => {
    const gate = new VoiceActivityGate();
    gate.update(60, 35, 1000);

    expect(gate.update(10, 35, 1200)).toBe(true);
    expect(gate.update(10, 35, 1399)).toBe(true);
    expect(gate.update(10, 35, 1400)).toBe(false);
  });

  it('counts the hangover again from each reading above the threshold', () => {
    const gate = new VoiceActivityGate();
    gate.update(60, 35, 0);
    gate.update(60, 35, 300);

    expect(gate.update(0, 35, 650)).toBe(true);
    expect(gate.update(0, 35, 700)).toBe(false);
  });

  it('never opens on silence, even with the threshold at 0', () => {
    const gate = new VoiceActivityGate();

    expect(gate.update(0, 0, 0)).toBe(false);
  });

  it('closes at once on a reset', () => {
    const gate = new VoiceActivityGate(400);
    gate.update(90, 35, 0);
    gate.reset();

    expect(gate.open).toBe(false);
    expect(gate.update(0, 35, 10)).toBe(false);
  });

  it('holds for the hangover it was given', () => {
    const gate = new VoiceActivityGate(100);
    gate.update(90, 35, 0);

    expect(gate.update(0, 35, 99)).toBe(true);
    expect(gate.update(0, 35, 100)).toBe(false);
  });
});
