---
id: 2026-12-21-ostrich-wenn-der-eigene-dns-server-infrastruktur-wird
version: 1
title: 'Ostrich: Wenn der eigene DNS-Server plötzlich Infrastruktur wird'
cover_title: 'Ostrich im Betrieb'
cover_subtitle: 'Wenn der eigene DNS-Server plötzlich Infrastruktur wird'
status: publish
date: 2026-12-21T00:00:00.000Z
created_at: 2026-12-21T00:00:00.000Z
updated_at: 2026-12-21T00:00:00.000Z
author: obivan
reviewed_by: pending
category: Self-Hosting
excerpt: >-
  Mein DNS-Server meldete sich mit Version 0.5.5. War da jetzt schon SQLite
  drin? Was ich bei Ostrich über Updates, langsame DNS-Anfragen und die
  Grenzen eines zweiten Resolvers gelernt habe.
tags:
  - Self-Hosting
  - DNS
  - Docker
  - SQLite
  - Monitoring
search_queries:
  - query: Wie betreibe ich Ostrich mit Quad9 und Unbound als DNS-Resolver?
    maxRank: 3
  - query: Wie funktionieren Updates und Rollbacks bei Ostrich mit SQLite?
    maxRank: 3
cover_provider: openai
cover_focus: center
cover_image: /assets/covers/2026-12-21-ostrich-wenn-der-eigene-dns-server-infrastruktur-wird.jpg
cover_alt: >-
  Zwei Strauße vor Servern. Ihre Hälse sind ein orangefarbenes und ein
  blaues LAN-Kabel, ihre Köpfe jeweils ein RJ45-Stecker.
---

„Ostrich 0.5.5“ stand in der Oberfläche. Schön. Wo liegen jetzt meine Logs?

Ich wollte wissen, ob ich schon in SQLite suchen kann oder noch die komprimierten Tagesdateien durchgehen muss. Eigentlich eine ziemlich blöde Frage, wenn man den DNS-Server selbst gebaut hat.

Ich hatte mir das Docker-Image mit dem Tag `:main` gezogen. Das Release 0.5.5 schrieb noch Tagesdateien. Die Umstellung auf SQLite kam danach auf `main`. Als Versionsnummer stand da immer noch 0.5.5.

Die interessantere Angabe stand direkt daneben. Unter „Build“ zeigt Ostrich die ersten Zeichen des Git-Commits an. Damit kann ich im Repository nachsehen, welcher Code in dem Image steckt.

![In den Einstellungen stehen die Version 0.13.0 und die zugehörige Build-Kennung 724880f direkt nebeneinander.](/assets/posts/ostrich/v0.13.0/build.png)

*Die [Screenshots](/sources.html#ostrich-ui-tests) zeigen die Testinstanz von Ostrich 0.13.0. Der Build im Bild gehört zu [diesem Commit](/sources.html#ostrich-build).*

Im [[2026-12-19-ostrich-selbst-gehosteter-dns-filter|ersten Teil über Ostrich]] ging es darum, wie ich auf meinem Handy Werbung blocke. Inzwischen hängt die Namensauflösung meines Handys an dem Dienst, den ich da gerade aktualisiere. Seitdem klicke ich etwas weniger entspannt auf „Update“.

## Was läuft da eigentlich bei Hetzner?

Auf dem Server in Falkenstein läuft Ostrich als Docker-Container. Der DNS-Filter, der Cache und die Weboberfläche stecken im selben Rust-Programm.

Bei DNS over HTTPS (DoH) nimmt Caddy auf meinem Server die verschlüsselte Verbindung an und reicht die Anfrage an Ostrich weiter. Bei DNS over TLS (DoT) landet sie direkt bei Ostrich. Ab da ist der Weg für beide gleich.

Nehmen wir an, ich rufe diesen Blog auf. Ostrich fragt bei Quad9 nach der IP-Adresse von `blog.obivan.org` und legt die Antwort im Cache ab.

Jetzt sperre ich meinen eigenen Blog.

Würde ich bei der nächsten Anfrage einfach die Antwort aus dem Cache zurückgeben, könnte ich mir die Sperre vorerst sparen. Die IP-Adresse habe ich ja noch. Deshalb prüft Ostrich **zuerst die Regeln des Profils und dann den Cache**. Die Sperre greift bei der nächsten Anfrage, die bei Ostrich ankommt. Wie lange mein Browser die Adresse selbst noch kennt, ist eine andere Geschichte.

## Fast eine Sekunde für eine DNS-Anfrage?

Am 19. Dezember habe ich auf dem Server 200 zufällig erzeugte Namen unter `example.com` abgefragt. Über Ostrich mit Quad9 lag der Median bei 117 ms. Bei 95 % der Anfragen hatte ich die Antwort nach spätestens 997 ms. Diesen Wert nennt man p95. Bei Quad9 direkt lag er bei 1.057 ms. Die Zahlen für die anderen Anbieter stehen im [Messprotokoll](/sources.html#ostrich-messwerte).

Bei meinem Blog kommt mir der Cache entgegen.

Kurz bevor ein häufig abgefragter Eintrag abläuft, erneuert Ostrich ihn im Hintergrund. Das ist **Prefetch**. Ist er bereits abgelaufen, kann Ostrich für eine begrenzte Zeit noch die alte Antwort liefern und parallel eine frische holen. Das nennt sich **Serve Stale**. Nach einem Neustart kann ich außerdem die häufigsten Domains aus der Statistik vorab auflösen lassen.

Bei einem Namen, den Ostrich zum ersten Mal sieht, hilft mir das alles herzlich wenig.

Irgendwann habe ich mich gefragt, warum ich so viel Aufwand betreibe, um möglichst selten mit Quad9 reden zu müssen. Warum löse ich die Domains eigentlich nicht einfach selbst auf?

## Quad9 oder Unbound?

Den DNS-Resolver, bei dem Ostrich nachfragt, nenne ich in der Oberfläche **Upstream**. Angefangen habe ich mit Quad9, unter anderem weil der Dienst bekannte Schadsoftware-Domains filtert.

Inzwischen läuft auf derselben Maschine ein zweiter Container mit **Unbound**. Der fragt die für eine Domain zuständigen DNS-Server selbst ab. Die zusätzlichen Sperrlisten von Quad9 bekomme ich dabei natürlich nicht automatisch mit.

Würde ich Unbound jetzt starten und sofort mit einem Dienst vergleichen, der meine häufigsten Domains längst kennt, hätte ich den nächsten schiefen Vergleich gebaut.

Deshalb legt Ostrich Unbound regelmäßig die häufigsten Domains aus meiner Statistik vor und vergleicht die Antwortzeiten mit dem aktiven Upstream. Frühestens nach einer halben Stunde und 50 Stichproben gibt es eine Empfehlung für den Server. Dafür muss Unbound mindestens 98 % der Anfragen beantwortet haben. Nehmen wir an, Quad9 braucht im Median 20 ms. Dann darf Unbound bei mir im Median höchstens 35 ms brauchen. Ich gebe dem lokalen Resolver also etwas Spielraum.

Umschalten muss ich selbst. Die 997 ms vom 19. Dezember habe ich mit Quad9 gemessen. Wie viel ein Wechsel bei mir bringt, lässt sich daraus noch nicht ablesen.

![Im Standardprofil lassen sich der Upstream und ein Ausweichziel auswählen. Darunter zeigt Ostrich die Reihenfolge bei einem Ausfall.](/assets/posts/ostrich/v0.13.0/profile.png)

Mittlerweile kann ich pro Profil einen eigenen Upstream und ein Ausweichziel festlegen. Wähle ich für ein Profil Unbound und für ein anderes Quad9, trennt Ostrich auch die Antworten im Cache. Sonst würde das zweite Profil unter Umständen eine Antwort bekommen, die Quad9 selbst gesperrt hätte.

## Und wenn die ganze Maschine weg ist?

Dann ist mein zweiter Container auf derselben Maschine natürlich auch weg.

Für mein Handy macht das einen ziemlichen Unterschied. Fällt nur Quad9 aus, kann Ostrich einen anderen Upstream fragen. Ist der Server in Falkenstein nicht erreichbar, kommt die Anfrage dort gar nicht erst an. Das Handy hat vielleicht besten Empfang und trotzdem lädt die nächste Webseite nicht.

Für diesen Fall unterstützt Ostrich eine zweite Instanz auf einem anderen Server. Die holt sich unter anderem die Geräte mit ihren Schlüsseln, Profile, Regeln und Listen von der ersten. Ihr Log, ihre Statistik und ihren Cache behält sie für sich.

Damit das etwas bringt, muss mein Handy die zweite Instanz auch erreichen können. Bei einer einzigen DoH-Adresse kann beispielsweise der Hostname auf beide Server zeigen. Ob und wann das Gerät bei einem Ausfall die andere Adresse ausprobiert, hängt vom Client ab. Die Messungen vom 19. Dezember liefen auf einer einzigen Maschine.

## Was sagt mir ein grüner Healthcheck?

Kommt darauf an, wo ich nachfrage. Auf dem Admin-Port sagt mir `/healthz`, ob der Prozess antwortet. Auf dem DoH-Port bekomme ich HTTP 503 zurück, wenn Ostrich nach Fehlern gerade alle Upstreams vorübergehend aus der Auswahl genommen hat.

Der Healthcheck kann also grün sein, obwohl er selbst keine einzige DNS-Anfrage gestellt hat.

Seit Version 0.11.0 kann ich mit `/dns-query/_check` die Namensauflösung direkt testen. Ostrich fragt dafür über die Upstreams des Standardprofils nach der Adresse von `example.com` und überspringt den eigenen DNS-Cache. Das Ergebnis des Tests merkt sich Ostrich zehn Sekunden lang.

In **Uptime Kuma** kann ich die Adresse von außen aufrufen lassen und auf `dns ok` prüfen. Damit teste ich den Weg über Caddy bis zum Resolver. Ob die Regeln für mein Handy greifen, prüfe ich separat. Dafür eignet sich der Versuch mit meinem Blog vom Anfang. Vor der Sperre will ich die IP-Adresse zurückbekommen, danach erwarte ich bei derselben Anfrage `NXDOMAIN`.

## Wer meldet sich, wenn der DNS-Server weg ist?

Fällt mein Upstream aus, kann Ostrich mir eine Nachricht über **ntfy** schicken oder einen Webhook aufrufen. Sobald der Upstream wieder antwortet, gibt es Entwarnung. Auch wenn sich eine Blockliste nicht laden lässt oder ein Zertifikat bald abläuft, kann ich mich benachrichtigen lassen.

Zieht jemand in Falkenstein den Stecker, wird mir Ostrich allerdings kaum noch eine Nachricht schicken. Läuft Uptime Kuma auf derselben Maschine, bleibt es dort ebenfalls still. Genau für diesen Fall gehört die Überwachung auf einen anderen Server.

Für die Frage „Ist gerade überhaupt etwas los?“ reicht mir ein Blick auf die Statistik. Seit Version 0.13.0 sehe ich unter „Jetzt“, wie viele Anfragen pro Minute in den letzten fünf Minuten im Schnitt ankamen, wie viele Geräte aktiv waren und welchen Anteil der Anfragen Ostrich in den letzten 24 Stunden geblockt hat.

![In der Testinstanz zeigt „Jetzt“ ein aktives Gerät und 0,6 Anfragen pro Minute. Darunter steht die Statistik für sieben Tage.](/assets/posts/ostrich/v0.13.0/statistik.png)

Die Anzeige aktualisiert sich alle zehn Sekunden. Für Prometheus liefert `/metrics` die neuen Zähler und Messwerte. Über `/live.json` kann Uptime Kuma die aktuellen Zahlen direkt abfragen. Beide Zugänge liegen auf dem Admin-Port und brauchen ein Zugriffstoken.

Die Antwortzeiten in der Oberfläche schätzt Ostrich aus Zeitbereichen. Für die Tabellen im ersten Teil habe ich jede Anfrage einzeln gemessen.

## Warum aus den Tagesdateien doch eine Datenbank wurde

Eine komprimierte Datei pro Tag fand ich anfangs völlig ausreichend. Bis ich wissen wollte, wann mein Handy eine bestimmte Domain zuletzt angefragt hat.

Version 0.6.0 war das erste Release mit SQLite. Seitdem kann ich in `log.db` über die gesamte Aufbewahrungszeit nach Domain, Gerät und Aktion suchen. Profile, Regeln, Geräte und Benutzer liegen getrennt davon in `ostrich.db`.

Für mich ist der Unterschied beim Wiederherstellen ziemlich einfach. Fehlt mir im Log der letzte Dienstag, kann ich damit leben. Fehlen die Geräteschlüssel, darf ich erst mal die Handys neu einrichten.

![Unter Sicherung kann ich unter anderem Profile, Geräte und Nutzer für den Export auswählen.](/assets/posts/ostrich/v0.13.0/sicherung.png)

Für einen Umzug kann ich die Konfiguration exportieren. Das ist praktisch, wenn ich die Geräte mitnehmen will. Das Log und die Zugangsdaten aus der `.env` sind darin allerdings nicht enthalten.

## Einmal kopieren, was soll schon schiefgehen?

Bei meinem ersten Versuch mit `cp` gehörte ein Teil der Dateien `root`. Aufgefallen ist mir das, als die Kopie schon unvollständig war.

Heute verwende ich feste Image-Tags. Seit Version 0.12.1 sehe ich vor dem Update in der Oberfläche auch die Änderungen der Versionen, die ich übersprungen habe. Gerade bei einer Änderung am Datenbankschema lese ich da inzwischen etwas genauer hin.

Beim Klick lädt ein eigener Dienst erst das neue Image herunter. Dann hält er Ostrich an, sichert das Datenverzeichnis und startet die neue Version. Kommt sie nicht sauber hoch, spielt er die Sicherung zurück und startet wieder das vorherige Image.

Warum ich beim Rollback auch die Daten brauche? Mit Version 0.10.0 ist zum Beispiel die Spracheinstellung pro Benutzer dazugekommen. Dafür habe ich das Datenbankschema geändert. Ostrich 0.9.0 startet mit diesem neueren Schema nicht mehr. Nur das alte Image einzutragen hätte mir also wenig gebracht.

Der Dienst für die Updates läuft in einem eigenen Container mit Zugriff auf den Docker-Socket. Wer das vermeiden möchte, kann das Update auf dem Server über `deploy/update.sh` anstoßen. Das Skript sichert die Konfigurationsdatenbank noch im laufenden Betrieb. Beim Update über die Oberfläche steht Ostrich schon während der Sicherung.

## Was prüfe ich nach dem Update?

Die erste Version lief bei mir am 19. Dezember 2026. Für einen Erfahrungsbericht über ein paar Monate Dauerbetrieb ist es also noch etwas früh. Meine Checkliste nach einem Update ist bisher ziemlich kurz.

Passt die Build-Kennung neben der Versionsnummer? Sind meine Geräte und Regeln noch da? Und komme ich mit dem Handy auf meinen Blog, wenn ich das WLAN ausschalte?

Dazu muss ich nur vorher daran denken, meinen eigenen Blog wieder von der Blockliste zu nehmen.

## Quellen

- [Ostrich 0.13.0 und die Änderungen seit 0.5.5](/sources.html#ostrich-changelog)
- [Ablauf einer DNS-Anfrage, Cache und Speicherung](/sources.html#ostrich-architektur)
- [Profile und Abgleich mit einem zweiten Server](/sources.html#ostrich-konfiguration)
- [Betrieb, Unbound, Updates und Sicherungen](/sources.html#ostrich-betrieb)
- [Healthchecks und Prometheus-Metriken](/sources.html#ostrich-api)
