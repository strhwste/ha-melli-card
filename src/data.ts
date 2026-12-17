/**
 * Reine Logik ohne Oberfläche: Melli-Entities finden und lesen.
 *
 * Jede Pool-Entity von Melli trägt das Attribut `melli_key` (z. B. "tokens_today"). Daran findet die Karte sie,
 * egal wie sie in Home Assistant heißen oder umbenannt wurden. Ist Melli aus, verlieren die Sensoren ihre
 * Attribute (Zustand "unavailable"); nur "online" behält seines, denn es hängt am Last-Will-Topic.
 */
import type { Lang } from "./i18n";

export interface StateObject {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed?: string;
  last_updated?: string;
}

export interface HassLike {
  states: Record<string, StateObject | undefined>;
  language?: string;
  locale?: { language?: string };
  callService?: (domain: string, service: string, data?: Record<string, unknown>) => Promise<unknown>;
}

export const KEYS = [
  "online", "devices_online", "running", "req_per_min", "tokens_today", "saved_today", "saved_30d",
  "energy_cost_today", "local_pct", "speed", "services", "last_request", "litellm", "version", "hermes",
] as const;
export type Key = (typeof KEYS)[number];
export type EntityMap = Partial<Record<Key, string>>;

export type MachineState = "ready" | "on" | "off";
export interface Machine {
  name: string;
  state: MachineState;
  running: number;
  paused: boolean;
  loaded: string[];
  /** Melli kann ihn wecken (Wake-on-LAN oder Steckdose). */
  wake: boolean;
}
export interface LiveItem {
  app: string;
  model: string;
  device: string;
  since: number;
  external: boolean;
}
export type ServiceState = "ready" | "on_demand" | "off";
export const SERVICES = ["llm", "stt", "tts", "image"] as const;
export type Service = (typeof SERVICES)[number];
export interface History {
  hour: number;
  hours: number[];
  hoursYesterday: number[];
  days: number[];
}
export interface Trend {
  /** Veränderung gegenüber gestern um dieselbe Uhrzeit: Prozent bei Tokens, Betrag bei Geld. */
  delta: number;
  dir: "up" | "down" | "same";
}
export interface RequestItem {
  ts: number;
  app: string;
  model: string;
  device: string;
  tokens: number;
  tps: number | null;
  ok: boolean;
  external: boolean;
}
export interface Money {
  value: number | null;
  unit: string;
  pricedPct: number | null;
}
export type PoolStatus = "ready" | "limited" | "offline";
export interface PoolView {
  status: PoolStatus;
  reason: "litellm" | "no_machine" | null;
  offlineSince: number | null;
  hasValues: boolean;
  version: string | null;
  machines: Machine[];
  running: number;
  tokens: number | null;
  calls: number | null;
  savedToday: Money | null;
  saved30d: Money | null;
  energyToday: (Money & { complete: boolean }) | null;
  localPct: number | null;
  hermes: boolean | null;
  recent: RequestItem[];
  live: LiveItem[];
  services: Array<{ key: Service; state: ServiceState }>;
  history: History | null;
  apps: Array<{ name: string; tokens: number }>;
  tokensTrend: Trend | null;
  savedTrend: Trend | null;
  tps: number | null;
  ttft: number | null;
}

const DOMAINS = /^(binary_)?sensor\./;
/** Namen, die Home Assistant aus dem deutschen Gerät „Melli“ bildet: nur für „online“, falls Melli zu alt für melli_key ist. */
const ONLINE_FALLBACK = "binary_sensor.melli_online";

export function findEntities(hass: HassLike | undefined, override?: string): EntityMap {
  const out: EntityMap = {};
  for (const [id, so] of Object.entries(hass?.states ?? {})) {
    const key = so?.attributes?.["melli_key"];
    if (typeof key === "string" && DOMAINS.test(id) && (KEYS as readonly string[]).includes(key) && !out[key as Key]) {
      out[key as Key] = id;
    }
  }
  if (override) out.online = override;
  if (!out.online && hass?.states?.[ONLINE_FALLBACK]) out.online = ONLINE_FALLBACK;
  return out;
}

/** Gilt die gemerkte Zuordnung noch? Spart die Suche über alle Entities bei jeder Änderung im Haus. */
export function mapStillValid(hass: HassLike, map: EntityMap): boolean {
  if (!map.online || Object.keys(map).length < KEYS.length - 1) return false; // -1: Hermes gibt es nicht überall
  return Object.entries(map).every(([key, id]) => {
    const so = hass.states[id];
    if (!so) return false;
    const k = so.attributes?.["melli_key"];
    return k === undefined ? key === "online" || isMissing(so) : k === key;
  });
}

export function isMissing(so: StateObject | undefined): boolean {
  return !so || so.state === "unavailable" || so.state === "unknown" || so.state === "";
}

function num(so: StateObject | undefined): number | null {
  if (isMissing(so)) return null;
  const n = Number((so as StateObject).state);
  return Number.isFinite(n) ? n : null;
}

function attrNum(so: StateObject | undefined, key: string): number | null {
  const v = so?.attributes?.[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

const text = (v: unknown): string => (typeof v === "string" ? v : "");

export function parseMachines(raw: unknown): Machine[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m): m is Record<string, unknown> => !!m && typeof m === "object" && typeof (m as Record<string, unknown>)["name"] === "string")
    .map((m) => {
      const s = m["state"];
      const state: MachineState = s === "ready" || s === "on" || s === "off" ? s : m["status"] === "online" ? "ready" : "off";
      return {
        name: text(m["name"]),
        state,
        running: Number(m["running"]) || 0,
        paused: m["paused"] === true,
        loaded: Array.isArray(m["loaded"]) ? m["loaded"].filter((x): x is string => typeof x === "string") : [],
        wake: m["wake"] === true,
      };
    })
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

const rank = (m: Machine): number => (m.running > 0 ? 0 : { ready: 1, on: 2, off: 3 }[m.state]);

export function parseRecent(raw: unknown, max: number): RequestItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
    .slice(0, max)
    .map((r) => ({
      ts: (Number(r["ts"]) || 0) * 1000,
      app: text(r["app"]),
      model: text(r["model"]),
      device: text(r["device"]),
      tokens: (Number(r["tin"]) || 0) + (Number(r["tout"]) || 0),
      tps: typeof r["tps"] === "number" ? r["tps"] : null,
      ok: r["ok"] !== false,
      external: r["external"] === true,
    }));
}

export function parseLive(raw: unknown): LiveItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((r): r is Record<string, unknown> => !!r && typeof r === "object")
    .map((r) => ({ app: text(r["app"]), model: text(r["model"]), device: text(r["device"]), since: (Number(r["since"]) || 0) * 1000, external: r["external"] === true }));
}

function numbers(raw: unknown, length: number): number[] | null {
  return Array.isArray(raw) && raw.length === length ? raw.map((v) => Math.max(0, Number(v) || 0)) : null;
}

function parseHistory(a: Record<string, unknown> | undefined): History | null {
  const hours = numbers(a?.["hours"], 24);
  const hoursYesterday = numbers(a?.["hours_yesterday"], 24);
  const days = numbers(a?.["days"], 14);
  if (!hours || !hoursYesterday || !days) return null;
  const hour = Number(a?.["hour"]);
  return { hour: hour >= 0 && hour < 24 ? hour : 23, hours, hoursYesterday, days };
}

/** Ohne Vergleichswert von gestern gibt es keinen Pfeil, statt „unendlich viel mehr“. */
export function percentTrend(now: number | null, before: number | null): Trend | null {
  if (now == null || !before || before <= 0) return null;
  const delta = Math.round((100 * (now - before)) / before);
  return { delta, dir: delta > 0 ? "up" : delta < 0 ? "down" : "same" };
}

export function amountTrend(now: number | null, before: number | null): Trend | null {
  if (now == null || before == null) return null;
  const delta = Math.round(100 * (now - before)) / 100;
  return { delta, dir: delta > 0 ? "up" : delta < 0 ? "down" : "same" };
}

/** Schalter „Aufwecken“ je Rechner: Melli schreibt den Rechnernamen an die Entity. */
export function findWakeSwitch(hass: HassLike, machine: string): string | null {
  for (const [id, so] of Object.entries(hass.states)) {
    if (id.startsWith("switch.") && so?.attributes?.["melli_key"] === "wake" && so.attributes["machine"] === machine) return id;
  }
  return null;
}

function money(so: StateObject | undefined): Money | null {
  if (!so || so.state === "unavailable") return null;
  return { value: num(so), unit: text(so.attributes?.["unit_of_measurement"]) || "€", pricedPct: attrNum(so, "priced_pct") };
}

export function readPool(hass: HassLike, map: EntityMap, maxRequests: number): PoolView {
  const get = (k: Key): StateObject | undefined => (map[k] ? hass.states[map[k] as string] : undefined);
  const online = get("online");
  const isOn = online?.state === "on";
  const devices = get("devices_online");
  const machines = isOn ? parseMachines(devices?.attributes?.["devices"]) : [];
  const litellm = get("litellm");
  const energy = money(get("energy_cost_today"));
  const version = get("version");
  const hermes = get("hermes");
  const hasValues = isOn && !isMissing(devices);
  const tokensSo = get("tokens_today");
  const tokens = num(tokensSo);
  const savedSo = get("saved_today");
  const svc = (get("services")?.attributes?.["services"] ?? {}) as Record<string, unknown>;
  const live = isOn ? parseLive(get("running")?.attributes?.["live"]) : [];
  // „running“ der Rechner kommt nur alle 30 s, „live“ alle 2 s: die Live-Liste hat Vorrang, sobald es sie gibt.
  if (Array.isArray(get("running")?.attributes?.["live"])) {
    for (const m of machines) m.running = live.filter((l) => l.device === m.name).length;
    machines.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }

  let status: PoolStatus = "ready";
  let reason: PoolView["reason"] = null;
  if (!isOn) status = "offline";
  else if (!isMissing(litellm) && litellm?.state !== "ok") [status, reason] = ["limited", "litellm"];
  else if (hasValues && !machines.some((m) => m.state === "ready" && !m.paused)) [status, reason] = ["limited", "no_machine"];

  const since = Date.parse(online?.last_changed ?? "");
  return {
    status,
    reason,
    offlineSince: status === "offline" && Number.isFinite(since) ? since : null,
    hasValues,
    version: isMissing(version) ? null : (version?.state ?? null),
    machines,
    running: num(get("running")) ?? machines.reduce((n, m) => n + m.running, 0),
    tokens,
    calls: attrNum(tokensSo, "calls"),
    savedToday: money(savedSo),
    saved30d: money(get("saved_30d")),
    energyToday: energy && { ...energy, complete: get("energy_cost_today")?.attributes?.["energy_complete"] !== false },
    localPct: num(get("local_pct")),
    hermes: isMissing(hermes) ? null : hermes?.state === "on",
    recent: parseRecent(get("last_request")?.attributes?.["recent"], maxRequests),
    live,
    services: SERVICES.filter((k) => ["ready", "on_demand", "off"].includes(String(svc[k]))).map((key) => ({ key, state: svc[key] as ServiceState })),
    history: parseHistory(tokensSo?.attributes),
    apps: (Array.isArray(tokensSo?.attributes?.["apps"]) ? (tokensSo?.attributes?.["apps"] as Array<Record<string, unknown>>) : [])
      .filter((a) => !!a && Number(a["tokens"]) > 0)
      .map((a) => ({ name: text(a["name"]), tokens: Number(a["tokens"]) })),
    tokensTrend: percentTrend(tokens, attrNum(tokensSo, "yesterday_same_time")),
    savedTrend: amountTrend(num(savedSo), attrNum(savedSo, "yesterday_same_time")),
    tps: num(get("speed")),
    ttft: attrNum(get("speed"), "ttft_ms"),
  };
}

/* ---------------------------------------------------------------- Anzeige */

const loc = (lang: Lang): string => (lang === "de" ? "de-DE" : "en-GB");

/** 434652 -> "435k", 1250000 -> "1,3 Mio." */
export function compact(n: number, lang: Lang): string {
  const f = (v: number, d: number): string => new Intl.NumberFormat(loc(lang), { maximumFractionDigits: d }).format(v);
  if (n >= 999_500) return `${f(n / 1e6, n >= 1e7 ? 0 : 1)} ${lang === "de" ? "Mio." : "M"}`;
  if (n >= 1000) return `${f(n / 1000, n >= 100_000 ? 0 : 1)}k`;
  return f(n, 0);
}

export function formatMoney(v: number, unit: string, lang: Lang): string {
  const digits = Math.abs(v) >= 1000 ? 0 : 2;
  const s = new Intl.NumberFormat(loc(lang), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
  return `${/^-0([.,]0+)?$/.test(s) ? s.slice(1) : s} ${unit}`;
}

export function formatPct(v: number, lang: Lang): string {
  return `${new Intl.NumberFormat(loc(lang), { maximumFractionDigits: 0 }).format(v)} %`;
}

export function clock(ms: number, now: number, lang: Lang): string {
  const opt: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  if (now - ms > 20 * 3600_000) Object.assign(opt, { day: "2-digit", month: "2-digit" });
  return new Intl.DateTimeFormat(loc(lang), opt).format(ms);
}

export function ago(ms: number, now: number, lang: Lang): string {
  if (!ms) return "";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  const rtf = new Intl.RelativeTimeFormat(loc(lang), { numeric: "auto", style: "short" });
  if (s < 60) return rtf.format(0, "second");
  if (s < 3600) return rtf.format(-Math.round(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  return rtf.format(-Math.round(s / 86400), "day");
}

/** "qwen/qwen4-35b-a3b" -> "qwen4-35b-a3b": der Anbieter vor dem Schrägstrich hilft auf der Karte nicht. */
export function shortModel(m: string): string {
  return m.split("/").pop() ?? m;
}
