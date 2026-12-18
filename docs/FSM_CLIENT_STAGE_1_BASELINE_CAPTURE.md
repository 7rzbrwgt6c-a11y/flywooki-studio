# FSM CLIENT — przygotowanie baseline produkcyjnego bez płatnej gałęzi

**Data:** 2026-12-15  
**Projekt:** `cgjmsdoeiohzefucxrev` / `flywooki-studio-fsm`  
**Gałąź dokumentacyjna:** `fsm-client/backend-stage-1`  
**Zakres:** przygotowanie baseline i lokalnego środowiska; bez zmian na produkcji.

## Decyzja kosztowa

Nie tworzymy Supabase Development Branch. Wycena wynosiła 0.01344 USD/godzinę i użytkownik nie zaakceptował dodatkowego kosztu.

Alternatywa: jednorazowy odczytowy zrzut schematu `fsm` z istniejącej produkcji, a następnie odtworzenie schematu na lokalnym Supabase uruchomionym na komputerze deweloperskim (CLI + Docker). To nie wymaga płatnej gałęzi ani modyfikacji produkcyjnych tabel.

## Potwierdzony stan produkcji (odczyt 2026-12-15)

Projekt Supabase:
- status `ACTIVE_HEALTHY`;
- PostgreSQL 17.12;
- region `eu-west-1`;
- schemat aplikacyjny `fsm`;
- `supabase_migrations` i `supabase_migrations.schema_migrations` nie istnieją;
- `store_private` nie istnieje;
- Supabase CLI i Docker nie są dostępne w środowisku roboczym użytym do tego audytu, dlatego pełny `pg_dump` nie mógł zostać wygenerowany z tej sesji.

W `fsm` istnieje 14 tabel i 1 widok:
- `categories`, `catalog_categories`, `products`, `product_images`;
- `suppliers`, `purchase_documents`, `purchase_items`;
- `expense_documents`, `expense_items`;
- `sales_documents`, `sales_items`;
- `stock_operations`, `operation_history`;
- `trusted_partners`;
- widok `stock_balance`.

Dwie istotne cechy modelu produktów:
- starsze `fsm.products.category_id` jest typu UUID i wskazuje `fsm.categories(id)`;
- nowsze `catalog_category_id` i `catalog_subcategory_id` są typu text i wskazują klucze tekstowe z `fsm.catalog_categories`.

Nie wolno zmieniać ich typów ani łączyć obu systemów kategorii przez rzutowanie UUID.

## Obecne uprawnienia i granice API

- RLS jest aktywne na wszystkich tabelach FSM.
- RLS polityki właściciela ograniczają standardowe tabele do `owner_id = auth.uid()`.
- `anon` nie ma SELECT do produktów, kategorii, zdjęć, operacji magazynowych, dokumentów ani stanu magazynowego.
- `anon` ma SELECT do `fsm.trusted_partners`, ograniczony polityką do `enabled = true`.
- `authenticated` ma uprawnienia CRUD do tabel FSM podlegające RLS.
- `service_role` nie ma obecnie USAGE w schemacie `fsm` ani bezpośrednich uprawnień tabel w tym schemacie.
- Widok `fsm.stock_balance` ma `security_invoker=true`; odczyt odbywa się z uprawnieniami i politykami wywołującego.
- `stock_operations` ma aktywny trigger `stock_balance_guard`, używający advisory transaction lock po owner+product i blokujący ujemny stan.
- `stock_operations` ma również trigger `stock_operation_immutable`, blokujący UPDATE/DELETE historii.

Nie rozszerzać teraz uprawnień `anon` ani `service_role`. Docelowy dostęp do katalogu i zamówień ma być zaprojektowany jako wąski kontrakt API z odrębnymi uprawnieniami i testami RLS.

## Storage

Istnieją dwa buckety:
- `fsm-partner-logos`: publiczny, limit 2 MiB, MIME: PNG/JPEG/WebP;
- `fsm-product-images`: prywatny, limit 1.5 MiB, MIME: JPEG/PNG/WebP/GIF.

Polityki `storage.objects`:
- publiczny odczyt wyłącznie obiektów `fsm-partner-logos`;
- zapis/edycja logotypów przez uwierzytelnionego administratora dopasowanego do warunku email z obecnej polityki;
- operacje na `fsm-product-images` ograniczone do folderu o nazwie UID zalogowanego użytkownika.

Pełne wyniki Storage są do odtworzenia zapytaniami z `supabase/verification/capture_fsm_baseline.sql`. Nie eksportować zawartości `storage.objects` ani plików klienta przy tworzeniu baseline.

## Pliki dodane w tym etapie

- `supabase/verification/capture_fsm_baseline.sql` — wyłącznie SELECT; pełny odczyt metadanych tabel, kolumn, constraintów, indeksów, polityk, uprawnień, funkcji, triggerów, widoków, bucketów i polityk Storage.
- `supabase/baseline/README.md` — instrukcja wygenerowania DDL dumpu oraz odtworzenia lokalnego schematu.

## Jak utworzyć właściwy DDL baseline lokalnie

Na komputerze deweloperskim (PowerShell) w katalogu repozytorium:

1. Przełącz się na `fsm-client/backend-stage-1` i pobierz najnowsze zmiany.
2. Jeżeli nie istnieje ani `supabase/config.toml`, ani `supabase/config.jsonc`, uruchom `supabase init`. Nie używaj `--force` na istniejącym pliku konfiguracyjnym.
3. Zaloguj Supabase CLI przez `supabase login`.
4. Połącz lokalny projekt z istniejącym refem:

```powershell
supabase link --project-ref cgjmsdoeiohzefucxrev
```

CLI może poprosić o hasło bazy. Wpisz je lokalnie w terminalu; nigdy nie umieszczaj go w GitHub, plikach, wiadomości ani czacie.

5. Wygeneruj wyłącznie DDL schematu FSM (bez rekordów tabel):

```powershell
supabase db dump --remote --schema fsm -f supabase/baseline/fsm_schema_2026-12-15.sql
```

Używamy flagi `--remote`, ponieważ od Supabase CLI v3 komendy bazy działają lokalnie domyślnie, a `--remote` jawnie wybiera podlinkowany projekt zdalny. Starsza flaga `--linked` jest w CLI v3 przestarzała i ma być usunięta w v4. CLI wypisuje wiersz `Target:` — przed rozpoczęciem dumpu sprawdź, czy wskazuje projekt `cgjmsdoeiohzefucxrev`. `db dump` uruchamia `pg_dump` w kontenerze, dlatego Docker Desktop musi być uruchomiony. Domyślny dump nie zawiera rekordów tabel ani custom roles i pomija zarządzane schematy Supabase, takie jak `auth` i `storage`. Nie aktualizuje historii migracji. To eksport, nie migracja produkcyjna.

6. Uruchom odczytowy skrypt `supabase/verification/capture_fsm_baseline.sql` w SQL Editor produkcyjnego projektu. Zachowaj wszystkie wyniki w prywatnym folderze audytu i porównaj je z DDL dumpem. Nie eksportuj rekordów klientów, partnerów ani obiektów Storage.

7. Przed dodaniem pliku DDL do GitHub sprawdź go pod kątem:
- przypadkowych danych/rekordów;
- sekretów, tokenów i connection strings;
- wartości polityk zawierających dane osobowe;
- definicji obiektów spoza schematu `fsm`;
- brakujących funkcji, triggerów, constraintów, grantów i opcji `security_invoker`.

Dump schema nie obejmie bucket definitions i polityk `storage.objects`; te elementy są rejestrowane przez skrypt odczytowy i muszą otrzymać osobną, kontrolowaną migrację lub seed konfiguracyjny dla lokalnego środowiska.

## Odtworzenie na lokalnym Supabase

Po wygenerowaniu i sprawdzeniu dumpu:

```powershell
supabase start
supabase status
```

Następnie odtwórz sam schemat FSM na lokalnym Postgres z adresu DB zwróconego przez `supabase status`. Dla domyślnej konfiguracji Supabase CLI port wynosi zwykle 54322:

```powershell
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/baseline/fsm_schema_2026-12-15.sql
```

Jeżeli lokalne parametry różnią się od domyślnych, użyj dokładnego DB URL pokazanego przez `supabase status`. Nie używaj URL produkcyjnego w poleceniu restore.

Potem:
1. uruchom odczytowy test porównujący obiekty lokalne z wynikami produkcyjnego capture;
2. sprawdź obecność `fsm.stock_balance` z `security_invoker=true`;
3. sprawdź wszystkie RLS policies, FK, indeksy, funkcje i triggery;
4. dopiero po uzyskaniu identycznego baseline uruchom lokalnie migrację Stage 1A;
5. wykonaj testy migracji, uprawnień, RLS i regresji FSM ADMIN na lokalnym środowisku.

## Ważne: nie używać teraz db pull ani db push do produkcji

W produkcji nie istnieje obecnie historia migracji. Supabase dokumentuje, że `db pull` może po zrzucie zaproponować utworzenie/zaktualizowanie tabeli historii migracji i wpisu dla baseline. `db push` tworzy tę tabelę i wykonuje oczekujące migracje.

Na obecnym etapie nie wyrażono zgody na zmianę produkcyjnej historii migracji. Dlatego:
- nie uruchamiać `supabase db pull --remote` z akceptacją aktualizacji historii;
- nie uruchamiać `supabase migration repair`;
- nie uruchamiać `supabase db push`;
- nie uruchamiać `20261207100000_store_private_stage1a.sql` na produkcji;
- nie tworzyć płatnej gałęzi Supabase.

Przyszłe przyjęcie baseline do migracji produkcyjnych wymaga osobnego przeglądu dumpu, potwierdzenia tożsamości wdrożonego FSM ADMIN i wyraźnej zgody na jednorazową zmianę historii migracji produkcji.

## Nierozstrzygnięte kwestie przed Stage 1A

1. Potwierdzić, czy wersja FSM ADMIN używana operacyjnie jest dokładnie tą z aktualnej gałęzi `main`.
2. Rozwiązać kontrakt dostępu Edge Function do prywatnego schematu. Obecny `service_role` nie ma USAGE na `fsm`; nie przyznawać mu globalnego CRUD. Preferować wąskie funkcje/RPC z kontrolowanym EXECUTE i bezpiecznym `search_path`.
3. Dodać jawne powiązanie zamówienia online z rekordem `fsm.sales_documents` — obecny Stage 1A nie ma tabeli mapującej.
4. Zaprojektować osobny przepływ wycen/zapytań i uploadu plików dla wydruków indywidualnych i personalizowanych.
5. Zaprojektować jedną transakcję dla rezerwacji i rozchodu tak, aby FSM ADMIN nie mógł pobrać ilości zarezerwowanej przez opłacone zamówienie.
6. Ustalić numerację dokumentów, idempotencję, statusy zamówień i politykę podatkową przed wdrożeniem.

## Aktualny status

Baseline przygotowany jako procedura i capture SQL. Nie wygenerowano jeszcze pliku `fsm_schema_2026-12-15.sql`, ponieważ w środowisku tej sesji nie ma Supabase CLI ani Docker. Nie wykonano żadnych zmian produkcyjnych.

## Uzupełnienie 2026-12-15 — przegląd i lokalny plan testów

Dodatkowe pliki robocze zapisane na gałęzi `fsm-client/backend-stage-1`:
- [Przegląd Stage 1A i blokery integracji](FSM_CLIENT_STAGE_1A_MIGRATION_REVIEW_2026-12-15.md).
- [Projekt poprawki Stage 1A — tylko lokalnie, po bazowej migracji](../supabase/drafts/20261215_stage1a_review_patch.sql). Plik nie jest przetestowany i nie jest samodzielną migracją.
- [Plan testów lokalnych i regresji FSM ADMIN](FSM_CLIENT_STAGE_1_LOCAL_TEST_PLAN.md).

Potwierdzono ponownie, że produkcyjna funkcja `fsm.check_stock_balance()` jest `SECURITY INVOKER` i oblicza wyłącznie fizyczny stan z `fsm.stock_operations`. Nie uwzględnia rezerwacji sklepu. Bez zaprojektowania bezpiecznego odczytu rezerwacji przez trigger oraz testu dwóch równoległych transakcji integracja magazynowa pozostaje blokadą wdrożenia.

Runtime użyty 2026-12-15 nadal nie ma `supabase`, `pg_dump`, `psql`, Dockera ani lokalnego PostgreSQL. Pełny DDL dump, restore oraz rzeczywiste testy SQL nie zostały wykonane. Nie wolno oznaczać migracji jako przetestowanej.

## Aktualizacja wykonania — lokalny baseline rzeczywiście odtworzony (2026-12-16)

Użytkownik wygenerował na swoim komputerze plik `supabase/baseline/fsm_schema_2026-12-16.sql` o rozmiarze 27 116 B. Plik został sprawdzony statycznie, nie dodano go do publicznego repozytorium, ponieważ zawiera stały adres administratora w politykach RLS.

Kontrola DDL wykazała:
- 14 tabel;
- 1 widok;
- 4 funkcje;
- 4 triggery;
- 24 indeksy;
- 16 polityk RLS;
- 11 kluczy obcych;
- brak `INSERT INTO`, `COPY FROM`, kluczy JWT/API, connection URI lub danych rekordów.

Użytkownik odtworzył DDL w lokalnym kontenerze Supabase. Zapytania kontrolne potwierdziły:
- 14 tabel i 1 widok `fsm.stock_balance`;
- 4 funkcje i 4 triggery;
- 16 polityk RLS, RLS na 14/14 tabelach;
- indeks `products_owner_id_id_uidx`;
- opcję `security_invoker=true` dla widoku.

Następnie użytkownik uruchomił lokalnie:
- migrację Stage 1A — 10 tabel;
- review patch — 3 dodatkowe tabele;
- patch integralności relacyjnej — cztery kluczowe FK zwalidowane.

Po tych zmianach `store_private` zawiera 13 tabel; 13/13 ma RLS enabled i FORCE RLS, role `anon`, `authenticated`, `service_role` nie mają bezpośrednich uprawnień tabel ani USAGE na schemacie. Brak polityk bezpośredniego dostępu w prywatnym schemacie.

Poprawiony `test_stage1a_integrity.sql` zwrócił `ALL LOCAL STAGE 1A INTEGRITY TESTS PASSED`. Kolejne liczniki potwierdziły zero fixture testowych po ROLLBACK.

## Następny draft — wspólny guard rezerwacji i rozchodu (2026-12-18)

- `supabase/drafts/20261218_stock_reservation_guard.sql` — nowy projekt triggerów wspólnej blokady;
- `supabase/verification/test_stock_reservation_guard.sql` — lokalny test zachowania i konfiguracji bezpieczeństwa;
- `supabase/drafts/20261216_stock_reservation_guard.sql` — oznaczony jako SUPERSEDED; nie używać.

Nowy draft nie został jeszcze zastosowany. Zmienia `fsm.check_stock_balance()` na SECURITY DEFINER z pustym `search_path`, ręczną kontrolą tenant JWT, odczytem aktywnych rezerwacji i tym samym advisory lock. Dodaje trigger na `store_private.stock_reservations`, który serializuje zmiany rezerwacji tą samą blokadą i zapobiega nadrezerwacji.

Przed wykonaniem wymagana jest lokalna kontrola SQL, następnie testy:
- rezerwacja większa od stanu fizycznego jest odrzucana;
- ADMIN nie może wydać zarezerwowanego zapasu;
- ADMIN może wydać wyłącznie wolną ilość;
- aktualizacja rezerwacji i rozchód w tej samej transakcji są spójne;
- powtórzenie tej samej operacji magazynowej jest idempotentne;
- użytkownik authenticated nie może wprowadzić obcego owner_id;
- trusted service_role działa wyłącznie w zaufanej ścieżce serwerowej;
- dwie oddzielne sesje PostgreSQL nie mogą przeprowadzić kolidującej rezerwacji i rozchodu.

Nie uznawać wspólnego magazynu za gotowy do przyjmowania płatnych zamówień przed testem współbieżności.

## Aktualny status kosztowy i produkcyjny

- Nie utworzono płatnej Supabase Development Branch.
- Nie wykonano migracji w zdalnym Supabase.
- Nie zmieniono produkcyjnych tabel, funkcji, triggerów, RLS, grants ani danych.
- Prace i testy Stage 1A dotychczas wykonane były na lokalnym Docker/Supabase.
- Produkcyjne FSM ADMIN i aktywny frontend FSM CLIENT pozostają nietknięte.
