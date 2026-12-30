import { Injectable } from '@angular/core';
import { encodeWavPcm16, mixToMono, resampleLinear } from '../parsers/wav.parser';

export interface DecodedClip {
  wav: ArrayBuffer;
  samples: Float32Array;
  duration: number;
}

@Injectable({ providedIn: 'root' })
export class AudioDecodeService {
  async decodeFile(file: Blob): Promise<DecodedClip> {
    const context = new AudioContext();
    try {
      const buffer = await file.arrayBuffer();
      const decoded = await context.decodeAudioData(buffer.slice(0));
      const channels = Array.from({ length: decoded.numberOfChannels }, (_, index) =>
        decoded.getChannelData(index),
      );
      const mono = mixToMono(channels);
      const samples = resampleLinear(mono, decoded.sampleRate, 16_000);
      return {
        wav: encodeWavPcm16(samples, 16_000),
        samples,
        duration: samples.length / 16_000,
      };
    } finally {
      await context.close();
    }
  }
}
