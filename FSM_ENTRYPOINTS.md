# FSM — dwa niezależne wejścia

GitHub Pages publikuje zawartość katalogu głównego repozytorium z gałęzi `main`.

## FSM ADMIN
- Adres: https://7rzbrwgt6c-a11y.github.io/flywooki-studio/
- Plik wejściowy: `/index.html`.
- Jest to dotychczasowy panel magazynowy i administracyjny.
- Dostęp do funkcji administracyjnych wymaga istniejącej autoryzacji FSM / Supabase Auth.

## FSM CLIENT
- Adres: https://7rzbrwgt6c-a11y.github.io/flywooki-studio/client/
- Plik wejściowy: `/client/index.html`.
- Osobne pliki: `client/index.html`, `client/styles.css`, `client/app.js`.
- Link „PODGLĄD STRONY” w menu bocznym FSM ADMIN otwiera sklep w nowej karcie.
- Katalog klienta nie ładuje interfejsu magazynowego FSM ADMIN.

## Zasady routingu i publikacji
- Główne `index.html` pozostaje punktem wejścia FSM ADMIN.
- Katalog `client/` zawiera własny `index.html`; GitHub Pages obsługuje go jako adres zakończony `/client/`.
- Nie przekierowywać żądań `/client/` do głównego `index.html`.
- Service Worker FSM ADMIN nie przechwytuje nawigacji do `/client/`.
- Publikacja musi obejmować jednocześnie katalog główny oraz katalog `client/` z jego plikami.

## Ważne — stan demonstracyjny
Aktualny widok FSM CLIENT jest prototypem prezentacyjnym. Produkty i ceny w `client/app.js` są danymi demonstracyjnymi. Koszyk działa lokalnie w pamięci strony, ale nie składa zamówień, nie rezerwuje stanów, nie pobiera katalogu z Supabase i nie uruchamia płatności ani dostawy. Nie należy traktować go jako gotowego sklepu produkcyjnego.
