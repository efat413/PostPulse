const workerEnvValues = new Map<string, string>();
let cloudflareWorkerRuntime = false;

export function setCloudflareWorkerRuntime(active: boolean): void {
  cloudflareWorkerRuntime = active;
}

export function isCloudflareWorkerRuntime(): boolean {
  return cloudflareWorkerRuntime;
}

export function syncRuntimeEnv(env: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string') {
      workerEnvValues.set(key, value);
      if (typeof process !== 'undefined' && process.env) {
        try {
          process.env[key] = value;
        } catch {
          // process.env may be read-only in some Worker environments
        }
      }
    }
  }
}

export function getEnv(key: string): string | undefined {
  const fromWorker = workerEnvValues.get(key);
  if (fromWorker !== undefined) {
    return fromWorker;
  }
  if (typeof process !== 'undefined' && process.env) {
    return process.env[key];
  }
  return undefined;
}

export function getEnvEntries(): Array<[string, string]> {
  const merged = new Map<string, string>();
  if (typeof process !== 'undefined' && process.env) {
    for (const [k, v] of Object.entries(process.env)) {
      if (typeof v === 'string') {
        merged.set(k, v);
      }
    }
  }
  for (const [k, v] of workerEnvValues.entries()) {
    merged.set(k, v);
  }
  return Array.from(merged.entries());
}
