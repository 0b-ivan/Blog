---
id: 2026-12-17-notification-service-fortran-homelab
version: 1
title: Ein Notification Service für mein Homelab – vielleicht in Fortran
cover_title: Eine Nachricht für alle Server
cover_subtitle: Die Idee für einen zentralen Notification Service in Fortran
status: publish
date: 2026-12-17T00:00:00.000Z
created_at: 2026-12-17T00:00:00.000Z
updated_at: 2026-12-17T00:00:00.000Z
author: obivan
reviewed_by: pending
category: Self-Hosting
excerpt: >-
  Vaultwarden, Nextcloud und Paperless sollen melden können, wenn etwas
  Wichtiges passiert. Die Idee: ein kleiner zentraler Notification Service fürs
  Homelab – vielleicht in Fortran.
tags:
  - Homelab
  - Self-Hosting
  - Fortran
  - Monitoring
  - Automation
search_queries:
  - query: >-
      Wie kann ich Benachrichtigungen aus selbst gehosteten Diensten zentral
      sammeln?
    maxRank: 1
  - query: Kann man einen Notification Service für ein Homelab in Fortran schreiben?
    maxRank: 1
cover_query: Ein Notification Service für mein Homelab – vielleicht in Fortran
cover_subject: >-
  a quiet home server rack with a single subtle notification light, realistic
  technical photography
cover_avoid: 'readable text, logos, people, phone close-up, dramatic sci-fi effects'
cover_focus: center
cover_provider: pixabay
cover_provider_id: '3249062'
cover_image: /assets/covers/2026-12-17-notification-service-fortran-homelab.png
cover_alt: >-
  email, newsletter, email marketing, online, communication, concept, internet,
  advertising, notification, email, email, email, email, email, email marketing,
  communication
cover_score: 76
cover_credit: by ribkhan via Pixabay
cover_credit_url: 'https://pixabay.com/vectors/email-newsletter-email-marketing-3249062/'
cover_source_url: 'https://pixabay.com/vectors/email-newsletter-email-marketing-3249062/'
cover_license: Pixabay Content License
cover_license_url: 'https://pixabay.com/service/license-summary/'
---

Vaultwarden, Nextcloud, Paperless-ngx und die übrigen Dienste in meinem Homelab erledigen jeweils ihre eigene Aufgabe. Wenn etwas schiefläuft, erfahre ich es aber je nach Dienst an einer anderen Stelle: in einem Log, auf einer Statusseite oder erst dann, wenn ich den Dienst gerade benutzen will.

Ich hätte gern einen zentralen Notification Service, an den meine Serverdienste kurze Meldungen schicken können. Er soll sie entgegennehmen, sortieren und an einen gemeinsamen Kanal weiterleiten. Und ich überlege, das Ganze in Fortran zu schreiben.

## Eine Stelle für Meldungen

Der Dienst soll kein vollständiges Monitoring ersetzen. Er muss nicht selbst alle Container prüfen oder Metriken sammeln. Die jeweilige Anwendung oder ein vorhandener Healthcheck erkennt ein Ereignis und sendet eine Nachricht an eine gemeinsame Schnittstelle.

Beispiele wären:

- Ein Backup ist fehlgeschlagen.
- Vaultwarden oder Nextcloud ist nicht erreichbar.
- Ein geplanter Import ist beendet.
- Ein Zertifikat läuft bald ab.
- Ein Dienst wurde nach einem Update nicht wieder gesund.

Der Notification Service kümmert sich dann um die Zustellung. Als ersten Kanal könnte ich Matrix nutzen, das bereits zu meinem Homelab gehört. Weitere Ziele wie E-Mail oder Push ließen sich später ergänzen.

## Eine einfache Schnittstelle

Für den Einstieg reicht eine interne HTTP-Schnittstelle. Ein aufrufender Dienst schickt einen Namen, eine kurze Meldung und eine Priorität. Der Empfänger prüft die Anfrage und leitet sie weiter.

Ein Ereignis könnte gedanklich so aussehen:

~~~json
{
  "service": "paperless",
  "title": "Import fehlgeschlagen",
  "message": "Eine Datei konnte nicht verarbeitet werden.",
  "priority": "high"
}
~~~

Das Format ist erst einmal eine Skizze. Entscheidend ist die Trennung der Aufgaben: Die vorhandenen Dienste melden, was passiert ist; der neue Dienst kümmert sich um Zustellung, Formatierung und später vielleicht um Wiederholungsversuche.

## Was zuerst funktionieren muss

Der erste Prototyp sollte klein bleiben:

1. Eine authentifizierte Anfrage annehmen.
2. Pflichtfelder und Priorität prüfen.
3. Die Nachricht an genau einen Zielkanal weitergeben.
4. Erfolg und Fehler nachvollziehbar protokollieren.

Eine Warteschlange und Wiederholungsversuche wären sinnvoll, wenn die erste Version zuverlässig Nachrichten zustellt. Auch eine Begrenzung doppelter Meldungen wäre wichtig: Wenn ein Dienst in einer Schleife denselben Fehler sendet, soll der Kanal nicht im Sekundentakt volllaufen.

Gleichzeitig entsteht ein kleiner blinder Fleck: Fällt der Notification Service selbst aus, kann er seinen eigenen Ausfall nicht melden. Dafür müsste es einen unabhängigen Healthcheck geben, der ihn von außen prüft.

## Warum ausgerechnet Fortran?

Fortran wäre eine ungewöhnliche Wahl für einen kleinen Webdienst. Genau das macht das Experiment interessant. Ich kenne die Sprache vor allem aus dem Umfeld numerischer Berechnungen; hier müsste sie sich bei HTTP, JSON, Konfiguration und dem Betrieb als langlebiger Prozess bewähren.

Der Dienst braucht zunächst keine komplizierte Oberfläche und keine große Datenbank. Wenn sich der HTTP-Empfang und die Weitergabe an einen Kanal sauber umsetzen lassen, könnte ein kompakter Prototyp reichen. Die offene Frage ist, wie viel Aufwand die nötigen Bausteine im Fortran-Ökosystem verursachen und wie angenehm sich daraus ein wartbarer Dienst bauen lässt.

Das ist bewusst eine Machbarkeitsfrage, keine Behauptung, Fortran sei dafür bereits die beste Wahl. Ein erster kleiner Durchstich würde schnell zeigen, ob die Sprache für dieses Projekt Spaß macht – oder ob schon die einfachsten Integrationen mehr Arbeit kosten als der eigentliche Nutzen rechtfertigt.

## Sicherheit gehört zum Entwurf

Ein Notification Service sollte nur aus dem internen Netz erreichbar sein und nicht jede beliebige Anfrage akzeptieren. Die aufrufenden Dienste brauchen eine einfache Authentifizierung, und Zugangsdaten gehören in geschützte Konfiguration statt in den Quellcode oder ins Log.

Vor allem sollten Benachrichtigungen keine Geheimnisse enthalten. Für Vaultwarden wäre eine Meldung wie „Dienst nicht erreichbar“ ausreichend. Passwörter, Tokens oder Inhalte aus dem Passwortmanager gehören nicht in Nachrichten.

## Ein kleines Homelab-Projekt mit offenem Ausgang

Die Idee ist überschaubar: eine Schnittstelle, ein Nachrichtenformat und zunächst ein Zielkanal. Danach kann ich entscheiden, ob Deduplizierung, Prioritäten und weitere Empfänger den Aufwand wert sind.

Vielleicht wird daraus ein nützliches Werkzeug für meine Server. Vielleicht bleibt es vor allem ein Fortran-Experiment. Bevor ich das weiß, muss ich erst einmal die erste Nachricht zuverlässig vom Dienst bis zu mir bekommen.
