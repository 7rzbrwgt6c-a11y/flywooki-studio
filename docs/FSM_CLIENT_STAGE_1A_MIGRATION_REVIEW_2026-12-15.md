# FSM CLIENT — przegląd projektu migracji Stage 1A

**Data przeglądu:** 2026-12-15  
**Repozytorium:** `7rzbrwgt6c-a11y/flywooki-studio`  
**Gałąź dokumentacyjna:** `fsm-client/backend-stage-1`  
**Projekt Supabase:** `cgjmsdoeiohzefucxrev`  
**Przeglądany projekt migracji:** `fsm-client/stage-1-storefront/supabase/migrations/20261207100000_store_private_stage1a.sql`

> To jest przegląd techniczny i lista zmian do przygotowania na środowisku lokalnym. Nie jest to zgoda na wykonanie migracji. Nie wykonano żadnego DDL/DML, nie zmieniono uprawnień, triggerów, RLS ani kodu FSM ADMIN/CLIENT.

## 1. Wniosek

Projekt Stage 1A jest dobrym szkieletem prywatnego obszaru sklepu: oddziela dane zamówień od tabel magazynowych FSM, tworzy snapshoty cen i danych zamawiającego, przewiduje idempotencję oraz domyślną odmowę bezpośredniego dostępu przez RLS.

Nie należy go jednak jeszcze uruchamiać — nawet lokalnie — bez korekt i uzupełnienia kontraktu integracyjnego. Najważniejsze braki dotyczą:
1. powiązania zamówienia z istniejącym dokumentem sprzedaży FSM;
2. obsługi przychodzącego webhooka Tpay przed ustaleniem właściciela zamówienia;
3. rezerwacji i rozchodu tego samego stanu magazynowego, który obsługuje FSM ADMIN;
4. osobnego procesu wyceny i obsługi wydruków indywidualnych;
5. jawnego modelu dostępu do prywatnego schematu z funkcji serwerowych.

## 2. Potwierdzone fakty z bieżącej bazy produkcyjnej

Odczyt wykonany 2026-12-15:
- projekt pozostaje `ACTIVE_HEALTHY`, PostgreSQL 17.12;
- `supabase_migrations` nie ma wpisów, a `list_migrations` zwróciło pustą listę;
- nie istnieje gałąź rozwojowa Supabase (`list_branches` zwróciło pustą listę);
- `store_private` nie jest obecnie schematem produkcyjnym;
- nie wykonano migracji Stage 1A.

### Potwierdzone elementy modelu FSM

`fsm.products`:
- `id uuid PRIMARY KEY`;
- `owner_id uuid NOT NULL DEFAULT auth.uid()`;
- `sale_price numeric`;
- `active boolean NOT NULL`;
- starsze `category_id uuid` oraz nowsze `catalog_category_id text` i `catalog_subcategory_id text` pozostają dwoma odrębnymi modelami kategorii.

`fsm.sales_documents`:
- posiada `id uuid`, `owner_id uuid`, `document_number`, `document_type`, `document_date`, dane odbiorcy, metodę płatności oraz pola wartości netto/brutto;
- istnieje unikalny indeks `sales_documents_owner_id_id_uidx` na `(owner_id, id)`, który może być podstawą bezpiecznego klucza złożonego z tabeli powiązań sklepu.

`fsm.sales_items`:
- posiada `document_id`, `product_id`, `quantity`, `unit`, `unit_price`, `unit_price_net`, `unit_price_gross`, `discount_percent`, `gtu`, `pkwiu` i `item_snapshot`.

`fsm.stock_operations`:
- posiada `owner_id`, `product_id`, `operation_type`, `quantity_change`, `reference_id` oraz `client_operation_id`;
- istnieje unikalny indeks częściowy `(owner_id, client_operation_id)`, który może zabezpieczać operacje przed ponownym zaksięgowaniem;
- istnieją triggery chroniące przed ujemnym stanem fizycznym i przed edycją/usuwaniem historii operacji.

Nie tworzyć drugiej tabeli produktów ani drugiego niezależnego magazynu sklepu. Katalog sklepu ma wskazywać na istniejące rekordy `fsm.products`.

## 3. Blokery wymagające korekty projektu Stage 1A

### B1 — brak relacji zamówienia do dokumentu sprzedaży FSM (blokujący)

Obecna migracja tworzy `store_private.orders` i `store_private.order_items`, ale nie tworzy mapowania do `fsm.sales_documents`. Bez niego trudno zapewnić jednokrotne wystawienie dokumentu i jednoznaczne powiązanie sprzedaży internetowej z historią FSM ADMIN.

**Korekta do przygotowania:**
- dodać prywatną tabelę mapującą zamówienie do dokumentu sprzedaży;
- wymusić unikalność mapowania po `(owner_id, order_id)` i `(owner_id, sales_document_id)`;
- użyć klucza złożonego `(owner_id, sales_document_id)` do `fsm.sales_documents(owner_id,id)`;
- generować dokument przez jedną transakcję idempotentną;
- zachować snapshoty pozycji zamówienia i nie opierać historycznej sprzedaży wyłącznie na bieżącej cenie produktu.

Nie ustalać jeszcze automatycznie typu dokumentu ani momentu jego utworzenia. Musi to być spójne z rzeczywistym przepływem sprzedaży i sposobem rozliczania zamówień.

### B2 — `webhook_events.owner_id NOT NULL` (blokujący)

W aktualnym projekcie `webhook_events` wymaga `owner_id` już w momencie zapisania zdarzenia. Zewnętrzny webhook Tpay przychodzi jednak spoza sesji użytkownika. Na wejściu trzeba najpierw zweryfikować podpis i powiązać identyfikator transakcji z lokalnym rekordem płatności/zamówienia; dopiero potem można bezpiecznie ustalić `owner_id`.

**Korekta do przygotowania:**
- nie wymagać od nieautoryzowanego wywołania podania `owner_id`;
- identyfikować zdarzenie po `provider + provider_event_id` i korelować je z identyfikatorem transakcji;
- wyznaczać właściciela po stronie zaufanej funkcji serwerowej na podstawie istniejącego rekordu `payments/orders`;
- zapisywać tylko niezbędne metadane i hash payloadu; pełny payload może zawierać dane osobowe i nie powinien być przechowywany bez uzasadnienia;
- przetwarzanie oraz aktualizację płatności wykonywać idempotentnie, dopiero po poprawnej weryfikacji podpisu i statusu u dostawcy.

### B3 — brak wspólnej reguły rezerwacji i rozchodu magazynowego (blokujący)

Obecny trigger `fsm.stock_balance_guard` chroni fizyczny stan magazynu podczas dodawania operacji. Samo dodanie tabeli `stock_reservations` nie włącza rezerwacji do tej kontroli. Jeżeli FSM ADMIN i sklep będą równolegle sprzedawać/rozchodować ten sam produkt, oba procesy muszą używać wspólnej blokady na klucz `owner_id + product_id`.

Docelowa reguła dostępności:

```text
dostępne = stan_fizyczny
            - aktywne_rezerwacje
            - ilość_nowego_zamówienia
```

Wymagany kontrakt:
- rezerwacja, sprawdzenie dostępności i zapis zamówienia muszą być atomowe;
- ścieżka rezerwacji musi używać tego samego klucza blokady doradczej co obecny trigger rozchodu;
- przy zamówieniu na wiele produktów blokady należy pobierać w stabilnej kolejności (np. rosnąco po UUID produktu), aby ograniczyć ryzyko deadlocków;
- rezerwacja nie tworzy `stock_operations` i nie zmienia `fsm.stock_balance`;
- fizyczny rozchód jest zapisywany tylko raz, w chwili ustalonego wydania/realizacji zamówienia, z unikalnym `client_operation_id`;
- anulowanie, nieudana płatność lub wygaśnięcie rezerwacji muszą zwolnić ilość dokładnie jeden raz.

**Rekomendacja projektowa do zatwierdzenia:** rezerwować ilość w transakcji utworzenia zamówienia przed przekierowaniem do Tpay, z kontrolowanym czasem wygaśnięcia. Po zweryfikowanej płatności rezerwacja zostaje potwierdzona; przy braku płatności jest zwalniana. Rezerwowanie dopiero po otrzymaniu webhooka płatności pozostawia okno, w którym klient może zapłacić za produkt, którego FSM ADMIN sprzedał już komuś innemu. Czas wygaśnięcia i zasady ponawiania płatności pozostają do ustalenia.

### B4 — brak procesu wycen i plików do wydruków indywidualnych (blokujący dla tej grupy produktów)

Obecne `order_items.product_id NOT NULL` zakłada, że każda pozycja zamówienia jest już konkretnym produktem magazynowym. Nie obejmuje to w pełni sytuacji, w której klient przesyła własny plik, opisuje personalizację, a cena i termin są ustalane dopiero po analizie.

**Korekta do przygotowania:**
- oddzielny rekord zapytania/wyceny z danymi klienta, opisem, statusem i decyzją cenową;
- pliki przechowywane w prywatnym buckecie, z dostępem przez krótkotrwałe, kontrolowane linki;
- walidacja typu, wielkości i liczby plików oraz autoryzacja dostępu po stronie serwera;
- po akceptacji wyceny utworzenie właściwego zamówienia lub pozycji zamówienia ze snapshotem uzgodnionej ceny;
- oddzielenie ścieżki wyceny od natychmiastowego checkoutu zwykłych produktów.

Nie udostępniać plików klientów przez publiczny bucket ani przez publiczny listing.

## 4. Pozostałe uwagi do projektu migracji

1. **`updated_at`:** w wielu tabelach Stage 1A pole istnieje, ale sam schemat nie zapewnia jego aktualizacji. Dodać wspólny trigger aktualizujący timestamp albo jawnie wymagać tego we wszystkich mutacjach API i testować.
2. **Idempotency key:** w `orders` dodać kontrolę niepustej wartości `idempotency_key`; nie polegać wyłącznie na tym, że klient wysyła poprawne dane.
3. **Kwoty pozycji:** `order_items.line_total_gross` nie ma w projekcie pełnego constraintu wynikającego z ilości, ceny, rabatu i podatku. Obliczenia i zaokrąglenia muszą mieć jedno źródło prawdy (funkcja serwerowa), a testy powinny obejmować groszowe różnice i rabaty.
4. **Galeria produktów:** `product_gallery.storage_path` powinno być walidowane względem dozwolonego prywatnego bucketu i prefiksu; sam tekst ścieżki nie daje kontroli dostępu do pliku.
5. **Statusy:** określić dozwolone przejścia stanów zamówienia, płatności, rezerwacji i wysyłki. Sam CHECK ogranicza wartości, ale nie chroni przed niepoprawnym przejściem, np. z `cancelled` do `paid`.
6. **Kopie danych:** nie przechowywać danych osobowych lub pełnych payloadów dostawców w logach technicznych bez wyraźnej potrzeby i okresu retencji.

## 5. Granica bezpieczeństwa API

Obecny model produkcyjny nie daje `service_role` bezpośredniego `USAGE` w schemacie `fsm` ani bezpośrednich uprawnień tabel w tym schemacie. Nie należy teraz rozszerzać tych grantów globalnie.

`store_private` ma pozostać schematem nieeksponowanym w PostgREST, z RLS i domyślną odmową dostępu bezpośredniego. Trzeba jednak wskazać konkretny kanał wywoływania operacji:
- albo wąskie funkcje RPC w schemacie eksponowanym przez API, które wywołują prywatne funkcje/tabele;
- albo kontrolowany backend korzystający z bezpiecznego połączenia serwerowego.

W obu wariantach wymagane są: stały `search_path`, pełne kwalifikowanie nazw obiektów, kontrola uprawnień `EXECUTE`, walidacja właściciela i parametrów, brak ujawnienia `service_role` w przeglądarce oraz testy dostępu dla `anon`, `authenticated` i zaufanego backendu. Nie wdrażać funkcji `SECURITY DEFINER` bez przeglądu właściciela funkcji i zachowania RLS/FORCE RLS.

## 6. Plan dalszych prac — wyłącznie lokalnie

| Kolejność | Praca | Warunek zakończenia |
|---|---|---|
| 1 | Wygenerować pełny DDL dump schematu `fsm` przez Supabase CLI | Dump bez danych i sekretów, przejrzany przed commitem |
| 2 | Odtworzyć produkcyjny baseline lokalnie | Zgodność tabel, widoków, funkcji, triggerów, indeksów i RLS |
| 3 | Przygotować poprawioną migrację Stage 1A | Uwzględnia B1–B4 i uwagi z pkt 4 |
| 4 | Uruchomić migrację na lokalnej bazie | Migracja przechodzi od zera i jest bezpieczna przy ponownym odtworzeniu zgodnie z przyjętą strategią |
| 5 | Testy bezpieczeństwa | Bezpośredni dostęp do `store_private` odrzucony; RPC/backend działa wyłącznie w dozwolonych granicach |
| 6 | Test współbieżności ADMIN + CLIENT | Dwie równoległe próby sprzedaży nie pozwalają przekroczyć dostępnego stanu |
| 7 | Test idempotencji Tpay i rozchodu | Ponowiony webhook/żądanie nie tworzy drugiej płatności, dokumentu ani operacji magazynowej |

## 7. Zakres, którego nie wykonano

- nie utworzono ani nie zmieniono żadnej tabeli na produkcji;
- nie uruchomiono projektu migracji Stage 1A;
- nie zmieniono RLS, grantów, triggerów, funkcji ani Storage;
- nie zmieniono gałęzi `main`, gałęzi FSM ADMIN ani aktywnego frontendu `fsm-client/stage-1-storefront`;
- nie utworzono płatnej gałęzi Supabase;
- nie wygenerowano jeszcze właściwego pliku `fsm_schema_2026-12-15.sql`, ponieważ w środowisku wykonawczym tej sesji nie ma Supabase CLI ani Dockera.

**Wniosek końcowy:** projekt migracji jest szkieletem, a nie gotowym backendem do wdrożenia. Następny bezpieczny krok to rzeczywisty DDL baseline i poprawienie migracji na lokalnej kopii schematu, zanim powstaną funkcje API lub integracje Tpay/Furgonetka.
