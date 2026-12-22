# Ein einzelner privater Workspace

Die Serverversion verwendet Node 24, PostgreSQL, das gemeinsame React-Frontend und einen Tauri-2-Client. Der Client ist eine Online-Anwendung und folgt nur der konfigurierten HTTPS-Origin. Der Server stellt nach der Anmeldung den Datenstand bereit. Die Desktop-Anwendung enthält weder einen Benutzerzugang noch einen API-Schlüssel.

## Lokaler Betrieb

Lege eine lokale, nicht versionierte `.env` an. Setze `BUCKO_USER`, `BUCKO_PASSWORD`, `PGPASSWORD` und `BUCKO_MASTER`. Für die beiden Passwörter und den Master-Key je einen eigenen Zufallswert verwenden. Mit `node -p "require('node:crypto').randomBytes(32).toString('hex')"` entsteht pro Aufruf ein geeigneter Wert. Der Master-Key besteht aus 64 hexadezimalen Zeichen. Sichere ihn getrennt von der Datenbank. Ohne diesen Schlüssel lassen sich gespeicherte Anmeldedaten nicht wiederherstellen.

Starte `docker compose up -d --build` und öffne [den lokalen Dienst](http://127.0.0.1:8080). Für einen externen Betrieb ist `BUCKO_ORIGIN` exakt auf die HTTPS-Adresse ohne abschließenden Schrägstrich zu setzen. Ausschließlich den App-Port über den TLS-Proxy veröffentlichen. Die Datenbank bleibt intern. Im mStudio liegen die Einstellungen des App-Containers in dessen Umgebung. Der Server liest außerdem die PostgreSQL-Standardvariablen PGHOST, PGDATABASE, PGUSER und PGPASSWORD.

## Betrieb und Grenzen

- Ein durch die Containerkonfiguration vorgegebener Benutzer. Keine Registrierung. Anmeldungen gelten bis zu 30 Tage. Der Server prüft jede Workspace-Anfrage. Eine Änderung des Anmeldepassworts mit anschließendem Neustart macht alte Sitzungen ungültig.
- IMAP-Kennwort und OpenAI-Schlüssel liegen mit AES-256-GCM verschlüsselt in PostgreSQL. Die Inhalte der E-Mails und die Workspace-Daten sind normale Datenbankeinträge. Personen mit Zugriff auf die gesamte Hosting-Konfiguration sind als Administratoren zu behandeln.
- Synchronisierung über Versionsnummer und Abruf alle fünf Sekunden. Gleichzeitige Änderungen lösen eine Konfliktmeldung aus. Vor dem Neuladen eigene ungesicherte Änderungen kopieren. Für die erste Version wird der gesamte Arbeitsstand als JSONB gespeichert. Die Eingangsmails, Einstellungen und Sitzungen liegen separat. Keine Offline-Warteschlange. Maximal 12 MiB je Schreibanfrage.
- Die Tabelle inbound speichert die gelesenen Mailtexte und die Analyse. Fingerabdruck aus Absender und Message-ID, Ersatz über den Quelltext. Je Postfach wird der letzte Stand aus UIDVALIDITY und UID gespeichert. Das Originalpostfach bleibt maßgeblich. Eine Instanz des App-Containers betreiben.
- Höchstens 20 Nachrichten pro Abruf. Bei Mails über 5 MiB werden nur Kopfzeilen gelesen. Die Sichtung zeigt die letzten 100 Einträge je Ansicht. Keine Anhänge, kein SMTP und kein OAuth in dieser Version.
- Der Liveness-Endpunkt `/health` prüft die Datenbank. Status und Abruffehler stehen im Einstellungsfenster. Keine Mailtexte oder Zugangsdaten protokollieren.
- Sicherung vor Updates und regelmäßig über `docker compose exec -T bucko-db pg_dump -U bucko -Fc -f /tmp/bucko.dump bucko` und `docker compose cp bucko-db:/tmp/bucko.dump ./bucko.dump`. Das Archiv geschützt außerhalb des Projekts aufbewahren. Wiederherstellung mit `pg_restore` zuerst in einer leeren Testdatenbank erproben. Ein automatischer SQL-Dump ist nicht eingerichtet.
