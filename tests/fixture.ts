/** Erfundene Werte in der Form, wie Melli sie sendet (keine echten Rechner- oder App-Namen). */
import type { HassLike, StateObject } from "../src/data";

export const NOW = Date.parse("2026-12-17T14:00:00+01:00");
const ts = (min: number): number => Math.round(NOW / 1000) - min * 60;

type Row = [id: string, key: string, state: string, attrs?: Record<string, unknown>];
const ROWS: Row[] = [
  ["binary_sensor.melli_online", "online", "on"],
  ["sensor.melli_rechner_online", "devices_online", "2", {
    total: 5, on: 4,
    devices: [
      { name: "Notebook", status: "offline", state: "off", paused: false, running: 0, loaded: [], wake: true },
      { name: "Server", status: "offline", state: "on", paused: false, running: 0, loaded: [] },
      { name: "Arbeitszimmer", status: "online", state: "ready", paused: false, running: 1, loaded: ["qwen/qwen4-35b-a3b"] },
      { name: "Wohnzimmer", status: "online", state: "ready", paused: false, running: 0, loaded: ["gemma-4-e4b"] },
      { name: "Tablet", status: "offline", state: "on", paused: true, running: 0, loaded: [] },
    ],
  }],
  ["sensor.melli_laufende_anfragen", "running", "1", { live: [{ app: "Coding-Agent", model: "qwen/qwen4-35b-a3b", device: "Arbeitszimmer", since: Math.round(NOW / 1000) - 12, external: false }] }],
  ["sensor.melli_anfragen_pro_minute", "req_per_min", "3"],
  ["sensor.melli_tokens_heute", "tokens_today", "434652", {
    input: 412609, output: 22043, calls: 48, hour: 14, yesterday_same_time: 353400,
    hours: [0, 0, 0, 0, 0, 0, 4000, 18000, 42000, 31000, 95000, 63000, 98000, 60652, 23000, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    hours_yesterday: [2000, 0, 0, 0, 0, 0, 9000, 14000, 30000, 48000, 60000, 61000, 64400, 50000, 30000, 52000, 61000, 40000, 22000, 35000, 48000, 30000, 12000, 6000],
    days: [96000, 14000, 350000, 170000, 220000, 440000, 460000, 520000, 5000, 1000, 4000, 830000, 674400, 434652],
    apps: [{ name: "Coding-Agent", tokens: 309000 }, { name: "Hermes", tokens: 78000 }, { name: "Chat", tokens: 34652 }, { name: "", tokens: 13000 }],
  }],
  ["sensor.melli_ersparnis_heute", "saved_today", "1.84", { unit_of_measurement: "€", priced_pct: 100, yesterday_same_time: 1.39 }],
  ["sensor.melli_ersparnis_30_tage", "saved_30d", "68.7", { unit_of_measurement: "€", priced_pct: 82.4 }],
  ["sensor.melli_energiekosten_heute", "energy_cost_today", "0.29", { unit_of_measurement: "€", energy_complete: false }],
  ["sensor.melli_anteil_lokal_heute", "local_pct", "97.9"],
  ["sensor.melli_tempo_heute", "speed", "41.3", { ttft_ms: 812 }],
  ["sensor.melli_dienste_bereit", "services", "1", { services: { llm: "ready", stt: "on_demand", tts: "off" } }],
  ["sensor.melli_letzte_anfrage", "last_request", "83062", {
    recent: [
      { ts: ts(4), app: "Coding-Agent", model: "qwen/qwen4-35b-a3b", device: "Arbeitszimmer", tin: 81000, tout: 2062, tps: 41.2, ok: true, external: false },
      { ts: ts(11), app: "Sprachassistent", model: "gemma-4-e4b", device: "Wohnzimmer", tin: 900, tout: 120, tps: 88, ok: true, external: false },
      { ts: ts(52), app: "Chat", model: "cloud-mini", device: "", tin: 2100, tout: 640, tps: null, ok: true, external: true },
      { ts: ts(190), app: "Coding-Agent", model: "qwen/qwen4-35b-a3b", device: "Arbeitszimmer", tin: 12000, tout: 0, tps: null, ok: false, external: false },
      { ts: ts(1500), app: "", model: "gemma-4-e4b", device: "Wohnzimmer", tin: 300, tout: 90, tps: 90, ok: true, external: false },
    ],
  }],
  ["sensor.melli_litellm", "litellm", "ok", { error: "" }],
  ["sensor.melli_version", "version", "0.1.9", { ahead: 0 }],
  ["binary_sensor.melli_hermes_lauft", "hermes", "on"],
];

export function makeHass(change: Record<string, Partial<StateObject> | null> = {}, language = "de"): HassLike {
  const states: HassLike["states"] = { "sensor.aussentemperatur": { entity_id: "sensor.aussentemperatur", state: "4", attributes: {} },
    "switch.notebook_aufwecken": { entity_id: "switch.notebook_aufwecken", state: "off", attributes: { melli_key: "wake", machine: "Notebook" } } };
  for (const [id, key, state, attrs] of ROWS) {
    const c = change[key];
    if (c === null) continue;
    states[id] = { entity_id: id, state, last_changed: new Date(NOW - 7200_000).toISOString(), ...c, attributes: c?.attributes ?? { melli_key: key, ...attrs } };
  }
  return { states, language };
}

/** Wie Home Assistant es zeigt, wenn Melli aus ist: alle Werte „unavailable“ ohne Attribute, nur „online“ bleibt lesbar. */
export function offlineHass(): HassLike {
  const gone = Object.fromEntries(ROWS.slice(1).map(([, key]) => [key, { state: "unavailable", attributes: {} }]));
  return makeHass({ ...gone, online: { state: "off" } });
}
