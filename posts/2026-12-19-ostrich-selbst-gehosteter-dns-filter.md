---
id: 2026-12-19-ostrich-selbst-gehosteter-dns-filter
version: 1
title: 'Ostrich: Kopf in den Sand, Werbung weg'
cover_title: 'Ostrich, mein eigener DNS-Filter'
cover_subtitle: 'Wie ich meinen eigenen DNS-Filter in Rust geschrieben habe'
status: publish
date: 2026-12-19T00:00:00.000Z
created_at: 2026-12-19T00:00:00.000Z
updated_at: 2026-12-19T00:00:00.000Z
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

## Woher weiß Ostrich, dass die Anfrage von meinem Handy kommt?

Mein Handy und mein MacBook hängen zu Hause im selben WLAN. Über IPv4 sieht mein Server in der Regel für beide Geräte dieselbe öffentliche IP-Adresse. Gehe ich mit dem Handy vor die Tür und wechsle ins Mobilfunknetz, habe ich plötzlich eine andere.

Im Log wollte ich in beiden Fällen einfach `handy` lesen.

Deshalb steckt der Gerätename bei Ostrich direkt in der Adresse des DNS-Servers. Je nach Protokoll sieht das etwas anders aus.

- Bei **DNS over HTTPS (DoH)** schickt das Gerät die DNS-Anfrage über eine verschlüsselte HTTP-Verbindung. Den Namen hänge ich hinten an die URL, etwa `https://dns.example.com/dns-query/schluessel/handy`.
- Bei **DNS over TLS (DoT)** schickt das Gerät die DNS-Anfrage direkt über eine TLS-Verbindung. Hier steckt der Name im Hostnamen, etwa `handy--schluessel.dns.example.com`.

`schluessel` ist in beiden Beispielen ein Platzhalter. Für mein MacBook ersetze ich einfach `handy` durch `macbook-ivan`. Sobald die erste Anfrage im Log steht, taucht das Gerät in der Übersicht auf. Vorher anlegen muss ich es nicht.

Die folgenden Screenshots zeigen Demodaten.

![Geräteübersicht mit der Anzahl der DNS-Anfragen und der geblockten Anfragen je Gerät](/assets/posts/ostrich/02-geraete.png)

## Was habe ich jetzt schon wieder geblockt?

Ich binde eine neue Blockliste ein und plötzlich funktioniert der Login in irgendeiner App auf dem Handy nicht mehr. Und jetzt?

Genau für solche Fälle habe ich mir eine Live-Ansicht ins Log eingebaut. Ich filtere nach `handy` und versuche noch mal, mich anzumelden. Die Anfragen laufen direkt vor mir durch. Sehe ich eine Domain, die etwas mit dem Login zu tun haben könnte, gebe ich sie mit einem Klick frei und probiere es noch mal.

Im Screenshot sieht man auch, woher die Sperre kommt. `doubleclick.net` steht auf einer Blockliste. `tiktok.com` habe ich im Beispiel selbst gesperrt.

![Im Log steht bei doubleclick.net als Grund „Liste“ und bei tiktok.com „Regel: blocken“](/assets/posts/ostrich/01-log.png)

Beim Filtern habe ich meinen eigenen Regeln Vorrang vor den Listen gegeben. Eine ausdrückliche Freigabe gewinnt dabei gegen eine Sperre. So kann ich zum Beispiel `example.com` samt allen Subdomains sperren und `login.example.com` trotzdem erlauben.

Die Blocklisten binde ich per URL ein. Im Beispiel sind das StevenBlack und OISD small. Ostrich aktualisiert die Listen standardmäßig einmal am Tag.

![Die Blocklisten von StevenBlack und OISD small mit rund 158.000 aktiven Domains](/assets/posts/ostrich/03-listen.png)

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

### Noch mal mit zufälligen Namen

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

DNS-Server und Weboberfläche habe ich in eine einzige ausführbare Datei gepackt. Das HTML rendere ich direkt in Rust. Fürs Logging reicht mir eine komprimierte Datei pro Tag. Einen separaten Datenbankserver spare ich mir damit auch.

Den Build für den ARMv6-Prozessor des Pi Zero habe ich im Emulator getestet. Für den Test habe ich `ads.example.com` auf die Blockliste gesetzt und die Domain per DNS over HTTPS abgefragt. Ostrich hat wie erwartet mit `NXDOMAIN` geantwortet. Für das anfragende Gerät sieht es damit so aus, als gäbe es die Domain gar nicht.

## Und dann habe ich noch eine Weltkarte eingebaut

Ich wollte wissen, wo die Server stehen, deren IP-Adressen ich über DNS zurückbekomme. Also habe ich eine GeoIP-Datenbank eingebunden und die ungefähren Standorte auf einer Weltkarte dargestellt. Ob mein Handy anschließend tatsächlich eine Verbindung zu einem der Server aufbaut, sehe ich im DNS-Log nicht.

![Weltkarte mit den geschätzten Standorten der Geräte und der aufgelösten IP-Adressen](/assets/posts/ostrich/04-karte.png)

So viel zum Thema „Wie wenig RAM brauche ich eigentlich?“

Bei Hetzner läuft die Karte mit. Beim Build für den Pi Zero fliegt sie schon beim Kompilieren raus. Wie viel Arbeitsspeicher diese Variante auf dem Pi tatsächlich braucht, kann ich aus der Messung in Falkenstein nicht ableiten.

Eigentlich wollte ich nur auf meinem Handy Werbung blocken. Jetzt habe ich einen DNS-Server mit Weltkarte.

*Als Lizenz für Ostrich habe ich die AGPL-3.0 gewählt. Das Repository ist aktuell noch privat.*
