import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const DEFAULT_ROOT = 'D:/Recursos/Rust/tinyasr';

function envPath(name, fallback) {
  const value = process.env[name];
  return value && value.trim() ? resolve(value) : resolve(fallback);
}

export const adapterConfig = {
  host: process.env['TINYASR_ADAPTER_HOST'] || '127.0.0.1',
  port: Number(process.env['TINYASR_ADAPTER_PORT'] || 8787),
  cliPath: envPath('TINYASR_CLI', `${DEFAULT_ROOT}/cli/tinyasr-cli.exe`),
  modelPath: envPath('TINYASR_MODEL', `${DEFAULT_ROOT}/models/en-es-it-pt.tzf`),
  lidPath: envPath('TINYASR_LID', `${DEFAULT_ROOT}/models/tinylid.bin`),
  modelName: 'lat',
  threads: Number(process.env['TINYASR_THREADS'] || 4),
  beam: Number(process.env['TINYASR_BEAM'] || 4),
  maxUploadBytes: Number(process.env['TINYASR_MAX_UPLOAD_BYTES'] || 25 * 1024 * 1024),
  maxDurationSec: Number(process.env['TINYASR_MAX_DURATION_SEC'] || 15 * 60),
  requestTimeoutMs: Number(process.env['TINYASR_TIMEOUT_MS'] || 120_000),
  allowedOrigins: (
    process.env['TINYASR_ALLOWED_ORIGINS'] ||
    'http://localhost:4200,http://127.0.0.1:4200,http://localhost:4000,http://127.0.0.1:4000'
  )
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
};

export function missingEngineFiles(config = adapterConfig) {
  return [config.cliPath, config.modelPath, config.lidPath].filter((file) => !existsSync(file));
}
