const TARGET_RATE = 16_000;

export function isWavBuffer(buffer) {
  return (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WAVE'
  );
}

export function decodeWav(buffer) {
  if (!isWavBuffer(buffer)) {
    throw new Error('Audio must be a WAV file. Decode other formats in the browser before upload.');
  }

  let offset = 12;
  let format = 1;
  let channels = 1;
  let sampleRate = TARGET_RATE;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataSize = 0;

  while (offset + 8 <= buffer.length) {
    const id = buffer.toString('ascii', offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const next = offset + 8 + size + (size % 2);
    if (id === 'fmt ') {
      format = buffer.readUInt16LE(offset + 8);
      channels = buffer.readUInt16LE(offset + 10);
      sampleRate = buffer.readUInt32LE(offset + 12);
      bitsPerSample = buffer.readUInt16LE(offset + 22);
    } else if (id === 'data') {
      dataStart = offset + 8;
      dataSize = size;
      break;
    }
    offset = next;
  }

  if (dataStart < 0) {
    throw new Error('WAV file is missing a data chunk.');
  }
  if (channels < 1) {
    throw new Error('WAV file has no audio channels.');
  }
  if (format !== 1 && format !== 3) {
    throw new Error('WAV must be PCM 16-bit or IEEE float32.');
  }

  const bytesPerSample = bitsPerSample / 8;
  const frameCount = Math.floor(dataSize / (bytesPerSample * channels));
  const mono = new Float32Array(frameCount);

  for (let i = 0; i < frameCount; i += 1) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel += 1) {
      const index = dataStart + (i * channels + channel) * bytesPerSample;
      if (format === 3 && bitsPerSample === 32) {
        sum += buffer.readFloatLE(index);
      } else if (bitsPerSample === 16) {
        sum += buffer.readInt16LE(index) / 32768;
      } else if (bitsPerSample === 32 && format === 1) {
        sum += buffer.readInt32LE(index) / 2147483648;
      } else {
        throw new Error(`Unsupported WAV bit depth: ${bitsPerSample}.`);
      }
    }
    mono[i] = clampSample(sum / channels);
  }

  const samples = sampleRate === TARGET_RATE ? mono : resampleLinear(mono, sampleRate, TARGET_RATE);
  return {
    samples,
    sampleRate: TARGET_RATE,
    duration: samples.length / TARGET_RATE,
    sourceSampleRate: sampleRate,
    sourceChannels: channels,
  };
}

export function resampleLinear(input, fromRate, toRate) {
  if (fromRate === toRate) {
    return input;
  }
  const ratio = fromRate / toRate;
  const length = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const position = i * ratio;
    const left = Math.floor(position);
    const right = Math.min(left + 1, input.length - 1);
    const mix = position - left;
    output[i] = input[left] * (1 - mix) + input[right] * mix;
  }
  return output;
}

export function float32ToBuffer(samples) {
  return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
}

export function padToChunk(samples, chunkSize = 16000) {
  if (!samples.length) {
    return samples;
  }
  const remainder = samples.length % chunkSize;
  if (remainder === 0) {
    return samples;
  }
  const padded = new Float32Array(samples.length + (chunkSize - remainder));
  padded.set(samples);
  return padded;
}

function clampSample(value) {
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
}
