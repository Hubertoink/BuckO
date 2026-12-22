# Bucko

Privater Booking-Workspace für kleine Konzertlocations. Die Anwendung verbindet Mail-Sichtung, Bandprofile, Bookings, einen farbcodierten Kalender und einen Assistenten für die Organisation von Anfragen.

[Web-App](https://buco.stato-okja.de/) · [Desktop-Downloads](https://github.com/Hubertoink/BuckO/releases) · [Serverbetrieb](server/README.md)

## Erste Schritte

Die Windows-App öffnet denselben HTTPS-Workspace wie der Browser. Ein Konto wird durch den Betreiber im App-Container eingerichtet. Es gibt keine öffentliche Registrierung. Wer den Quelltext oder den Installer hat, erhält damit keinen Zugriff auf die Daten.

1. Anmelden und **Mail-Sichtung** öffnen. Zum Test genügt eine einzelne EML-Datei. Alternativ über die Einstellungen ein IMAP-Postfach mit App-Passwort verbinden. Der Abruf erfolgt lesend über TLS auf Port 993.
2. Betreff, Absender, Text, Genre, Termine und Spamverdacht prüfen. Eine Anfrage übernehmen oder lokal ablegen. Ein passender bestehender Bandname und dieselbe Absenderadresse führen zu einem gemeinsamen Bandprofil.
3. Das Genre oben in der Mail und die Genres unter dem Bandbild sind getrennt editierbar. Datumsvorschläge können nach Prüfung als Option in den Kalender. Eine feste Buchung erfordert eine Bestätigung.
4. Über das Antwortsymbol einen eigenen Entwurf anlegen. Die Kontaktsuche öffnet direkt unter An, CC oder BCC. Der Server versendet keine Nachrichten.

## KI und Datenschutz

Ohne Schlüssel greifen lokale Textregeln. In den Einstellungen lässt sich ein eigener OpenAI-API-Key speichern oder entfernen. Die automatische Analyse und das automatische Anlegen von Bands sind getrennt zuschaltbar und anfangs ausgeschaltet.

Für die KI-Analyse gehen Betreff und maximal 12.000 Zeichen Mailtext an die OpenAI Responses API. Das Modell liefert strukturierte Daten. Bei einer Frage zur Mail wird auch die Frage berücksichtigt. Es können API-Kosten anfallen. Die automatische Übernahme setzt eine als Booking erkannte Anfrage, einen belegten Bandnamen, ein Textzitat, einen Absender und eine vom Modell gemeldete Konfidenz ab 0,92 voraus. Dieser Wert ist keine Garantie für eine korrekte Zuordnung. Spamverdacht bleibt zur Prüfung. Es werden keine Termine bestätigt, Antwortmails generiert oder Originalmails verändert.

## Entwicklung

Für die Oberfläche werden Node 24, React, TypeScript und Vite verwendet. Der erste Server nutzt Node und PostgreSQL. Die Desktop-Hülle basiert auf Rust und Tauri 2. Den Hintergrund rendert Grain Flow aus Toolcraft Studio. Die zugehörige Lizenz steht in [src/flow/LICENSE.md](src/flow/LICENSE.md).

- `npm ci` installiert die Pakete.
- `npm run build` erzeugt `dist/index.html`. Direkt als Datei geöffnet ist dies die Offline-Studie mit fiktiven Daten. Erst der Server aktiviert den privaten Workspace.
- `npm test` startet die Playwright-Tests gegen die Studie. Bei Bedarf zuvor `npx playwright install chromium` ausführen.
- `npm run desktop -- --bundles nsis` baut den Windows-Installer mit den Tauri-Voraussetzungen. Das Ziel des Clients ist in `src-tauri/src/main.rs` festgelegt.
- `tests/live.mjs` ist für eine separate leere Testinstanz auf Port 4897 mit Testwerten für BUCKO_USER und BUCKO_PASSWORD vorgesehen. Der Test legt Beispieldaten an, ändert Einstellungen und beendet alle Sitzungen der Testinstanz.

Diese erste Version ist für einen Benutzer und einen kleinen Datenbestand ausgelegt. Details zu Synchronisierung, Sicherung und den Grenzen des Mailimports stehen in der [Betriebsanleitung](server/README.md).
