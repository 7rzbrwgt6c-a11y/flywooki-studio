# FSM CLIENT — etap 1: preflight środowiska i bazy (2026-12-15)

**Status:** odczytowy audyt wykonany; brak zmian w produkcyjnej bazie.
**Repozytorium:** `7rzbrwgt6c-a11y/flywooki-studio`
**Aktywny frontend:** `fsm-client/stage-1-storefront` @ `2648c9c2d17c270c89d976726278d4cfe5ec6dd7`
**Projekt Supabase:** `cgjmsdoeiohzefucxrev` (`flywooki-studio-fsm`, `eu-west-1`, PostgreSQL 17.12, ACTIVE_HEALTHY)

## 1. Wynik preflightu migracji Stage 1A

Sprawdzone warunki w `fsm.products`:

| Warunek | Wynik |
|---|---|
| `id` ma typ UUID | PASS |
| `id` jest kluczem głównym | PASS |
| `owner_id` ma typ UUID i NOT NULL | PASS |
| Istnieje unikalny indeks `(owner_id, id)` | PASS |
| Role `anon`, `authenticated`, `service_role` istnieją | PASS |
| Schemat `store_private` istnieje | FAIL — schematu jeszcze nie ma |
| Historia migracji Supabase zawiera baseline | FAIL — `list_migrations` zwróciło pustą listę |
| Istnieje gałąź testowa Supabase | FAIL — `list_branches` zwróciło pustą listę |

Migracja `20261207100000_store_private_stage1a.sql` pozostaje projektem. Nie została wykonana.

## 2. Faktyczny schemat produkcyjny

W katalogu `fsm` istnieje 15 relacji, w tym tabele produktów, kategorii, zdjęć, operacji magazynowych, dokumentów zakupowych, kosztowych i sprzedażowych oraz widok `fsm.stock_balance`.

Najważniejsze pola `fsm.products`:
- `id uuid PRIMARY KEY`;
- `owner_id uuid NOT NULL DEFAULT auth.uid()`;
- `category_id uuid` — starszy model kategorii;
- `catalog_category_id text` i `catalog_subcategory_id text` — model katalogowy;
- `sale_price numeric`;
- `item_type text`.

Nie wolno utożsamiać starego `category_id uuid` z nowymi identyfikatorami kategorii typu `text`. Migracja sklepu ma mapować istniejące rekordy produktów, bez tworzenia drugiego magazynu.

## 3. Wyniki dziewięciu sekcji audytu magazynu i sprzedaży

1. **Kolumny i typy:** potwierdzono UUID w kluczach produktów, dokumentów, pozycji i operacji. `fsm.stock_balance` jest widokiem.
2. **Constrainty i indeksy:** dokumenty sprzedaży mają constraint typu dokumentu oznaczony `NOT VALID`; pozycje mają FK do dokumentów z `ON DELETE CASCADE`; indeksy idempotencyjne operacji magazynowych istnieją.
3. **Triggery:** `fsm.stock_balance_guard` blokuje operacje według owner + product przez `pg_advisory_xact_lock` i nie dopuszcza do ujemnego fizycznego stanu. `fsm.stock_operation_immutable` blokuje UPDATE/DELETE historii operacji.
4. **Widok stanu:** `fsm.stock_balance` sumuje `quantity_change` z `fsm.stock_operations` i ma opcję `security_invoker=true`.
5. **RLS:** dokumenty, pozycje i operacje magazynowe mają RLS z politykami właściciela opartymi o `owner_id = auth.uid()`. RLS nie jest wymuszony na tych tabelach; nie zmieniano tego ustawienia.
6. **Uprawnienia:** `anon` nie ma bezpośrednich uprawnień do dokumentów sprzedaży, pozycji ani operacji. `authenticated` ma SELECT/INSERT/UPDATE/DELETE pod RLS. `service_role` nie ma bezpośrednich uprawnień do tych obiektów w bieżącym stanie; nie należy zakładać, że sam klucz service role daje dostęp do `fsm`.
7. **FK:** `sales_items.document_id` wskazuje `sales_documents(id)`; `sales_items.product_id` i `stock_operations.product_id` wskazują `products(id)`. Obecne relacje sprzedaży nie mają wszędzie kompozytowych FK z owner_id.
8. **Funkcje:** funkcje triggerów magazynowych `fsm.check_stock_balance()` i `fsm.prevent_stock_operation_mutation()` są SECURITY INVOKER, mają pusty `search_path` i zachowują aktualne reguły magazynu.
9. **Schema grants:** `fsm` ma USAGE dla `anon` i `authenticated`; `service_role` nie ma USAGE. `store_private` nie istnieje.

## 4. Ważna granica magazynowa

Obecny trigger zabezpiecza fizyczny stan, ale nie zna przyszłych rezerwacji internetowych. Samo dodanie tabeli rezerwacji nie zabezpieczy sprzedaży przed konfliktem ADMIN/CLIENT.

Przed uruchomieniem sprzedaży online wymagany jest wspólny, serwerowy mechanizm rozchodów i rezerwacji:
`physical_qty - active_reserved_qty - requested_issue_qty >= 0`.

Rezerwacja po zweryfikowanym powiadomieniu Tpay oraz wydanie towaru muszą być idempotentne i transakcyjne. Fizyczny ruch nadal powinien trafiać do niezmiennego `fsm.stock_operations`.

## 5. Stan aplikacji CLIENT

W `client/app.js` znaleziono połączenie z Supabase dla publicznej listy `fsm.trusted_partners` i publicznego bucketu logotypów. Nie znaleziono odczytu katalogu `fsm.products` ani przepływu zamówień. Produkty w sklepie nadal pochodzą z lokalnych danych demonstracyjnych.

Nie ma wdrożonych Edge Functions w projekcie. Nie znaleziono w kodzie klienta klucza service_role; używany jest klucz publishable.

## 6. Rozbieżności migracji w repozytorium

- `main` zawiera sześć plików migracji z grudnia 2026 (etykiety produktów, partnerzy, logotypy, skala logotypów do 250% i kategorie katalogowe).
- `fsm-client/stage-1-storefront` zawiera roboczą migrację Stage 1A oraz część migracji partnerskich, ale nie wszystkie ostatnie pliki z `main`.
- `fsm-client/backend-stage-1` zawiera projekt migracji `store_private` oraz skrypty weryfikacyjne.
- Produkcyjny rejestr migracji Supabase pozostaje pusty.

Nie wolno uruchomić migracji z jednej gałęzi na podstawie samego faktu, że plik istnieje w GitHub. Najpierw należy odtworzyć pełny, zgodny baseline istniejącego schematu i ustalić kontrolowany sposób rejestracji migracji.

## 7. Braki w projekcie Stage 1A

Migracja tworzy bazowe tabele publikacji, wariantów, galerii, zamówień, rezerwacji, płatności, wysyłek, zdarzeń i webhooków, ale nadal nie stanowi kompletnej integracji.

Przed zatwierdzeniem projektu należy jeszcze:
- zaprojektować relację zamówienie online ↔ dokument sprzedaży FSM (np. jawna tabela mapująca);
- uwzględnić zapytania/wyceny i pliki klienta dla wydruków indywidualnych oraz personalizowanych;
- ustalić bezpieczną ścieżkę serwerową do `store_private` (migracja odbiera USAGE i uprawnienia także `service_role`; przyszły interfejs API/Edge Functions musi mieć świadomie zaprojektowane, minimalne uprawnienia);
- zaprojektować wspólne blokowanie SKU dla istniejących ścieżek FSM ADMIN i checkoutu;
- opracować atomowe wystawianie dokumentu sprzedaży i ruchu magazynowego;
- ustalić serwerową numerację dokumentów i reguły podatkowe;
- przetestować scenariusze równoległych zakupów i webhooków.

## 8. Dlaczego jeszcze nie utworzono gałęzi testowej

Supabase Branching buduje schemat na podstawie historii migracji. W produkcyjnym projekcie historia migracji jest pusta, więc utworzenie gałęzi w tym momencie nie dałoby wiernej kopii aktualnego schematu FSM.

Wycena Supabase dla gałęzi testowej w organizacji Flywooki Studio wynosi **0.01344 USD/godzinę**. Gałąź nie została utworzona; wymagane jest potwierdzenie kosztu przez właściciela projektu. Po przygotowaniu baseline gałąź może zostać utworzona i otrzymać kontrolowane dane testowe, bez kopiowania rzeczywistych danych klientów.

## 9. Decyzja na następny krok

1. Przygotować i zweryfikować pełny baseline obecnego schematu FSM (bez danych osobowych i bez zmian w produkcji).
2. Uzgodnić wersję FSM ADMIN faktycznie używaną operacyjnie z aktualnym `main`.
3. Po akceptacji kosztu utworzyć Supabase development branch i odtworzyć w niej baseline.
4. Dopiero na odizolowanej gałęzi uruchomić Stage 1A, przetestować strukturę oraz przygotować brakujące tabele/relacje i RPC.
5. Produkcja pozostaje nietknięta do momentu testów i osobnej akceptacji wdrożenia.

**Stan po audycie:** brak zmian w tabelach, danych, RLS, triggerach, funkcjach, Storage i kodzie FSM ADMIN/CLIENT.
