/**
 * Melli-Karte für Home Assistant (Lovelace Custom Card).
 *
 * Liest NUR Home-Assistant-Entities, die Melli per MQTT meldet: kein fetch, keine Melli-Adresse, kein Schlüssel im Browser.
 * Einzige Aktion: der Knopf „Aufwecken“ schaltet den Schalter, den Melli in Home Assistant anlegt.
 *
 * Gestaltung (wie ha-hermes-card, passend zum Theme „dieter“): siehe styles.ts. Statusfarbe steht nie allein, „aus“ ist grau, nie rot.
 */
import { LitElement, html, nothing, svg, type PropertyValues, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { checkConfig, configForm, type Block, type MelliCardConfig } from "./config";
import { pickLang, translate, type Lang, type MsgKey } from "./i18n";
import { ICONS, styles } from "./styles";
import {
  ago, clock, compact, findEntities, findWakeSwitch, formatMoney, formatPct, isMissing, mapStillValid, readPool, shortModel,
  type EntityMap, type HassLike, type Key, type LiveItem, type Machine, type Money, type PoolView, type Trend,
} from "./data";

export type { MelliCardConfig } from "./config";

declare global {
  interface Window {
    customCards?: Array<Record<string, unknown>>;
  }
  interface HTMLElementTagNameMap {
    "melli-card": MelliCard;
  }
}

const REPO = "https://github.com/strhwste/ha-melli-card";
/** Unter dieser Breite wird aus „auto“ die kompakte Ansicht: halbe Spalte ja, ganze Breite auf dem Handy nein. */
const COMPACT_BELOW = 300;
const WAKE_PATIENCE_MS = 180_000;
const NODES = 3; // so viele Apps und Rechner zeigt der Fluss
const LETTERS = 7.2; // ungefähre Breite eines Buchstabens im Fluss, in Pixeln

interface Bar {
  value: number;
  ghost?: number;
  now: boolean;
  axis: string;
  read: string;
}

@customElement("melli-card")
export class MelliCard extends LitElement {
  static styles = styles;

  @property({ attribute: false }) public hass?: HassLike;
  @state() private _config: MelliCardConfig = { type: "custom:melli-card" };
  @state() private _open = { machines: false, history: false };
  @state() private _width = 0;
  @state() private _hover: { chart: string; i: number } | null = null;
  @state() private _waking: Record<string, number | "failed"> = {};

  private _map: EntityMap = {};
  private _resize?: ResizeObserver;
  private _clock?: ReturnType<typeof setInterval>;

  /* ---------------------------------------------------------------- Home Assistant */

  public setConfig(config: MelliCardConfig): void {
    if (!config || typeof config !== "object") throw new Error("Melli card: configuration must be an object");
    checkConfig(config);
    this._config = { ...config };
    this._map = {};
  }

  public getCardSize(): number {
    return this._compact ? 4 : 12;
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
    return configForm();
  }

  /* ---------------------------------------------------------------- Lebenszyklus */

  public connectedCallback(): void {
    super.connectedCallback();
    if (typeof ResizeObserver === "undefined") return;
    this._resize = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width / 4) * 4;
      if (w > 0) this._width = w;
    });
    this._resize.observe(this);
  }

  public disconnectedCallback(): void {
    this._resize?.disconnect();
    clearInterval(this._clock);
    this._clock = undefined;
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

  /** „seit 12 s“ zählt nur mit, solange etwas läuft oder geweckt wird. */
  private _tick(needed: boolean): void {
    if (needed && !this._clock && this.isConnected) this._clock = setInterval(() => this.requestUpdate(), 1000);
    if (!needed && this._clock) {
      clearInterval(this._clock);
      this._clock = undefined;
    }
  }

  /* ---------------------------------------------------------------- Hilfen */

  private get _compact(): boolean {
    const m = this._config.mode ?? "auto";
    return m === "compact" || (m === "auto" && this._width > 0 && this._width < COMPACT_BELOW);
  }

  private get _lang(): Lang {
    return pickLang(this.hass?.locale?.language ?? this.hass?.language);
  }

  private _has(block: Block): boolean {
    return this._config[block] !== false;
  }

  private _t(key: MsgKey, values?: Record<string, string | number>): string {
    return translate(this._lang, key, values);
  }

  private _count(kind: "running" | "requests", n: number): string {
    return this._t(`${kind}_${n === 1 ? "one" : "many"}` as MsgKey, { n });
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

  private async _wake(machine: string): Promise<void> {
    const entity = this.hass && findWakeSwitch(this.hass, machine);
    this._waking = { ...this._waking, [machine]: entity ? Date.now() : "failed" };
    if (!entity) return;
    try {
      await this.hass?.callService?.("switch", "turn_on", { entity_id: entity });
    } catch {
      this._waking = { ...this._waking, [machine]: "failed" };
    }
  }

  private _icon(name: keyof typeof ICONS, cls = ""): TemplateResult {
    return html`<svg class=${cls} viewBox="0 0 24 24" aria-hidden="true"><path d=${ICONS[name]}></path></svg>`;
  }

  /* ---------------------------------------------------------------- Zeichnen */

  protected render(): TemplateResult | typeof nothing {
    if (!this.hass) return nothing;
    if (!this._map.online) {
      return html`<ha-card><div>${this._t("no_entities")}</div><div class="muted small">${this._t("no_entities_hint")}</div></ha-card>`;
    }
    const p = readPool(this.hass, this._map, this._config.max_requests ?? 10);
    const now = Date.now();
    this._tick(p.live.length > 0 || Object.values(this._waking).some((t) => typeof t === "number" && now - t < WAKE_PATIENCE_MS));
    if (p.status === "offline") return html`<ha-card>${this._head(p, now)}</ha-card>`;
    if (!p.hasValues) return html`<ha-card>${this._head(p, now)}<div class="muted small">${this._t("old_melli")}</div></ha-card>`;
    const full = !this._compact;
    return html`<ha-card>
      ${this._head(p, now)} ${this._hero(p)} ${this._services(p)} ${this._live(p, now)}
      ${full ? html`${this._flow(p)} ${this._charts(p, now)} ${this._tiles(p)}` : nothing}
      ${this._machines(p, now)} ${this._recent(p, now)}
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

  private _trend(t: Trend | null, text: (t: Trend) => string, tail: (t: Trend) => string): TemplateResult | typeof nothing {
    if (!t || !this._has("trends")) return nothing;
    return html`<span class="trend ${t.dir}">
      ${t.dir === "same" ? nothing : html`<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1l5 10H1z"></path></svg><b>${text(t)}</b> `}<span>${tail(t)}</span></span>`;
  }

  private _tokensTrend(p: PoolView, short = false): TemplateResult | typeof nothing {
    const pct = (t: Trend): string => formatPct(Math.abs(t.delta), this._lang);
    if (short) return this._trend(p.tokensTrend, (t) => `${pct(t)} ${this._t(t.dir === "up" ? "more" : "less")}`, (t) => this._t(t.dir === "same" ? "trend_same" : "than_yesterday"));
    return this._trend(p.tokensTrend, pct, (t) => this._t(t.dir === "up" ? "trend_more" : t.dir === "down" ? "trend_less" : "trend_same"));
  }

  private _hero(p: PoolView): TemplateResult | typeof nothing {
    if (p.tokens == null || !this._has("tokens") || !this._has("hero")) return nothing;
    return html`<button class="hero" @click=${() => this._more("tokens_today")}>
      <span class="value">${compact(p.tokens, this._lang)}</span>
      <span class="muted small">${this._t("tile_tokens")}${p.calls != null ? ` · ${this._count("requests", p.calls)}` : ""}</span>
      ${this._tokensTrend(p)}
    </button>`;
  }

  private _services(p: PoolView): TemplateResult | typeof nothing {
    if (!this._has("services")) return nothing;
    const item = (icon: keyof typeof ICONS, name: MsgKey, cls: string, state: MsgKey, key: Key): TemplateResult =>
      html`<button class=${cls} @click=${() => this._more(key)}>${this._icon(icon)}<span>${this._t(name)}</span> <span class="muted">${this._t(state)}</span></button>`;
    const items = p.services.map((s) => item(s.key, `svc_${s.key}`, s.state, `svc_${s.state}`, "services"));
    if (p.hermes != null) items.push(item("hermes", "svc_hermes", p.hermes ? "ready" : "off", p.hermes ? "svc_running" : "svc_off", "hermes"));
    return items.length ? html`<div class="services">${items}</div>` : nothing;
  }

  private _live(p: PoolView, now: number): TemplateResult | typeof nothing {
    if (!this._has("live") || !p.live.length) return nothing;
    const since = (l: LiveItem): string => {
      const s = Math.max(0, Math.round((now - l.since) / 1000));
      return s < 120 ? this._t("since_s", { n: s }) : this._t("since_m", { n: Math.round(s / 60) });
    };
    return html`<div class="live">${p.live.slice(0, NODES).map((l) => html`<div>
      <span class="dot working" aria-hidden="true"></span>
      <div class="cut"><div class="cut">${this._t("asks", { app: l.app || this._t("no_app") })} <b>${shortModel(l.model)}</b></div>
        <div class="muted small cut">${l.external ? this._t("external") : l.device} · ${since(l)}</div></div></div>`)}</div>`;
  }

  /** Apps → Melli → Rechner. Laufende Anfragen sind farbig und haben wandernde Punkte. */
  private _flow(p: PoolView): TemplateResult | typeof nothing {
    if (!this._has("flow")) return nothing;
    const name = (s: string): string => s.split(" · ")[0] || this._t("no_app");
    const pairs = p.live.map((l) => ({ app: name(l.app), to: l.external ? this._t("external") : l.device }));
    const uniq = (a: string[]): string[] => [...new Set(a.filter(Boolean))].slice(0, NODES);
    const apps = uniq([...pairs.map((x) => x.app), ...p.recent.map((r) => name(r.app))]);
    const hosts = uniq([...pairs.map((x) => x.to), ...p.machines.filter((m) => m.state !== "off" && !m.paused).map((m) => m.name)]);
    if (!apps.length || !hosts.length) return nothing;

    const w = Math.max(250, (this._width || 440) - 34);
    const rows = Math.max(apps.length, hosts.length);
    const h = rows * 30;
    const mid = w / 2;
    const side = Math.min(150, w * 0.32);
    const cut = (s: string): string => { const n = Math.floor(side / LETTERS); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
    const y = (i: number, n: number): number => h / 2 + (i - (n - 1) / 2) * 30;
    const left = (i: number): string => `M${side + 8} ${y(i, apps.length)}C${mid - 30} ${y(i, apps.length)} ${mid - 40} ${h / 2} ${mid - 13} ${h / 2}`;
    const right = (i: number): string => `M${mid + 13} ${h / 2}C${mid + 40} ${h / 2} ${mid + 30} ${y(i, hosts.length)} ${w - side - 8} ${y(i, hosts.length)}`;
    const on = (kind: "app" | "to", n: string): boolean => pairs.some((x) => x[kind] === n);
    const line = (d: string, act: boolean, i: number): TemplateResult => svg`<path class=${act ? "act" : ""} d=${d}></path>
      ${act ? [0, 0.8].map((b) => svg`<circle class="mote" r="3.5"><animateMotion dur="1.6s" begin=${`${b + i * 0.2}s`} repeatCount="indefinite" path=${d}></animateMotion></circle>`) : nothing}`;
    return html`<svg class="flow" viewBox="0 0 ${w} ${h}" height=${h} role="img" aria-label=${`${this._t("flow")}: ${pairs.map((x) => `${x.app} → ${x.to}`).join(", ") || this._t("idle")}`}>
      ${apps.map((a, i) => line(left(i), on("app", a), i))} ${hosts.map((m, i) => line(right(i), on("to", m), i))}
      <circle class="hub ${pairs.length ? "act" : ""}" cx=${mid} cy=${h / 2} r="13"></circle><text class="act" x=${mid} y=${h / 2 + 4.5} text-anchor="middle">M</text>
      ${apps.map((a, i) => svg`<text class=${on("app", a) ? "act" : ""} x=${side} y=${y(i, apps.length) + 4} text-anchor="end">${cut(a)}</text>`)}
      ${hosts.map((m, i) => svg`<text class=${on("to", m) ? "act" : ""} x=${w - side} y=${y(i, hosts.length) + 4}>${cut(m)}</text>`)}
    </svg>`;
  }

  private _charts(p: PoolView, now: number): TemplateResult | typeof nothing {
    const lang = this._lang;
    const out: TemplateResult[] = [];
    const hist = p.history;
    if (hist && this._has("chart_day") && [...hist.hours, ...hist.hoursYesterday].some((v) => v > 0)) {
      out.push(this._bars("day", this._t("chart_day"), hist.hours.map((value, i) => ({
        value, ghost: hist.hoursYesterday[i], now: true, axis: i % 6 ? "" : String(i),
        read: `${this._t("oclock", { h: i })}: ${i > hist.hour ? "" : `${compact(value, lang)} · `}${this._t("leg_yesterday")} ${compact(hist.hoursYesterday[i], lang)}`,
      })), html`<span class="key"></span>${this._t("leg_today")}<span class="key ghost"></span>${this._t("leg_yesterday")}`));
    }
    if (hist && this._has("chart_week") && hist.days.some((v) => v > 0)) {
      const day = (i: number): Date => new Date(now - (hist.days.length - 1 - i) * 86400_000);
      const fmt = (o: Intl.DateTimeFormatOptions): Intl.DateTimeFormat => new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", o);
      const [letter, long] = [fmt({ weekday: "narrow" }), fmt({ weekday: "short", day: "numeric", month: "numeric" })];
      out.push(this._bars("week", this._t("chart_week"), hist.days.map((value, i) => ({
        value, now: i === hist.days.length - 1, axis: letter.format(day(i)), read: `${long.format(day(i))}: ${compact(value, lang)} ${this._t("tokens")}`,
      })), nothing));
    }
    if (this._has("apps") && p.apps.length) {
      const max = Math.max(...p.apps.map((a) => a.tokens));
      out.push(html`<div class="full"><div class="label">${this._t("chart_apps")}</div><div class="apps">${p.apps.map((a) => html`
        <span class="cut">${a.name || this._t("others")}</span><span><i class=${a.name ? "" : "rest"} style=${`width:${(100 * a.tokens) / max}%`}></i></span> <span class="n">${compact(a.tokens, lang)}</span>`)}</div></div>`);
    }
    return out.length ? html`<div class="charts">${out}</div>` : nothing;
  }

  /** Säulen mit Ablesen per Maus, Finger oder Pfeiltasten: der Wert steht dann rechts über dem Diagramm. */
  private _bars(id: string, title: string, bars: Bar[], legend: TemplateResult | typeof nothing): TemplateResult {
    const max = Math.max(...bars.map((b) => Math.max(b.value, b.ghost ?? 0)), 1);
    const hot = this._hover?.chart === id ? this._hover.i : -1;
    const height = (v: number): string => `height:${v > 0 ? Math.max(2, (100 * v) / max) : 0}%`;
    const point = (e: PointerEvent): void => {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const i = Math.min(bars.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * bars.length)));
      if (hot !== i) this._hover = { chart: id, i };
    };
    const keys = (e: KeyboardEvent): void => {
      const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
      if (!step) return;
      e.preventDefault();
      this._hover = { chart: id, i: hot < 0 ? bars.length - 1 : Math.min(bars.length - 1, Math.max(0, hot + step)) };
    };
    const clear = (): void => { this._hover = null; };
    return html`<div>
      <div class="chart-head">${hot >= 0 ? nothing : html`<span class="label">${title}</span>`}<span class="read ${hot >= 0 ? "hot" : ""}" aria-live="polite">${hot >= 0 ? bars[hot].read : legend}</span></div>
      <div class="bars" role="group" tabindex="0" aria-label=${title} @pointermove=${point} @pointerdown=${point} @pointerleave=${clear} @blur=${clear} @keydown=${keys}>
        ${bars.map((b, i) => html`<div class="bar ${i === hot ? "hot" : ""}">${b.ghost != null ? html`<i class="ghost" style=${height(b.ghost)}></i>` : nothing}<i class=${b.now ? "now" : ""} style=${height(b.value)}></i></div>`)}
      </div>
      <div class="axis ${id === "day" ? "left" : ""}" aria-hidden="true">${bars.map((b) => html`<span class=${id === "week" && b.now ? "now" : ""}>${b.axis}</span>`)}</div>
    </div>`;
  }

  private _tiles(p: PoolView): TemplateResult | typeof nothing {
    const lang = this._lang;
    const out: TemplateResult[] = [];
    const tile = (key: Key, label: MsgKey, value: unknown, note: unknown = ""): void => {
      out.push(html`<button class="tile" @click=${() => this._more(key)}>
        <div class="label">${this._t(label)}</div> <div class="value">${value}</div> ${note ? html`<div class="note">${note}</div>` : nothing}</button>`);
    };
    const money = (m: Money): string => (m.value == null ? this._t("unknown") : formatMoney(m.value, m.unit, lang));
    const priced = (m: Money): string => (m.pricedPct == null || m.pricedPct >= 99 ? "" : m.value == null ? this._t("no_price") : this._t("priced", { n: Math.round(m.pricedPct) }));

    if (p.tokens != null && this._has("tokens") && !this._has("hero")) {
      tile("tokens_today", "tile_tokens", compact(p.tokens, lang), p.tokensTrend && this._has("trends") ? this._tokensTrend(p, true) : p.calls != null ? this._count("requests", p.calls) : "");
    }
    if (this._has("costs")) {
      const unit = p.savedToday?.unit ?? "€";
      const trend = this._trend(p.savedTrend, (t) => `${formatMoney(Math.abs(t.delta), unit, lang)} ${this._t(t.dir === "up" ? "more" : "less")}`, (t) => this._t(t.dir === "same" ? "trend_same" : "than_yesterday"));
      if (p.savedToday) tile("saved_today", "tile_saved_today", money(p.savedToday), priced(p.savedToday) || (p.savedTrend && this._has("trends") ? trend : ""));
      if (p.saved30d) tile("saved_30d", "tile_saved_30d", money(p.saved30d), priced(p.saved30d));
      if (p.energyToday) tile("energy_cost_today", "tile_energy", money(p.energyToday), p.energyToday.complete ? "" : this._t("energy_partial"));
    }
    if (this._has("speed") && p.tps != null) {
      const s = p.ttft == null ? null : new Intl.NumberFormat(lang === "de" ? "de-DE" : "en-GB", { maximumFractionDigits: 1 }).format(p.ttft / 1000);
      tile("speed", "tile_speed", html`${Math.round(p.tps)} <small>${this._t("per_second")}</small>`, s ? this._t("first_after", { s }) : "");
    }
    if (this._has("local") && p.localPct != null) tile("local_pct", "tile_local", formatPct(p.localPct, lang));
    return out.length ? html`<div class="tiles">${out}</div>` : nothing;
  }

  private _fold(which: "machines" | "history", content: TemplateResult, openKey: MsgKey, closeKey: MsgKey): TemplateResult {
    const open = this._open[which];
    return html`<button class="fold" aria-expanded=${open ? "true" : "false"} title=${this._t(open ? closeKey : openKey)}
      @click=${() => (this._open = { ...this._open, [which]: !open })}>${content}${this._icon("down", "arrow")}</button>`;
  }

  private _machines(p: PoolView, now: number): TemplateResult | typeof nothing {
    if (!this._has("machines") || !p.machines.length) return nothing;
    const ready = p.machines.filter((m) => m.state === "ready" && !m.paused).length;
    return html`<div class="rule">
      ${this._fold("machines", html`
        <span class="dots" aria-hidden="true">${p.machines.map((m) => html`<span class="dot ${m.running > 0 ? "working" : m.state}" title=${m.name}></span>`)}</span>
        <span class="grow cut">${this._t("of_ready", { n: ready, total: p.machines.length })}</span>`, "machines_open", "machines_close")}
      ${this._open.machines ? html`<ul class="machines" aria-label=${this._t("machines")}>${p.machines.map((m) => this._machine(m, now))}</ul>` : nothing}
    </div>`;
  }

  private _machine(m: Machine, now: number): TemplateResult {
    const since = this._waking[m.name];
    const waking = m.state === "off" && typeof since === "number" && now - since < WAKE_PATIENCE_MS;
    const failed = m.state === "off" && !waking && since !== undefined;
    const words = waking ? this._t("waking") : failed ? this._t("wake_failed")
      : [m.running > 0 ? this._t("m_working") : this._t(`m_${m.state}`), ...(m.paused ? [this._t("m_paused")] : [])].join(", ");
    const models = m.state === "ready" ? m.loaded.map(shortModel).join(", ") : "";
    return html`<li class=${m.state}>
      <span class="dot ${m.running > 0 ? "working" : m.state}" aria-hidden="true"></span>
      <span class="name cut">${m.name}</span>
      <span class="info cut" title=${models}>${words}${models ? ` · ${models}` : ""}</span>
      ${m.state === "off" && m.wake && !waking && this._has("wake")
        ? html`<button class="wake" @click=${() => void this._wake(m.name)} aria-label=${`${m.name}: ${this._t("wake")}`}>${this._icon("power")}${this._t("wake")}</button>` : nothing}
    </li>`;
  }

  private _recent(p: PoolView, now: number): TemplateResult | typeof nothing {
    if (!this._has("history") || !p.recent.length) return nothing;
    const lang = this._lang;
    const [r] = p.recent;
    return html`<div class="rule">
      ${this._fold("history", html`<span class="grow cut"><span class="muted">${this._t("last")}</span> ${r.app || shortModel(r.model)} · ${compact(r.tokens, lang)} ${this._t("tokens")} · <span class="muted">${ago(r.ts, now, lang)}</span></span>`,
        "history_open", "history_close")}
      ${this._open.history
        ? html`<ul class="history" tabindex="0" aria-label=${this._t("last")}>
            ${p.recent.map((x) => html`<li>
              <span class="who cut" title=${[x.app, x.model, x.device].filter(Boolean).join(" · ")}>${x.app || "–"} <span class="muted">${shortModel(x.model)}</span></span>
              <span class="meta">${x.external ? `${this._t("external")} · ` : ""}${x.ok ? compact(x.tokens, lang) : html`<span class="bad">${this._t("failed")}</span>`} · ${ago(x.ts, now, lang)}</span>
            </li>`)}</ul>`
        : nothing}
    </div>`;
  }
}

/* ---------------------------------------------------------------- Kartenauswahl */

window.customCards = window.customCards ?? [];
window.customCards.push({
  type: "melli-card",
  name: "Melli",
  description: "Dein KI-Pool auf einen Blick: Dienste, Rechner, laufende Anfragen, Tokens, Ersparnis. / Your AI pool at a glance.",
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
