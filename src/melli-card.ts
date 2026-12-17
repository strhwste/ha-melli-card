/**
 * Melli-Karte für Home Assistant (Lovelace Custom Card).
 *
 * Liest NUR Home-Assistant-Entities, die Melli per MQTT meldet: kein fetch, keine Melli-Adresse, kein Schlüssel im Browser.
 *
 * Gestaltung (wie ha-hermes-card, passend zum Theme „dieter“):
 * - Wurzel ist <ha-card>, keine festen Farben, Radien oder Schriften, nur Theme-Variablen mit Ersatzwert.
 * - Statusfarbe nur als Punkt, der Zustand steht immer auch als Text daneben. „Aus“ ist ruhig grau, nie rot.
 * - Überschreibbar: --melli-card-ready, --melli-card-limited, --melli-card-off
 */
import { LitElement, css, html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { pickLang, translate, type Lang, type MsgKey } from "./i18n";
import {
  ago, clock, compact, findEntities, formatMoney, formatPct, isMissing, mapStillValid, readPool, shortModel,
  type EntityMap, type HassLike, type Key, type Machine, type Money, type PoolView,
} from "./data";

declare global {
  interface Window {
    customCards?: Array<Record<string, unknown>>;
  }
  interface HTMLElementTagNameMap {
    "melli-card": MelliCard;
  }
}

export interface MelliCardConfig {
  type: string;
  mode?: "auto" | "compact" | "expanded";
  machines?: boolean;
  costs?: boolean;
  history?: boolean;
  max_requests?: number;
  entity?: string;
}

const MODES = ["auto", "compact", "expanded"];
const REPO = "https://github.com/strhwste/ha-melli-card";
/** Unter dieser Breite wird aus „auto“ die kompakte Ansicht: halbe Spalte ja, ganze Breite auf dem Handy nein. */
const COMPACT_BELOW = 300;

function checkConfig(c: Partial<MelliCardConfig>): void {
  if (c.mode != null && !MODES.includes(c.mode)) throw new Error(`Melli card: mode must be one of ${MODES.join(", ")}`);
  const n = c.max_requests;
  if (n != null && (!Number.isInteger(n) || n < 1 || n > 15)) throw new Error("Melli card: max_requests must be a whole number from 1 to 15");
  if (c.entity != null && c.entity !== "" && !/^binary_sensor\./.test(c.entity)) throw new Error("Melli card: entity must be a binary_sensor (Melli “Online”)");
}

@customElement("melli-card")
export class MelliCard extends LitElement {
  static styles = css`
    :host {
      --_ready: var(--melli-card-ready, var(--success-color, #43a047));
      --_limited: var(--melli-card-limited, var(--warning-color, #ffa600));
      --_off: var(--melli-card-off, var(--disabled-color, #bdbdbd));
      --_muted: var(--secondary-text-color, #727272);
      --_line: var(--divider-color, rgba(0, 0, 0, 0.12));
      --_accent: var(--primary-color, #03a9f4);
      display: block;
    }
    ha-card {
      box-sizing: border-box;
      height: 100%;
      padding: var(--ha-space-4, 16px);
      color: var(--primary-text-color, #212121);
      font-family: var(--ha-font-family-body, inherit);
      line-height: 1.45;
    }
    button {
      all: unset;
      box-sizing: border-box;
      cursor: pointer;
      min-width: 0;
      border-radius: var(--ha-border-radius-sm, 4px);
    }
    button:focus-visible {
      outline: 2px solid var(--_accent);
      outline-offset: 2px;
    }
    .muted { color: var(--_muted); }
    .small { font-size: 0.85em; }
    .cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }

    .head { display: flex; align-items: baseline; gap: var(--ha-space-2, 8px); width: 100%; }
    .head .what { font-weight: var(--ha-font-weight-medium, 500); flex: 0 0 auto; }
    .head .why { flex: 1 1 auto; }
    .head .version { flex: 0 0 auto; }

    .dot {
      align-self: center;
      flex: 0 0 auto;
      box-sizing: border-box;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--_off);
    }
    .dot.ready { background: var(--_ready); }
    .dot.limited { background: var(--_limited); }
    .dot.on { background: none; border: 2px solid var(--_ready); }
    .dot.off { background: none; border: 2px solid var(--_off); }
    .dot.working { background: var(--_ready); animation: pulse 1.6s ease-in-out infinite; }
    @keyframes pulse { 50% { opacity: 0.35; } }
    @media (prefers-reduced-motion: reduce) { .dot.working { animation: none; } }

    .lines { display: grid; gap: var(--ha-space-1, 4px); margin-top: var(--ha-space-2, 8px); }
    .line { display: flex; gap: var(--ha-space-2, 8px); min-width: 0; }
    .line .label { color: var(--_muted); flex: 0 0 auto; }

    .tiles {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(112px, 1fr));
      align-items: start;
      gap: var(--ha-space-3, 12px) var(--ha-space-4, 16px);
      margin-top: var(--ha-space-4, 16px);
    }
    .tile { display: block; }
    .tile .label { font-size: 0.75em; letter-spacing: 0.04em; text-transform: uppercase; color: var(--_muted); }
    .tile .value { font-size: 1.25em; font-variant-numeric: tabular-nums; }
    .tile .note { font-size: 0.75em; color: var(--_muted); }

    ul { list-style: none; margin: var(--ha-space-3, 12px) 0 0; padding: 0; }
    li { display: flex; align-items: baseline; gap: var(--ha-space-2, 8px); padding: var(--ha-space-1, 4px) 0; min-width: 0; }
    .machines { border-top: 1px solid var(--_line); padding-top: var(--ha-space-2, 8px); }
    .machines .name { flex: 0 1 auto; }
    .machines .info { flex: 1 1 0; text-align: right; color: var(--_muted); font-size: 0.9em; }
    .machines .off .name { color: var(--_muted); }

    .last { display: flex; align-items: baseline; gap: var(--ha-space-2, 8px); width: 100%; margin-top: var(--ha-space-3, 12px); border-top: 1px solid var(--_line); padding-top: var(--ha-space-3, 12px); }
    .last > .cut { flex: 1 1 auto; }
    .last .arrow { align-self: center; flex: 0 0 auto; width: 20px; height: 20px; fill: var(--_accent); transition: transform 0.15s; }
    .last[aria-expanded="true"] .arrow { transform: rotate(180deg); }
    .history { margin-top: var(--ha-space-1, 4px); max-height: 260px; overflow-y: auto; font-size: 0.9em; }
    .history .who { flex: 1 1 0; }
    .history .meta { flex: 0 0 auto; color: var(--_muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
    .history .bad { color: var(--error-color, #db4437); }
  `;

  @property({ attribute: false }) public hass?: HassLike;
  @state() private _config: MelliCardConfig = { type: "custom:melli-card" };
  @state() private _open = false;
  @state() private _narrow = false;

  private _map: EntityMap = {};
  private _resize?: ResizeObserver;

  /* ---------------------------------------------------------------- Home Assistant */

  public setConfig(config: MelliCardConfig): void {
    if (!config || typeof config !== "object") throw new Error("Melli card: configuration must be an object");
    checkConfig(config);
    this._config = { ...config };
    this._map = {};
  }

  public getCardSize(): number {
    return this._compact ? 3 : 7;
  }

  public getGridOptions(): Record<string, unknown> {
    return this._config.mode === "compact"
      ? { columns: 6, min_columns: 6, rows: "auto" }
      : { columns: 12, min_columns: 6, rows: "auto" };
  }

  public static getStubConfig(): Record<string, unknown> {
    return {};
  }

  public static getConfigForm(): Record<string, unknown> {
    const lang = pickLang(typeof document === "undefined" ? "de" : document.documentElement.lang || "de");
    const t = lang === "de" ? FORM.de : FORM.en;
    return {
      schema: [
        {
          name: "mode",
          default: "auto",
          selector: { select: { mode: "dropdown", options: MODES.map((value) => ({ value, label: t.modes[value] })) } },
        },
        { name: "machines", default: true, selector: { boolean: {} } },
        { name: "costs", default: true, selector: { boolean: {} } },
        { name: "history", default: true, selector: { boolean: {} } },
        { name: "max_requests", default: 10, selector: { number: { min: 1, max: 15, step: 1, mode: "slider" } } },
        {
          name: "advanced",
          type: "expandable",
          flatten: true,
          title: t.advanced,
          schema: [{ name: "entity", selector: { entity: { filter: { domain: "binary_sensor", integration: "mqtt" } } } }],
        },
      ],
      computeLabel: (s: { name: string }) => t.labels[s.name] ?? s.name,
      computeHelper: (s: { name: string }) => t.helpers[s.name],
      assertConfig: checkConfig,
    };
  }

  /* ---------------------------------------------------------------- Lebenszyklus */

  public connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver === "undefined") return;
    this._resize = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      if (w > 0) this._narrow = w < COMPACT_BELOW;
    });
    this._resize.observe(this);
  }

  public disconnectedCallback(): void {
    this._resize?.disconnect();
    super.disconnectedCallback();
  }

  /** hass kommt bei jeder Änderung im ganzen Haus neu. Gezeichnet wird nur, wenn sich eine Melli-Entity geändert hat. */
  protected shouldUpdate(changed: PropertyValues): boolean {
    if (changed.size !== 1 || !changed.has("hass") || !this.hass) return true;
    const old = changed.get("hass") as HassLike | undefined;
    if (!old || old.language !== this.hass.language || !mapStillValid(this.hass, this._map)) return true;
    return Object.values(this._map).some((id) => old.states[id] !== this.hass?.states[id]);
  }

  protected willUpdate(): void {
    if (!this.hass || mapStillValid(this.hass, this._map)) return;
    // Ist Melli aus, fehlen den Sensoren die Attribute: bekannte Zuordnungen behalten, neue dazunehmen.
    const known = Object.entries(this._map).filter(([, id]) => isMissing(this.hass?.states[id]) && this.hass?.states[id]);
    this._map = { ...Object.fromEntries(known), ...findEntities(this.hass, this._config.entity) };
  }

  /* ---------------------------------------------------------------- Hilfen */

  private get _compact(): boolean {
    const m = this._config.mode ?? "auto";
    return m === "compact" || (m === "auto" && this._narrow);
  }

  private get _lang(): Lang {
    return pickLang(this.hass?.locale?.language ?? this.hass?.language);
  }

  private _t(key: MsgKey, values?: Record<string, string | number>): string {
    return translate(this._lang, key, values);
  }

  /** Dokumentierter Weg zum Detail-Dialog: das Ereignis „hass-action“. */
  private _more(key: Key): void {
    const entity = this._map[key];
    if (!entity) return;
    this.dispatchEvent(new CustomEvent("hass-action", {
      bubbles: true,
      composed: true,
      detail: { config: { entity, tap_action: { action: "more-info" } }, action: "tap" },
    }));
  }

  /* ---------------------------------------------------------------- Zeichnen */

  protected render(): TemplateResult | typeof nothing {
    if (!this.hass) return nothing;
    if (!this._map.online) {
      return html`<ha-card><div>${this._t("no_entities")}</div><div class="muted small">${this._t("no_entities_hint")}</div></ha-card>`;
    }
    const p = readPool(this.hass, this._map, this._config.max_requests ?? 10);
    const now = Date.now();
    return html`<ha-card>
      ${this._head(p, now)}
      ${p.status === "offline"
        ? nothing
        : !p.hasValues
          ? html`<div class="lines muted small">${this._t("old_melli")}</div>`
          : html`${this._summary(p)} ${this._compact ? nothing : this._tiles(p)}
              ${this._compact || this._config.machines === false ? nothing : this._machines(p)} ${this._recent(p, now)}`}
    </ha-card>`;
  }

  private _head(p: PoolView, now: number): TemplateResult {
    const label = p.status === "offline" ? this._t("offline") : p.status === "limited" ? this._t("limited") : this._t("ready");
    const why =
      p.status === "offline"
        ? p.offlineSince ? this._t("offline_since", { time: clock(p.offlineSince, now, this._lang) }) : ""
        : p.reason === "litellm" ? this._t("reason_litellm")
        : p.reason === "no_machine" ? this._t("reason_no_machine")
        : p.running > 0 ? this._count("running", p.running)
        : p.hasValues ? this._t("idle") : "";
    const dot = p.status === "offline" ? "" : p.status === "limited" ? "limited" : p.running > 0 ? "working" : "ready";
    return html`<button class="head" @click=${() => this._more(p.reason === "litellm" ? "litellm" : "online")} aria-label=${`Melli: ${label} ${why}`}>
      <span class="dot ${dot}" aria-hidden="true"></span>
      <span class="what">${p.status === "offline" && why ? why : label}</span>
      <span class="why cut muted small">${p.status === "offline" ? "" : why}</span>
      <span class="version muted small">Melli${p.version ? ` ${p.version}` : ""}</span>
    </button>`;
  }

  private _count(kind: "running" | "requests", n: number): string {
    return this._t(`${kind}_${n === 1 ? "one" : "many"}` as MsgKey, { n });
  }

  private _summary(p: PoolView): TemplateResult | typeof nothing {
    if (!this._compact && this._config.machines !== false) return nothing; // steht dort schon ausführlich
    const n = (s: Machine["state"]): number => p.machines.filter((m) => m.state === s).length;
    const parts = ([["count_ready", n("ready")], ["count_on", n("on")], ["count_off", n("off")]] as Array<[MsgKey, number]>)
      .filter(([, c]) => c > 0).map(([k, c]) => this._t(k, { n: c }));
    const saved = this._config.costs !== false && p.saved30d?.value != null ? p.saved30d : null;
    return html`<div class="lines">
      <button class="line" @click=${() => this._more("devices_online")}><span class="label">${this._t("machines")}</span><span class="cut">${parts.join(" · ")}</span></button>
      ${this._compact && p.tokens != null
        ? html`<button class="line" @click=${() => this._more("tokens_today")}><span class="label">${this._t("today")}</span>
            <span class="cut">${compact(p.tokens, this._lang)} ${this._t("tokens")}${p.calls != null ? ` · ${this._count("requests", p.calls)}` : ""}</span></button>`
        : nothing}
      ${this._compact && saved
        ? html`<button class="line" @click=${() => this._more("saved_30d")}><span class="label">${this._t("tile_saved_30d")}</span><span class="cut">${formatMoney(saved.value as number, saved.unit, this._lang)}</span></button>`
        : nothing}
    </div>`;
  }

  private _tiles(p: PoolView): TemplateResult {
    const lang = this._lang;
    const cost = (key: Key, label: MsgKey, m: Money | null, note = ""): TemplateResult | typeof nothing =>
      m && this._config.costs !== false ? this._tile(key, label, m.value == null ? this._t("unknown") : formatMoney(m.value, m.unit, lang), note) : nothing;
    const priced = (m: Money | null): string =>
      m?.pricedPct == null || m.pricedPct >= 99 ? "" : m.value == null ? this._t("no_price") : this._t("priced", { n: Math.round(m.pricedPct) });
    return html`<div class="tiles">
      ${p.tokens != null ? this._tile("tokens_today", "tile_tokens", compact(p.tokens, lang), p.calls != null ? this._count("requests", p.calls) : "") : nothing}
      ${cost("saved_today", "tile_saved_today", p.savedToday, priced(p.savedToday))}
      ${cost("saved_30d", "tile_saved_30d", p.saved30d, priced(p.saved30d))}
      ${cost("energy_cost_today", "tile_energy", p.energyToday, p.energyToday && !p.energyToday.complete ? this._t("energy_partial") : "")}
      ${p.localPct != null ? this._tile("local_pct", "tile_local", formatPct(p.localPct, lang)) : nothing}
      ${p.hermes != null ? this._tile("hermes", "tile_hermes", this._t(p.hermes ? "hermes_on" : "hermes_off")) : nothing}
    </div>`;
  }

  private _tile(key: Key, label: MsgKey, value: string, note = ""): TemplateResult {
    return html`<button class="tile" @click=${() => this._more(key)}>
      <div class="label">${this._t(label)}</div><div class="value">${value}</div>${note ? html`<div class="note">${note}</div>` : nothing}</button>`;
  }

  private _machines(p: PoolView): TemplateResult | typeof nothing {
    if (!p.machines.length) return nothing;
    return html`<ul class="machines" aria-label=${this._t("machines")}>
      ${p.machines.map((m) => {
        const words = [
          m.running > 0 ? this._t("m_working") : this._t(`m_${m.state}` as MsgKey),
          ...(m.paused ? [this._t("m_paused")] : []),
        ].join(", ");
        const models = m.state === "ready" ? m.loaded.map(shortModel).join(", ") : "";
        return html`<li class=${m.state}>
          <span class="dot ${m.running > 0 ? "working" : m.state}" aria-hidden="true"></span>
          <span class="name cut">${m.name}</span>
          <span class="info cut" title=${models}>${words}${models ? ` · ${models}` : ""}</span>
        </li>`;
      })}
    </ul>`;
  }

  private _recent(p: PoolView, now: number): TemplateResult | typeof nothing {
    if (this._config.history === false || !p.recent.length) return nothing;
    const lang = this._lang;
    const [r] = p.recent;
    return html`<button class="last" aria-expanded=${this._open ? "true" : "false"} aria-controls="history"
        title=${this._t(this._open ? "history_close" : "history_open")} @click=${() => (this._open = !this._open)}>
        <span class="cut"><span class="muted">${this._t("last")}</span> ${r.app || shortModel(r.model)} · ${compact(r.tokens, lang)} ${this._t("tokens")} · <span class="muted">${ago(r.ts, now, lang)}</span></span>
        <svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.41 8.58 12 13.17l4.59-4.59L18 10l-6 6-6-6z"></path></svg></button>
      ${this._open
        ? html`<ul class="history" id="history" tabindex="0" aria-label=${this._t("last")}>
            ${p.recent.map((x) => html`<li>
              <span class="who cut" title=${[x.app, x.model, x.device].filter(Boolean).join(" · ")}>${x.app || "–"} <span class="muted">${shortModel(x.model)}</span></span>
              <span class="meta">${x.external ? `${this._t("external")} · ` : ""}${x.ok ? `${compact(x.tokens, lang)}` : html`<span class="bad">${this._t("failed")}</span>`} · ${ago(x.ts, now, lang)}</span>
            </li>`)}</ul>`
        : nothing}`;
  }
}

/* ---------------------------------------------------------------- Texte des Editors */

interface FormText {
  advanced: string;
  modes: Record<string, string>;
  labels: Record<string, string>;
  helpers: Record<string, string | undefined>;
}
const FORM: Record<Lang, FormText> = {
  de: {
    advanced: "Für Fortgeschrittene",
    modes: { auto: "Automatisch nach Breite", compact: "Kompakt", expanded: "Ausführlich" },
    labels: { mode: "Darstellung", machines: "Rechner einzeln zeigen", costs: "Ersparnis und Strom zeigen", history: "Letzte Anfragen zeigen", max_requests: "Anzahl der letzten Anfragen", entity: "Melli „Online“" },
    helpers: {
      costs: "Verglichen wird mit den Modellen, die du in Melli unter Statistik → Modelle gewählt hast.",
      history: "Wer dieses Dashboard sieht, sieht dann auch, welche App wann gefragt hat. Inhalte sind nie dabei.",
      entity: "Nur nötig, wenn die Karte Melli nicht von selbst findet.",
    },
  },
  en: {
    advanced: "Advanced",
    modes: { auto: "Automatic by width", compact: "Compact", expanded: "Detailed" },
    labels: { mode: "Layout", machines: "Show each machine", costs: "Show savings and power cost", history: "Show last requests", max_requests: "Number of last requests", entity: "Melli “Online”" },
    helpers: {
      costs: "Compared with the models you chose in Melli under Statistik → Modelle.",
      history: "Everyone who sees this dashboard then sees which app asked when. Contents are never included.",
      entity: "Only needed if the card does not find Melli by itself.",
    },
  },
};

/* ---------------------------------------------------------------- Kartenauswahl */

window.customCards = window.customCards ?? [];
window.customCards.push({
  type: "melli-card",
  name: "Melli",
  description: "Dein KI-Pool auf einen Blick: Rechner, laufende Anfragen, Tokens, Ersparnis. / Your AI pool at a glance.",
  preview: true,
  documentationURL: REPO,
  // Vorschlag in der Kartenauswahl nur für Entities von Melli. Ein Fehler hier würde die ganze Liste stören, daher try/catch.
  getEntitySuggestion: (hass: HassLike, entityId: string) => {
    try {
      return typeof hass?.states?.[entityId]?.attributes?.["melli_key"] === "string" ? { config: { type: "custom:melli-card" } } : null;
    } catch {
      return null;
    }
  },
});
