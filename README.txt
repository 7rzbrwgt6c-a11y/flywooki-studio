FLYWOOOKI STUDIO — aktualna wersja aplikacji

PUNKT WEJŚCIA
- Aktualna aplikacja jest udostępniana wyłącznie przez index.html.
- Nie należy uruchamiać plików kopii ani starszych prototypów.
- Historyczne wersje zostały usunięte z bieżącego drzewa publikacji; pozostają dostępne w historii Git.

PWA
- manifest.webmanifest definiuje instalację aplikacji.
- sw.js aktualizuje pamięć podręczną powłoki aplikacji i preferuje pobranie bieżącego index.html z sieci.
- Po wdrożeniu nowej wersji przeglądarka powinna pobrać aktualny Service Worker. Przy problemach z odświeżeniem należy zamknąć i ponownie uruchomić aplikację lub odświeżyć ją w przeglądarce.

ZASADA WYDAŃ
- Do publikacji używaj wyłącznie głównego index.html wraz z zasobami wskazanymi przez aplikację.
- Nie dodawaj plików typu index-*_backup.html ani alternatywnych plików index*.html do katalogu publikacji.
