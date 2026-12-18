# FSM CLIENT — lokalny test współbieżności stanów i rezerwacji

**Status:** LOCAL ONLY. Nie uruchamiać na produkcyjnym Supabase.

## Cel
Sprawdzić na dwóch niezależnych połączeniach PostgreSQL, czy wspólny advisory lock serializuje:
- rezerwację 3 sztuk kontra rozchód 3 sztuk z zapasu 5;
- rozchód 3 sztuk kontra rezerwację 3 sztuk z zapasu 5.

Test jest celowo ręczny, ponieważ musi wystąpić rzeczywiste oczekiwanie drugiej sesji na blokadę.

## 1. Przygotowanie
Uruchom lokalnie:
`supabase/verification/test_stock_reservation_concurrency_setup.sql`

Skrypt tworzy dwa specjalnie oznaczone produkty testowe z fizycznym stanem 5 sztuk. Te rekordy pozostaną w lokalnej bazie jako ślad audytowy; skrypt końcowy zwolni rezerwację i przywróci drugi stan do 5. Nie wpływa to na produkcję.

Otwórz dwa osobne okna PowerShell. W KAŻDYM uruchom:
```powershell
docker exec -it supabase_db_flywooki-studio-backend-stage-1 psql -U postgres -d postgres
```

Otrzymasz dwa niezależne prompty `postgres=#`. Nazwij je Sesja A i Sesja B.

## 2. Scenariusz A — rezerwacja pierwsza, potem rozchód
W Sesji A wklej cały blok naraz:
```sql
BEGIN;
INSERT INTO store_private.stock_reservations
  (owner_id, order_id, order_item_id, product_id, quantity_reserved)
VALUES
  ('d18c0000-0000-4000-8000-000000000001',
   'd18c0000-0000-4000-8000-000000000004',
   'd18c0000-0000-4000-8000-000000000005',
   'd18c0000-0000-4000-8000-000000000002',
   3);
SELECT pg_sleep(30);
COMMIT;
```
Gdy w Sesji A zobaczysz `INSERT 0 1`, ale prompt `postgres=#` jeszcze nie wróci (sesja wykonuje `pg_sleep`), natychmiast przejdź do Sesji B i wykonaj:
```sql
BEGIN;
INSERT INTO fsm.stock_operations
  (id, owner_id, product_id, operation_type, quantity_change, client_operation_id, notes)
VALUES
  ('d18c0000-0000-4000-8000-000000000010',
   'd18c0000-0000-4000-8000-000000000001',
   'd18c0000-0000-4000-8000-000000000002',
   'sale', -3,
   'd18c0000-0000-4000-8000-000000000010',
   'LOCAL CONCURRENCY A: issue -3 must be rejected');
```
Sesja B powinna poczekać na blokadę, a następnie otrzymać błąd `23514` / komunikat o zużyciu ilości zarezerwowanej. W Sesji B wykonaj:
```sql
ROLLBACK;
```
Nie zatwierdzaj transakcji B.

## 3. Scenariusz B — rozchód pierwszy, potem rezerwacja
W Sesji A wklej cały blok:
```sql
BEGIN;
INSERT INTO fsm.stock_operations
  (id, owner_id, product_id, operation_type, quantity_change, client_operation_id, notes)
VALUES
  ('d18c0000-0000-4000-8000-000000000011',
   'd18c0000-0000-4000-8000-000000000001',
   'd18c0000-0000-4000-8000-000000000003',
   'sale', -3,
   'd18c0000-0000-4000-8000-000000000011',
   'LOCAL CONCURRENCY B: hold stock issue lock');
SELECT pg_sleep(30);
COMMIT;
```
Gdy w Sesji A zobaczysz `INSERT 0 1`, ale prompt `postgres=#` jeszcze nie wróci (sesja wykonuje `pg_sleep`), w Sesji B wykonaj:
```sql
BEGIN;
INSERT INTO store_private.stock_reservations
  (owner_id, order_id, order_item_id, product_id, quantity_reserved)
VALUES
  ('d18c0000-0000-4000-8000-000000000001',
   'd18c0000-0000-4000-8000-000000000007',
   'd18c0000-0000-4000-8000-000000000008',
   'd18c0000-0000-4000-8000-000000000003',
   3);
```
Sesja B powinna poczekać na blokadę, a następnie otrzymać błąd `23514` o przekroczeniu fizycznego stanu. W Sesji B wykonaj:
```sql
ROLLBACK;
```
Nie zatwierdzaj transakcji B.

## 4. Weryfikacja i przywrócenie testowych stanów
Dopiero gdy OBA scenariusze zakończyły się oczekiwanym błędem w Sesji B i obie transakcje B zostały wycofane, uruchom:
`supabase/verification/test_stock_reservation_concurrency_finish.sql`

Skrypt sprawdza wyniki przed sprzątaniem. Oczekiwane wartości po przywróceniu:
- produkt A: fizyczny 5, aktywna rezerwacja 0;
- produkt B: fizyczny 5, aktywna rezerwacja 0.

Jeżeli którykolwiek scenariusz nie zwróci oczekiwanego błędu, **nie uruchamiaj** skryptu końcowego. Zapisz pełny komunikat i przerwij — wynik oznacza problem do analizy.

## Oczekiwany rezultat
Obie konkurencyjne operacje powinny zostać odrzucone po oczekiwaniu na ten sam advisory lock. Ten test potwierdza tylko współbieżność lokalnego triggera; nie zastępuje testów JWT, PostgREST ani regresji FSM ADMIN.
