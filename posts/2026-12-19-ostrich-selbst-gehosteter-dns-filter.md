---
id: 2026-12-19-ostrich-selbst-gehosteter-dns-filter
version: 1
title: 'Ostrich: Kopf in den Sand, Werbung weg'
cover_title: 'Ostrich, mein eigener DNS-Filter'
cover_subtitle: >-
  Ein selbst gehosteter Werbe- und Tracker-Filter in Rust, klein genug für einen
  Raspberry Pi Zero
status: publish
date: 2026-12-19T00:00:00.000Z
created_at: 2026-12-19T00:00:00.000Z
updated_at: 2026-12-19T00:00:00.000Z
author: obivan
reviewed_by: pending
category: Self-Hosting
excerpt: >-
  Ein eigener DNS-Filter, der Werbung und Tracker blockiert, das Gerät an der
  Adresse erkennt und auf einem Raspberry Pi Zero laufen soll. Ein Prototyp, und
  was an ihm noch nicht bewiesen ist.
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
cover_query: network cables internet security shield privacy
cover_subject: >-
  network cables and a shield symbol for internet privacy, realistic technical
  photography
cover_avoid: 'readable text, logos, people, bird, animal, dramatic sci-fi effects'
cover_focus: center
cover_provider: pixabay
cover_provider_id: '5213398'
cover_image: /assets/covers/2026-12-19-ostrich-selbst-gehosteter-dns-filter.jpg
cover_alt: >-
  security, professional, hand, keep, secret, security service, technology,
  privacy policy, protect, computer, password, trojan, protection, data theft,
  hacker, data, cyber, code, internet, network, hack, web, virus scanner,
  transformation, digitization, privacy policy, privacy policy, privacy policy,
  privacy policy, privacy policy, hacker, hacker
cover_score: 85
cover_credit: by geralt via Pixabay
cover_credit_url: 'https://pixabay.com/illustrations/security-professional-hand-keep-5213398/'
cover_source_url: 'https://pixabay.com/illustrations/security-professional-hand-keep-5213398/'
cover_license: Pixabay Content License
cover_license_url: 'https://pixabay.com/service/license-summary/'
---

Ich baue einen eigenen DNS-Filter, der Werbung und Tracker blockiert, auf meinem Server läuft und so wenig frisst, dass er auf einem Raspberry Pi Zero der ersten Generation laufen soll. Er heißt Ostrich, zu Deutsch Strauß, wie in „Kopf in den Sand“. Das ist ein Prototyp, kein fertiges Produkt. Hier steht, warum ich ihn baue, was daran anders ist und was ich bisher nicht bewiesen habe.

## Warum nicht einfach NextDNS?

NextDNS funktioniert gut. Ich störe mich an drei Dingen: Ein fremder Dienst sieht jede DNS-Anfrage, die ich stelle. Die kostenlose Stufe ist gedeckelt. Und die Konfiguration lässt sich nicht sauber in Git ablegen.

Selbst gehostete Filter wie Pi-hole sind für ein Heimnetz gedacht. Unterwegs im Mobilfunk helfen sie nur über Umwege. Ich will das Handy auch außerhalb des WLANs schützen und trotzdem die Kontrolle über die Daten behalten. Dazu kommt: Ich will die Software selbst verstehen und selbst weiterentwickeln.

## Die Grundidee: das Gerät steckt in der Adresse

Ostrich läuft als verschlüsselter DNS-Server. Der Prototyp spricht DNS über HTTPS und DNS über TLS. Welches Gerät fragt, steht in der Adresse selbst:

- DNS über HTTPS: `https://dns.example.com/dns-query/handy`
- DNS über TLS: `handy--schluessel.dns.example.com` (Gerätename und ein Schlüssel im Hostnamen)

Im Log sehe ich dadurch pro Gerät, was angefragt und was geblockt wurde, ohne dass auf dem Gerät eine App laufen muss. Die Adresse trage ich pro Gerät einmal ein. Wie genau, hängt vom System ab: Android kennt „Privater DNS“ nur mit einem Hostnamen (also DNS über TLS), iOS braucht ein Konfigurationsprofil für DNS über HTTPS. Beides ist im Prototyp vorhanden, aber noch auf keinem echten Handy erprobt.

Was Ostrich nicht kann: YouTube-Werbung. Die kommt von denselben Servern wie das Video und lässt sich per DNS nicht trennen.

## So sieht es aus

Die Oberfläche hat sechs Seiten plus die optionale Karte. Alle Bilder zeigen Demodaten: vier erfundene Geräte, wenige Dutzend Anfragen und zwei Blocklisten (StevenBlack und OISD small).

Das **Log** zeigt jede Anfrage mit Gerät, Aktion und Grund. Mit einem Klick wird eine Domain erlaubt oder geblockt. Eigene Regeln gehen vor den Listen: Erlauben gewinnt vor Blocken, Blocken vor den Listen.

![Log-Seite mit Anfragen pro Gerät, Aktion und Grund](/assets/posts/ostrich/01-log.png)

Ein **Gerät** ist der letzte Teil der Adresse. Es muss nirgends angelegt werden, die Liste füllt sich aus dem Log.

![Geräte-Seite mit Anfragen und Blockzahlen pro Gerät](/assets/posts/ostrich/02-geraete.png)

Neue **Blocklisten** trägt man per URL ein. Ostrich versteht das Hosts-Format, die AdBlock-Schreibweise `||domain^` und reine Domainlisten und aktualisiert sie alle 24 Stunden.

![Listen-Seite mit zwei Blocklisten und rund 158.000 aktiven Domains](/assets/posts/ostrich/03-listen.png)

Die **Karte** zeigt, wohin die erlaubten Anfragen gehen. Geblockte haben keinen Standort, weil Ostrich sie nicht auflöst. Die Karte lässt sich abschalten, weil die Standortdaten viel Speicher brauchen (geschätzt 100 bis 200 MB, nicht gemessen).

![Weltkarte mit den Zielen der Anfragen](/assets/posts/ostrich/04-karte.png)

## Klein genug für einen Pi Zero

Mein Mindestziel ist ein Raspberry Pi Zero der ersten Generation: ein Kern, 512 MB Arbeitsspeicher. Deshalb gilt überall der einfachere Weg:

- Geschrieben in Rust, ein einziges Programm, kein Datenbankserver.
- Die Oberfläche ist serverseitig erzeugtes HTML, ohne JavaScript-Framework.
- Das Log liegt als Textdatei pro Tag, komprimiert, mit fester Aufbewahrungsdauer. Die Statistik besteht aus Zählern und den häufigsten Domains.
- Die Weltkarte ist optional und lässt sich abschalten.

Stand heute: Rust lässt sich für diesen Prozessor bauen, und ein Test im Emulator lief durch. Auf echter Hardware habe ich es noch nicht laufen lassen. Fällt der Test schlecht aus, ist der Pi Zero 2 W der Plan B.

## Schnell durch Zwischenspeicher

Die Geschwindigkeit hängt vor allem an der Netzwerklatenz zum Server. Ostrich kann das nicht ändern, aber vermeiden, dass Anfragen unnötig warten:

- **Serve-Stale:** Ist ein Eintrag im Zwischenspeicher abgelaufen, liefert Ostrich ihn trotzdem noch aus und erneuert ihn im Hintergrund. Das Verfahren ist in [RFC 8767](https://www.rfc-editor.org/rfc/rfc8767) beschrieben.
- **Prefetch:** Häufig genutzte Einträge werden kurz vor dem Ablauf neu geholt, bevor jemand darauf wartet.

Alles davon ist gebaut, aber bisher nur durch Tests abgedeckt, nicht im Dauerbetrieb auf einem Server oder Handy. Messwerte zur Geschwindigkeit habe ich deshalb noch keine und nenne keine.

## Warum auch HTTPS-Einträge gefiltert werden

Browser fragen neben A und AAAA (die IP-Adressen) zunehmend einen dritten Typ ab, den HTTPS-Eintrag (Typ 65). Er kann auf andere Zielnamen und IP-Hinweise verweisen. Wer nur A und AAAA filtert, lässt einen Seitenausgang offen. Ostrich behandelt Typ 65 deshalb wie die Adresseinträge. Zusätzlich prüft es Antworten auf CNAME-Ketten, die zu geblockten Domains führen, und auf Rebinding, also öffentliche Namen, die auf interne Adressen zeigen.

## Was ich gesucht und nicht gefunden habe

Ich habe geprüft, ob die DNS-Forschung etwas Neues bietet, das ich einbauen sollte. Ergebnis: nichts Revolutionäres.

- Oblivious DoH ([RFC 9230](https://www.rfc-editor.org/rfc/rfc9230)) versteckt, wer fragt. Das hilft gegen fremde Resolver. Bei einem eigenen Server ist es sinnlos, weil ich dem Betreiber schon vertraue.
- Private Informationsabfrage (PIR) ist für diesen Zweck unpraktisch.
- Erkennung von Schadsoftware per Machine Learning ist interessant, gehört aber nicht in den schnellen Pfad. Wenn, dann später und im Hintergrund.

Das Fazit ist unspektakulär: Es kommt auf saubere Umsetzung, gepflegte Listen und wenig Ballast an, nicht auf einen Trick.

## Was als Nächstes kommt

1. Lauftest auf dem echten Pi Zero, mit Messung von Speicher und Antwortzeit.
2. Mehrere Wochen Dauerbetrieb im eigenen Haushalt, bevor ich irgendetwas stabil nenne.
3. Den Quelltext unter AGPL-3.0 veröffentlichen, wenn der Lauftest bestanden ist. Andere sollen Ostrich selbst hosten können. Einen Dienst für Fremde betreibe ich nicht.

Wer mitlesen oder mitbauen will: Ein Veröffentlichungstermin für den Code steht noch nicht fest.
