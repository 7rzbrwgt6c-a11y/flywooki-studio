# FSM — dwa niezależne wejścia

## FSM ADMIN
- Adres główny: `/` (plik `index.html`).
- Panel administracyjny pozostaje dotychczasową aplikacją.
- Dostęp wymaga logowania FSM / Supabase Auth.

## FSM CLIENT
- Adres sklepu: `/client/` (plik `client/index.html`).
- Link „PODGLĄD STRONY” w menu bocznym FSM ADMIN otwiera sklep w nowej karcie.
- Sklep ma osobne pliki HTML, CSS i JavaScript; nie ładuje interfejsu magazynowego.

## Ważne — stan demonstracyjny
Aktualny widok FSM CLIENT jest prototypem prezentacyjnym. Produkty i ceny w `client/app.js` są danymi demonstracyjnymi. Koszyk działa lokalnie w pamięci strony, ale nie składa zamówień, nie rezerwuje stanów, nie pobiera katalogu z Supabase i nie uruchamia płatności ani dostawy. Nie należy traktować go jako gotowego sklepu produkcyjnego.

Service worker FSM ADMIN nie przechwytuje nawigacji do `/client/`, aby nie podmieniać sklepu panelem administracyjnym.
