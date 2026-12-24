# Bucko

Privater Booking-Workspace für kleine Konzertlocations. Die Anwendung verbindet Mail-Sichtung, Bandprofile, Bookings, einen farbcodierten Kalender und einen Assistenten für die Organisation von Anfragen.

[Web-App](https://buco.stato-okja.de/) · [Desktop-Downloads](https://github.com/Hubertoink/BuckO/releases) · [Serverbetrieb](server/README.md)

## Gestaltete E-Mails lesen

Bei HTML-Mails mit aufwendigem Layout öffnet Bucko die formatierte Ansicht automatisch. Über **Textansicht** und **HTML-Ansicht** wechselst du direkt über der Nachricht zwischen beiden Darstellungen. Bucko merkt sich deine Wahl für diese Mail im jeweiligen Browser oder in der Desktop-App. Der Lesebereich und das Fenster **Originalmail** teilen sich die Einstellung. Das Sonnen- oder Mondsymbol wechselt zwischen Originalfarben und dunkler Darstellung. Eingebettete Bilder können aus den Anhängen angezeigt werden. Externe Bilder, Skripte und Formulare bleiben blockiert. Die Darstellung kann daher vom Original abweichen. Für Suche, Antworten und KI bleibt die Textfassung erhalten.

Ältere Eingänge werden beim Anzeigen einmalig aus dem verbundenen IMAP-Posteingang ergänzt, sofern das passende Original dort noch verfügbar ist. Ist kein Layout verfügbar, bleibt die Textansicht erhalten.

## Getrennte Mailverläufe verbinden

Hat eine Band unter verändertem Betreff weitergeschrieben, öffne per Rechtsklick auf die Mail **Mit Verlauf verbinden**. Die Auswahl zeigt zuerst Verläufe mit derselben Kontaktadresse. Du kannst nach Kontakt, Betreff oder Datum suchen. Wähle den passenden Verlauf und klicke auf **Verbinden**. Dieselbe Auswahl ist unter **Band im Verlauf prüfen** erreichbar. Der KI-Hinweis in diesem Dialog dient ausschließlich der Suche nach Bandangaben.

Die Verbindung gilt nur in Bucko. Die Mails bleiben einzeln erhalten und erscheinen gemeinsam in der Suche, im Verlauf und im Kontext der KI. Die Einstellungen für die automatische Analyse gelten weiterhin. Die jüngste empfangene Nachricht bestimmt die Ablage. Über das Kettensymbol unter dem Betreff oder **Rechtsklick → Verbindungen verwalten → Trennen** lässt sich jede manuelle Verbindung lösen. Die Originalmails und die Kalendertermine bleiben dabei erhalten.

## Mail-Design

**Mail-Design** in der oberen Navigation verwaltet Vorlagen und Signaturen. Alle Änderungen werden automatisch gespeichert. Für neue Nachrichten und Antworten kannst du jeweils eine andere Standardsignatur auswählen. Beide sind anfangs ausgeschaltet. Bearbeite die Beispieltexte vor der Verwendung.

- Lege Bausteine für Text, Überschriften, Farbflächen, Bilder, Logo, Buttons, Trennlinien, Social Links, Bandkontakte, Marketinglinks und Konzertkarten an. Ziehe Bausteine am Griff an die gewünschte Stelle oder nutze die Pfeile. Im Textbaustein kannst du Text fett, kursiv oder unterstrichen setzen sowie Aufzählungen und nummerierte Listen anlegen. Die Vorschau simuliert helle und dunkle Ansichten auf Desktop und Smartphone. Die tatsächliche Darstellung hängt vom Mailprogramm ab.
- Bei Social Links und Marketinglinks kannst du pro Plattform den Anzeigenamen ändern. Leere Namen verwenden wieder Website, Instagram oder Facebook.
- Unter **Baustein** kannst du **Flux** oder **Grain Flow** in Vorlagen und Signaturen einfügen. Gestalte Schriftzug, Farben und Bewegung mit WebGL 2. Die Zeitleiste bestimmt den Moment für das PNG oder das Startbild für die GIF-Schleife. Manche Mailprogramme zeigen nur dieses erste Bild. Über **Motiv bearbeiten** lässt sich das Design später ändern. Das Motiv wird als Inline-Bild verschickt und benötigt beim Empfänger keine Grafikbeschleunigung. Der Schriftzug ist Teil des Bildes und unterstützt keine Platzhalter.
- Wähle eine Band und gegebenenfalls den Auftritt für die Vorschau. Die Konzertkarte enthält bestätigte weitere Bands des Abends. Marketinglinks kommen aus den gespeicherten Veröffentlichungen. Terminvorschläge stammen aus kommenden Anfragen und Optionen der Band ohne bestätigte Belegung desselben Slots. Prüfe die Verfügbarkeit vor dem Versand.
- **Entwurf öffnen** übernimmt den aktuellen Stand. Im Schreibfenster kannst du über das Design-Symbol oder `/vorlage`, `/signatur`, `/termin`, `/button`, `/bild`, `/linie` und `/band` Elemente einsetzen. Ergänze markierte Platzhalter vor dem Versand.
- Die KI kann auf Wunsch den ersten Textbaustein für einen Entwurf anpassen. Dabei werden Anfrage, Textvorlage und der gewählte Booking-Kontext für den KI-Vorschlag verwendet. Eine Kopie lässt sich als eigene Vorlage speichern. Im KI-Chat öffnet **Als Entwurf öffnen** die Auswahl von Vorlage, Band und Auftritt. Nur du kannst eine Nachricht senden.
- Logos und Bilder werden privat im Workspace aufbewahrt und als Inline-Bilder verschickt. Die kleinen Link-Icons stammen aus Lucide (Globe) und Font Awesome über React Icons (Instagram und Facebook).

## Bookings und Konzertabende

**Bookings** zeigt jeden Auftritt in einer eigenen Zeile. „Nächste zuerst“ beginnt mit heute und den kommenden Auftritten, danach folgen vergangene Termine vom jüngsten zum ältesten und Bands ohne Termin. Die Auswahl der Sortierung bleibt auf dem Gerät gespeichert. Mit dem Zeitraumfilter lässt sich die Liste auf ein Jahr, „Ab heute“, „Vergangen“ oder „Ohne Termin“ begrenzen.

Im Kalender öffnet ein bestätigter Auftritt die Seitenleiste für den ganzen Abend. Unter **E-Mails** stehen die verknüpften Verläufe und passende Band-Mails mit eindeutiger Datumsangabe. Weitere Band-Mails ohne klaren Terminbezug stehen getrennt darunter. Ein Klick öffnet den vollständigen Verlauf über dem Kalender. Bei Optionen und Anfragen gibt es die Verläufe direkt im Terminfenster.

## Konzertmarketing

Im Mailverlauf stehen unter dem Betreff die Anzahl und die Reihenfolge der Nachrichten. Bei vorhandenen Informationen öffnet das Kalender-Symbol die zugeordneten Termine mit Quellmail. Das Funkeln zeigt die Einschätzung und Belege aus dem Verlauf.

Im Kalender öffnet ein Klick auf einen bestätigten Slot die Seitenleiste für das Datum. Alle bestätigten Bands desselben Tages teilen sich die Links zu Website, Instagram und Facebook. Über den Stift lässt sich ein einzelner Slot bearbeiten. **Marketing offen** zeigt Abende des Monats mit fehlenden Links. Die Workspace-KI kann die hinterlegten Links und Lücken bei Fragen zum Kalender berücksichtigen. Ein fehlender Link sagt nichts darüber aus, ob der Beitrag bereits veröffentlicht ist.

Mit **Fehlende Links suchen** startest du direkt am Konzertabend eine einmalige Prüfung. Im globalen Chat kannst du zum Beispiel fragen „Prüfe die Marketinglinks für den 9. Januar 2027“. Bei eingeschalteter Suche und eindeutigem Termin prüft Bucko die hinterlegten öffentlichen Quellen direkt. Eine reine Abfrage der gespeicherten Links bietet eine Schaltfläche für die Websuche an. Die Suche prüft zuerst passende Veranstaltungsseiten der verlinkten Website und nutzt für offene Kanäle die OpenAI-Websuche. Manuelle Suchen ändern den Wochenrhythmus nicht und können zusätzliche Kosten verursachen.

Bucko sucht mit und ohne Konzertdatum nach der Bandkombination. Unter **Einstellungen → KI & Routinen → Marketing** kannst du öffentliche Quellen hinterlegen, optional Konzertreihe und Spielort ergänzen und die Websuche einschalten. Die Suche kann dafür auch den öffentlichen Veranstaltungstitel oder den Pfad der verlinkten Veranstaltungsseite nutzen.

Ein Social-Media-Beitrag ohne Konzertdatum kann automatisch übernommen werden, wenn das Profil passt, alle bestätigten Bands (mindestens zwei) genannt sind, diese Kombination nur an einem bestätigten Abend vorkommt und der Beitrag höchstens 120 Tage vor diesem Abend veröffentlicht wurde. Bei unsicheren Treffern zeigen Kalender und Chat einen Auszug und den Grund für die Rückfrage. Mit **Übernehmen** speicherst du den Link, mit **Verwerfen** blendest du den Beitrag für diesen Abend aus. Vorhandene Links bleiben erhalten.

Ohne Aktivierung gibt es keine automatischen Marketinganfragen. Mit OpenAI-Key prüft der Server höchstens einmal in sieben Tagen bis zu sechs bestätigte Abende der nächsten 90 Tage, auch bei geschlossener App. Öffentliche Quelladressen, Veranstaltungshinweise, Datum und Bandnamen gehen dafür an die kostenpflichtige OpenAI-Websuche. Die Suche hat keinen Zugriff auf angemeldete Social-Media-Konten. Sie kann Beiträge übersehen oder falsch zuordnen. Automatisch ergänzte Links sind als **KI-Fund** gekennzeichnet und lassen sich korrigieren. Manuell entfernte Links bleiben für diesen Abend von der Suche ausgenommen. Bucko veröffentlicht selbst keine Beiträge.

## Erste Schritte

Die Windows-App öffnet denselben HTTPS-Workspace wie der Browser. Ein Konto wird durch den Betreiber im App-Container eingerichtet. Es gibt keine öffentliche Registrierung. Wer den Quelltext oder den Installer hat, erhält damit keinen Zugriff auf die Daten.

Ab Version 0.4.0 zeigt Bucko in der Windows-Taskleiste die Anzahl ungelesener Konversationen im Posteingang an. Unter **Einstellungen → Profil → Windows-App** kannst du Hinweise mit Absender und Betreff und das Weiterlaufen im Infobereich getrennt aktivieren. Beide Optionen sind zunächst aus und gelten für dieses Gerät. Über das Kontextmenü des Symbols im Infobereich kannst du Bucko vollständig beenden.

Beim Bearbeiten eines Bandkontakts öffnet **/** im Feld **Ansprechperson** oder **E-Mail** eine Suche in Kontakten und synchronisierten Mails. Tippe zum Filtern weiter. Mit Klick oder Eingabetaste übernimmst du den Treffer. Ein bereits ausgefülltes zweites Feld bleibt erhalten. Escape schließt die Suche ohne Änderung.

1. Anmelden und **Posteingang** öffnen. Über **Posteingang → Import & Zuordnung** können Nachrichten auch von Hand importiert und zugeordnet werden. Zum Test genügt eine einzelne EML-Datei. Alternativ über die Einstellungen ein IMAP-Postfach mit App-Passwort verbinden. Der Abruf erfolgt lesend über TLS auf Port 993. Der vollständige Posteingang wird von neu nach alt eingelesen. Im Filtermenü lassen sich Zeitbezug und Art der Nachricht auswählen.
   Das Ordnermenü zeigt **ungelesen / gesamt** für jeden Ordner und Unterordner separat. Ein Verlauf zählt einmal. Im Filtermenü beziehen sich die Zahlen auf den gewählten Ordner und berücksichtigen die Ordnersuche sowie den Reiter **Markiert**.
2. Jede eingelesene Mail erscheint sofort im Posteingang. Mit aktivierter Automatik ordnet der Server sie auch bei geschlossener App als Anfrage, Rückmeldung, Terminbestätigung, Absage, Spamverdacht oder Sonstiges ein. Eine Anfrage übernehmen oder lokal ablegen. Ein passender bestehender Bandname und dieselbe Absenderadresse führen zu einem gemeinsamen Bandprofil.
3. Das Genre oben in der Mail und die Genres unter dem Bandbild sind getrennt editierbar. Datumsvorschläge können nach Prüfung als Option in den Kalender. Eine feste Buchung erfordert eine Bestätigung.
4. Mit **Zurück** und **Vorwärts** im Browser wechselst du innerhalb der laufenden Sitzung zwischen Bereichen, Ordnern und geöffneten Mails. Die Zeile unter dem Betreff zeigt die neueste Nachricht ohne zitierten Verlauf. Über das Antwortsymbol öffnest du das Schreibfenster rechts unten. Ein Klick auf die Vorschau unter dem Textfeld klappt die Bezugsnachricht auf. Ein Klick daneben, **−** oder **Esc** minimiert es als Tab. So kannst du mehrere Entwürfe parallel offen lassen und zwischen ihnen wechseln. Die Tabs bleiben während der Sitzung offen. **×** schließt den Tab. Bereits eingegebener Text bleibt unter **Entwürfe** gespeichert.

   Die Kontaktsuche öffnet direkt unter An, CC oder BCC. Anhand der Adressen aus dem Kontaktbuch, Bandprofilen und dem IMAP-Ordner für gesendete Nachrichten schlägt Bucko beim Tippen Empfänger vor. Der Editor erkennt E-Mail-Adressen und Weblinks und speichert auch formatierten Text. Über **Einfügen** setzt du einen ausgewählten Profilwert, Mailauszug oder Termin an die Schreibposition. Über den Papierkorb in der Liste oder im Editor kannst du einen Entwurf nach Bestätigung verwerfen.

   Mit **Strg+V** fügst du Screenshots und kopierte PNG- oder JPEG-Bilder an der Schreibposition ein. Pro Nachricht sind bis zu 20 Bilder mit zusammen 6 MB möglich (lokale Designstudie 1 MB). Während der Übertragung kannst du weiterschreiben oder das Fenster minimieren. Die Bilder bleiben im Entwurf und werden beim Versand in die E-Mail eingebettet. Bucko räumt ungenutzte Bilddateien ab einem Alter von 24 Stunden stündlich auf.

   Ein Stiftsymbol neben dem Absender kennzeichnet einen Entwurf im Verlauf. Beim Überfahren der Mailzeile öffnest du mit dem Stift neben dem Papierkorb den zuletzt bearbeiteten Entwurf. Über **Entwurf** oben in der geöffneten Mail erreichst du alle Entwürfe im Verlauf. Mit einem verbundenen STRATO-Postfach übergibt **Senden** die Mail direkt an den Postausgangsserver. Prüfe Empfänger, Cc, Bcc, Betreff und Inhalt vor dem Klick. Nach erfolgreicher Übergabe gleitet das Fenster nach rechts. Die KI hat keinen Zugriff auf den Versand. **Entwurf speichern** bleibt unabhängig davon verfügbar. Die lokale Designstudie simuliert den Versand.

   Unter **Gesendet** öffnet der Pfeil neben der Empfängeradresse die Details mit **Von**, **An** und **Cc**. Ein Klick auf eine E-Mail-Adresse in der Nachricht öffnet ein neues Schreibfenster mit dieser Adresse. Bei älteren Mails ohne zuordenbare Originalkopfzeilen stehen zusätzliche Adressen unter **Weitere Empfänger**.

   Nach einer gesendeten Antwort an den Bandkontakt im selben Verlauf zeigt das Profil **Von dir beantwortet** mit Datum und Uhrzeit. **Weiterschreiben** zeigt die eigene Antwort und darunter die aufklappbare Bandmail. Meldet sich die Band erneut, erscheint wieder **Antworten**. Das ist eine Schreibaktion und keine Aufforderung der KI.
   Beim Schreiben zeigt die Kalenderzeile den nächsten bestätigten Auftritt der Band mit Uhrzeit und Rolle. Weitere anstehende Termine lassen sich ausklappen. Optionen und Anfragen sind gesondert beschriftet. Der Hinweis bleibt außerhalb des Mailtexts.
   Oben im Mailverlauf stehen **Antworten** und **Weiterleiten** direkt bei den Nachrichten. Tippe im Mailtext am Zeilenanfang oder nach einem Leerzeichen `/` und den Bandnamen. Wähle die Band und danach die E-Mail-Adresse, einen Link, den Namen oder **Alles zusammen**. Pfeiltasten und Enter funktionieren ebenso wie ein Klick. Escape schließt das Menü. Der Empfänger bleibt unverändert.
   Im Kontaktbuch, in den Empfängerfeldern sowie in der globalen und der Ordnersuche kannst du verknüpfte Adressen über den Bandnamen finden.
5. Im Ordner **Gesendet** stehen die vom Mailserver übernommenen Nachrichten. Antworten erscheinen mit der ursprünglichen Nachricht in einem Verlauf. Bei belegten Zusagen zeigt ein aufklappbarer Hinweis die Textstellen beider Seiten. In der Mail oder unter **Kalender → Vorschläge** lassen sich Band, Datum und Uhrzeit prüfen. Bei fehlendem Jahr schlägt Bucko den nächsten passenden Tag ab dem Maildatum vor. Die Übernahme legt eine Option an.
   **Vorschlag verwerfen** blendet das vorgeschlagene Datum für diesen Verlauf aus. Die optionale Begründung wird bei künftigen KI-Analysen dieses Verlaufs als Kontext berücksichtigt. Unter **Verworfene Terminvorschläge** im Mailverlauf lässt sich die Entscheidung rückgängig machen. Beide Aktionen lassen den Kalender und die ursprünglichen Mails unverändert.
6. Unter **Artists** wechseln die Symbole für Raster und Liste die Ansicht, ohne die Suche zurückzusetzen. Über das Sortiersymbol wählst du die letzte Anfrage, das Alphabet (A–Z oder Z–A), die beste Bewertung oder die Stadt. Bucko merkt sich Ansicht und Sortierung auf diesem Gerät. Für **Letzte Anfrage** zählt die neueste zugeordnete eingehende Mail. Unter **Artists → Band anlegen** kann ein Profil auch ohne Nachricht angelegt werden. Eine eindeutige Kontaktadresse hilft bei der Zuordnung. Im Bandprofil öffnet das Bildsymbol unten rechts am Cover die Fotos aus zugeordneten eingehenden Mails. Die Zahl zeigt, wie viele Bilder du mit den Pfeiltasten durchblättern kannst. Kleine Grafiken und erkennbare Signatursymbole bleiben außen vor. Das Kamerasymbol am Cover lädt ein eigenes Bild hoch. Danach haben Mailanhänge Vorrang vor Webbildern. Bei aktiver oder bereits erfolgter Bandrecherche sucht Bucko für fehlende Cover automatisch auf bekannten Bandseiten und Musikprofilen. Als weitere Quelle fragt Bucko bei Deezer mit dem Bandnamen nach einem Künstlerbild oder Albumcover. Bei anderen Profilen startet **Cover im Web suchen** die Suche direkt unter dem Cover. Über den Quelllink lässt sich die Zuordnung prüfen. Ein ausgeblendetes Bild bleibt wiederherstellbar. Ohne Bild erscheint das individuelle Grain-Flow-Motiv. **Links aus Mails** sammelt Web- und Musiklinks aus dem Verlauf. Die Zuordnung von Bildern und Links erfolgt lokal anhand der Nachrichten und kann etwa bei Agenturkontakten ungenau sein.

7. Beim Überfahren einer Mailzeile erscheint ein Papierkorb. In einer Konversation wählst du die einzelne Mail aus. Über **Posteingang → Papierkorb → Wiederherstellen** lässt sie sich zurückholen. Die Aktion gilt im gemeinsamen Bucko-Workspace. Die Nachricht bleibt im IMAP-Postfach. Das Löschen entfernt keine Bandprofile oder Kalendereinträge.
8. Eingehende Nachrichten stehen links, eigene rechts. Das Vergrößern-Symbol zeigt den importierten Text mit Zitaten und Anhängen. Bei einem Terminvorschlag öffnet das Briefsymbol den Verlauf mit der Quelle an erster Stelle. Bei einem offenen Termin mit belegtem Vorbehalt zeigt Bucko einen gelben Vorschlag mit Textstelle. Du kannst ihn ausdrücklich als Option übernehmen. Bei einer Absage entfällt der Vorschlag. Neben dem Mailstatus zeigen Kalendersymbole erwähnte Termine, Vorschläge und gespeicherte Einträge. Das vollständige Datum und der Status erscheinen beim Darüberfahren. Über „Band im Verlauf prüfen“ kannst du mit einem optionalen Hinweis die KI gezielt nach einer Band suchen lassen. Bucko zeigt die Textbelege. Erst nach deiner Auswahl werden fehlende Angaben ergänzt oder ein neues Bandprofil angelegt. Der Posteingang zählt ungelesene Konversationen. Öffnen markiert die darin enthaltenen Eingänge in Bucko als gelesen. Im Tab „Ungelesen“ bleibt der geöffnete Verlauf rechts sichtbar.

9. Klicke im Cover auf den Bandnamen oder den Ort, um ihn direkt zu bearbeiten. Enter oder ein Klick außerhalb speichert, Escape verwirft die Änderung.
10. Der Tag oben in der geöffneten Mail gilt für den Verlauf. **Erledigt** nimmt das Gespräch aus dem Eingang. Unter **Posteingang → Mailregeln** lässt sich für jeden Tag der gewünschte Ordner einstellen. Auch ein manuelles Verschieben über den Tag ist möglich. Eine neue eingehende Antwort startet die Einordnung erneut. **Alle** umfasst nur den gerade geöffneten Ordner. Diese Änderungen gelten für Bucko, das IMAP-Postfach bleibt unverändert.
11. Bei einer ausdrücklichen Kalenderzusage auf ein eindeutiges Angebot kann Bucko das Datum aus der vorherigen Mail übernehmen. Ein zum Bandprofil und Tag passender Kalendereintrag erscheint direkt im Verlauf. Verfügbarkeit allein reicht nicht aus. Die verbindliche Bestätigung und das Entfernen eines Termins erfolgen in einem eigenen Dialog.

## KI und Datenschutz

**Einstellungen → Booking-Wissen** speichert bis zu 1.600 Zeichen als gemeinsamen Hintergrund für künftige Analysen. Typische Wochentage schlägt die App lokal vor, sobald mindestens drei bestätigte Konzerttage auf denselben Wochentag fallen und dieser die Mehrheit hat. Erst nach Übernahme und Speichern wird der Eintrag als Kontext an OpenAI übermittelt. Einträge lassen sich jederzeit bearbeiten oder durch Leeren und Speichern entfernen. Das Profil dient der Einordnung. Es löst keine Buchung oder erneute Auswertung des Archivs aus.

Standardmodell ist GPT-6.2 Sol. Der Punkt neben dem Schlüssel zeigt den erfolgreichen Abruf des Modells über die API. Eine optionale Testanalyse prüft die Antwortgenerierung mit einem kurzen Testtext und kann Kosten verursachen. Ohne Schlüssel greifen lokale Textregeln. In den Einstellungen lässt sich ein eigener OpenAI-API-Key speichern oder entfernen. Die automatische Analyse und das automatische Anlegen von Bands sind getrennt zuschaltbar und anfangs ausgeschaltet.

Die Lupe neben dem Kontaktbuch filtert den geöffneten Ordner direkt in der Mailspalte. Die Auswahl für ungelesene und markierte Mails bleibt dabei wirksam. In „Gesendet“ zählt nur der Inhalt gesendeter Nachrichten. In einem Verlauf öffnet Bucko den neuesten Treffer zuerst. Escape im Suchfeld oder ein Ordnerwechsel beendet die Suche.

Die globale Suche erfasst den gesamten synchronisierten Mailbestand einschließlich gesendeter, archivierter und bereits zugeordneter Nachrichten. Der Papierkorb bleibt außen vor. Mehrere Suchwörter können an verschiedenen Stellen der Mail stehen. Ein Klick zeigt die Fundstelle zuerst und darunter den Verlauf.

Unter **Einstellungen → KI & Routinen → Zeitraum für die KI** ist der Standard „30 Tage und ältere Mails mit Zukunftstermin“. „Gesamter Mailverlauf“ holt bei eingeschalteter Automatik die Analyse bisher nicht erfolgreich ausgewerteter Eingänge nach und bezieht ältere gesendete Nachrichten in die Verlaufsanalyse ein. Die Umstellung kann zusätzliche API-Kosten verursachen. Beim Zurückwechseln werden ausstehende zusätzliche Analysen gestoppt. Laufende Anfragen können noch abgeschlossen werden. Bucko behält bereits gespeicherte Ergebnisse.

Mailtexte, strukturierte Auswertungen und bestätigte Profildaten liegen in PostgreSQL. Das Booking-Wissen wird zusammen mit den KI-Regeln in den verschlüsselten Workspace-Einstellungen gespeichert. Bei Fragen sucht Bucko passende Quellen und gibt sie als Kontext an das Modell weiter. Eine eigene Markdown-Datei oder ein Modelltraining ist dafür nicht erforderlich.

Beim Erstimport mit dem Standardzeitraum gehen nur Nachrichten der letzten 30 Tage und ältere Mails mit lokal erkanntem Zukunftstermin an das Modell. Bei aktiver Automatik werden danach neue Mails analysiert. Für die KI-Analyse gehen Maildatum, Betreff und maximal 12.000 Zeichen Mailtext an die OpenAI Responses API. Bei eindeutiger Absenderadresse werden Name und Stadt eines manuell angelegten Bandprofils mitgegeben. Für die zusätzliche Einordnung von Konversationen berücksichtigt die Automatik auch gesendete Nachrichten im selben Zeitfenster. Je Verlauf werden bis zu zehn Nachrichten mit insgesamt maximal 12.000 Zeichen Text und den zugehörigen Betreffzeilen, Zeitpunkten, internen Kennungen und Richtungen verarbeitet. Zitierte frühere Nachrichten dienen als Kontext für Bandangaben und die Einordnung von Terminen. Zusagen müssen im eigenen Text der jeweiligen Seite belegt sein. Auch im Chat sind Zitate als eigene Quelle gekennzeichnet und bei der Suche nach ausdrücklichem Auftrittsinteresse ausgeschlossen. Anhänge bleiben auf dem Server. Das Modell liefert strukturierte Daten. Es können API-Kosten anfallen. Die automatische Übernahme setzt eine als Booking erkannte Anfrage, einen belegten Bandnamen, ein Textzitat, einen Absender und eine vom Modell gemeldete Konfidenz ab 0,92 voraus. Dieser Wert ist keine Garantie für eine korrekte Zuordnung. Spamverdacht bleibt zur Prüfung. Die Automatik bestätigt keine Termine, generiert keine Antwortmails und verändert keine Originalmails.

## Entwicklung

Für die Oberfläche werden Node 24, React, TypeScript und Vite verwendet. Der erste Server nutzt Node und PostgreSQL. Die Desktop-Hülle basiert auf Rust und Tauri 2. Den Hintergrund rendert Grain Flow aus Toolcraft Studio. Die zugehörige Lizenz steht in [src/flow/LICENSE.md](src/flow/LICENSE.md).

- `npm ci` installiert die Pakete.
- `npm run build` erzeugt `dist/index.html`. Direkt als Datei geöffnet ist dies die Offline-Studie mit fiktiven Daten. Erst der Server aktiviert den privaten Workspace.
- `node tests/history.mjs` prüft den vollständigen IMAP-Import mit simuliertem Verbindungsabbruch und zeitlicher Einordnung.
- `npm test` startet die Playwright-Tests gegen die Studie. Bei Bedarf zuvor `npx playwright install chromium` ausführen.
- `npm run desktop -- --bundles nsis` baut den Windows-Installer mit den Tauri-Voraussetzungen. Das Ziel des Clients ist in `src-tauri/src/main.rs` festgelegt.
- `tests/live.mjs`, `tests/assistant.mjs` und `tests/letters.mjs` sind für eine separate leere Testinstanz auf Port 4897 mit Testwerten für BUCKO_USER und BUCKO_PASSWORD vorgesehen. Der Test legt Beispieldaten an, ändert Einstellungen und beendet alle Sitzungen der Testinstanz.

Diese erste Version ist für einen Benutzer und einen kleinen Datenbestand ausgelegt. Details zu Synchronisierung, Sicherung und den Grenzen des Mailimports stehen in der [Betriebsanleitung](server/README.md).

## Profil, E-Mail und KI

Über das Profil oder die Einstellungen erreichst du die Bereiche „Profil“, „E-Mail · IMAP“ und „KI & Routinen“. Unter „Booking-Wissen“ beschreibst du deine Arbeit und den Club. Mit „KI-Regel hinzufügen“ formulierst du eigene Vorgaben für die Einordnung von Anfragen. Es gibt keine voreingestellte KI-Regel. Nach dem Speichern berücksichtigt Bucko aktive Regeln bei künftigen Analysen. Bei einem Treffer kannst du das Tag aufklappen und den Textbeleg prüfen. Eine ältere eingegangene Mail kannst du einzeln über „KI-Regeln prüfen · OpenAI“ neu auswerten. Dabei können API-Kosten entstehen.

Bandprofile zeigen eine gefilterte Auswahl von Links der zugeordneten Absender. Die Originalnachricht enthält weiterhin alle unterstützten Weblinks. „Band löschen“ verschiebt das Profil in den Papierkorb unter „Artists“. Verknüpfte Mails und Kalendereinträge bleiben erhalten.

## Bandrecherche

Beim manuellen Anlegen einer Band kannst du ihre öffentliche Website eintragen. Mit hinterlegtem OpenAI-Key ist „Im Web recherchieren“ zunächst angehakt. Entferne den Haken, wenn du für diese Band keine kostenpflichtige Suche starten möchtest. Bereits angelegte Bands kannst du einzeln im Bandprofil recherchieren.

„Bandrecherche“ im Profil zeigt passende eingegangene Mails mit einem Link zur Originalnachricht. Die lokale Suche funktioniert ohne OpenAI. Die Websuche erhält nur Bandname, Stadt und die angegebene öffentliche Website. Für die Suche können API-Kosten anfallen. Bei einer exakten Übereinstimmung von Name und angegebener Webadresse kann Bucko leere Felder für Stadt und Genres im manuell angelegten Profil ergänzen. Prüfe die Quellen im Profil. Bei angegebener Website prüft Bucko auch mögliche Namensvarianten wie einen Bandnamen ohne den Zusatz „music“. Die Domain allein liefert einen Suchhinweis. Eine abweichende Schreibweise muss von einer belegten Seite der hinterlegten Domain stammen und wird zur Prüfung vorgelegt. Das Profil wird bei solchen Treffern erst nach deiner Entscheidung ergänzt. Weitere Funde kannst du zuordnen oder verwerfen. Zugeordnete Links erscheinen bei den Bandlinks, die Hauptwebsite bleibt erhalten. Unter „Geprüfte Treffer“ lassen sich Entscheidungen zurücknehmen und einzelne Angaben wie Genres übernehmen.

## Kontakte und eigene Mailordner

Ein Klick auf die E-Mail-Adresse öffnet eine neue Nachricht in Bucko. Ein Rechtsklick kopiert die Adresse. Klicke im Bandprofil auf „Kontakt“, bearbeite Ansprechperson und E-Mail und speichere mit dem Häkchen oder Enter. Escape verwirft die Eingabe. Wenn sich die Adresse geändert hat, startet das Bandprofil eine neue Nachricht. Beim Antworten aus einem bestehenden Mailverlauf bleibt der ursprüngliche Absender maßgeblich.

Im Menü „Posteingang“ findest du „+ Ordner“ direkt über „Mailregeln“. Wähle die Hauptebene oder einen übergeordneten Ordner. Eigene Ordner lassen sich per Drag-and-drop verschieben. Das Stiftsymbol öffnet auch die Optionen zum Umbenennen, Verschieben oder Löschen eines leeren Ordners.

Ein Rechtsklick auf eine eingegangene Mail öffnet die Aktionen für diese Zeile. „Verschieben“ ordnet den gesamten Verlauf einem Ordner zu. Du kannst im selben Menü einen neuen Ordner anlegen und den Verlauf dorthin verschieben. Bei einer neuen eingehenden Antwort oder einer Tag-Änderung gelten wieder die Mailregeln. Über „Löschen“ kannst du einzelne Nachrichten in den Bucko-Papierkorb verschieben. Alle Ordneränderungen gelten im synchronisierten Bucko-Workspace. Die Ordner im IMAP-Postfach bleiben unverändert.

### Workspace-Chat

Neue Antworten erscheinen nach der Quellenprüfung schrittweise. Mit dem Doppelpfeil oben im Chat zeigst du sofort den ganzen Text an. **Kopieren** übernimmt immer den vollständigen Vorschlag. Bei reduzierter Bewegung entfällt die Animation.

Auf ausdrückliche Bitte formuliert Bucko im Chat einen E-Mail-Vorschlag. Über **Kopieren** übernimmst du den Text in die Zwischenablage. Mit **Als Entwurf öffnen** kannst du stattdessen eine Vorlage, Band und Auftritt auswählen und den Vorschlag als Entwurf in Bucko speichern. Prüfe Empfänger und Angaben vor dem Versand.

Beispiel für eine Frage im geöffneten Verlauf

> Formuliere eine kurze Antwort. Bitte um Material für das Poster und füge die E-Mail-Adresse und den YouTube-Link von Echo Duo ein.

Nenne weitere Bands mit ihrem Profilnamen. Bucko kann auch in **Dieser Verlauf** die angeforderten Kontaktdaten solcher Bands ergänzen. Dafür setzt Bucko nach der Texterstellung die hinterlegte Adresse und passende Links aus dem Profil oder zugeordneten Eingangsmails ein. Die Mailtexte anderer Verläufe bleiben in diesem Modus außen vor.

Der Chat durchsucht standardmäßig den gesamten synchronisierten Workspace einschließlich älterer und gesendeter Mails, ohne Papierkorb. „Dieser Verlauf“ beschränkt die Suche auf die geöffnete Unterhaltung. Beide Ansichten führen getrennte Chatverläufe bis zum Neuladen.

Bei einer Frage plant das konfigurierte OpenAI-Modell die Suche anhand der Frage und bis zu drei vorheriger Dialoge. Bucko sucht lokal nach den Begriffen und sendet zur Auswertung passende Auszüge aus Mails mit Absendernamen, Betreff, Richtung und Datum, Bandprofilen oder Kalender sowie Booking-Wissen und aktive Regeln. Pro Frage fallen für die Planung und Auswertung API-Kosten an. Pro Auswertung sind die Quellendaten auf etwa 38.000 Zeichen begrenzt. Für Auftrittsinteresse können bis zu vier Auswertungen erfolgen. Bucko weist auf gekürzte Trefferlisten hin. Die Auswahl nach Suchbegriffen und Textauszügen kann relevante Stellen übersehen.

Bei der Suche nach Auftrittsinteresse zeigt Bucko nur Treffer mit einem wörtlichen Beleg aus einer eingegangenen Mail. Über das Briefsymbol lässt sich der Verlauf mit der Quelle zuerst öffnen. Gesendete Mails liefern Kontext. Der Chat ändert keine Daten und versendet keine Nachrichten.
