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
  Ich habe mir einen DNS-Filter in Rust geschrieben. Ostrich blockiert Werbung
  und Tracker im WLAN und unterwegs. Für den Betrieb habe ich mich für Hetzner
  entschieden. Beim Entwickeln hatte ich allerdings einen Raspberry Pi Zero
  im Hinterkopf.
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

## Was hat der Raspberry Pi damit zu tun?

Für den Betrieb von Ostrich habe ich mich für eine Maschine bei Hetzner entschieden. Die hat mehr als genug Leistung dafür.

Beim Entwickeln hatte ich allerdings einen Raspberry Pi Zero der ersten Generation mit 512 MB RAM im Hinterkopf. Mich hat gereizt, den ganzen Stack so schlank zu halten, dass er im Idealfall auch darauf läuft. Also inklusive Blocklisten, Cache, Logging und Weboberfläche.

DNS-Server und Weboberfläche habe ich in eine einzige ausführbare Datei gepackt. Das HTML rendere ich direkt in Rust. Fürs Logging reicht mir eine komprimierte Datei pro Tag. Einen separaten Datenbankserver spare ich mir damit auch.

Den Build für den ARMv6-Prozessor des Pi Zero habe ich im Emulator getestet. Für den Test habe ich `ads.example.com` auf die Blockliste gesetzt und die Domain per DNS over HTTPS abgefragt. Ostrich hat wie erwartet mit `NXDOMAIN` geantwortet. Für das anfragende Gerät sieht es damit so aus, als gäbe es die Domain gar nicht.

## Und dann habe ich noch eine Weltkarte eingebaut

Ich wollte wissen, wo die Server stehen, deren IP-Adressen ich über DNS zurückbekomme. Also habe ich eine GeoIP-Datenbank eingebunden und die ungefähren Standorte auf einer Weltkarte dargestellt. Ob mein Handy anschließend tatsächlich eine Verbindung zu einem der Server aufbaut, sehe ich im DNS-Log nicht.

![Weltkarte mit den geschätzten Standorten der Geräte und der aufgelösten IP-Adressen](/assets/posts/ostrich/04-karte.png)

So viel zum Thema „Wie wenig RAM brauche ich eigentlich?“

Die Karte habe ich deshalb optional gemacht. Bei Hetzner habe ich genug Arbeitsspeicher für die GeoIP-Datenbank. Beim Build für den Pi Zero fliegt die komplette Karte schon beim Kompilieren raus.

Eigentlich wollte ich nur auf meinem Handy Werbung blocken. Jetzt habe ich einen DNS-Server mit Weltkarte.

*Als Lizenz für Ostrich habe ich die AGPL-3.0 gewählt. Das Repository ist aktuell noch privat.*
