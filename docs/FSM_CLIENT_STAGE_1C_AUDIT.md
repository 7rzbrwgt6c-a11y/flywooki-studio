# FSM CLIENT — Etap 1C: audyt istniejącego magazynu i sprzedaży

**Repozytorium:** `7rzbrwgt6c-a11y/flywooki-studio`  
**Gałąź:** `fsm-client/backend-stage-1`  
**Zakres:** wyłącznie audyt, bez zmian produkcyjnego FSM ADMIN.

## 1. Ustalenia z przeglądu kodu FSM

Przejrzano `index.html` z gałęzi `main` oraz istniejące moduły repozytorium.

- Interfejs sprzedaży udostępnia typy dokumentów: `receipt`, `invoice_no_vat`, `rw`. Numer dokumentu jest wyliczany po stronie klienta w `nextSalesDocNumber(type,date)`, w zakresie typu i miesiąca. Seria domyślna jest prezentowana jako „Domyślna miesięczna”.
- RW jest dokumentem rozchodu wewnętrznego; nie dopuszcza usług. Wartość finansowa RW jest zapisywana jako zero.
- Zapis formularza sprzedaży/RW najpierw aktualizuje lokalny stan produktu i lokalną historię. Synchronizacja chmurowa zapisuje nagłówki `sales_documents`, pozycje `sales_items` oraz operacje `stock_operations` osobnymi żądaniami REST.
- Synchronizacja dokumentów sprzedaży wykonuje upsert nagłówka, następnie pozycji, a osobno synchronizuje dziennik magazynowy. Nie jest to jedna transakcja PostgreSQL obejmująca dokument, pozycje, ruch magazynowy i stan rezerwacji.
- Kod synchronizacji odczytuje `stock_balance` i `stock_operations`; do ruchów przekazuje m.in. `operation_type`, `quantity_change`, `reference_id`, `client_operation_id`.
- W kodzie rozpoznawane są ruchy `sale`, `internal_use`, `return`, `waste`, `correction`; zakupy mogą tworzyć `purchase` lub `correction`.
- `reference_id` jest wykorzystywane do powiązania ruchu z dokumentem. Nie wolno używać go do wskazywania zamówienia online bez formalnego powiązania z istniejącym dokumentem sprzedaży.
- Usuwanie lub edycja dokumentu sprzedaży jest realizowana lokalnie przez odwrócenie ilości i zapis korekty w historii; synchronizacja dokumentów używa tombstone dla usuniętych nagłówków. Wymaga to szczególnej ostrożności przy projektowaniu atomowej realizacji zamówień online.

## 2. Istotna konsekwencja architektoniczna

FSM CLIENT nie może po prostu dopisywać rezerwacji do nowej tabeli. Obecny przepływ FSM ADMIN synchronizuje operacje magazynowe przez osobne żądania REST, a kod klienta sprawdza lokalny stan. Zanim uruchomimy rezerwacje online, trzeba zapewnić wspólną, serwerową kontrolę ilości dostępnej dla:
- rozchodów FSM ADMIN (sprzedaż, RW, zużycie, korekty ujemne);
- wydań zamówień online;
- anulowania/zwalniania rezerwacji.

Docelowy warunek rozchodu dla SKU:
`physical_qty - active_reserved_qty - requested_issue_qty >= 0`.

Rezerwacja po potwierdzeniu płatności i wydanie towaru muszą być idempotentne oraz wykonywane transakcyjnie. Nie należy dodawać triggera, który blokuje istniejące operacje bez wcześniejszego sprawdzenia wszystkich legalnych ścieżek synchronizacji i korekt.

## 3. Zidentyfikowane kwestie do potwierdzenia

1. Rzeczywista definicja tabel, widoku, constraintów i indeksów w bieżącej bazie Supabase — wymagane wyniki skryptu `verify_stage1c_sales_stock.sql`.
2. Pełne definicje triggerów i funkcji ochrony stanu — wymagane wyniki zapytań 3 i 8.
3. Faktyczne klucze obce oraz zasady usuwania/edycji dokumentów — wymagane wyniki zapytań 2 i 7.
4. Efektywne uprawnienia ról oraz polityki RLS — wymagane wyniki zapytań 5, 6 i 9.
5. Dokładny sposób, w jaki FSM ADMIN zapisuje i synchronizuje historię ruchów w aktualnie wdrożonym pliku. Repozytorium `main` jest przeglądniętą wersją źródła; przed zmianami integracyjnymi należy potwierdzić, że to ten sam build, który jest używany operacyjnie.
6. Typ dokumentu sprzedaży dla automatycznej realizacji zamówień online pozostaje nieustalony. Nie wolno przyjmować `receipt` ani `invoice_no_vat` z góry; RW nie jest dokumentem sprzedaży klienta.
7. Numeracja dokumentów jest obecnie wyliczana w kodzie klienta. Dla równoległych zamówień wymaga serwerowego mechanizmu przydzielania numeru i reguły unikalności; obecna logika klienta nie jest wystarczająca dla atomowego procesu online.

## 4. Plik kontrolny SQL

`supabase/verification/verify_stage1c_sales_stock.sql` zawiera wyłącznie zapytania SELECT. Nie tworzy ani nie zmienia obiektów, nie zapisuje danych i nie wykonuje migracji.

Wyniki należy zebrać dla wszystkich dziewięciu sekcji. Jeżeli Supabase SQL Editor zwraca duże wyniki, można przesyłać je partiami, zachowując numer sekcji.

## 5. Bramka bezpieczeństwa

Na tym etapie:
- nie dodano RPC ani triggerów;
- nie zmieniono istniejących tabel FSM, RLS, funkcji ani triggerów;
- nie uruchomiono migracji `store_private`;
- nie zmieniono kodu FSM ADMIN;
- nie rozpoczęto integracji Tpay/Furgonetka.

Dopiero po analizie wyników SQL przygotujemy konkretny projekt wspólnego mechanizmu blokowania SKU, rezerwacji i atomowego wydania, a następnie testy staging.
