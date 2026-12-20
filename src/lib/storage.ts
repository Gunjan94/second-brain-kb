export interface StorageInfo {
  supported: boolean;
  /** Bytes used by everything this origin stores (not just the library). Browser estimate. */
  usage?: number;
  /** Bytes the browser is willing to give this origin. Browser estimate, may change. */
  quota?: number;
  persisted?: boolean;
}

export async function readStorageInfo(): Promise<StorageInfo> {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return { supported: false };
  try {
    const [estimate, persisted] = await Promise.all([
      navigator.storage.estimate(),
      navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(undefined),
    ]);
    return { supported: true, usage: estimate.usage, quota: estimate.quota, persisted };
  } catch {
    return { supported: false };
  }
}

export async function requestPersistence(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || Number.isNaN(bytes)) return "unknown";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
