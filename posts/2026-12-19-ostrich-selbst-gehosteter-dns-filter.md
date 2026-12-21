---
id: 2026-12-19-ostrich-selbst-gehosteter-dns-filter
version: 1
title: 'Ostrich: Kopf in den Sand, Werbung weg'
cover_title: 'Ostrich, mein eigener DNS-Filter'
cover_subtitle: 'Wie ich mit einem DNS-Filter Rust lerne'
status: publish
date: 2026-12-19T00:00:00.000Z
created_at: 2026-12-19T00:00:00.000Z
updated_at: 2026-12-21T00:00:00.000Z
author: obivan
reviewed_by: pending
category: Self-Hosting
excerpt: >-
  Auf dem Handy wollte ich auch unterwegs Werbung blocken. Jetzt läuft mein
  eigener DNS-Filter bei Hetzner. Bei Cache-Treffern habe ich dort im Median 1,4 ms gemessen.
  Viel interessanter fand ich die Anfragen, die fast eine Sekunde brauchten.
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

Mir ging es anfangs darum, auf dem Handy auch unterwegs Werbung und Tracker zu blockieren. Und ich wollte selbst entscheiden, welche DNS-Anfragen ich protokolliere und wie lange ich die Logs aufhebe.

Dafür hätte ich mir auch Pi-hole ins Heimnetz stellen und mich unterwegs per VPN verbinden können. Warum also der ganze Aufwand?

Ich hatte einfach Lust, mal einen DNS-Server zu bauen. Und Rust wollte ich sowieso lernen.

Das Ergebnis heißt **Ostrich**, auf Deutsch Strauß. Kopf in den Sand, Werbung weg.

Den größten Teil des Rust-Codes hat Claude geschrieben. Ich habe festgelegt, was Ostrich können soll, die Funktionen getestet und Fehler gesucht. Am meisten lerne ich, wenn ich im Code nachvollziehe, warum Ostrich gerade etwas ganz anderes macht, als ich mir vorgestellt habe.

## Wie blocke ich Werbung mit DNS?

Nehmen wir an, ich öffne eine Nachrichtenseite. Mein Handy braucht dafür die IP-Adresse des Servers. Die fragt es über DNS ab. Die Seite lädt noch Bilder nach, bindet Werbung ein und möchte ganz gerne wissen, was ich so anklicke. Dafür kommen schnell ein paar weitere Domains zusammen.

Diese DNS-Anfragen schickt mein Handy an Ostrich. Die Adresse der Nachrichtenseite liefert er mir. Fragt mein Handy nach einer Domain von der Blockliste, antwortet Ostrich in der Standardeinstellung so, als gäbe es die Domain gar nicht. Das heißt im DNS **NXDOMAIN**.

Und wie sieht es mit YouTube-Werbung aus? Wenn das Video und die Werbung über dieselbe Domain kommen, kann ich per DNS nur beides zusammen blocken. Dann ist die Werbung zwar weg, das Video allerdings auch.

## Woher weiß Ostrich, dass die Anfrage von meinem Handy kommt?

Mein Handy und mein MacBook hängen zu Hause im selben WLAN. Über IPv4 sieht mein Server in der Regel für beide Geräte dieselbe öffentliche IP-Adresse. Gehe ich mit dem Handy vor die Tür und wechsle ins Mobilfunknetz, habe ich plötzlich eine andere.

Im Log wollte ich in beiden Fällen einfach `handy` lesen.

Dafür lege ich unter „Geräte“ mein Handy an, gebe ihm den Namen `handy` und wähle ein Profil aus. Ostrich erzeugt dafür einen eigenen Schlüssel. Der bleibt derselbe, egal in welchem Netz ich gerade bin.

*Die [Aufnahmen der Oberfläche](/sources.html#ostrich-ui-tests) stammen aus dem Testlauf von Ostrich 0.13.0. Die Weltkarte weiter unten zeigt eine ältere Demo.*

![Das Gerät „demo“ ist dem Standardprofil zugeordnet. Darunter kann ich ein weiteres Gerät anlegen.](/assets/posts/ostrich/v0.13.0/geraete.png)

Für die Einrichtung bekomme ich einen Link, der sieben Tage gültig ist. Auf dem iPhone kann ich auch den QR-Code scannen und das signierte Konfigurationsprofil installieren. Unter Android trage ich den Hostnamen bei „Privates DNS“ ein.

Bei **DNS over HTTPS (DoH)** steckt der Schlüssel in der Adresse, etwa `https://dns.example.com/dns-query/schluessel`. Bei **DNS over TLS (DoT)** steckt er im Hostnamen, etwa `schluessel.dns.example.com`. Beide Varianten verschlüsseln die DNS-Anfragen auf dem Weg zu Ostrich.

Seit Version 0.12.0 versteht Ostrich auch **DNS over QUIC (DoQ)**. Dafür brauche ich auf dem Handy eine App, die DoQ unterstützt. Die Regeln für mein Gerät bleiben bei allen drei Varianten dieselben.

Beim alten Zugang hatten alle Geräte denselben Schlüssel. Da konnte jeder, der ihn kannte, einfach `handy` oder `macbook` an die Adresse hängen. So ein Name ist im Log nur ein Etikett. Über diesen Zugang gilt immer das Standardprofil.

Wenn ich heute den Schlüssel für mein Handy austausche, muss ich anschließend genau ein Gerät neu einrichten. Mein MacBook kann mir dabei ziemlich egal sein.

## Was habe ich jetzt schon wieder geblockt?

Ich binde eine neue Blockliste ein und plötzlich funktioniert der Login in irgendeiner App auf dem Handy nicht mehr. Und jetzt?

Genau für solche Fälle habe ich mir eine Live-Ansicht ins Log eingebaut. Ich filtere nach `handy` und versuche erneut, mich anzumelden. Die Anfragen laufen direkt vor mir durch. Sehe ich eine Domain, die etwas mit dem Login zu tun haben könnte, gebe ich sie mit einem Klick frei und probiere es noch mal.

![Im Test ist das Log nach geblockten Anfragen des Geräts „demo“ gefiltert. Eine eigene Regel hat www.google.com gesperrt.](/assets/posts/ostrich/v0.13.0/log.png)

Beim Filtern habe ich meinen eigenen Regeln Vorrang vor den Listen gegeben. Eine ausdrückliche Freigabe gewinnt dabei gegen eine Sperre. So kann ich zum Beispiel `example.com` samt allen Subdomains sperren und `login.example.com` trotzdem erlauben.

Ostrich aktualisiert die Blocklisten, zum Beispiel StevenBlack oder OISD small, standardmäßig einmal am Tag. TikTok kann ich im Profil „Kinder“ sperren und im Profil „Standard“ weiter erlauben.

Je nach Profil kann ich auch Domains von DynDNS-Anbietern sperren. Außerdem kann Ostrich verdächtige Domainnamen erkennen, in denen jemand lateinische und kyrillische Buchstaben mischt. Ein kleines „a“ sieht in beiden Schriften gleich aus. Für DNS sind das zwei unterschiedliche Zeichen.

## Was landet im Log und wer darf es lesen?

Für die Fehlersuche will ich möglichst genau sehen, welche Domain ich gerade geblockt habe. Dafür brauche ich aber keine lückenlose Liste aller Anfragen der letzten Monate.

Ostrich kann alle Anfragen protokollieren, nur die geblockten oder gar keine. Wie lange die Einträge bleiben, stelle ich separat ein. In der Voreinstellung landen alle Anfragen für sieben Tage im Log.

![In den Einstellungen sind alle Anfragen und sieben Tage Aufbewahrung ausgewählt. Darunter lässt sich die Weltkarte abschalten.](/assets/posts/ostrich/v0.13.0/einstellungen.png)

Auch bei ausgeschaltetem Log **zählt die Statistik weiter**. In der gemeinsamen Rangliste können zum Beispiel die am häufigsten angefragten Domains auftauchen. Wer gerade welche Domain aufgerufen hat, steht in dieser Liste nicht.

Für Familie und Freunde gibt es eigene Konten. In der Oberfläche sehe ich die einzelnen Anfragen eines normalen Nutzers erst, wenn er sein Log freigibt. Bei Kinderprofilen sehe ich als Admin die protokollierten Anfragen immer.

Da wäre es natürlich ganz praktisch zu wissen, mit welchem Konto ich gerade angemeldet bin. Für die Anmeldung nutze ich Authentik. Zwei meiner Konten hatten denselben Anzeigenamen. Ich habe prompt die Rollen verwechselt.

Seit Version 0.7.1 stehen deshalb Anmeldename und Rolle zusammen im Menü. Melde ich mich über Single Sign-On erneut an und habe inzwischen eine andere Rolle, beendet Ostrich die alten Sitzungen mit der bisherigen Rolle.

## Was bekommt Quad9 noch mit?

Wenn ich diesen Blog aufrufe, prüft Ostrich zuerst meine Regeln für `blog.obivan.org`. Ist die Domain erlaubt, schaut Ostrich im Cache nach. Fehlt die Antwort, braucht er einen DNS-Resolver. Dafür habe ich anfangs Quad9 genommen. Die Anfrage nach meinem Blog kommt in dem Fall also auch bei Quad9 an.

Und wenn die Antwort schon im Cache liegt? Bei häufig genutzten Domains erneuert Ostrich den Eintrag kurz vor Ablauf im Hintergrund. Durch diesen **Prefetch** kann Quad9 also auch dann eine Anfrage bekommen, wenn mein Handy seine Antwort schon hat.

Eine Domain kann sich allerdings hinter einer anderen verstecken. Nehmen wir an, `statistik.example.com` ist ein Alias für `tracker.example.org`. So einen Verweis nennt man im DNS **CNAME**. Auf meiner Blockliste steht nur die zweite Domain.

Deshalb prüft Ostrich auch die Zielnamen in der Antwort. Das funktioniert ebenso bei HTTPS- und SVCB-Einträgen, die unter anderem auf einen anderen Hostnamen verweisen können. In diesem Beispiel hat Quad9 die Anfrage nach `statistik.example.com` schon bekommen, bevor Ostrich den Tracker erkennt.

## Wie schnell ist das Ganze?

Ich habe per DoH 200-mal `example.com` abgefragt. Ostrich hat im Median nach **1,4 ms** geantwortet, NextDNS nach **3,2 ms**. Wenn ich jetzt behaupte, ich hätte mal eben einen schnelleren DNS-Server als NextDNS gebaut, klingt das doch ganz gut, oder?

Ich habe mir allerdings einen kleinen Heimvorteil verschafft. **Der Test lief auf derselben Maschine wie Ostrich.**

Ostrich läuft bei mir auf einem x86_64-Server mit 16 GB RAM bei Hetzner in Falkenstein. Bei einem Cache-Treffer musste die Anfrage an Ostrich die Maschine gar nicht verlassen. Für NextDNS, Cloudflare und Quad9 kam der Weg übers Netz dazu. Wie lange mein Handy unterwegs auf eine Antwort wartet, lässt sich daraus also nicht ablesen.

Gemessen habe ich am 19. Dezember 2026. Für DoH habe ich mit `curl` pro Durchlauf eine HTTP/2-Verbindung offengehalten und die Zeit bis zum ersten Antwortbyte gemessen. Die ersten beiden Anfragen zum Aufwärmen habe ich verworfen. Für alle vier Ziele habe ich dieselben Anfragen verwendet.

### 200-mal dieselbe Domain

Bei Ostrich lag die Antwort für `example.com` schon im Cache. Sortiere ich die 200 Antwortzeiten, ist der **Median** der Mittelwert aus Platz 100 und 101. Die Spalte **p95** zeigt, wie lange 95 % der Anfragen höchstens gebraucht haben.

| DNS over HTTPS | Median | p95 |
| --- | ---: | ---: |
| Ostrich über Caddy | 1,4 ms | 2,0 ms |
| NextDNS (anonym) | 3,2 ms | 3,5 ms |
| Cloudflare (1.1.1.1) | 7,0 ms | 7,6 ms |
| Quad9 | 21,8 ms | 22,5 ms |

Und wie lange braucht Ostrich, um eine Anfrage zu blockieren? Über DoH habe ich dafür **1,7 ms im Median und 2,7 ms beim p95** gemessen. Die Testdomain stand direkt auf der Blockliste. Dafür musste Ostrich bei niemandem nachfragen.

Bei 200 Cache-Treffern über DoT kam Ostrich auf **0,3 ms im Median und 0,4 ms beim p95**. Dafür habe ich mit Python eine TLS-Verbindung offengehalten. Bei DoH nimmt der Webserver Caddy die verschlüsselte Verbindung an und reicht die Anfrage an Ostrich weiter. Bei DoT spricht mein Testclient direkt mit Ostrich. Ich habe also gleichzeitig den Client, das Protokoll und den Weg der Anfrage geändert. Die Differenz kann ich schlecht allein Caddy zuschreiben.

### Was passiert, wenn Ostrich die Antwort noch nicht kennt?

Dafür habe ich 120 verschiedene, häufig aufgerufene Domains abgefragt. Bei Ostrich waren die Einträge noch nicht im Cache. Bei den öffentlichen DNS-Resolvern gehe ich davon aus, dass viele dieser Domains schon im Cache lagen.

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

**997 ms beim p95.** Da kratze ich bei den langsamen Anfragen schon an der Sekunde.

### Wie viele Anfragen schafft Ostrich?

Für den Lasttest habe ich mit einem Python-Prozess auf derselben Maschine mehrere DoT-Verbindungen gleichzeitig geöffnet. Alle Anfragen konnte Ostrich aus dem Cache beantworten.

| Verbindungen | Anfragen/s | Median | p95 |
| ---: | ---: | ---: | ---: |
| 16 | 4.258 | 3,3 ms | 5,0 ms |
| 64 | 3.624 | 13,9 ms | 18,0 ms |
| 256 | 613 | 59 ms | 97 ms |

Mit 16 Verbindungen habe ich also mehr Anfragen pro Sekunde durchbekommen als mit 256. Ab 64 Verbindungen kam mein Python-Client nicht mehr hinterher. Wie viele Anfragen Ostrich maximal schafft, weiß ich nach dem Test also immer noch nicht.

Bei 256 gleichzeitigen DoT-Verbindungen ist unabhängig davon Schluss. Solange alle belegt sind, weist Ostrich weitere Verbindungen ab.

Seit Version 0.9.0 greift zusätzlich das Rate Limiting. Im Schnitt sind standardmäßig 100 Anfragen pro Sekunde je Client-Adresse und je Gerät erlaubt. Das gab es bei meiner Messung am 19. Dezember 2026 noch nicht.

Für meine paar Geräte ist es mir ehrlich gesagt ziemlich egal, ob Ostrich 4.000 oder 40.000 Anfragen pro Sekunde schafft. Wenn ich einen Link antippe, will ich wissen, wie lange die erste Anfrage dauert. Gerade da hilft mir der schnellste Cache wenig, wenn die Adresse noch gar nicht drinsteht. Deshalb lasse ich inzwischen Unbound auf dem Server mitlaufen und vergleiche die Antwortzeiten mit Quad9.

## Was hat der Raspberry Pi damit zu tun?

Auf der Hetzner-Maschine stehen mir 16 GB RAM zur Verfügung. Man muss ja Reserven haben.

Mit Weltkarte und Standortdatenbank lag der Speicherverbrauch **zwischen 212 und 262 MiB**. Unter Last blieb er im selben Bereich wie im Leerlauf. Die CPU-Auslastung lag im Leerlauf bei 0 % und unter Last in der Spitze bei rund 70 % eines einzelnen Kerns.

Beim Entwickeln hatte ich einen Raspberry Pi Zero der ersten Generation mit 512 MB RAM im Hinterkopf. Der ganze Stack inklusive Blocklisten, Cache, Logging und Weboberfläche sollte im Idealfall auch darauf laufen.

DNS-Server und Weboberfläche stecken in einer einzigen ausführbaren Datei. Für die Datenhaltung nutze ich inzwischen SQLite. Einen separaten Datenbankserver brauche ich dafür nicht.

Den damaligen Build für den Pi Zero habe ich im Emulator ausprobiert. Eine Anfrage für die gesperrte Domain `ads.example.com` kam mit `NXDOMAIN` zurück. Wie sich ein echter Pi Zero mit allen Listen unter Last geschlagen hätte, weiß ich damit noch nicht.

Heute gibt es die Images für amd64 und arm64. Ein neuerer Raspberry Pi mit einem 64-Bit-System kommt dafür infrage. Den ersten Pi Zero mit seinem ARMv6-Prozessor habe ich als Zielplattform gestrichen.

## Und dann habe ich noch eine Weltkarte eingebaut

Ich wollte wissen, wo die Server stehen, deren IP-Adressen ich über DNS zurückbekomme. Also habe ich eine GeoIP-Datenbank eingebunden und die ungefähren Standorte auf einer Weltkarte dargestellt. Ob mein Handy anschließend tatsächlich eine Verbindung zu einem der Server aufbaut, sehe ich im DNS-Log nicht.

![Die Weltkarte verbindet Geräte und die geschätzten Standorte der Server aus den DNS-Antworten.](/assets/posts/ostrich/v0.10.0/karte.png)

*Die [Demo aus Version 0.10.0](/sources.html#ostrich-bilder) zeigt, wie die Karte mit Standortdaten aussieht.*

So viel zum Thema „Wie wenig RAM brauche ich eigentlich?“

Die Karte steckt in jedem Image. Wenn ich sie abschalte, liegt die Standortdatenbank auch nicht mehr im Arbeitsspeicher. Wie viel das im laufenden Betrieb ausmacht, habe ich noch nicht gemessen.

Warum ich neben Quad9 noch Unbound betreibe und was beim Update meines eigenen DNS-Servers schiefgehen kann, erzähle ich in [[2026-12-21-ostrich-wenn-der-eigene-dns-server-infrastruktur-wird|Teil zwei über den Betrieb von Ostrich]].

Eigentlich wollte ich nur auf meinem Handy Werbung blocken. Jetzt habe ich einen DNS-Server mit Weltkarte, Profilen und Single Sign-On.

## Quellen

- [Ostrich 0.13.0 auf GitHub, AGPL-3.0 und kommerzielle Lizenz auf Anfrage](/sources.html#ostrich-code)
- [Geräte, Profile und Protokollierung](/sources.html#ostrich-konfiguration)
- [Messprotokoll vom 19. Dezember 2026](/sources.html#ostrich-messwerte)
- [Änderungen an Ostrich bis Version 0.13.0](/sources.html#ostrich-changelog)
