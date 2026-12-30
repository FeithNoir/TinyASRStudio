import { encodeWavPcm16, mixToMono, resampleLinear } from './wav.parser';

describe('wav parser', () => {
  it('mixes stereo frames to mono', () => {
    const mixed = mixToMono([new Float32Array([1, 0]), new Float32Array([-1, 0.5])]);
    expect(Array.from(mixed)).toEqual([0, 0.25]);
  });

  it('resamples to the target length', () => {
    const input = new Float32Array([0, 1, 0, -1]);
    const output = resampleLinear(input, 32_000, 16_000);
    expect(output.length).toBe(2);
  });

  it('writes a 16 kHz mono WAV header', () => {
    const wav = encodeWavPcm16(new Float32Array([0, 0.5, -0.5]), 16_000);
    const view = new DataView(wav);
    const ascii = (offset: number, length: number) =>
      String.fromCharCode(...Array.from({ length }, (_, index) => view.getUint8(offset + index)));
    expect(ascii(0, 4)).toBe('RIFF');
    expect(ascii(8, 4)).toBe('WAVE');
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint16(22, true)).toBe(1);
  });
});
