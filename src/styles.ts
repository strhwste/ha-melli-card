import { css } from "lit";

/**
 * Nur Theme-Variablen mit Ersatzwert. Abgeschwächte Flächen werden aus der Textfarbe gemischt statt aus --divider-color:
 * in ruhigen Themes wie „dieter“ ist die Linienfarbe gleich dem Hintergrund, Balken darin wären unsichtbar.
 */
export const styles = css`
  :host {
    --_ready: var(--melli-card-ready, var(--success-color, #43a047));
    --_limited: var(--melli-card-limited, var(--warning-color, #ffa600));
    --_off: var(--melli-card-off, var(--disabled-color, #bdbdbd));
    --_text: var(--primary-text-color, #212121);
    --_muted: var(--secondary-text-color, #727272);
    --_line: var(--divider-color, rgba(0, 0, 0, 0.12));
    --_accent: var(--primary-color, #03a9f4);
    --_ghost: color-mix(in srgb, var(--_text) 17%, transparent);
    --_soft: color-mix(in srgb, var(--_accent) 45%, transparent);
    --_gap: var(--ha-space-4, 16px);
    display: block;
  }
  ha-card {
    box-sizing: border-box;
    height: 100%;
    padding: var(--ha-space-4, 16px);
    color: var(--_text);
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
  ha-card > * + * { margin-top: var(--_gap); }
  button:focus-visible, [tabindex]:focus-visible { outline: 2px solid var(--_accent); outline-offset: 2px; }
  .muted { color: var(--_muted); }
  .small { font-size: 0.85em; }
  .cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
  .label { font-size: 0.75em; letter-spacing: 0.04em; text-transform: uppercase; color: var(--_muted); }

  .head { display: flex; align-items: baseline; gap: var(--ha-space-2, 8px); width: 100%; }
  .head .what { font-weight: var(--ha-font-weight-medium, 500); flex: 0 0 auto; }
  .head .why { flex: 1 1 auto; }
  .head .version { flex: 0 0 auto; }

  .dot { align-self: center; flex: 0 0 auto; box-sizing: border-box; width: 10px; height: 10px; border-radius: 50%; background: var(--_off); }
  .dot.ready { background: var(--_ready); }
  .dot.limited { background: var(--_limited); }
  .dot.on { background: none; border: 2px solid var(--_ready); }
  .dot.off { background: none; border: 2px solid var(--_off); }
  .dot.working { background: var(--_ready); animation: pulse 1.6s ease-out infinite; }
  @keyframes pulse {
    0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--_ready) 55%, transparent); }
    70%, 100% { box-shadow: 0 0 0 8px transparent; }
  }

  .hero { display: block; }
  .hero .value { display: block; font-size: 3em; line-height: 1.1; font-weight: var(--ha-font-weight-light, 300); }
  .trend { display: flex; align-items: baseline; gap: 5px; font-size: 0.85em; color: var(--_muted); }
  .trend b { font-weight: var(--ha-font-weight-medium, 500); color: var(--_text); white-space: nowrap; }
  .trend svg { width: 9px; height: 9px; flex: 0 0 auto; fill: var(--_muted); }
  .trend.up svg { fill: var(--_ready); }
  .trend.down svg { transform: rotate(180deg); }

  .services { display: flex; justify-content: space-around; gap: var(--ha-space-2, 8px); text-align: center; }
  .services > button { display: flex; flex-direction: column; align-items: center; flex: 1 1 0; line-height: 1.3; font-size: 0.85em; }
  .services svg { width: 22px; height: 22px; margin-bottom: 3px; fill: var(--_off); }
  .services .ready svg { fill: var(--_ready); }
  .services .on_demand svg { fill: none; stroke: var(--_ready); stroke-width: 1.6; }

  .live { display: grid; gap: var(--ha-space-2, 8px); }
  .live > div { display: flex; gap: var(--ha-space-3, 12px); align-items: center; min-width: 0; }
  .live .dot { margin: 0 4px; }
  .live b { font-weight: var(--ha-font-weight-medium, 500); }

  .flow { display: block; width: 100%; overflow: visible; font-size: 13px; }
  .flow text { fill: var(--_muted); }
  .flow text.act { fill: var(--_text); }
  .flow path { fill: none; stroke: var(--_ghost); stroke-width: 2; }
  .flow path.act { stroke: var(--_ready); }
  .flow .hub { fill: var(--ha-card-background, var(--card-background-color, #fff)); stroke: var(--_ghost); stroke-width: 2; }
  .flow .hub.act { stroke: var(--_ready); }
  .flow .mote { fill: var(--_text); }

  .charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(205px, 1fr)); gap: var(--_gap) var(--ha-space-6, 24px); align-items: start; }
  .charts .full { grid-column: 1 / -1; }
  .chart-head { display: flex; justify-content: space-between; gap: var(--ha-space-2, 8px); align-items: baseline; height: 1.4em; white-space: nowrap; }
  .chart-head .read { font-size: 0.8em; color: var(--_muted); font-variant-numeric: tabular-nums; margin-left: auto; }
  .chart-head .read.hot { color: var(--_text); }
  .chart-head .label { overflow: hidden; text-overflow: ellipsis; }
  .key { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin: 0 4px 0 8px; background: var(--_accent); }
  .key.ghost { background: var(--_ghost); }
  .bars { display: flex; align-items: stretch; height: 72px; margin-top: var(--ha-space-2, 8px); border-bottom: 1px solid var(--_ghost); touch-action: pan-y; }
  .bar { position: relative; flex: 1 1 0; }
  .bar i { position: absolute; bottom: 0; left: 1px; right: 1px; border-radius: 3px 3px 0 0; background: var(--_soft); }
  .bar i.ghost { background: var(--_ghost); }
  .bar i.now { background: var(--_accent); }
  .bar i.ghost + i { left: 22%; right: 22%; }
  .bar.hot { background: color-mix(in srgb, var(--_text) 8%, transparent); }
  .axis { display: flex; font-size: 0.7em; color: var(--_muted); margin-top: 2px; }
  .axis span { flex: 1 1 0; text-align: center; white-space: nowrap; }
  .axis.left span { text-align: left; }
  .axis .now { color: var(--_text); }

  .apps { display: grid; grid-template-columns: fit-content(45%) 1fr auto; gap: 5px var(--ha-space-3, 12px); align-items: center; font-size: 0.9em; margin-top: var(--ha-space-2, 8px); }
  .apps i { display: block; height: 8px; min-width: 2px; border-radius: 0 4px 4px 0; background: var(--_accent); }
  .apps i.rest { background: var(--_ghost); }
  .apps .n { text-align: right; color: var(--_muted); font-variant-numeric: tabular-nums; }

  .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); align-items: start; gap: var(--ha-space-3, 12px) var(--_gap); }
  .tile { display: block; }
  .tile .value { font-size: 1.25em; font-variant-numeric: tabular-nums; }
  .tile .value small { font-size: 0.7em; }
  .tile .note { font-size: 0.8em; color: var(--_muted); }
  .tile .trend { font-size: 1em; flex-wrap: wrap; column-gap: 4px; }

  .fold { display: flex; align-items: center; gap: var(--ha-space-2, 8px); width: 100%; }
  .fold .grow { flex: 1 1 auto; }
  .fold .arrow { flex: 0 0 auto; width: 20px; height: 20px; fill: var(--_accent); transition: transform 0.15s; }
  .fold[aria-expanded="true"] .arrow { transform: rotate(180deg); }
  .dots { display: flex; flex-wrap: wrap; gap: 6px; }
  .dots .dot { width: 13px; height: 13px; }
  .rule { border-top: 1px solid var(--_line); padding-top: var(--ha-space-3, 12px); }

  ul { list-style: none; margin: var(--ha-space-2, 8px) 0 0; padding: 0; }
  li { display: flex; align-items: center; gap: var(--ha-space-2, 8px); padding: var(--ha-space-1, 4px) 0; min-width: 0; }
  .machines .name { flex: 0 1 auto; }
  .machines .info { flex: 1 1 0; text-align: right; color: var(--_muted); font-size: 0.9em; }
  .machines .off .name { color: var(--_muted); }
  .wake { display: inline-flex; align-items: center; gap: 4px; flex: 0 0 auto; border: 1px solid var(--_ghost); border-radius: 999px; padding: 2px 10px 2px 7px; font-size: 0.85em; }
  .wake:hover { border-color: var(--_accent); }
  .wake svg { width: 15px; height: 15px; fill: currentColor; }

  .history { max-height: 260px; overflow-y: auto; font-size: 0.9em; }
  .history .who { flex: 1 1 0; }
  .history .meta { flex: 0 0 auto; color: var(--_muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .bad { color: var(--error-color, #db4437); }

  @media (prefers-reduced-motion: reduce) {
    .dot.working { animation: none; }
    .flow .mote { display: none; }
    .fold .arrow { transition: none; }
  }
`;

/** Material Design Icons (Apache 2.0), eingebettet: <ha-icon> ist keine zugesagte Schnittstelle. */
export const ICONS = {
  llm: "M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2z",
  stt: "M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3m7 9c0 3.53-2.61 6.44-6 6.93V21h-2v-3.07c-3.39-.49-6-3.4-6-6.93h2a5 5 0 0 0 10 0z",
  tts: "M14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.84-5 6.7v2.07c4-.91 7-4.49 7-8.77s-3-7.86-7-8.77M16.5 12c0-1.77-1-3.29-2.5-4.03V16c1.5-.71 2.5-2.24 2.5-4M3 9v6h4l5 5V4L7 9z",
  image: "M8.5 13.5l2.5 3 3.5-4.5 4.5 6H5m16 1V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2z",
  hermes: "M12 2a2 2 0 0 1 1 3.73V7h1a7 7 0 0 1 7 7h1v4h-1v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1H2v-4h1a7 7 0 0 1 7-7h1V5.73A2 2 0 0 1 12 2M7.5 13a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5m9 0a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  power: "M16.56 5.44l-1.45 1.45A5.97 5.97 0 0 1 18 12a6 6 0 1 1-9.11-5.12L7.44 5.44A7.96 7.96 0 0 0 4 12a8 8 0 1 0 16 0c0-2.72-1.36-5.12-3.44-6.56M13 3h-2v10h2z",
  down: "M7.41 8.58 12 13.17l4.59-4.59L18 10l-6 6-6-6z",
} as const;
