---
id: 2026-12-19-ostrich-selbst-gehosteter-dns-filter
version: 1
title: 'Ostrich: Kopf in den Sand, Werbung weg'
cover_title: 'Ostrich, mein eigener DNS-Filter'
cover_subtitle: 'Wie ich Werbung und Tracker auch unterwegs per DNS filtern will'
status: publish
date: 2026-12-19T00:00:00.000Z
created_at: 2026-12-19T00:00:00.000Z
updated_at: 2026-12-19T00:00:00.000Z
author: obivan
reviewed_by: pending
category: Self-Hosting
excerpt: >-
  Ich will auf dem Handy dieselben DNS-Regeln nutzen wie zu Hause im WLAN.
  Dafür baue ich Ostrich in Rust. Laufen wird das Ganze bei Hetzner.
  Mich reizt aber die Frage, ob dafür schon ein Raspberry Pi Zero reicht.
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
cover_alt: 'Eine Hand hält eine vernetzte Kugel mit einem Schutzschild.'
cover_score: 85
cover_credit: by geralt via Pixabay
cover_credit_url: 'https://pixabay.com/illustrations/security-professional-hand-keep-5213398/'
cover_source_url: 'https://pixabay.com/illustrations/security-professional-hand-keep-5213398/'
cover_license: Pixabay Content License
cover_license_url: 'https://pixabay.com/service/license-summary/'
---

Eigentlich hätte ich einfach NextDNS nehmen können.

Ich will auf meinem Handy Werbung und Tracker per DNS blocken, egal ob ich zu Hause im WLAN hänge oder unterwegs im Mobilfunknetz bin. Mit Pi-hole im Heimnetz und einem VPN auf dem Handy wäre das auch machbar.

Warum schreibe ich dann einen eigenen DNS-Filter in Rust?

Ich könnte jetzt schreiben, dass ich selbst entscheiden möchte, welche DNS-Anfragen ich protokolliere und wie lange ich die Logs aufhebe. Stimmt auch. Erklärt aber immer noch nicht, warum ich dafür kein Pi-hole nehme.

Ich hatte einfach Lust, mal einen DNS-Server zu schreiben.

Das Ganze heißt **Ostrich**, auf Deutsch Strauß. Kopf in den Sand, Werbung weg.

## Läuft das auch auf einem Raspberry Pi?

Bei mir wird Ostrich auf einer Maschine bei Hetzner laufen. Die hat mehr als genug Leistung dafür.

Mich reizt aber die Frage, wie wenig Hardware dafür ausreicht. Der Stack samt Blocklisten, Cache, Logging und Weboberfläche soll so schlank bleiben, dass er im Idealfall auf einem Raspberry Pi Zero der ersten Generation mit 512 MB RAM läuft.

DNS-Server und Weboberfläche stecken zusammen in einer einzigen ausführbaren Datei. Das HTML rendere ich direkt in Rust. Fürs Logging reicht mir eine komprimierte Datei pro Tag. Einen separaten Datenbankserver spare ich mir damit auch.

Den ARMv6-Build habe ich im Emulator getestet. Wie viel RAM Ostrich mit meinen Blocklisten auf einem echten Pi Zero braucht, will ich noch messen.

## Woher weiß Ostrich, dass die Anfrage von meinem Handy kommt?

Mein Handy und mein MacBook hängen zu Hause im selben WLAN. Über IPv4 kommen die Anfragen beider Geräte bei meinem Server in der Regel mit derselben öffentlichen IP-Adresse an. Gehe ich mit dem Handy vor die Tür und wechsle ins Mobilfunknetz, habe ich plötzlich eine andere.

Im Log will ich aber in beiden Fällen einfach `handy` lesen.

Also gebe ich den Gerätenamen direkt in der DNS-Konfiguration mit. Bei DNS over HTTPS (DoH) hängt er hinten an der URL, bei DNS over TLS (DoT) steht er im Hostnamen.

- **DoH** `https://dns.example.com/dns-query/schluessel/handy`
- **DoT** `handy--schluessel.dns.example.com`

`schluessel` ist hier ein Platzhalter. Für mein MacBook würde ich bei gleichem Schlüssel einfach `handy` durch `macbook-ivan` ersetzen. Sobald die erste Anfrage im Log steht, taucht das Gerät in der Übersicht auf. Vorher anlegen muss ich es nicht.

Die folgenden Screenshots zeigen Demodaten.

![Geräteübersicht mit der Anzahl der DNS-Anfragen und der geblockten Anfragen je Gerät](/assets/posts/ostrich/02-geraete.png)

## Was habe ich jetzt schon wieder geblockt?

Ich binde eine neue Blockliste ein und plötzlich funktioniert der Login in irgendeiner App auf dem Handy nicht mehr. Und jetzt?

Ich filtere das Log nach `handy` und versuche noch mal, mich anzumelden. Dann sehe ich direkt, welche Domains Ostrich in dem Moment geblockt hat. Die Domain, die ich im Verdacht habe, kann ich mit einem Klick freigeben und den Login erneut testen. Die Blockliste bleibt dabei aktiv.

Im Log sieht man zum Beispiel, dass `doubleclick.net` auf einer Blockliste steht. `tiktok.com` habe ich dagegen über eine eigene Regel gesperrt.

![Im Log steht bei doubleclick.net als Grund „Liste“ und bei tiktok.com „Regel: blocken“](/assets/posts/ostrich/01-log.png)

Meine eigenen Regeln haben Vorrang vor den Listen. Wenn ich beispielsweise `example.com` sperre, gilt das auch für alle Subdomains. Brauche ich für eine App aber `login.example.com`, kann ich genau diese Subdomain wieder erlauben.

Die Blocklisten binde ich per URL ein. Im Beispiel nutze ich StevenBlack und OISD small. Ostrich aktualisiert die Listen standardmäßig einmal am Tag.

![Die Blocklisten von StevenBlack und OISD small mit rund 158.000 aktiven Domains](/assets/posts/ostrich/03-listen.png)

Und wie sieht es mit YouTube-Werbung aus? Wenn das Video und die Werbung über dieselbe Domain kommen, kann ich per DNS nur beides zusammen blocken. Dann ist die Werbung zwar weg, das Video allerdings auch.

## Was passiert mit den erlaubten Anfragen?

Rufe ich diesen Blog auf, schaut Ostrich nach, ob es für `blog.obivan.org` schon eine Antwort im Cache gibt. Falls nicht, fragt Ostrich in der Standardkonfiguration bei Quad9 nach. Auch wenn ich den Filter selbst hoste, bekommt also weiterhin ein externer DNS-Resolver einen Teil der Anfragen mit.

Interessant ist dabei die Reihenfolge. **Ostrich prüft zuerst die Regeln und Blocklisten und schaut erst danach in den Cache.** Sperre ich eine Domain, die Ostrich gerade erst aufgelöst hat, greift die Regel schon bei der nächsten Anfrage, die bei Ostrich ankommt.

Häufig angefragte Einträge kann Ostrich schon kurz vor Ablauf ihrer Gültigkeit im Hintergrund erneuern (*Prefetch*). Ist ein Eintrag gerade abgelaufen, kann Ostrich die alte Antwort noch für eine begrenzte Zeit ausliefern und parallel eine neue anfordern ([Serve Stale](https://www.rfc-editor.org/rfc/rfc8767)).

## Wenn der Tracker einen anderen Namen hat

Angenommen, `statistik.example.com` steht auf keiner meiner Listen. Per CNAME verweist die Domain aber auf `tracker.example.org`. Und die steht auf der Blockliste.

Würde ich nur den Namen prüfen, den mein Handy anfragt, käme der Tracker durch. Deshalb schaut sich Ostrich auch die DNS-Antwort an und blockiert in diesem Fall die Anfrage. Das funktioniert auch bei Zielnamen in HTTPS- und SVCB-Einträgen.

## Und dann habe ich noch eine Weltkarte eingebaut

Ich wollte wissen, wo die Server stehen, deren IP-Adressen ich über DNS zurückbekomme. Die ungefähren Standorte zeigt Ostrich auf einer Karte an. Ob mein Handy anschließend tatsächlich eine Verbindung zu einem der Server aufbaut, sehe ich im DNS-Log nicht.

![Weltkarte mit den geschätzten Standorten der Geräte und der aufgelösten IP-Adressen](/assets/posts/ostrich/04-karte.png)

So viel zum Thema „Wie wenig RAM brauche ich eigentlich?“

Für die Karte brauche ich zusätzlich eine GeoIP-Datenbank. Auf der Maschine bei Hetzner kann ich mir die leisten. Beim Build für den Pi Zero lasse ich die Karte gleich beim Kompilieren weg.

## Einmal WLAN aus, bitte

Sobald Ostrich bei Hetzner läuft, stelle ich als Erstes mein Handy um. Für den Test muss ich nicht mal vor die Tür. Ich rufe diesen Blog im WLAN auf, schalte das WLAN aus und öffne über Mobilfunk eine andere Seite. Im Log sollte bei beiden Anfragen `handy` stehen.

Warum eine andere Seite? Weil ich sonst womöglich erst mal darauf warte, dass mein Handy den DNS-Eintrag für meinen Blog aus dem Cache wirft.

Nach ein paar Wochen im Alltag und dem Test auf dem Pi Zero möchte ich den Quellcode unter der AGPL-3.0 veröffentlichen. Dann könnt ihr Ostrich auch selbst hosten.
