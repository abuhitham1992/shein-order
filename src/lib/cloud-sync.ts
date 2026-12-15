// Keeps the app's in-memory state (owned by public/shein-app.js) in step with the signed-in
// merchant's rows and images in Lovable Cloud.
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

const BUCKET = "merchant-images";
// Stored image references look like "sb:<storage path>"; the app itself only ever sees URLs.
const PREFIX = "sb:";
const SIGNED_TTL_SECONDS = 60 * 60 * 24 * 7;

export interface SheinItem {
  id: string;
  createdAt?: string;
  images?: string[];
  [key: string]: unknown;
}

export interface SheinState {
  fxRate: number;
  usdRate: number;
  displayCurrency: string;
  notificationsEnabled: boolean;
  orders: SheinItem[];
  shipments: SheinItem[];
  activityLogs: unknown[];
}

type StoredJson = NonNullable<Json>;
type Table = "orders" | "shipments";
const TABLES: Table[] = ["orders", "shipments"];

interface Remote {
  state: SheinState;
  maps: Record<Table, Map<string, string>>;
  settings: string;
  empty: boolean;
}

/** JSON with sorted keys, so a row reads the same before and after a round trip to the database. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

function imagePaths(json: string): string[] {
  try {
    const images = (JSON.parse(json) as SheinItem).images;
    if (!Array.isArray(images)) return [];
    return images
      .filter((s): s is string => typeof s === "string" && s.startsWith(PREFIX))
      .map((s) => s.slice(PREFIX.length));
  } catch {
    return [];
  }
}

function itemCreatedAt(item: SheinItem, index: number): string {
  const fromField = item.createdAt ? Date.parse(item.createdAt) : NaN;
  if (!Number.isNaN(fromField)) return new Date(fromField).toISOString();
  const fromId = /_(\d{13})(_|$)/.exec(item.id)?.[1];
  if (fromId) return new Date(Number(fromId)).toISOString();
  return new Date(Date.now() - index * 1000).toISOString();
}

function signature(maps: Record<Table, Map<string, string>>, settings: string): string {
  return TABLES.map((t) => [...maps[t]].map(([k, v]) => k + v).join("|")).join("#") + "#" + settings;
}

export function createCloudSync(userId: string, onError: (message: string) => void) {
  const pathByUrl = new Map<string, string>();
  const urlByPath = new Map<string, string>();
  const expiredPaths = new Set<string>();
  let synced: Record<Table, Map<string, string>> = { orders: new Map(), shipments: new Map() };
  let syncedSettings = "";
  let pending: SheinState | null = null;
  let failed: SheinState | null = null;
  let running: Promise<void> | null = null;
  let generation = 0;

  async function fetchRows(table: Table) {
    const rows: { id: string; data: Json }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from(table as "orders")
        .select("id, data")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + 999);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 1000) break;
    }
    return rows;
  }

  async function signPaths(paths: string[]) {
    const valid = new Set<string>();
    const unique = [...new Set(paths)];
    for (let i = 0; i < unique.length; i += 100) {
      const chunk = unique.slice(i, i + 100);
      const { data, error } = await supabase.rpc("valid_merchant_image_paths", { _paths: chunk });
      if (error) throw error;
      for (const entry of data) valid.add(entry.path);
      for (const path of chunk) {
        if (valid.has(path)) expiredPaths.delete(path);
        else {
          expiredPaths.add(path);
          urlByPath.delete(path);
        }
      }
    }
    const missing = [...valid].filter((p) => !urlByPath.has(p));
    for (let i = 0; i < missing.length; i += 100) {
      const chunk = missing.slice(i, i + 100);
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrls(chunk, SIGNED_TTL_SECONDS);
      if (error) throw error;
      for (const entry of data) {
        if (entry.path && entry.signedUrl) {
          urlByPath.set(entry.path, entry.signedUrl);
          pathByUrl.set(entry.signedUrl, entry.path);
        }
      }
    }
  }

  function toDisplay(stored: SheinItem): SheinItem {
    if (!Array.isArray(stored.images)) return stored;
    return {
      ...stored,
      // An image that could not be signed keeps its stored reference, so a later save never drops it.
      images: stored.images.filter((s) =>
        typeof s !== "string" || !s.startsWith(PREFIX) || !expiredPaths.has(s.slice(PREFIX.length)),
      ).map((s) =>
        typeof s === "string" && s.startsWith(PREFIX)
          ? (urlByPath.get(s.slice(PREFIX.length)) ?? s)
          : s,
      ),
    };
  }

  async function uploadDataUrl(dataUrl: string): Promise<string> {
    const blob = await (await fetch(dataUrl)).blob();
    const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, blob, { contentType: blob.type || "image/jpeg", cacheControl: "31536000" });
    if (error) throw error;
    pathByUrl.set(dataUrl, path);
    return path;
  }

  async function toStored(item: SheinItem): Promise<SheinItem> {
    if (!Array.isArray(item.images)) return item;
    const images: string[] = [];
    for (const src of item.images) {
      if (typeof src !== "string" || !src) continue;
      const known = pathByUrl.get(src);
      if (known) images.push(PREFIX + known);
      else if (src.startsWith("data:")) images.push(PREFIX + (await uploadDataUrl(src)));
      else images.push(src);
    }
    return { ...item, images };
  }

  async function fetchRemote(): Promise<Remote> {
    const [orders, shipments, settingsRes] = await Promise.all([
      fetchRows("orders"),
      fetchRows("shipments"),
      supabase
        .from("user_settings")
        .select("fx_rate, usd_rate, display_currency, notifications_enabled, activity_logs")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);
    if (settingsRes.error) throw settingsRes.error;
    const rows = { orders, shipments };
    const maps: Record<Table, Map<string, string>> = { orders: new Map(), shipments: new Map() };
    const paths: string[] = [];
    for (const table of TABLES) {
      for (const row of rows[table]) {
        const json = stableStringify(row.data);
        maps[table].set(row.id, json);
        paths.push(...imagePaths(json));
      }
    }
    await signPaths(paths);
    const s = settingsRes.data;
    const settings = {
      fxRate: s ? Number(s.fx_rate) : 412,
      usdRate: s ? Number(s.usd_rate) : 3.83,
      displayCurrency: s?.display_currency ?? "SAR",
      notificationsEnabled: s?.notifications_enabled ?? false,
      activityLogs: Array.isArray(s?.activity_logs) ? (s.activity_logs as unknown[]) : [],
    };
    return {
      state: {
        ...settings,
        orders: orders.map((r) => toDisplay(r.data as unknown as SheinItem)),
        shipments: shipments.map((r) => toDisplay(r.data as unknown as SheinItem)),
      },
      maps,
      settings: s ? stableStringify(settings) : "",
      empty: !s && orders.length === 0 && shipments.length === 0,
    };
  }

  async function flush(state: SheinState) {
    const orphanCandidates: string[] = [];
    const livePaths = new Set<string>();

    for (const table of TABLES) {
      const next = new Map<string, string>();
      const changed = new Map<
        string,
        { user_id: string; id: string; data: StoredJson; created_at: string; updated_at: string }
      >();
      const items = Array.isArray(state[table]) ? state[table] : [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (!item || typeof item.id !== "string" || !item.id) continue;
        const stored = await toStored(item);
        const json = stableStringify(stored);
        next.set(item.id, json);
        if (synced[table].get(item.id) !== json) {
          changed.set(item.id, {
            user_id: userId,
            id: item.id,
            data: JSON.parse(json) as StoredJson,
            created_at: itemCreatedAt(item, i),
            updated_at: new Date().toISOString(),
          });
        }
      }

      const rows = [...changed.values()];
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        const { error } = await supabase.from(table as "orders").upsert(chunk);
        if (error) throw error;
        for (const row of chunk) {
          orphanCandidates.push(...imagePaths(synced[table].get(row.id) ?? "{}"));
          synced[table].set(row.id, next.get(row.id) ?? "");
        }
      }

      const removed = [...synced[table].keys()].filter((id) => !next.has(id));
      if (removed.length) {
        const { error } = await supabase
          .from(table as "orders")
          .delete()
          .eq("user_id", userId)
          .in("id", removed);
        if (error) throw error;
        for (const id of removed) {
          orphanCandidates.push(...imagePaths(synced[table].get(id) ?? "{}"));
          synced[table].delete(id);
        }
      }
      for (const json of next.values()) for (const p of imagePaths(json)) livePaths.add(p);
    }

    const settingsJson = stableStringify({
      fxRate: Number(state.fxRate) > 0 ? Number(state.fxRate) : 412,
      usdRate: Number(state.usdRate) > 0 ? Number(state.usdRate) : 3.83,
      displayCurrency:
        state.displayCurrency === "YER" || state.displayCurrency === "USD"
          ? state.displayCurrency
          : "SAR",
      notificationsEnabled: Boolean(state.notificationsEnabled),
      activityLogs: Array.isArray(state.activityLogs) ? state.activityLogs : [],
    });
    if (settingsJson !== syncedSettings) {
      const parsed = JSON.parse(settingsJson) as {
        fxRate: number;
        usdRate: number;
        displayCurrency: string;
        notificationsEnabled: boolean;
        activityLogs: StoredJson;
      };
      const { error } = await supabase.from("user_settings").upsert({
        user_id: userId,
        fx_rate: parsed.fxRate,
        usd_rate: parsed.usdRate,
        display_currency: parsed.displayCurrency,
        notifications_enabled: parsed.notificationsEnabled,
        activity_logs: parsed.activityLogs,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      syncedSettings = settingsJson;
    }

    const orphans = [...new Set(orphanCandidates)].filter((p) => !livePaths.has(p));
    if (orphans.length) {
      // Best effort: a leftover file is harmless, a failed save is not.
      await supabase.storage.from(BUCKET).remove(orphans);
    }
  }

  async function drain() {
    while (pending) {
      const state = pending;
      pending = null;
      try {
        await flush(state);
        failed = null;
      } catch (error) {
        console.error(error);
        failed = pending ?? state;
        pending = null;
        onError("تعذر حفظ التغييرات في حسابك، تحققي من الاتصال بالإنترنت");
      }
    }
  }

  function start() {
    if (!running) {
      running = drain().finally(() => {
        running = null;
      });
    }
    return running;
  }

  return {
    /** First load. `empty` means the account has nothing saved yet. */
    async load(): Promise<{ state: SheinState; empty: boolean }> {
      const remote = await fetchRemote();
      synced = remote.maps;
      syncedSettings = remote.settings;
      return { state: remote.state, empty: remote.empty };
    },

    /** Queue the app's current state for saving. Only rows that changed are written. */
    save(state: SheinState) {
      generation++;
      failed = null;
      pending = JSON.parse(JSON.stringify(state)) as SheinState;
      void start();
    },

    /** Resolves once every queued save has finished. */
    async idle() {
      while (running) await running;
    },

    /** Returns fresh state when another device changed something, otherwise null. */
    async refresh(): Promise<SheinState | null> {
      if (failed) {
        // Retry the save that failed before trusting the server copy.
        pending = failed;
        failed = null;
        void start();
        return null;
      }
      if (running || pending) return null;
      const startedAt = generation;
      const previousExpired = [...expiredPaths].sort().join("|");
      const remote = await fetchRemote();
      if (startedAt !== generation || running || pending) return null;
      const changed = signature(remote.maps, remote.settings) !== signature(synced, syncedSettings)
        || previousExpired !== [...expiredPaths].sort().join("|");
      synced = remote.maps;
      syncedSettings = remote.settings;
      return changed ? remote.state : null;
    },

    /** A copy of the state with stored images embedded, for the JSON backup file. */
    async inlineImages(state: SheinState): Promise<SheinState> {
      const copy = JSON.parse(JSON.stringify(state)) as SheinState;
      for (const table of TABLES) {
        for (const item of copy[table]) {
          if (!Array.isArray(item.images)) continue;
          item.images = await Promise.all(
            item.images.map(async (src) => {
              if (typeof src !== "string" || src.startsWith("data:") || !pathByUrl.has(src)) return src;
              const blob = await (await fetch(src)).blob();
              return await new Promise<string>((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => resolve(String(reader.result));
                reader.onerror = () => reject(reader.error);
                reader.readAsDataURL(blob);
              });
            }),
          );
        }
      }
      return copy;
    },
  };
}

export type CloudSync = ReturnType<typeof createCloudSync>;
