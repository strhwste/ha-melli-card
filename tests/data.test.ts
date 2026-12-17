import { describe, expect, it } from "vitest";
import { ago, amountTrend, clock, compact, findEntities, findWakeSwitch, formatMoney, formatPct, mapStillValid, parseMachines, parseRecent, percentTrend, readPool, KEYS } from "../src/data";
import { makeHass, NOW, offlineHass } from "./fixture";

const view = (h = makeHass()) => readPool(h, findEntities(h), 10);

describe("Entities finden", () => {
  it("findet alle über melli_key, auch nach Umbenennen", () => {
    const h = makeHass();
    expect(Object.keys(findEntities(h)).sort()).toEqual([...KEYS].sort());
    h.states["sensor.ganz_anders"] = { ...h.states["sensor.melli_tokens_heute"]!, entity_id: "sensor.ganz_anders" };
    delete h.states["sensor.melli_tokens_heute"];
    expect(findEntities(h).tokens_today).toBe("sensor.ganz_anders");
  });
  it("findet bei ausgeschaltetem Melli nur noch „online“ und sonst nichts Fremdes", () => {
    expect(findEntities(offlineHass())).toEqual({ online: "binary_sensor.melli_online" });
    expect(findEntities({ states: {} })).toEqual({});
    expect(findEntities(undefined)).toEqual({});
  });
  it("nimmt die eingetragene Entity und den alten Namen als Ersatz", () => {
    const old = { states: { "binary_sensor.melli_online": { entity_id: "binary_sensor.melli_online", state: "on", attributes: {} } } };
    expect(findEntities(old).online).toBe("binary_sensor.melli_online");
    expect(findEntities(makeHass(), "binary_sensor.x").online).toBe("binary_sensor.x");
  });
  it("merkt, wann neu gesucht werden muss", () => {
    const h = makeHass();
    const m = findEntities(h);
    expect(mapStillValid(h, m)).toBe(true);
    expect(mapStillValid(offlineHass(), m)).toBe(true);
    expect(mapStillValid(h, {})).toBe(false);
    expect(mapStillValid(makeHass({ version: null }), m)).toBe(false);
  });
});

describe("Pool lesen", () => {
  it("liest alle Werte", () => {
    const p = view();
    expect(p).toMatchObject({ status: "ready", reason: null, version: "0.1.9", running: 1, tokens: 434652, calls: 48, localPct: 97.9, hermes: true });
    expect(p.saved30d).toEqual({ value: 68.7, unit: "€", pricedPct: 82.4 });
    expect(p.energyToday?.complete).toBe(false);
  });
  it("ordnet Rechner: arbeitet, bereit, an, aus", () => {
    expect(view().machines.map((m) => m.name)).toEqual(["Arbeitszimmer", "Wohnzimmer", "Server", "Tablet", "Notebook"]);
  });
  it("erkennt die eingeschränkten Zustände", () => {
    expect(view(makeHass({ litellm: { state: "Fehler" } }))).toMatchObject({ status: "limited", reason: "litellm" });
    const none = { melli_key: "devices_online", devices: [{ name: "A", state: "on" }, { name: "B", state: "ready", paused: true }] };
    expect(view(makeHass({ devices_online: { attributes: none } }))).toMatchObject({ status: "limited", reason: "no_machine" });
  });
  it("offline schlägt alles und nennt die Zeit", () => {
    const p = view(offlineHass());
    expect(p).toMatchObject({ status: "offline", hasValues: false, machines: [], tokens: null, hermes: null });
    expect(p.offlineSince).toBe(NOW - 7200_000);
  });
  it("unbekannte Ersparnis ist nicht 0", () => {
    expect(view(makeHass({ saved_today: { state: "unknown" } })).savedToday?.value).toBeNull();
  });
  it("liest Verlauf, Apps, Dienste, Tempo und Live-Anfragen", () => {
    const p = view();
    expect(p.history).toMatchObject({ hour: 14 });
    expect(p.history?.days).toHaveLength(14);
    expect(p.apps.map((a) => a.name)).toEqual(["Coding-Agent", "Hermes", "Chat", ""]);
    expect(p.services).toEqual([{ key: "llm", state: "ready" }, { key: "stt", state: "on_demand" }, { key: "tts", state: "off" }]);
    expect([p.tps, p.ttft]).toEqual([41.3, 812]);
    expect(p.live).toMatchObject([{ app: "Coding-Agent", device: "Arbeitszimmer", since: NOW - 12_000 }]);
  });
  it("Live-Liste geht vor der älteren Zahl am Rechner", () => {
    const p = view(makeHass({ running: { state: "0", attributes: { melli_key: "running", live: [] } } }));
    expect(p.machines.every((m) => m.running === 0)).toBe(true);
  });
  it("Trends: Vergleich mit gestern, ohne gestern kein Pfeil", () => {
    expect(view().tokensTrend).toEqual({ delta: 23, dir: "up" });
    expect(view().savedTrend).toEqual({ delta: 0.45, dir: "up" });
    expect(percentTrend(50, 100)).toEqual({ delta: -50, dir: "down" });
    expect(percentTrend(100, 100)?.dir).toBe("same");
    expect([percentTrend(5, 0), percentTrend(5, null), percentTrend(null, 5), amountTrend(1, null)]).toEqual([null, null, null, null]);
    expect(amountTrend(-0.2, 0.1)).toEqual({ delta: -0.3, dir: "down" });
  });
  it("findet den Aufwecken-Schalter am Rechnernamen", () => {
    expect(findWakeSwitch(makeHass(), "Notebook")).toBe("switch.notebook_aufwecken");
    expect(findWakeSwitch(makeHass(), "Server")).toBeNull();
  });
  it("älteres Melli ohne Verlauf: Teile fehlen, nichts bricht", () => {
    const p = view(makeHass({ tokens_today: { attributes: { melli_key: "tokens_today", calls: 3, hours: [1, 2] } }, services: null, speed: null }));
    expect(p).toMatchObject({ history: null, apps: [], services: [], tps: null, tokensTrend: null, calls: 3 });
  });
  it("hält kaputte Attribute aus", () => {
    expect(parseMachines("x")).toEqual([]);
    expect(parseMachines([null, 3, { status: "online" }, { name: "A", status: "online" }])).toMatchObject([{ name: "A", state: "ready", running: 0, loaded: [] }]);
    expect(parseRecent(undefined, 5)).toEqual([]);
    expect(parseRecent([{}, null, { ts: 1 }], 1)).toHaveLength(1);
  });
});

describe("Anzeige", () => {
  it("kürzt Zahlen", () => {
    expect([999, 1020, 83062, 434652, 999_700, 1_250_000, 143_000_000].map((n) => compact(n, "de"))).toEqual(["999", "1k", "83,1k", "435k", "1 Mio.", "1,3 Mio.", "143 Mio."]);
    expect(compact(1_250_000, "en")).toBe("1.3 M");
  });
  it("schreibt Geld mit zwei Stellen und ohne „-0,00“", () => {
    expect(formatMoney(68.7, "€", "de")).toBe("68,70 €");
    expect(formatMoney(-0.001, "€", "de")).toBe("0,00 €");
    expect(formatMoney(-0.08, "€", "de")).toBe("-0,08 €");
    expect(formatMoney(1886.27, "€", "de")).toBe("1.886 €");
    expect(formatPct(97.9, "de")).toBe("98 %");
  });
  it("nennt Zeiten", () => {
    expect(ago(NOW - 240_000, NOW, "de")).toContain("4");
    expect(ago(0, NOW, "de")).toBe("");
    expect(clock(NOW - 3 * 86400_000, NOW, "de")).toMatch(/14\.12\./);
  });
});
