export interface StorageAreaWrapper {
  get: (keys?: string | string[] | Record<string, unknown> | null) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
  remove: (keys: string | string[]) => Promise<void>;
  clear: () => Promise<void>;
}

export interface BrowserTab {
  id?: number;
  url?: string;
  title?: string;
  active?: boolean;
  windowId?: number;
}

export interface BrowserApi {
  isAvailable: boolean;
  storage: {
    sync: StorageAreaWrapper;
    local: StorageAreaWrapper;
    onChanged: {
      addListener: (
        cb: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void
      ) => void;
      removeListener: (
        cb: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, areaName: string) => void
      ) => void;
    };
  };
  tabs: {
    query: (queryInfo: { active?: boolean; currentWindow?: boolean }) => Promise<BrowserTab[]>;
    create: (createProperties: { url: string; active?: boolean }) => Promise<BrowserTab>;
  };
  runtime: {
    getURL: (path: string) => string;
    sendMessage: <T = unknown>(message: unknown) => Promise<T>;
    onMessage: {
      addListener: (
        cb: (
          message: unknown,
          sender: unknown,
          sendResponse: (response?: unknown) => void
        ) => boolean | void | Promise<unknown>
      ) => void;
      removeListener: (
        cb: (
          message: unknown,
          sender: unknown,
          sendResponse: (response?: unknown) => void
        ) => boolean | void | Promise<unknown>
      ) => void;
    };
    onInstalled: {
      addListener: (cb: (details: { reason: string }) => void) => void;
    };
  };
  alarms: {
    create: (name: string, alarmInfo: { periodInMinutes?: number; delayInMinutes?: number }) => Promise<void>;
    onAlarm: {
      addListener: (cb: (alarm: { name: string }) => void) => void;
    };
  };
  action: {
    setBadgeText: (details: { text: string }) => Promise<void>;
    setBadgeBackgroundColor: (details: { color: string }) => Promise<void>;
  };
}

interface RawBrowserNamespace {
  storage?: {
    sync?: RawStorageArea;
    local?: RawStorageArea;
    onChanged?: {
      addListener: (cb: (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void) => void;
      removeListener: (cb: (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void) => void;
    };
  };
  tabs?: {
    query: (q: chrome.tabs.QueryInfo, cb?: (tabs: BrowserTab[]) => void) => Promise<BrowserTab[]> | void;
    create: (p: chrome.tabs.CreateProperties, cb?: (tab: BrowserTab) => void) => Promise<BrowserTab> | void;
  };
  runtime?: {
    id?: string;
    getURL: (path: string) => string;
    sendMessage: (message: unknown, cb?: (res: unknown) => void) => Promise<unknown> | void;
    lastError?: { message?: string };
    onMessage?: {
      addListener: (cb: (...args: unknown[]) => unknown) => void;
      removeListener: (cb: (...args: unknown[]) => unknown) => void;
    };
    onInstalled?: {
      addListener: (cb: (details: { reason: string }) => void) => void;
    };
  };
  alarms?: {
    create: (name: string, info: { periodInMinutes?: number; delayInMinutes?: number }) => Promise<void> | void;
    onAlarm?: {
      addListener: (cb: (alarm: { name: string }) => void) => void;
    };
  };
  action?: {
    setBadgeText: (details: { text: string }) => Promise<void> | void;
    setBadgeBackgroundColor: (details: { color: string }) => Promise<void> | void;
  };
}

interface RawStorageArea {
  get: (
    keys?: string | string[] | Record<string, unknown> | null,
    cb?: (items: Record<string, unknown>) => void
  ) => Promise<Record<string, unknown>> | void;
  set: (items: Record<string, unknown>, cb?: () => void) => Promise<void> | void;
  remove: (keys: string | string[], cb?: () => void) => Promise<void> | void;
  clear: (cb?: () => void) => Promise<void> | void;
}

function getRawNamespace(): RawBrowserNamespace | undefined {
  try {
    const g = globalThis as unknown as {
      browser?: RawBrowserNamespace;
      chrome?: RawBrowserNamespace;
    };
    return g.browser ?? g.chrome;
  } catch {
    return undefined;
  }
}

function hasValidRuntime(raw: RawBrowserNamespace | undefined): boolean {
  if (!raw) return false;
  try {
    return Boolean(raw.runtime?.id);
  } catch {
    return false;
  }
}

function isContextInvalidatedError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message)
        : String(err ?? '');
  return /Extension context invalidated/i.test(msg);
}

function callWithCallbackOrPromise<T>(
  fn: ((cb: (result: T) => void) => Promise<T> | void) | undefined,
  fallbackValue: T
): Promise<T> {
  if (!fn) return Promise.resolve(fallbackValue);
  const raw = getRawNamespace();
  if (raw && !hasValidRuntime(raw)) {
    return Promise.resolve(fallbackValue);
  }
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    try {
      const maybePromise = fn((result: T) => {
        if (settled) return;
        settled = true;
        try {
          const err = raw?.runtime?.lastError;
          if (err?.message) {
            if (isContextInvalidatedError(err.message)) {
              resolve(fallbackValue);
            } else {
              reject(new Error(err.message));
            }
          } else {
            resolve(result);
          }
        } catch (cbErr) {
          if (isContextInvalidatedError(cbErr)) {
            resolve(fallbackValue);
          } else {
            reject(cbErr);
          }
        }
      });
      if (maybePromise && typeof (maybePromise as Promise<T>).then === 'function') {
        (maybePromise as Promise<T>).then(
          (res) => {
            if (!settled) {
              settled = true;
              resolve(res);
            }
          },
          (err) => {
            if (!settled) {
              settled = true;
              if (isContextInvalidatedError(err)) {
                resolve(fallbackValue);
              } else {
                reject(err);
              }
            }
          }
        );
      }
    } catch (err) {
      if (!settled) {
        settled = true;
        if (isContextInvalidatedError(err)) {
          resolve(fallbackValue);
        } else {
          reject(err);
        }
      }
    }
  });
}

function wrapStorageArea(getArea: () => RawStorageArea | undefined): StorageAreaWrapper {
  return {
    get: (keys = null) => {
      const area = getArea();
      if (!area) return Promise.resolve({});
      return callWithCallbackOrPromise<Record<string, unknown>>(
        (cb) => area.get(keys, cb),
        {}
      );
    },
    set: (items) => {
      const area = getArea();
      if (!area) return Promise.resolve();
      return callWithCallbackOrPromise<void>((cb) => area.set(items, cb), undefined);
    },
    remove: (keys) => {
      const area = getArea();
      if (!area) return Promise.resolve();
      return callWithCallbackOrPromise<void>((cb) => area.remove(keys, cb), undefined);
    },
    clear: () => {
      const area = getArea();
      if (!area) return Promise.resolve();
      return callWithCallbackOrPromise<void>((cb) => area.clear(cb), undefined);
    },
  };
}

export const browserApi: BrowserApi = {
  get isAvailable() {
    return hasValidRuntime(getRawNamespace());
  },
  storage: {
    sync: wrapStorageArea(() => getRawNamespace()?.storage?.sync),
    local: wrapStorageArea(() => getRawNamespace()?.storage?.local),
    onChanged: {
      addListener: (cb) => {
        getRawNamespace()?.storage?.onChanged?.addListener(cb);
      },
      removeListener: (cb) => {
        getRawNamespace()?.storage?.onChanged?.removeListener(cb);
      },
    },
  },
  tabs: {
    query: (queryInfo) => {
      const tabs = getRawNamespace()?.tabs;
      if (!tabs) return Promise.resolve([]);
      return callWithCallbackOrPromise<BrowserTab[]>((cb) => tabs.query(queryInfo, cb), []);
    },
    create: (createProperties) => {
      const tabs = getRawNamespace()?.tabs;
      if (!tabs) return Promise.resolve({});
      return callWithCallbackOrPromise<BrowserTab>((cb) => tabs.create(createProperties, cb), {});
    },
  },
  runtime: {
    getURL: (path) => getRawNamespace()?.runtime?.getURL(path) ?? path,
    sendMessage: <T = unknown>(message: unknown) => {
      const runtime = getRawNamespace()?.runtime;
      if (!runtime) return Promise.resolve(undefined as T);
      return callWithCallbackOrPromise<T>(
        (cb) => runtime.sendMessage(message, cb as (r: unknown) => void) as Promise<T> | void,
        undefined as T
      );
    },
    onMessage: {
      addListener: (cb) => {
        getRawNamespace()?.runtime?.onMessage?.addListener(cb as (...args: unknown[]) => unknown);
      },
      removeListener: (cb) => {
        getRawNamespace()?.runtime?.onMessage?.removeListener(cb as (...args: unknown[]) => unknown);
      },
    },
    onInstalled: {
      addListener: (cb) => {
        getRawNamespace()?.runtime?.onInstalled?.addListener(cb);
      },
    },
  },
  alarms: {
    create: async (name, alarmInfo) => {
      const alarms = getRawNamespace()?.alarms;
      if (!alarms) return;
      await alarms.create(name, alarmInfo);
    },
    onAlarm: {
      addListener: (cb) => {
        getRawNamespace()?.alarms?.onAlarm?.addListener(cb);
      },
    },
  },
  action: {
    setBadgeText: async (details) => {
      const action = getRawNamespace()?.action;
      if (!action) return;
      await action.setBadgeText(details);
    },
    setBadgeBackgroundColor: async (details) => {
      const action = getRawNamespace()?.action;
      if (!action) return;
      await action.setBadgeBackgroundColor(details);
    },
  },
};
