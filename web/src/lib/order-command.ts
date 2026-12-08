import { ApiError } from "./api";

type StoredOrderCommand = {
  key: string;
  body: string;
  createdAt: number;
};

const STORAGE_PREFIX = "stallink.order-command.v1.";

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readCommand(scope: string): StoredOrderCommand | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_PREFIX + scope);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredOrderCommand>;
    if (typeof parsed.key === "string" && typeof parsed.body === "string") {
      return {
        key: parsed.key,
        body: parsed.body,
        createdAt: typeof parsed.createdAt === "number" ? parsed.createdAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function pendingOrderCommand<T = unknown>(scope: string): { key: string; body: T; createdAt: number } | null {
  const saved = readCommand(scope);
  if (!saved) return null;
  try {
    return {
      key: saved.key,
      body: JSON.parse(saved.body) as T,
      createdAt: saved.createdAt,
    };
  } catch {
    return null;
  }
}

export function clearPendingOrderCommand(scope: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_PREFIX + scope);
  } catch {
    // Ignore restricted storage environments.
  }
}

export function newClientOrderId(): string {
  return crypto.randomUUID();
}

export async function sendOrderCommand<T, B = unknown>(
  scope: string,
  body: B,
  fn: (idempotencyKey: string, storedBody: B) => Promise<T>,
): Promise<T> {
  const encodedBody = JSON.stringify(body);
  let command = readCommand(scope);

  if (command && command.body !== encodedBody) {
    throw new ApiError(409, "command_payload_unresolved", "上一笔操作仍待确认，请重试或清空待处理状态");
  }

  if (!command) {
    command = {
      key: crypto.randomUUID(),
      body: encodedBody,
      createdAt: Date.now(),
    };
    const storage = getStorage();
    if (storage) {
      try {
        storage.setItem(STORAGE_PREFIX + scope, JSON.stringify(command));
      } catch {
        throw new ApiError(500, "command_storage_unavailable", "浏览器本地存储暂不可用，请重试或检查浏览器设置");
      }
    }
  }

  const storedBody = JSON.parse(command.body) as B;

  try {
    const result = await fn(command.key, storedBody);
    const storage = getStorage();
    if (storage) {
      try {
        if (readCommand(scope)?.key === command.key) {
          storage.removeItem(STORAGE_PREFIX + scope);
        }
      } catch {
        // Server response remains authoritative even if storage fails on cleanup.
      }
    }
    return result;
  } catch (err) {
    // Retain on network errors (!(err instanceof ApiError)), HTTP >= 500,
    // 409 command_in_progress, or 409 idempotency_conflict.
    // Clear on terminal 4xx rejections.
    if (err instanceof ApiError) {
      const terminalRejection =
        err.status >= 400 &&
        err.status < 500 &&
        err.code !== "command_in_progress" &&
        err.code !== "idempotency_conflict";
      if (terminalRejection) {
        const storage = getStorage();
        if (storage) {
          try {
            if (readCommand(scope)?.key === command.key) {
              storage.removeItem(STORAGE_PREFIX + scope);
            }
          } catch {
            // Ignore cleanup failure.
          }
        }
      }
    }
    throw err;
  }
}
