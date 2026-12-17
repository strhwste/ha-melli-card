import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../src/melli-card";
import { MelliCard, type MelliCardConfig } from "../src/melli-card";
import type { HassLike } from "../src/data";
import { makeHass, NOW, offlineHass } from "./fixture";

async function show(hass: HassLike, config: Partial<MelliCardConfig> = {}): Promise<MelliCard> {
  const el = document.createElement("melli-card");
  el.setConfig({ type: "custom:melli-card", ...config });
  el.hass = hass;
  document.body.append(el);
  await el.updateComplete;
  return el;
}
const txt = (el: MelliCard): string => (el.shadowRoot?.querySelector("ha-card")?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element>(el: MelliCard, s: string): T => el.shadowRoot?.querySelector(s) as T;

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterEach(() => { document.body.innerHTML = ""; vi.useRealTimers(); });

describe("Karte", () => {
  it("zeigt ausführlich alles Wichtige", async () => {
    const t = txt(await show(makeHass()));
    for (const s of ["Bereit", "1 Anfrage läuft", "Melli 0.1.9", "435k", "48 Anfragen", "1,84 €", "68,70 €", "nur 82 % mit Preis", "0,29 €", "unvollständig", "98 %",
      "Arbeitszimmer", "arbeitet · qwen4-35b-a3b", "an, keine KI", "pausiert", "aus", "Coding-Agent"]) expect(t).toContain(s);
  });
  it("kompakt: Summen statt Liste", async () => {
    const t = txt(await show(makeHass(), { mode: "compact" }));
    expect(t).toContain("2 bereit · 2 an, keine KI · 1 aus");
    expect(t).toContain("435k Tokens · 48 Anfragen");
    expect(t).not.toContain("Arbeitszimmer");
  });
  it("offline: ruhig, mit Uhrzeit, ohne alte Zahlen", async () => {
    const t = txt(await show(offlineHass()));
    expect(t).toMatch(/Nicht erreichbar seit \d\d:\d\d/);
    expect(t).not.toContain("Tokens");
  });
  it("sagt, was zu tun ist, wenn Melli fehlt oder zu alt ist", async () => {
    expect(txt(await show({ states: {} }))).toContain("MQTT-Server eintragen");
    const old = { states: { "binary_sensor.melli_online": { entity_id: "binary_sensor.melli_online", state: "on", attributes: {} } } };
    expect(txt(await show(old))).toContain("Bitte Melli aktualisieren");
  });
  it("Verlauf klappt auf und zu", async () => {
    const el = await show(makeHass());
    expect($(el, ".history")).toBeNull();
    $<HTMLButtonElement>(el, ".last").click(); await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll(".history li")).toHaveLength(5);
    expect($(el, ".history").textContent).toContain("extern");
    expect($(el, ".history").textContent).toContain("Fehler");
    $<HTMLButtonElement>(el, ".last").click(); await el.updateComplete;
    expect($(el, ".history")).toBeNull();
  });
  it("Schalter blenden Teile aus", async () => {
    const t = txt(await show(makeHass(), { costs: false, history: false, machines: false }));
    expect(t).not.toContain("€"); expect(t).not.toContain("Zuletzt"); expect(t).not.toContain("Arbeitszimmer");
    expect(t).toContain("2 bereit");
  });
  it("Tippen öffnet die Details der Entity", async () => {
    const el = await show(makeHass());
    const seen: string[] = [];
    el.addEventListener("hass-action", (e) => seen.push((e as CustomEvent).detail.config.entity));
    $<HTMLButtonElement>(el, ".tile").click();
    expect(seen).toEqual(["sensor.melli_tokens_heute"]);
  });
  it("zeichnet nicht bei fremden Änderungen im Haus", async () => {
    const el = await show(makeHass());
    const spy = vi.spyOn(el as unknown as { render: () => unknown }, "render");
    el.hass = { ...(el.hass as HassLike), states: { ...(el.hass as HassLike).states, "sensor.aussentemperatur": { entity_id: "x", state: "5", attributes: {} } } };
    await el.updateComplete;
    expect(spy).not.toHaveBeenCalled();
  });
  it("kommt nach einem Ausfall von selbst wieder", async () => {
    const el = await show(offlineHass());
    el.hass = makeHass(); await el.updateComplete;
    expect(txt(el)).toContain("435k");
    el.hass = offlineHass(); await el.updateComplete;
    expect(txt(el)).toContain("Nicht erreichbar");
    el.hass = makeHass(); await el.updateComplete;
    expect(txt(el)).toContain("435k");
  });
  it("spricht Englisch", async () => {
    const t = txt(await show(makeHass({}, "en")));
    expect(t).toContain("Ready"); expect(t).toContain("1 request running"); expect(t).toContain("68.70 €");
  });
});

describe("Einrichtung in Home Assistant", () => {
  it("lehnt falsche Werte verständlich ab", () => {
    const el = document.createElement("melli-card");
    const set = (c: Record<string, unknown>) => () => el.setConfig({ type: "custom:melli-card", ...c } as MelliCardConfig);
    expect(set({ mode: "gross" })).toThrow(/mode/); expect(set({ max_requests: 99 })).toThrow(/max_requests/); expect(set({ entity: "sensor.x" })).toThrow(/binary_sensor/);
    expect(set({})).not.toThrow();
  });
  it("Formular beschriftet jedes Feld", () => {
    const f = MelliCard.getConfigForm() as { schema: Array<{ name: string }>; computeLabel: (s: { name: string }) => string };
    for (const s of f.schema.filter((x) => x.name !== "advanced")) expect(f.computeLabel(s)).not.toBe(s.name);
  });
  it("startet ohne Angaben und meldet sich in der Kartenauswahl", () => {
    expect(MelliCard.getStubConfig()).toEqual({});
    const entry = window.customCards?.find((c) => c["type"] === "melli-card") as { getEntitySuggestion: (h: unknown, e: string) => unknown };
    expect(entry.getEntitySuggestion(makeHass(), "sensor.melli_tokens_heute")).toEqual({ config: { type: "custom:melli-card" } });
    expect(entry.getEntitySuggestion(makeHass(), "sensor.aussentemperatur")).toBeNull();
    expect(entry.getEntitySuggestion(null, "x")).toBeNull();
  });
});
