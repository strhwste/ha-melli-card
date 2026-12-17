# Melli Card für Home Assistant

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

Zeigt deinen KI-Pool aus [Melli](https://github.com/strhwste/melli) auf dem Dashboard: welche Rechner bereit sind, was gerade läuft, Tokens, Ersparnis, Stromkosten und die letzten Anfragen.

*English: see [below](#english).*

| Hell | Dunkel | Theme [dieter](https://github.com/strhwste/dieter) |
| --- | --- | --- |
| ![Helle Ansicht](docs/screenshots/light.png) | ![Dunkle Ansicht](docs/screenshots/dark.png) | ![Dieter-Theme](docs/screenshots/dieter.png) |

*Die Bilder zeigen Beispielwerte.*

## Was du brauchst

- Home Assistant **2026.12** oder neuer
- Einen MQTT-Server (Broker) und die MQTT-Integration in Home Assistant
- Melli mit den Änderungen aus [PR #29](https://github.com/strhwste/melli/pull/29) (neuer als Version 0.1.9). Mit einem älteren Melli bittet die Karte um ein Update.

## Einrichten

**1. Melli mit Home Assistant verbinden.** In Melli unter *Einstellungen → Home Assistant* den MQTT-Server, Benutzer und Passwort eintragen. In Home Assistant erscheint unter *Einstellungen → Geräte & Dienste → MQTT* von selbst das Gerät „Melli“.

**2. Karte installieren.** In Home Assistant *Einstellungen → Marketplace* öffnen und ein eigenes Repository („Custom repository“) hinzufügen: `https://github.com/strhwste/ha-melli-card`, Art *Dashboard*. Dann „Melli Card“ installieren und die Seite im Browser neu laden. Für eigene Repositories fragt der Marketplace einmal nach einer Anmeldung bei GitHub.

<details><summary>Ohne Marketplace</summary>

`dist/melli-card.js` in den Ordner `config/www/` kopieren. Dann unter *Einstellungen → Dashboards → Menü → Ressourcen* die Adresse `/local/melli-card.js` als *JavaScript-Modul* hinzufügen.
</details>

**3. Karte aufs Dashboard legen.** Dashboard bearbeiten → *Karte hinzufügen* → „Melli“. Fertig: Die Karte findet alle Werte selbst, du musst nichts eintragen.

## Einstellungen

Alles geht im Formular der Karte. In YAML heißen die Felder so:

| Feld | Standard | Bedeutung |
| --- | --- | --- |
| `mode` | `auto` | `auto` (nach Breite), `compact` oder `expanded` |
| `machines` | `true` | Jeden Rechner einzeln zeigen (nur ausführliche Ansicht) |
| `costs` | `true` | Ersparnis und Stromkosten zeigen |
| `history` | `true` | Letzte Anfragen zeigen, aufklappbar |
| `max_requests` | `10` | Anzahl der letzten Anfragen, 1 bis 15 |
| `entity` | – | Nur nötig, wenn die Karte Melli nicht findet: der `binary_sensor` „Online“ des Geräts „Melli“ |

```yaml
type: custom:melli-card
```

## Was die Anzeigen bedeuten

| Anzeige | Bedeutung |
| --- | --- |
| ● **bereit** | Auf dem Rechner antwortet ein KI-Dienst |
| ○ **an, keine KI** | Der Rechner ist an, aber LM Studio, Ollama und Co. laufen nicht |
| ○ grau, **aus** | Der Rechner ist nicht im Netz |
| **Eingeschränkt** | Kein Rechner ist bereit, oder LiteLLM meldet einen Fehler |
| **Gespart** | Was dieselben Tokens bei deinen Vergleichsmodellen auf OpenRouter gekostet hätten, minus Strom. Die Vergleichsmodelle wählst du in Melli unter *Statistik → Modelle*. |
| **nur 82 % mit Preis** | Für den Rest der Tokens fehlt ein Vergleichsmodell, die Ersparnis ist also eher höher |

## Datenschutz

Die Karte liest nur Entities aus Home Assistant. Sie spricht Melli nie direkt an, und im Browser liegt kein Schlüssel. Inhalte von Anfragen sendet Melli nicht. Die Liste der letzten Anfragen zeigt aber, **welche App wann** gefragt hat, und zwar allen, die das Dashboard sehen. Mit `history: false` blendest du sie auf der Karte aus; in Home Assistant bleiben die Daten an der Entity „Letzte Anfrage“ sichtbar.

## Aussehen

Die Karte nutzt nur Farben und Schriften deines Themes. Wer will, überschreibt im Theme `melli-card-ready`, `melli-card-limited` und `melli-card-off`.

## English

Shows your [Melli](https://github.com/strhwste/melli) AI pool on the dashboard: machines, running requests, tokens, savings, power cost, last requests. The card follows the language of Home Assistant (German, otherwise English).

1. In Melli, enter your MQTT broker under *Einstellungen → Home Assistant*. A device “Melli” appears in Home Assistant by itself.
2. In *Settings → Marketplace*, add `https://github.com/strhwste/ha-melli-card` as a custom repository of type *Dashboard* and install “Melli Card”. Requires Home Assistant 2026.12 or newer.
3. Add the card “Melli” to a dashboard. It finds all entities itself (by the attribute `melli_key`), so there is nothing to configure. The options are in the table above.

The card only reads Home Assistant entities: no direct connection to Melli, no key in the browser, never any request contents.

## Entwickeln

```bash
npm ci
npm test
npm run typecheck
npm run lint
npm run build
```

`dist/melli-card.js` gehört ins Repository, denn der Marketplace baut nicht selbst. Vorschau ohne Home Assistant: `python3 -m http.server` im Projektordner starten und `/demo/harness.html` öffnen.

## Lizenz

[MIT](LICENSE)
