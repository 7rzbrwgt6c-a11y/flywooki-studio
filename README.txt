FLYWOOOKI STUDIO — FSM ADMIN i FSM CLIENT

PUNKTY WEJŚCIA
- FSM ADMIN: /index.html (adres główny repozytorium).
- FSM CLIENT: /client/ (plik client/index.html).
- Nie zastępować głównego index.html stroną sklepu.
- Publikować katalog główny i katalog client/ razem.

PWA
- manifest.webmanifest dotyczy FSM ADMIN.
- client/manifest.webmanifest dotyczy FSM CLIENT.
- Service Worker FSM ADMIN nie może przechwytywać nawigacji do /client/.

ZASADA WYDAŃ
- Aktualny FSM ADMIN znajduje się w głównym index.html.
- Aktualny FSM CLIENT znajduje się w client/index.html, client/styles.css i client/app.js.
- Nie dodawać starych kopii zapasowych jako alternatywnych punktów wejścia.
