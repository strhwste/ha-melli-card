import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../src/melli-card";
import { MelliCard, type MelliCardConfig } from "../src/melli-card";
import { BLOCKS, type Block } from "../src/config";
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
const txt = (el: MelliCard): string => (el.shadowRoot?.querySelector("ha-card")?.textContent ?? "").replace(/[ \n]+/g, " ").trim();
const $ = <T extends Element>(el: MelliCard, s: string): T => el.shadowRoot?.querySelector(s) as T;

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterEach(() => { document.body.innerHTML = ""; vi.useRealTimers(); });

describe("Karte", () => {
  it("zeigt ausführlich alle Bausteine", async () => {
    const el = await show(makeHass());
    const t = txt(el);
    for (const s of ["Bereit", "1 Anfrage läuft", "Melli 0.1.9", "435k", "48 Anfragen", "23 %", "mehr als gestern um diese Zeit", "LLM bereit", "STT auf Abruf", "TTS aus", "Hermes läuft",
      "Coding-Agent fragt qwen4-35b-a3b", "Arbeitszimmer · seit 12 s", "Tagesverlauf", "Letzte 14 Tage", "Wer nutzt am meisten", "309k", "Andere",
      "1,84 €", "0,45 € mehr", "68,70 €", "nur 82 % mit Preis", "0,29 €", "unvollständig", "41 Tokens/s", "nach 0,8\u00a0s", "98 %", "2 von 5 bereit", "Zuletzt"]) expect(t).toContain(s);
    expect(el.shadowRoot?.querySelectorAll(".bars")).toHaveLength(2);
    expect(el.shadowRoot?.querySelectorAll(".dots .dot")).toHaveLength(5);
    expect(t).not.toContain("an, keine KI"); // die Liste ist zugeklappt
  });
  it("jeder Baustein lässt sich abwählen", async () => {
    const gone: Record<Block, string | RegExp> = {
      tokens: "Tokens heute", hero: /^$/, trends: "gestern um diese Zeit", services: "STT", live: "fragt", flow: /^$/, chart_day: "Tagesverlauf", chart_week: "Letzte 14 Tage", apps: "Wer nutzt",
      costs: "€", speed: "Tempo", local: "Lokal", machines: "von 5 bereit", wake: /^$/, history: "Zuletzt",
    };
    for (const b of BLOCKS) {
      const t = txt(await show(makeHass(), { [b]: false }));
      expect(t).toContain("Bereit");
      if (typeof gone[b] === "string") expect(t, b).not.toContain(gone[b]);
    }
    expect($(await show(makeHass(), { hero: false }), ".hero")).toBeNull();
    expect(txt(await show(makeHass(), { hero: false }))).toContain("435k"); // dann als normale Kachel
    expect($(await show(makeHass(), { flow: false }), ".flow")).toBeNull();
    const all = Object.fromEntries(BLOCKS.map((b) => [b, false]));
    expect(txt(await show(makeHass(), all))).toBe("Bereit 1 Anfrage läuft Melli 0.1.9");
  });
  it("kompakt: ohne Diagramme, Fluss und Kacheln", async () => {
    const el = await show(makeHass(), { mode: "compact" });
    expect(txt(el)).toContain("2 von 5 bereit"); expect(txt(el)).toContain("STT");
    expect($(el, ".bars")).toBeNull(); expect($(el, ".flow")).toBeNull(); expect($(el, ".tile")).toBeNull();
  });
  it("Fluss: laufende Verbindung ist markiert und bewegt", async () => {
    const el = await show(makeHass());
    expect(el.shadowRoot?.querySelectorAll(".flow path.act")).toHaveLength(2);
    expect(el.shadowRoot?.querySelectorAll(".flow .mote").length).toBeGreaterThan(0);
    expect($(el, ".flow").getAttribute("aria-label")).toContain("Coding-Agent → Arbeitszimmer");
    const idle = await show(makeHass({ running: { state: "0", attributes: { melli_key: "running", live: [] } } }));
    expect(idle.shadowRoot?.querySelectorAll(".flow .mote")).toHaveLength(0);
    expect($(idle, ".live")).toBeNull();
  });
  it("Diagramm ablesen mit den Pfeiltasten", async () => {
    const el = await show(makeHass());
    const bars = $<HTMLElement>(el, ".bars");
    bars.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft" })); await el.updateComplete;
    expect($(el, ".read").textContent).toContain("23 Uhr: gestern 6k"); // noch nicht gewesen: nur gestern
    bars.dispatchEvent(new FocusEvent("blur")); await el.updateComplete;
    expect($(el, ".read").textContent).toContain("heute");
  });
  it("Aufwecken: nur bei schlafenden Rechnern, schaltet den richtigen Schalter", async () => {
    const hass = makeHass();
    hass.callService = vi.fn().mockResolvedValue(undefined);
    const el = await show(hass);
    $<HTMLButtonElement>(el, ".fold").click(); await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll(".machines li")).toHaveLength(5);
    expect(txt(el)).toContain("an, keine KI");
    expect(el.shadowRoot?.querySelectorAll(".wake")).toHaveLength(1);
    $<HTMLButtonElement>(el, ".wake").click(); await el.updateComplete;
    expect(hass.callService).toHaveBeenCalledWith("switch", "turn_on", { entity_id: "switch.notebook_aufwecken" });
    expect(txt(el)).toContain("wird geweckt"); expect($(el, ".wake")).toBeNull();
  });
  it("Aufwecken sagt, wenn es nicht geht", async () => {
    const hass = makeHass(); delete hass.states["switch.notebook_aufwecken"];
    const el = await show(hass);
    $<HTMLButtonElement>(el, ".fold").click(); await el.updateComplete;
    $<HTMLButtonElement>(el, ".wake").click(); await el.updateComplete;
    expect(txt(el)).toContain("nicht geklappt"); expect($(el, ".wake")).not.toBeNull();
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
    const el = await show(makeHass(), { machines: false });
    expect($(el, ".history")).toBeNull();
    $<HTMLButtonElement>(el, ".fold").click(); await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll(".history li")).toHaveLength(5);
    expect($(el, ".history").textContent).toContain("extern");
    expect($(el, ".history").textContent).toContain("Fehler");
    $<HTMLButtonElement>(el, ".fold").click(); await el.updateComplete;
    expect($(el, ".history")).toBeNull();
  });
  it("Tippen öffnet die Details der Entity", async () => {
    const el = await show(makeHass());
    const seen: string[] = [];
    el.addEventListener("hass-action", (e) => seen.push((e as CustomEvent).detail.config.entity));
    $<HTMLButtonElement>(el, ".hero").click(); $<HTMLButtonElement>(el, ".tile").click();
    expect(seen).toEqual(["sensor.melli_tokens_heute", "sensor.melli_ersparnis_heute"]);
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
    expect(set({ flow: "ja" })).toThrow(/flow/); expect(set({})).not.toThrow();
  });
  it("Formular beschriftet jedes Feld", () => {
    type Field = { name: string; type?: string; schema?: Field[] };
    const f = MelliCard.getConfigForm() as { schema: Field[]; computeLabel: (s: Field) => string };
    const flat = (s: Field[]): Field[] => s.flatMap((x) => (x.schema ? flat(x.schema) : [x]));
    const names = flat(f.schema).map((x) => x.name);
    for (const b of BLOCKS) expect(names).toContain(b);
    for (const s of flat(f.schema)) expect(f.computeLabel(s), s.name).not.toBe(s.name);
  });
  it("startet ohne Angaben und meldet sich in der Kartenauswahl", () => {
    expect(MelliCard.getStubConfig()).toEqual({});
    const entry = window.customCards?.find((c) => c["type"] === "melli-card") as { getEntitySuggestion: (h: unknown, e: string) => unknown };
    expect(entry.getEntitySuggestion(makeHass(), "sensor.melli_tokens_heute")).toEqual({ config: { type: "custom:melli-card" } });
    expect(entry.getEntitySuggestion(makeHass(), "sensor.aussentemperatur")).toBeNull();
    expect(entry.getEntitySuggestion(null, "x")).toBeNull();
  });
});
