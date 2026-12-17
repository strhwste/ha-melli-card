/** Einstellungen der Karte: Bausteine zum An- und Abwählen, Prüfung und Formular. */
import { pickLang, type Lang } from "./i18n";

/** Alle Bausteine in der Reihenfolge, in der sie auf der Karte stehen. Alle sind an, bis man sie abwählt. */
export const BLOCKS = [
  "tokens", "hero", "trends", "services", "live", "flow", "chart_day", "chart_week", "apps", "costs", "speed", "local", "machines", "wake", "history",
] as const;
export type Block = (typeof BLOCKS)[number];

export type MelliCardConfig = {
  type: string;
  mode?: "auto" | "compact" | "expanded";
  max_requests?: number;
  entity?: string;
} & Partial<Record<Block, boolean>>;

const MODES = ["auto", "compact", "expanded"];

export function checkConfig(c: Partial<MelliCardConfig>): void {
  if (c.mode != null && !MODES.includes(c.mode)) throw new Error(`Melli card: mode must be one of ${MODES.join(", ")}`);
  const n = c.max_requests;
  if (n != null && (!Number.isInteger(n) || n < 1 || n > 15)) throw new Error("Melli card: max_requests must be a whole number from 1 to 15");
  if (c.entity != null && c.entity !== "" && !/^binary_sensor\./.test(c.entity)) throw new Error("Melli card: entity must be a binary_sensor (Melli “Online”)");
  for (const b of BLOCKS) if (c[b] != null && typeof c[b] !== "boolean") throw new Error(`Melli card: ${b} must be true or false`);
}

interface FormText {
  blocks: string;
  advanced: string;
  modes: Record<string, string>;
  labels: Record<string, string>;
  helpers: Record<string, string | undefined>;
}
const FORM: Record<Lang, FormText> = {
  de: {
    blocks: "Was soll auf die Karte?",
    advanced: "Für Fortgeschrittene",
    modes: { auto: "Automatisch nach Breite", compact: "Kompakt", expanded: "Ausführlich" },
    labels: {
      mode: "Darstellung", tokens: "Tokens heute", hero: "Tokens als große Zahl", trends: "Trend-Pfeile", services: "Dienste (LLM, STT, TTS, Hermes)", live: "Was gerade läuft", flow: "Lebendiger Fluss",
      chart_day: "Tagesverlauf", chart_week: "Letzte 14 Tage", apps: "Wer nutzt am meisten", costs: "Ersparnis und Strom", speed: "Tempo", local: "Anteil lokal", machines: "Rechner",
      wake: "Aufwecken-Knopf", history: "Letzte Anfragen", max_requests: "Anzahl der letzten Anfragen", entity: "Melli „Online“",
    },
    helpers: {
      mode: "Kompakt lässt Diagramme, Fluss und Kacheln weg, auch wenn sie unten angewählt sind.",
      entity: "Nur nötig, wenn die Karte Melli nicht von selbst findet.",
      max_requests: "Wer dieses Dashboard sieht, sieht auch, welche App wann gefragt hat. Inhalte sind nie dabei.",
    },
  },
  en: {
    blocks: "What should be on the card?",
    advanced: "Advanced",
    modes: { auto: "Automatic by width", compact: "Compact", expanded: "Detailed" },
    labels: {
      mode: "Layout", tokens: "Tokens today", hero: "Tokens as a big number", trends: "Trend arrows", services: "Services (LLM, STT, TTS, Hermes)", live: "What is running now", flow: "Live flow",
      chart_day: "Through the day", chart_week: "Last 14 days", apps: "Who uses most", costs: "Savings and power cost", speed: "Speed", local: "Share answered locally", machines: "Machines",
      wake: "Wake-up button", history: "Last requests", max_requests: "Number of last requests", entity: "Melli “Online”",
    },
    helpers: {
      mode: "Compact leaves out charts, flow and tiles, even if they are selected below.",
      entity: "Only needed if the card does not find Melli by itself.",
      max_requests: "Everyone who sees this dashboard also sees which app asked when. Contents are never included.",
    },
  },
};

export function configForm(): Record<string, unknown> {
  const t = FORM[pickLang(typeof document === "undefined" ? "de" : document.documentElement.lang || "de")];
  return {
    schema: [
      { name: "mode", default: "auto", selector: { select: { mode: "dropdown", options: MODES.map((value) => ({ value, label: t.modes[value] })) } } },
      {
        name: "blocks", type: "expandable", flatten: true, expanded: true, title: t.blocks,
        schema: [{ name: "", type: "grid", column_min_width: "200px", schema: BLOCKS.map((name) => ({ name, default: true, selector: { boolean: {} } })) }],
      },
      { name: "max_requests", default: 10, selector: { number: { min: 1, max: 15, step: 1, mode: "slider" } } },
      {
        name: "advanced", type: "expandable", flatten: true, title: t.advanced,
        schema: [{ name: "entity", selector: { entity: { filter: { domain: "binary_sensor", integration: "mqtt" } } } }],
      },
    ],
    computeLabel: (s: { name: string }) => t.labels[s.name] ?? s.name,
    computeHelper: (s: { name: string }) => t.helpers[s.name],
    assertConfig: checkConfig,
  };
}
