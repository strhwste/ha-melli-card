# Melli Card for Home Assistant

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Your [Melli](https://github.com/strhwste/melli) AI pool on the dashboard: which services and machines are ready, what is running right now, tokens and trends, savings, power cost. You choose which parts you want to see.

[![Open this repository in the Marketplace of your Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=strhwste&repository=ha-melli-card&category=plugin)

| Light | Dark | [dieter](https://github.com/strhwste/dieter) theme |
| --- | --- | --- |
| ![Light theme](docs/screenshots/light.png) | ![Dark theme](docs/screenshots/dark.png) | ![dieter theme](docs/screenshots/dieter.png) |

*The pictures show sample data. The card speaks German and English and follows the language of Home Assistant.*

## Requirements

- Home Assistant **2026.12** or newer
- An MQTT broker and the MQTT integration in Home Assistant
- Melli with the changes from [PR #29](https://github.com/strhwste/melli/pull/29) (newer than version 0.1.9). With an older Melli the card asks you to update.

## Setup

**1. Connect Melli to Home Assistant.** In Melli, open *Einstellungen → Home Assistant* and enter the MQTT broker, user and password. A device called “Melli” then appears by itself in Home Assistant under *Settings → Devices & services → MQTT*.

**2. Install the card.** Click the button above. It opens this repository in the Marketplace of your own Home Assistant, where you install it. Then reload the page in your browser. The Marketplace asks you once to connect to GitHub, because this card is not in its default catalog.

<details><summary>Without the button</summary>

Open *Settings → Marketplace*, add `https://github.com/strhwste/ha-melli-card` as a custom repository of type *Dashboard* and install “Melli Card”.
</details>

<details><summary>Without the Marketplace</summary>

Copy `dist/melli-card.js` into `config/www/`. Then add `/local/melli-card.js` as a *JavaScript module* under *Settings → Dashboards → ⋮ → Resources*.
</details>

**3. Add the card.** Edit a dashboard → *Add card* → “Melli”. That is all: the card finds its entities itself, even if you renamed them.

## Options

The card is made of blocks. In the card's form you tick what you want to see; everything is on at first. In YAML, set a block to `false` to leave it out:

```yaml
type: custom:melli-card
flow: false
chart_week: false
```

| Block | What it shows |
| --- | --- |
| `tokens` | Tokens and requests today |
| `hero` | Tokens as one big number on top (off: an ordinary tile) |
| `trends` | Arrows: more or less than yesterday at the same time of day |
| `services` | LLM, speech-to-text, text-to-speech, images, Hermes: ready, on demand or off |
| `live` | Which app is asking which model on which machine right now |
| `flow` | Apps → Melli → machines, with moving dots while a request runs |
| `chart_day` | Tokens per hour today, yesterday in grey behind |
| `chart_week` | Tokens per day, last 14 days |
| `apps` | Which apps used the most tokens today |
| `costs` | Savings today and over 30 days, power cost today |
| `speed` | Tokens per second and how soon an answer starts |
| `local` | Share of requests answered at home |
| `machines` | One dot per machine, tap for the list |
| `wake` | Wake-up button for sleeping machines in that list |
| `history` | The last requests, folded |

| Other option | Default | Meaning |
| --- | --- | --- |
| `mode` | `auto` | `auto` (by width), `compact` or `expanded`. Compact leaves out flow, charts and tiles. |
| `max_requests` | `10` | Number of last requests, 1 to 15 |
| `entity` | – | Only if the card does not find Melli: the `binary_sensor` “Online” of the device “Melli” |

## What it means

| On the card | Meaning |
| --- | --- |
| ● **ready** | An AI server answers on this machine |
| ○ **on, no AI** | The machine is on, but LM Studio, Ollama etc. are not running |
| ○ grey, **off** | The machine is not in the network |
| **on demand** | Not running, but Melli starts it with the first request |
| **Limited** | No machine is ready, or LiteLLM reports an error |
| **Saved** | What the same tokens would have cost with your comparison models on OpenRouter, minus your electricity. You choose the comparison models in Melli under *Statistik → Modelle*. |
| **only 82% with a price** | The remaining tokens have no comparison model and are not counted |

## Privacy

The card only reads entities from Home Assistant. It never talks to Melli directly, and there is no key in the browser. The only thing it switches is the wake-up switch Melli creates in Home Assistant. Melli never sends the contents of requests.

The blocks `live`, `flow`, `apps` and `history` do show **which app asked when** to everyone who can see the dashboard. Untick them to hide that on the card; the data stays readable on Melli's entities in Home Assistant.

## Theming

The card uses only the colors and fonts of your theme. To override the status colors, set `melli-card-ready`, `melli-card-limited` and `melli-card-off` in your theme.

## Development

```bash
npm ci
npm test
npm run typecheck
npm run lint
npm run build:release
```

Commit `dist/melli-card.js`, the Marketplace does not build anything. To preview the card without Home Assistant, run `python3 -m http.server` in this folder and open `/demo/harness.html?lang=en`.

## License

[MIT](LICENSE)
