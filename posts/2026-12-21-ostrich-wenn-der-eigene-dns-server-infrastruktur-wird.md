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

Auf meinem Server lief Ostrich 0.5.5. So stand es zumindest in der Oberfläche.

Jetzt hätte ich gerne gewusst, ob meine Logs schon in SQLite landen oder ob ich noch nach den komprimierten Tagesdateien suchen muss. Eigentlich eine ziemlich blöde Frage, wenn man den DNS-Server selbst gebaut hat.

Ich hatte mir das Docker-Image mit dem Tag `:main` gezogen. Das Release 0.5.5 schrieb noch Dateien. Die Umstellung auf SQLite kam danach auf `main`, dort stand als Versionsnummer aber immer noch 0.5.5. Die Anzeige allein hat mir also herzlich wenig geholfen.

Im [[2026-12-19-ostrich-selbst-gehosteter-dns-filter|ersten Teil über Ostrich]] ging es darum, wie ich auf meinem Handy Werbung blocke. Inzwischen hängt die Namensauflösung meines Handys an dem Dienst, den ich da gerade aktualisiere. Seitdem klicke ich etwas weniger entspannt auf „Update“.

## Was läuft da eigentlich bei Hetzner?

Ostrich läuft bei mir auf einem Server in Falkenstein. DNS-Filter, Cache und Weboberfläche stecken im selben Rust-Programm. Die Oberfläche rendere ich direkt auf dem Server. Ausliefern kann ich das Ganze als eine einzige ausführbare Datei.

Bei DNS over HTTPS (DoH) nimmt Caddy auf meinem Server die verschlüsselte Verbindung an und reicht die Anfrage an Ostrich weiter. Bei DNS over TLS (DoT) landet sie direkt bei Ostrich. Ab da ist der Weg für beide gleich.

Nehmen wir an, ich rufe diesen Blog auf. Ostrich fragt bei Quad9 nach der IP-Adresse von `blog.obivan.org` und legt die Antwort im Cache ab.

Jetzt sperre ich meinen eigenen Blog.

Würde ich bei der nächsten Anfrage einfach die Antwort aus dem Cache zurückgeben, könnte ich mir die Sperre vorerst sparen. Die IP-Adresse habe ich ja noch. Deshalb prüft Ostrich **zuerst die Regeln des Profils und dann den Cache**. Die Sperre greift bei der nächsten Anfrage, die bei Ostrich ankommt. Wie lange mein Browser die Adresse selbst noch kennt, ist eine andere Geschichte.

## Fast eine Sekunde für eine DNS-Anfrage?

Beim Test mit 200 zufällig erzeugten Namen lag der p95 über Ostrich mit Quad9 bei 997 ms. Bei den langsamen Anfragen kam ich damit schon in die Nähe einer Sekunde. Quad9 direkt lag beim p95 sogar bei 1.057 ms. Die genauen Zahlen stehen im [Messprotokoll](/sources.html#ostrich-messwerte).

Meine erste Reaktion war, möglichst selten auf die Antwort von Quad9 warten zu müssen.

Wenn ein häufig angefragter Eintrag bald abläuft, erneuert Ostrich ihn schon mal im Hintergrund. Das ist **Prefetch**. Ist er bereits abgelaufen, kann Ostrich für eine begrenzte Zeit noch die alte Antwort liefern und parallel eine frische holen. Das nennt sich **Serve Stale**. Nach einem Neustart kann ich außerdem die häufigsten Domains aus der Statistik vorab auflösen lassen.

Das hilft mir bei meinem Blog. Bei einem zufällig erzeugten Namen, den der Server zum ersten Mal sieht, hilft mir das alles herzlich wenig.

Irgendwann habe ich mich gefragt, warum ich eigentlich so viel Zeit in den Cache stecke, wenn ich doch gerade bei der ersten Anfrage so lange warte. Ich könnte doch auch mal einen anderen ausprobieren.

## Quad9 oder Unbound?

Den DNS-Resolver, bei dem Ostrich nachfragt, nenne ich in der Oberfläche **Upstream**. Angefangen habe ich mit Quad9, unter anderem weil der Dienst bekannte Schadsoftware-Domains filtert.

Inzwischen läuft auf derselben Maschine ein zweiter Container mit **Unbound**. Der kann die zuständigen DNS-Server selbst abfragen. Damit kann ich die Namensauflösung lokal betreiben. Die zusätzlichen Sperrlisten von Quad9 bekomme ich dabei natürlich nicht automatisch mit.

Würde ich Unbound jetzt starten und sofort mit einem Dienst vergleichen, der meine häufigsten Domains längst kennt, hätte ich den nächsten schiefen Vergleich gebaut.

Deshalb legt Ostrich Unbound regelmäßig die häufigsten Domains aus meiner Statistik vor und vergleicht die Antwortzeiten mit dem aktiven Upstream. Für die Empfehlung auf Serverebene sammelt Ostrich mindestens 30 Minuten lang mindestens 50 Stichproben. Neben der Antwortzeit zählt auch, wie viele Anfragen Unbound beantworten konnte.

Wenn die Werte passen, erscheint eine Empfehlung. Umschalten muss ich selbst. Die Messung vom 19. Dezember lief noch mit Quad9.

![Im Standardprofil lassen sich der Upstream und ein Ausweichziel auswählen. Darunter zeigt Ostrich die Reihenfolge bei einem Ausfall.](/assets/posts/ostrich/v0.10.0/profile.png)

*Die [Screenshots](/sources.html#ostrich-bilder) in diesem Beitrag zeigen Demodaten aus Version 0.10.0.*

Mittlerweile kann ich pro Profil einen eigenen Upstream und ein Ausweichziel festlegen. Wähle ich für ein Profil Unbound und für ein anderes Quad9, trennt Ostrich auch die Antworten im Cache. Sonst würde das zweite Profil unter Umständen eine Antwort bekommen, die Quad9 selbst gesperrt hätte.

## Und wenn die ganze Maschine weg ist?

Dann ist mein zweiter Container auf derselben Maschine natürlich auch weg.

Für mein Handy macht das einen ziemlichen Unterschied. Fällt nur Quad9 aus, kann Ostrich einen anderen Upstream fragen. Ist der Server in Falkenstein nicht erreichbar, kommt die Anfrage dort gar nicht erst an. Das Handy hat vielleicht besten Empfang und trotzdem lädt die nächste Webseite nicht.

Für diesen Fall unterstützt Ostrich eine zweite Instanz auf einem anderen Server. Die holt sich unter anderem die Geräte mit ihren Schlüsseln, Profile, Regeln und Listen von der ersten. Ihr Log, ihre Statistik und ihren Cache behält sie für sich.

Damit das etwas bringt, muss mein Handy die zweite Instanz auch erreichen können. Bei einer einzigen DoH-Adresse kann beispielsweise der Hostname auf beide Server zeigen. Wie schnell das Gerät bei einem Ausfall die andere Adresse ausprobiert, hängt vom Client ab. Einen Ausfall mit zwei getrennten Servern habe ich in den Messungen vom 19. Dezember nicht getestet.

## Was sagt mir ein grüner Healthcheck?

Kommt darauf an, wo ich nachfrage. Auf dem Admin-Port sagt mir `/healthz`, ob der Prozess antwortet. Auf dem DoH-Port kann ich zusätzlich sehen, ob Ostrich gerade alle Upstreams nach Fehlern vorübergehend zurückgestellt hat. Dann kommt HTTP 503 zurück.

Der Healthcheck selbst stellt aber keine DNS-Anfrage. Wenn ich wissen will, ob mein Handy eine brauchbare Antwort bekommt, muss ich den ganzen Weg von außen testen. Dafür würde ich eine bekannte Domain abfragen und die Antwort prüfen. Anschließend würde ich dieselbe Domain testweise sperren und noch mal nachfragen. Genau deshalb eignet sich ein Name, den es sowieso nicht gibt, so schlecht für den zweiten Test.

![Die Statistik zeigt die Zahl der Anfragen, die Cache-Quote, die Antwortzeit und die Zahl der Sperren mit Demodaten.](/assets/posts/ostrich/v0.10.0/statistik.png)

Für die laufende Beobachtung stellt Ostrich unter `/metrics` auf dem Admin-Port Zähler für Prometheus bereit. Mich interessiert vor allem, ob die Fehler beim Upstream zunehmen und wie oft Ostrich noch eine abgelaufene Antwort ausliefern musste. Die Antwortzeiten in der Oberfläche sind Schätzwerte aus Zeitbereichen. Für die Tabellen im ersten Teil habe ich jede Anfrage einzeln gemessen.

## Warum aus den Tagesdateien doch eine Datenbank wurde

Eine komprimierte Datei pro Tag fand ich anfangs völlig ausreichend. Bis ich wissen wollte, wann mein Handy eine bestimmte Domain zuletzt angefragt hat.

Seit dem ersten Release mit SQLite, Version 0.6.0, liegen die Anfragen in `log.db`. Ich kann über die gesamte Aufbewahrungszeit nach Domain, Gerät und Aktion suchen. Profile, Regeln, Geräte und Benutzer liegen getrennt davon in `ostrich.db`.

Für mich ist der Unterschied beim Wiederherstellen ziemlich einfach. Fehlt mir im Log der letzte Dienstag, kann ich damit leben. Fehlen die Geräteschlüssel, darf ich erst mal die Handys neu einrichten.

![Unter Sicherung kann ich unter anderem Profile, Geräte und Nutzer für den Export auswählen.](/assets/posts/ostrich/v0.10.0/sicherung.png)

Für einen Umzug kann ich die Konfiguration exportieren. Das ist praktisch, wenn ich die Geräte mitnehmen will. Das Log und die Zugangsdaten aus der `.env` sind darin allerdings nicht enthalten.

## Einmal kopieren, was soll schon schiefgehen?

Bei meinem ersten Versuch mit `cp` gehörte ein Teil der Dateien `root`. Aufgefallen ist mir das, als die Kopie schon unvollständig war.

Heute verwende ich feste Image-Tags. Wenn ich in der Oberfläche auf „Update“ klicke, lädt ein eigener Dienst erst das neue Image herunter. Dann hält er Ostrich an, sichert das Datenverzeichnis und startet die neue Version. Kommt sie nicht sauber hoch, spielt er die Sicherung zurück und startet wieder das vorherige Image.

Warum ich beim Rollback auch die Daten brauche? Mit Version 0.10.0 ist zum Beispiel die Spracheinstellung pro Benutzer dazugekommen. Dafür habe ich das Datenbankschema geändert. Ostrich 0.9.0 startet mit diesem neueren Schema nicht mehr. Nur das alte Image einzutragen hätte mir also wenig gebracht.

Der Dienst für die Updates läuft in einem eigenen Container mit Zugriff auf den Docker-Socket. Wer das vermeiden möchte, kann das Update auf dem Server über `deploy/update.sh` anstoßen. Das Skript sichert die Konfigurationsdatenbank noch im laufenden Betrieb. Beim Update über die Oberfläche steht Ostrich schon während der Sicherung.

## Mit welchem Konto bin ich gerade angemeldet?

Noch so eine Kleinigkeit, die mir erst im Betrieb aufgefallen ist. Zwei meiner SSO-Konten hatten denselben Anzeigenamen. Ich habe prompt die Rollen verwechselt.

Seit Version 0.7.1 stehen im Menü der Anmeldename und die Rolle. Im Log sehe ich zusätzlich den Anfang der Kennung, die Authentik beim Login übermittelt. Meldet sich dasselbe Konto mit einer anderen Rolle erneut an, beendet Ostrich die älteren Sitzungen mit der bisherigen Rolle.

## Was ich nach einem Update zuerst prüfen würde

Ich würde mir die Versionsnummer ansehen. Und dann nachschauen, welches Image wirklich läuft, ob die Daten nach dem Neustart noch da sind und ob mein Handy über Mobilfunk den Blog aufrufen kann.

Die erste Version lief bei mir am 19. Dezember 2026. Was nach ein paar Wochen im Betrieb noch alles auffällt, wird sich zeigen.

Für den ersten Test muss ich vorher nur daran denken, meinen eigenen Blog wieder von der Blockliste zu nehmen.

## Quellen

- [Ostrich 0.10.0 und die Änderungen seit 0.5.5](/sources.html#ostrich-changelog)
- [Ablauf einer DNS-Anfrage, Cache und Speicherung](/sources.html#ostrich-architektur)
- [Profile und Abgleich mit einem zweiten Server](/sources.html#ostrich-konfiguration)
- [Betrieb, Unbound, Updates und Sicherungen](/sources.html#ostrich-betrieb)
- [Healthchecks und Prometheus-Metriken](/sources.html#ostrich-api)
