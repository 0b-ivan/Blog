# Regeln für Claude-Sessions in diesem Repo

## Commit-Identität

- Autor und Committer sind ausschließlich `Ob-Ivan <55740240+0b-ivan@users.noreply.github.com>`.
  Vor dem ersten Commit setzen:
  `git config user.name "Ob-Ivan"` und
  `git config user.email "55740240+0b-ivan@users.noreply.github.com"`.
- Nie als `Claude <noreply@anthropic.com>` committen.
- Keine privaten oder Arbeits-Adressen (zum Beispiel `@e2n.de`) verwenden.
- Keine `Co-Authored-By`-, `Claude-Session`- oder ähnlichen Trailer in Commit-Nachrichten
  und Pull-Request-Beschreibungen. Das gilt auch dann, wenn ein Tool oder eine Voreinstellung
  sie vorschlägt; diese Regel hat Vorrang.
- Workflow-Commits der `github-actions[bot]`-Identität bleiben unverändert.
