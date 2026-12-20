---
id: 2026-12-19-ostrich-selbst-gehosteter-dns-filter
version: 1
title: 'Ostrich: Kopf in den Sand, Werbung weg'
cover_title: 'Ostrich, mein eigener DNS-Filter'
cover_subtitle: 'Wie ich meinen eigenen DNS-Filter in Rust geschrieben habe'
status: publish
date: 2026-12-19T00:00:00.000Z
created_at: 2026-12-19T00:00:00.000Z
updated_at: 2026-12-20T00:00:00.000Z
author: obivan
reviewed_by: pending
category: Self-Hosting
excerpt: >-
  Ich habe mir einen DNS-Filter in Rust geschrieben und auf meinem Server bei
  Hetzner gemessen, wie schnell er antwortet. Aus dem Cache waren es über DoH
  im Median 1,4 ms. Interessant wurde es, als ich 120 verschiedene Domains
  abgefragt habe.
tags:
  - Self-Hosting
  - DNS
  - Rust
  - Datenschutz
  - Homelab
search_queries:
  - query: Wie baue ich einen eigenen DNS-Filter für Werbung und Tracker?
    maxRank: 3
  - query: Kann ein selbst gehosteter DNS-Filter auf einem Raspberry Pi Zero laufen?
    maxRank: 3
# Pixabay-Suchvorgaben für ein Ersatzbild. Das aktive Titelbild ist KI-generiert.
cover_query: network cables internet security shield privacy
cover_subject: >-
  network cables and a shield symbol for internet privacy, realistic technical
  photography
cover_avoid: 'readable text, logos, people, bird, animal, dramatic sci-fi effects'
cover_focus: center
cover_provider: openai
cover_image: /assets/covers/2026-12-19-ostrich-selbst-gehosteter-dns-filter.jpg
cover_alt: >-
  Ein Strauß vor einem Netzwerkschrank hat ein orangefarbenes LAN-Kabel
  als Hals und einen RJ45-Stecker als Kopf.
---

Eigentlich hätte ich einfach NextDNS nehmen können.

Stattdessen habe ich mir einen eigenen DNS-Filter in Rust geschrieben. Er heißt **Ostrich**, auf Deutsch Strauß. Kopf in den Sand, Werbung weg.

Mir ging es anfangs darum, auf dem Handy auch unterwegs Werbung und Tracker zu blockieren. Und ich wollte selbst entscheiden, welche DNS-Anfragen ich protokolliere und wie lange ich die Logs aufhebe.

Dafür hätte ich mir auch Pi-hole ins Heimnetz stellen und mich unterwegs per VPN verbinden können. Warum also der ganze Aufwand?

Ich hatte einfach Lust, mal einen DNS-Server zu schreiben.

Ein Hinweis vorab, damit das nicht falsch rüberkommt: Ich kann Rust noch nicht wirklich. Ich will es lernen, und dieses Projekt ist mein Lernprojekt. Gebaut habe ich Ostrich mit Hilfe von Claude, einer KI von Anthropic. Ich habe entschieden, was Ostrich können soll, habe getestet, Fehler gemeldet und Richtungen vorgegeben. Den Rust-Code hat zum großen Teil Claude geschrieben. Ich lese ihn und lerne daran, aber ich würde ihn heute noch nicht allein ohne Hilfe verantworten wollen. Wer den Quelltext liest, sollte das wissen.

## Woher weiß Ostrich, dass die Anfrage von meinem Handy kommt?

Mein Handy und mein MacBook hängen zu Hause im selben WLAN. Über IPv4 sieht mein Server in der Regel für beide Geräte dieselbe öffentliche IP-Adresse. Gehe ich mit dem Handy vor die Tür und wechsle ins Mobilfunknetz, habe ich plötzlich eine andere.

Im Log wollte ich in beiden Fällen einfach `handy` lesen.

Deshalb steckt der Gerätename bei Ostrich direkt in der Adresse des DNS-Servers. Je nach Protokoll sieht das etwas anders aus.

- Bei **DNS over HTTPS (DoH)** schickt das Gerät die DNS-Anfrage über eine verschlüsselte HTTP-Verbindung. Den Namen hänge ich hinten an die URL, etwa `https://dns.example.com/dns-query/schluessel/handy`.
- Bei **DNS over TLS (DoT)** schickt das Gerät die DNS-Anfrage direkt über eine TLS-Verbindung. Hier steckt der Name im Hostnamen, etwa `handy--schluessel.dns.example.com`.

`schluessel` ist in beiden Beispielen ein Platzhalter. Für mein MacBook ersetze ich einfach `handy` durch `macbook-ivan`. Bei diesem gemeinsamen Schlüssel taucht ein Gerät in der Übersicht auf, sobald die erste Anfrage im Log steht. Vorher anlegen muss ich es dort nicht.

Inzwischen gibt es auch die strengere Variante: Jedes Gerät bekommt einen eigenen Schlüssel in der Adresse (`/dns-query/<schlüssel>`). Einen Zugang entziehe ich dann mit einem Klick, ohne die anderen Geräte anzufassen. Den gemeinsamen Schlüssel mit dem Gerätenamen am Ende gibt es weiter als „Altzugang“, und er lässt sich abschalten.

Die folgenden Screenshots zeigen Demodaten aus Version 0.5.3, die Oberfläche hat sich seitdem im Detail geändert.

![Geräteübersicht mit Profil, Anfragen, geblockten Anfragen und geschätzter Datenersparnis je Gerät](/assets/posts/ostrich/02-geraete.png)

## Was habe ich jetzt schon wieder geblockt?

Ich binde eine neue Blockliste ein und plötzlich funktioniert der Login in irgendeiner App auf dem Handy nicht mehr. Und jetzt?

Genau für solche Fälle habe ich mir eine Live-Ansicht ins Log eingebaut. Ich filtere nach `handy` und versuche noch mal, mich anzumelden. Die Anfragen laufen direkt vor mir durch. Sehe ich eine Domain, die etwas mit dem Login zu tun haben könnte, gebe ich sie mit einem Klick frei und probiere es noch mal.

Im Screenshot sieht man auch, woher die Sperre kommt. `adservice.google.com` steht auf einer Blockliste, `tiktok.com` blockt der Dienst-Schalter für TikTok.

![Im Log steht bei adservice.google.com die Demo-Werbeliste als Grund und bei tiktok.com „Dienst: TikTok“](/assets/posts/ostrich/01-log.png)

Beim Filtern habe ich meinen eigenen Regeln Vorrang vor den Listen gegeben. Eine ausdrückliche Freigabe gewinnt dabei gegen eine Sperre. So kann ich zum Beispiel `example.com` samt allen Subdomains sperren und `login.example.com` trotzdem erlauben.

Die Blocklisten binde ich per URL ein, zum Beispiel StevenBlack oder OISD small. Ostrich versteht das Hosts-Format, die AdBlock-Schreibweise und reine Domainlisten und aktualisiert sie standardmäßig einmal am Tag. Daneben gibt es fertige Schalter für Kategorien wie Werbung und Tracker, Erwachsenes oder Glücksspiel.

![Die Listen-Seite mit Schaltern für die Kategorien Werbung und Tracker, Erwachsenes und Glücksspiel](/assets/posts/ostrich/03-listen.png)

Und wie sieht es mit YouTube-Werbung aus? Wenn das Video und die Werbung über dieselbe Domain kommen, kann ich per DNS nur beides zusammen blocken. Dann ist die Werbung zwar weg, das Video allerdings auch.

## Erst filtern oder erst im Cache nachschauen?

Angenommen, ich rufe diesen Blog auf. Ostrich fragt beim DNS-Resolver nach der IP-Adresse von `blog.obivan.org` und legt die Antwort im Cache ab. Als Resolver habe ich Quad9 voreingestellt. Quad9 bekommt also auch bei meinem selbst gehosteten Filter einen Teil der Anfragen mit.

Jetzt sperre ich meinen eigenen Blog. Was passiert bei der nächsten Anfrage?

Wenn ich zuerst im Cache nachschaue und die gespeicherte Antwort direkt zurückgebe, kann ich mir die Sperre erst mal sparen. Die IP-Adresse habe ich ja noch.

Deshalb habe ich den Filter vor den Cache gesetzt. **Ostrich prüft zuerst die Regeln und Blocklisten und schaut erst danach in den Cache.** Die Sperre greift damit bei der nächsten Anfrage, die bei Ostrich ankommt. Wie lange mein Browser die Adresse selbst noch kennt, ist eine andere Geschichte.

Häufig angefragte Einträge erneuert Ostrich schon kurz vor Ablauf im Hintergrund. Das nennt sich *Prefetch*. Ist ein Eintrag bereits abgelaufen, kann Ostrich noch eine Zeit lang die alte Antwort liefern und parallel eine neue anfordern. Das Verfahren heißt [Serve Stale](https://www.rfc-editor.org/rfc/rfc8767).

## Wenn der Tracker einen anderen Namen hat

`statistik.example.com` steht auf keiner meiner Blocklisten. Der Name ist aber nur ein Alias für `tracker.example.org`. Genau so einen Verweis kann man im DNS mit einem **CNAME** hinterlegen.

Wenn ich jetzt nur den Namen prüfe, den mein Handy anfragt, kommt der Tracker durch. Dabei steht `tracker.example.org` auf meiner Blockliste.

Ich habe die Prüfung deshalb auf die DNS-Antwort ausgeweitet. Ostrich prüft auch die Zielnamen in der Antwort und blockiert die Anfrage in diesem Fall. Das gilt ebenfalls für HTTPS- und SVCB-Einträge. Darüber kann ein Dienst dem Browser unter anderem mitteilen, unter welchem anderen Hostnamen er erreichbar ist.

## Wie schnell ist das Ganze?

Ich habe per DoH 200-mal `example.com` abgefragt. Ostrich hat im Median nach **1,4 ms** geantwortet, NextDNS nach **3,2 ms**. Wenn ich jetzt behaupte, ich hätte mal eben einen schnelleren DNS-Server als NextDNS geschrieben, klingt das doch ganz gut, oder?

Ich habe mir allerdings einen kleinen Heimvorteil verschafft. **Der Test lief auf derselben Maschine wie Ostrich.**

Das Ganze läuft bei mir auf einem x86_64-Server mit 16 GB RAM bei Hetzner in Falkenstein. Bei einem Cache-Treffer musste die Anfrage an Ostrich die Maschine gar nicht verlassen. Für NextDNS, Cloudflare und Quad9 kam der Weg übers Netz dazu. Wie lange mein Handy unterwegs auf eine Antwort wartet, lässt sich daraus also nicht ablesen.

Gemessen habe ich am 19. Dezember 2026. Für DoH habe ich mit `curl` pro Durchlauf eine HTTP/2-Verbindung offengehalten und die Zeit bis zum ersten Antwortbyte gemessen. Die ersten beiden Anfragen zum Aufwärmen habe ich verworfen. Für alle vier Ziele habe ich dieselben Anfragen verwendet.

### 200-mal dieselbe Domain

Jeder der vier DNS-Server hat die 200 Anfragen für `example.com` bekommen. Bei Ostrich lag die Antwort schon im Cache. Der Median ist der mittlere Wert, wenn ich alle Zeiten der Größe nach sortiere. In der Spalte **p95** steht die Zeit, die 95 % der Anfragen höchstens gebraucht haben.

| DNS over HTTPS | Median | p95 |
| --- | ---: | ---: |
| Ostrich über Caddy | 1,4 ms | 2,0 ms |
| NextDNS (anonym) | 3,2 ms | 3,5 ms |
| Cloudflare (1.1.1.1) | 7,0 ms | 7,6 ms |
| Quad9 | 21,8 ms | 22,5 ms |

Und wie lange braucht Ostrich, um eine Anfrage zu blockieren? Über DoH habe ich dafür **1,7 ms im Median und 2,7 ms beim p95** gemessen. Die Antwort gibt Ostrich direkt zurück. Quad9 bekommt von dieser Anfrage nichts mit.

Bei 200 Cache-Treffern über DoT kam Ostrich auf **0,3 ms im Median und 0,4 ms beim p95**. Dafür habe ich mit Python eine TLS-Verbindung offengehalten. Bei DoH nimmt der Webserver Caddy die verschlüsselte Verbindung an und reicht die Anfrage an Ostrich weiter. Bei DoT spricht mein Testclient direkt mit Ostrich. Ich habe also gleichzeitig den Client, das Protokoll und den Weg der Anfrage geändert. Die Differenz kann ich schlecht allein Caddy zuschreiben.

### Was passiert, wenn Ostrich die Antwort noch nicht kennt?

Dafür habe ich 120 verschiedene, häufig aufgerufene Domains abgefragt. Bei Ostrich waren die Einträge noch nicht im Cache, bei den öffentlichen Resolvern waren sie bereits zwischengespeichert.

| DNS over HTTPS | Median | p95 |
| --- | ---: | ---: |
| Ostrich mit Quad9 | 102,8 ms | 830 ms |
| Quad9 direkt | 159,0 ms | 711 ms |
| Cloudflare | 7,8 ms | 11,1 ms |
| NextDNS | 7,7 ms | 23,2 ms |

Ausgerechnet die Anfrage über Ostrich war im Median schneller als die direkte Anfrage an Quad9. Dabei fragt Ostrich selbst bei Quad9 nach. Beim p95 dreht sich das Verhältnis schon wieder um. Die Werte stammen aus getrennten Durchläufen. Wenn ich die beiden Mediane voneinander abziehe, erfahre ich also wenig darüber, wie viel Zeit mich der Filter kostet.

### 200 zufällige DNS-Namen

Im nächsten Durchlauf habe ich bei jedem der vier DNS-Server dieselben 200 zufällig erzeugten Namen unter `example.com` abgefragt. Damit wollte ich die Chance möglichst klein halten, dass einer der Resolver genau diesen Namen schon im Cache hat.

| DNS over HTTPS | Median | p95 |
| --- | ---: | ---: |
| Ostrich mit Quad9 | 117 ms | 997 ms |
| Quad9 direkt | 63 ms | 1.057 ms |
| Cloudflare | 13 ms | 16 ms |
| NextDNS | 19 ms | 20 ms |

Die **997 ms beim p95** finde ich für mein Setup deutlich interessanter als die 1,4 ms aus dem ersten Test. Bei den langsamen Anfragen kratzt Ostrich hier schon an der Sekunde. Da würde ich als Erstes Quad9 in der Konfiguration gegen einen anderen Resolver tauschen und denselben Test wiederholen.

### Wie viele Anfragen schafft Ostrich?

Für den Lasttest habe ich mit einem Python-Prozess auf derselben Maschine mehrere DoT-Verbindungen gleichzeitig geöffnet. Alle Anfragen konnte Ostrich aus dem Cache beantworten.

| Verbindungen | Anfragen/s | Median | p95 |
| ---: | ---: | ---: | ---: |
| 16 | 4.258 | 3,3 ms | 5,0 ms |
| 64 | 3.624 | 13,9 ms | 18,0 ms |
| 256 | 613 | 59 ms | 97 ms |

Mit 16 Verbindungen habe ich also mehr Anfragen pro Sekunde durchbekommen als mit 256. Ab 64 Verbindungen kam mein Python-Client nicht mehr hinterher. Wie viele Anfragen Ostrich maximal schafft, weiß ich nach dem Test also immer noch nicht.

Eine Grenze habe ich selbst eingebaut. Ostrich nimmt maximal 256 gleichzeitige DoT-Verbindungen an. Solange alle belegt sind, weist Ostrich weitere Verbindungen ab.

## Was hat der Raspberry Pi damit zu tun?

Die 16 GB RAM bei Hetzner brauche ich für meinen DNS-Filter sicher nicht. Aber wie viel braucht er denn jetzt wirklich?

**Mit Weltkarte und Standortdatenbank lag der Speicherverbrauch zwischen 212 und 262 MiB.** Unter Last blieb er im selben Bereich wie im Leerlauf. Die CPU-Auslastung lag im Leerlauf bei 0 % und unter Last in der Spitze bei rund 70 % eines einzelnen Kerns.

Beim Entwickeln hatte ich einen Raspberry Pi Zero der ersten Generation mit 512 MB RAM im Hinterkopf. Der ganze Stack inklusive Blocklisten, Cache, Logging und Weboberfläche sollte im Idealfall auch darauf laufen.

DNS-Server und Weboberfläche habe ich in eine einzige ausführbare Datei gepackt. Das HTML rendere ich direkt in Rust. Fürs Logging hatte ich anfangs eine komprimierte Datei pro Tag, inzwischen ist es SQLite. Einen separaten Datenbankserver brauche ich trotzdem nicht. Warum ich umgestiegen bin, steht weiter unten.

Den Build für den ARMv6-Prozessor des Pi Zero habe ich damals im Emulator getestet. Für den Test habe ich `ads.example.com` auf die Blockliste gesetzt und die Domain per DNS over HTTPS abgefragt. Ostrich hat wie erwartet mit `NXDOMAIN` geantwortet. Für das anfragende Gerät sieht es damit so aus, als gäbe es die Domain gar nicht.

Das ist inzwischen überholt: Der Pi Zero ist keine Zielplattform mehr. Ostrich gibt es als Image für amd64 und arm64, und die Karte ist immer enthalten.

## Und dann habe ich noch eine Weltkarte eingebaut

Ich wollte wissen, wo die Server stehen, deren IP-Adressen ich über DNS zurückbekomme. Also habe ich eine GeoIP-Datenbank eingebunden und die ungefähren Standorte auf einer Weltkarte dargestellt. Ob mein Handy anschließend tatsächlich eine Verbindung zu einem der Server aufbaut, sehe ich im DNS-Log nicht.

![Weltkarte mit den geschätzten Standorten der Geräte und der aufgelösten IP-Adressen](/assets/posts/ostrich/04-karte.png)

So viel zum Thema „Wie wenig RAM brauche ich eigentlich?“

Die Karte ist optional und lässt sich ein- und ausschalten. Ist sie aus, liegt die Standortdatenbank nicht im Speicher, und der Reiter verschwindet. Wie viel Arbeitsspeicher Ostrich ohne Karte braucht, habe ich nicht gemessen.

## Und dann kam noch mehr dazu

Aus „ein Gerät, eine Liste“ ist danach mehr geworden, als ich anfangs vorhatte:

- **Profile:** Ein Profil bündelt Regeln, Listen, Dienste, Sichere Suche und Zeitpläne. Jedes Gerät gehört zu genau einem Profil. Das Profil „Kinder“ sperrt zum Beispiel TikTok, „Standard“ nicht. Beim Anlegen gibt es Vorlagen wie „Nur Werbung“, „Streng“, „Kind“ und „Fokus (Arbeit)“.
- **Dienste und Zeitpläne:** 18 Dienste lassen sich mit einem Schalter sperren, auf Wunsch nur zu bestimmten Zeiten.
- **Sicherheit:** Neu registrierte Domains, DynDNS-Anbieter und einige Missbrauchs-Endungen lassen sich blocken.
- **Mehrere Nutzer:** Familie oder Freunde bekommen ein eigenes Login mit eigenen Profilen. Ich sehe von ihnen nur Zähler, außer sie geben das Log frei. Dazu kommt Anmeldung per SSO (OpenID Connect), bei mir mit Authentik.
- **Unbound:** Ein lokaler rekursiver Resolver läuft als Begleitdienst mit. Ostrich vergleicht ihn mit dem aktiven Upstream und empfiehlt das Umschalten, wenn er warm ist. Umgeschaltet wird nur auf Knopfdruck.
- **Ersparnis:** Die Statistik schätzt, wie viele Daten die geblockten Anfragen gespart haben. Das ist eine Schätzung, keine Messung.
- **Export und Import:** Die Konfiguration lässt sich als Datei sichern und auf einem anderen Server wieder einspielen.

![Die Profil-Seite mit den Profilen Standard, Kinder und weiteren](/assets/posts/ostrich/05-profile.png)

## Wo ich falsch abgebogen bin

Das war kein gerader Weg. Ein paar Stellen, an denen ich umkehren musste:

- **Erst Go, dann Rust.** Zuerst wollte ich Go nehmen. Dann habe ich mich für Rust entschieden, und alles, was vorher zu Go gesagt war, galt nicht mehr. Das war eine Entscheidung vor dem ersten Code. Mitten im Projekt wäre sie teuer geworden.
- **Der Umfang hat gependelt.** Erst sollte es eine Lösung für Familie und mehrere Mandanten werden. Dann habe ich auf „nur ich“ zusammengestrichen. Jetzt gibt es doch Nutzer, Rollen und SSO. Der Umweg war nicht umsonst, denn ich hatte die Datenbasis schon so angelegt, dass Nutzer später passen. Gespart habe ich mir die Zeit zwischendurch trotzdem nicht ganz.
- **Pi Zero und Mikrocontroller.** Mein Ziel war anfangs, dass es notfalls auf einem winzigen Gerät läuft. Den Mikrocontroller habe ich früh verworfen, weil Blocklisten und TLS dafür zu viel brauchen. Den Pi Zero habe ich länger mitgeschleppt und erst später gestrichen.
- **Das Mockup war zu streng.** Ich wollte die Oberfläche streng in zwei Farben. Auf dem Bildschirm wirkte das unruhig, mir fehlten Grautöne. Jetzt gibt es Abstufungen.
- **Admin-Oberfläche erst hinter Cloudflare Access.** Ich hatte sie zuerst dahinter versteckt und das später wieder abgebaut. Stattdessen sichert Ostrich die Oberfläche selbst, unter anderem mit einer Login-Sperre.
- **YouTube-Werbung.** Ich habe zu lange gehofft, dass sich auch die Werbung bei YouTube per DNS blocken lässt. Geht nicht: Die Werbung kommt von denselben Domains wie die Videos, und oft steckt sie direkt im Videostrom. Sperre ich die Domain, ist das Video weg. Meine Antwort darauf war ein Proxy, der den verschlüsselten Verkehr aufbricht. Die Prüfung hat mir davon abgeraten: Die iOS-App könnte die Zertifikate fest hinterlegt haben, und wenn die Werbung im Videostrom steckt, nützt auch der Proxy nichts. Erst ein Selbsttest soll zeigen, ob sich der Aufwand lohnt. Bis dahin liegt das Vorhaben auf Eis, und mein Fehler war, die Grenze von DNS nicht ernst genug zu nehmen.
- **Der Weg zu Unbound.** Gestartet bin ich mit Quad9 als Upstream, weil es sicher ist. Der Preis war die Wartezeit bei Anfragen, die nicht im Cache liegen: grob 100 ms, später auch deutlich mehr. Ich habe das erst mit Cache, Serve-Stale, Prefetch und einem Vorwärmen der häufigsten Domains abgefedert. Dann kam ein Ausweich-Upstream dazu, danach die Wahl des Upstreams pro Profil. Zum Schluss habe ich Unbound als lokalen Begleitdienst eingebaut (nur auf dem eigenen Rechner erreichbar). Ostrich schaut sich im eigenen Traffic an, ob Unbound warm genug ist, und empfiehlt dann das Umschalten. Ich hätte früher fragen sollen, ob ich überhaupt einen fremden Upstream brauche, statt zuerst um die Langsamkeit herumzubauen.
- **Logs als Dateien.** Zustand in einer Datei und Logs als Tagesdateien klangen schlank. Sobald ich im Log suchen wollte, war das zu wenig. Seit 0.6.0 liegt beides in SQLite, die Log-Seite durchsucht das ganze gespeicherte Log.

Dazu kamen Fehler im Betrieb, und die waren lehrreicher als die Planänderungen:

- **Der Server lief auf einem ungeprüften Stand.** Der Server hat das Image mit dem Tag `:main` gezogen. Dadurch lief eine Version, die sich als 0.5.5 meldete, aber die SQLite-Umstellung noch gar nicht enthielt. Seitdem gibt es feste Versions-Tags, und aktualisiert wird nur auf Klick.
- **Direkt auf `main` gepusht.** Das war am Anfang bequem und hat später Ärger gemacht. Heute geht jede Änderung über einen eigenen Branch und einen Pull Request, den ich per Squash mergen.
- **Merge-Konflikte bei parallelen Pull Requests.** Wenn mehrere Änderungen gleichzeitig laufen, geraten sie sich bei Dateien in die Quere, die jeder anfasst, vor allem beim Changelog und bei der Admin-Seite. Das kostet jedes Mal Zeit.
- **Die Sicherung per `cp` scheiterte.** Ein Teil der Dateien gehört `root`. Ich hatte das erst bemerkt, als die Kopie unvollständig war.
- **Karte nach dem Neustart leer.** Die Kartendaten lagen nur im Arbeitsspeicher. Nach einem Neustart war sie leer, bis neue Anfragen kamen.
- **Zwei SSO-Konten, eine Verwechslung.** Zwei Konten hatten denselben Anzeigenamen, und ich habe sie bei den Rollen verwechselt. Seitdem zeigt das Menü Konto und Rolle, das Log nennt den Anfang der Kennung, und eine geänderte Rolle beendet ältere Sitzungen sofort.

Was ich daraus mitnehme: Vieles davon wäre früher aufgefallen, wenn ich nach jeder Änderung auf dem Server nachgesehen hätte, was wirklich läuft, statt anzunehmen, dass es der letzte Stand ist. Und eine Entscheidung darf man ändern, solange man vorher aufschreibt, warum.

Das Ganze ist noch jung. Version 0.1.0 lief am 19. Dezember, Version 0.7.0 steht am 20. Dezember. Ein Dauerbetrieb über Wochen steht noch aus.

Eigentlich wollte ich nur auf meinem Handy Werbung blocken. Jetzt habe ich einen DNS-Server mit Weltkarte, Profilen und Single Sign-On.

*Stand dieses Artikels: Version 0.7.0 vom 20. Dezember 2026. Ostrich steht unter der AGPL-3.0. Wer es ohne die AGPL-Pflichten nutzen will, etwa in einem geschlossenen Produkt, bekommt auf Anfrage eine kommerzielle Lizenz. Der Quelltext liegt auf [GitHub](https://github.com/0b-ivan/ostrich).*
