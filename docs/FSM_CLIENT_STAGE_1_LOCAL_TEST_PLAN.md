# FSM CLIENT — lokalny plan walidacji Stage 1A

**Data:** 2026-12-15  
**Gałąź:** `fsm-client/backend-stage-1`  
**Status:** plan gotowy; testy SQL nie zostały uruchomione z tej sesji.

## Warunek startowy

Nie uruchamiać testów migracji, dopóki nie zostanie uzyskany i sprawdzony DDL baseline produkcyjnego schematu `fsm`. Obecny runtime nie zawiera `supabase`, `pg_dump`, `psql`, Dockera ani lokalnego PostgreSQL. Nie ma więc możliwości uczciwego odtworzenia bazy ani wykonania testów integracyjnych z tej sesji.

## Kolejność lokalna

1. W katalogu repozytorium przełączyć się na `fsm-client/backend-stage-1` i pobrać zmiany.
2. Zainstalować Supabase CLI oraz Docker Desktop na komputerze deweloperskim.
3. Uruchomić `supabase init`, tylko jeśli katalog nie ma już `supabase/config.toml`.
4. Wykonać `supabase login` oraz `supabase link --project-ref cgjmsdoeiohzefucxrev`. Hasło bazy i token CLI pozostają lokalne — nie wysyłać ich na czat ani do repozytorium.
5. Wygenerować wyłącznie DDL: `supabase db dump --linked --schema fsm -f supabase/baseline/fsm_schema_2026-12-15.sql`.
6. Sprawdzić dump pod kątem danych, sekretów, connection strings oraz definicji spoza `fsm`. Nie commitować go przed przeglądem.
7. Uruchomić lokalną bazę przez `supabase start`; odtworzyć dump na lokalnym DB URL z `supabase status`. Nie używać produkcyjnego DB URL jako celu restore.
8. Dopiero po potwierdzeniu zgodności lokalnego schematu uruchomić bazową migrację Stage 1A, a następnie plik `supabase/drafts/20261215_stage1a_review_patch.sql`.

## Testy migracji i relacji

| ID | Test | Oczekiwany wynik |
|---|---|---|
| MIG-01 | Utworzenie schematu i tabel na czystym baseline | Wszystkie tabele tworzą się bez błędu |
| MIG-02 | FK produktu do `fsm.products(owner_id,id)` | Próba użycia produktu innego właściciela odrzucona |
| MIG-03 | Relacja `order_sales_documents` | Dokument sprzedaży z innego ownera odrzucony |
| MIG-04 | Dwa mapowania dokumentu do jednego zamówienia | Drugie mapowanie odrzucone |
| MIG-05 | Pusty/whitespace `idempotency_key` | Wstawienie odrzucone |
| MIG-06 | `webhook_events` bez ownera na etapie received | Dozwolone |
| MIG-07 | Zdarzenie processed bez ownera | Odrzucone |
| MIG-08 | Plik z zerowym rozmiarem lub pustą ścieżką | Odrzucony |
| SEC-01 | SELECT z `anon` do `store_private` | Odmowa |
| SEC-02 | SELECT/INSERT/UPDATE z `authenticated` do `store_private` | Odmowa bez pośredniego, zatwierdzonego API |
| SEC-03 | Kontrola konfiguracji Storage | Bucket prywatny, bez publicznego odczytu |
| API-01 | Weryfikacja podpisu webhooka | Niezweryfikowane zdarzenie nie zmienia płatności ani zamówienia |
| API-02 | Ponowiony webhook tego samego ID | Jedna płatność i jeden efekt biznesowy |
| API-03 | Powtórzone żądanie checkout z tym samym kluczem | Jedno zamówienie |
| API-04 | Powtórzona operacja tworzenia dokumentu FSM | Jeden dokument i jedno mapowanie |

## Test krytyczny — współbieżność FSM ADMIN + FSM CLIENT

Ten test jest BLOKUJĄCY i nie jest jeszcze możliwy do zaliczenia na podstawie samego projektu tabel.

Obecny `fsm.check_stock_balance()`:
- blokuje transakcję po `owner_id + product_id` przez `pg_advisory_xact_lock(hashtextextended(...,0))`;
- liczy wyłącznie fizyczny stan z `fsm.stock_operations`;
- odrzuca wynik poniżej zera;
- jest funkcją `SECURITY INVOKER` z pustym `search_path`.

Nie czyta rezerwacji z `store_private.stock_reservations`. Nie wolno więc stwierdzić, że rezerwacje będą chronić przed rozchodem w FSM ADMIN.

Warunki zaliczenia:
1. wybrać i wdrożyć na LOCAL kontrolowany dostęp funkcji triggera do aktywnych rezerwacji bez otwierania prywatnego schematu klientom;
2. zarówno ścieżka rezerwacji, jak i rozchodu używa dokładnie tego samego klucza blokady;
3. po uwzględnieniu aktywnych rezerwacji ADMIN nie może wydać zarezerwowanego towaru;
4. rozchód realizujący rezerwację w jednej transakcji zmniejsza rezerwację i stan fizyczny dokładnie raz;
5. rollback dowolnego kroku przywraca poprzedni stan;
6. równoległe próby sprzedaży nie powodują ujemnego stanu dostępnego ani podwójnego rozchodu.

Nie uznawać testu za zaliczony na podstawie testu jednostkowego tabeli — potrzebne są dwie rzeczywiste równoległe transakcje PostgreSQL.

## Testy regresji FSM ADMIN

- dodanie przyjęcia magazynowego;
- zwykły rozchód z magazynu;
- rozchód poniżej fizycznego stanu — odrzucony;
- rozchód, który narusza aktywną rezerwację — odrzucony;
- korekta/zwrot zgodnie z obecnym modelem operacji;
- brak możliwości UPDATE/DELETE istniejącej operacji magazynowej;
- widok `fsm.stock_balance` zwraca dotychczasowe wartości i nadal ma `security_invoker=true`.

## Testy kwot i dokumentów

- snapshot ceny produktu pozostaje niezmienny po zmianie ceny w FSM ADMIN;
- sumy netto/brutto/rabaty zaokrąglają się do grosza zgodnie z jedną regułą serwerową;
- dokument FSM powstaje w tym samym procesie idempotentnym co mapowanie;
- ponowienie transakcji nie duplikuje pozycji sprzedaży ani operacji magazynowej.

## Wynik i status

**Nie uruchomiono testów.** Brak lokalnego silnika i DDL baseline uniemożliwia oznaczenie migracji jako przetestowanej. Plik patcha jest draftem do użycia wyłącznie po odtworzeniu baseline i wykonaniu przeglądu.

## Aktualizacja wykonania — 2026-12-16

Użytkownik wykonał na lokalnym PostgreSQL:
- odtworzenie DDL baseline FSM z 2026-12-16;
- bazową migrację Stage 1A — 10 tabel;
- poprawkę Stage 1A — dodatkowe 3 tabele.

Wynik kontroli po poprawce:
- `store_private`: 13 tabel;
- RLS aktywne i wymuszone: 13/13;
- bezpośrednie uprawnienia do tabel dla `anon`, `authenticated`, `service_role`: brak;
- USAGE w schemacie `store_private` dla tych ról: brak;
- `webhook_events.owner_id` jest nullable;
- cztery kluczowe FK dotyczące mapowania sprzedaży oraz plików wycen są zwalidowane;
- brak polityk bezpośredniego dostępu w `store_private`.

Plik dodatkowych ograniczeń relacyjnych:
- `supabase/drafts/20261216_stage1a_relational_integrity_patch.sql`.

Wykryte luki, które patch ten ma zamknąć:
1. wariant zamówienia musi należeć do tego samego produktu FSM co `order_items.product_id`;
2. rezerwacja musi wskazywać dokładnie tę samą pozycję zamówienia, zamówienie oraz produkt;
3. status rezerwacji musi być spójny z `quantity_fulfilled`;
4. zdarzenie webhooka może być oznaczone jako verified/processed dopiero po weryfikacji podpisu i powiązaniu z ownerem; processed wymaga `processed_at`.

**Status dodatkowego patcha:** zapisany w gałęzi dokumentacyjnej; oczekuje na zastosowanie i testy lokalne. Nie wykonano go w produkcji.

**Nadal blokujące:**
- wspólna ochrona rezerwacji i rozchodu na tym samym advisory lock co `fsm.stock_operations`;
- wąski kontrakt API / RPC dla zaufanego backendu;
- testy dwóch równoległych transakcji ADMIN/CLIENT;
- testy zachowania webhooków i pełnej idempotencji end-to-end;
- konfiguracja prywatnego Storage bucketu i polityk dostępu;
- ustalenie procesu dokumentu sprzedaży i reguł podatkowych.

### Dodatkowy przegląd integralności danych — 2026-12-16

Przed testami zachowania wykryto dwa powiązania, których pierwotna migracja nie wymuszała:
- `order_items.product_variant_id` wskazywał wariant i `product_id` osobno, bez sprawdzenia, czy wariant należy do tego samego produktu;
- `stock_reservations.order_id`, `order_item_id` i `product_id` były sprawdzane niezależnie, więc w teorii można było połączyć rezerwację z inną pozycją/zamówieniem/produktem tego samego ownera.

Dodano projekt patcha:
- `supabase/drafts/20261216_stage1a_relational_integrity_patch.sql`.

Patch dodaje klucze unikalne złożone i zastępuje niezależne FK jednym FK obejmującym owner + order + item + product. Dodatkowo wymusza zgodność statusu rezerwacji z ilością zrealizowaną i blokuje przejście webhooka do stanu verified/processed bez weryfikacji podpisu i powiązania z ownerem.

Dodano transakcyjny test zachowania:
- `supabase/verification/test_stage1a_integrity.sql`.
Test używa wyłącznie losowych danych lokalnych i kończy się `ROLLBACK`; obejmuje warianty, rezerwacje, webhooki, mapowanie dokumentu sprzedaży i wycenę wydruku.

**Status obu plików:** zapisane w repozytorium; nowy patch i test nie zostały jeszcze uruchomione. Test wymaga wcześniejszego zastosowania nowego patcha.

### Korekta harnessu testowego — 2026-12-16

Pierwsze uruchomienie `test_stage1a_integrity.sql` potwierdziło trzy relacje (wariant-produkt, rezerwacja-produkt, rezerwacja-zamówienie), po czym zatrzymało się na błędzie w samym skrypcie testowym. Jeden test próbował jednocześnie wywołać brakującą pozycję zamówienia i nieprawidłowy status rezerwacji; PostgreSQL zgłosił naruszenie CHECK, a skrypt obsługiwał tylko FK violation.

Poprawiono test: usunięto złożony przypadek, a niespójny status jest teraz sprawdzany na poprawnie istniejącej pozycji zamówienia. Dzięki temu test izoluje oczekiwane naruszenie CHECK.

**Status:** poprawiony plik został opublikowany, ale musi zostać ponownie pobrany do lokalnego worktree i ponownie uruchomiony. Nie oznaczać całego zestawu testów jako zaliczonego, dopóki skrypt nie zakończy się komunikatem `ALL LOCAL STAGE 1A INTEGRITY TESTS PASSED` oraz `ROLLBACK`.

### Wynik testów integralności i następny etap magazynowy — 2026-12-16

Użytkownik uruchomił poprawiony `supabase/verification/test_stage1a_integrity.sql` na lokalnym PostgreSQL i otrzymał komunikat:

`ALL LOCAL STAGE 1A INTEGRITY TESTS PASSED`

Oznacza to, że pozytywne i negatywne przypadki w tym zestawie przeszły. Skrypt kończy się poleceniem `ROLLBACK`; przed dalszymi testami warto potwierdzić, że fixture nie pozostały w lokalnych tabelach.

Przeanalizowano też rzeczywisty kod FSM ADMIN z `main/index.html` (blob SHA `e55c77c4c88043b09e835e3cbe6472afd11416b4`). Zapis operacji do `fsm.stock_operations` odbywa się przez wspólny helper `ctx.postRows` z tokenem zalogowanego użytkownika. Występują ścieżki uzgadniania zakupów, przenoszenia historii magazynowej i stanu początkowego. Dlatego kontrola przez trigger tabeli `fsm.stock_operations` jest wspólnym punktem ochrony dla tych ścieżek.

Nowe pliki przygotowane, ale nieuruchomione:
- `docs/FSM_CLIENT_STOCK_RESERVATION_INTEGRATION_DESIGN_2026-12-16.md` — projekt wspólnego advisory lock, reguł dostępności, bezpieczeństwa SECURITY DEFINER i testu współbieżności.
- `supabase/drafts/20261216_stock_reservation_guard.sql` — lokalny draft zmiany istniejącego triggera FSM i dodania triggera rezerwacji.
- `supabase/verification/test_stock_reservation_guard.sql` — test lokalny: nadrezerwacja, blokowanie rozchodu zarezerwowanego towaru, wykorzystanie ilości wolnej, idempotentny retry i atomowa realizacja.

**Ważna uwaga:** projekt triggera podnosi funkcję `fsm.check_stock_balance()` do `SECURITY DEFINER`, aby mogła bezpośrednio odczytać prywatne rezerwacje mimo braku uprawnień ról aplikacyjnych do `store_private`. Jest to zmiana granicy bezpieczeństwa. Musi być przetestowana lokalnie z rolami `authenticated`, `service_role` oraz połączeniem administracyjnym. Nie wykonywać na produkcji.

**Nie uznawać integracji magazynowej za gotową** bez testu dwóch równoległych połączeń PostgreSQL i potwierdzenia, że FSM ADMIN nie może wydać zarezerwowanej ilości.

### Lokalny baseline i migracje — wykonanie potwierdzone 2026-12-16

Użytkownik wygenerował lokalnie DDL:
`supabase/baseline/fsm_schema_2026-12-16.sql` (27 116 B; lokalnie, nie opublikowano go w repozytorium).

Statyczna kontrola DDL:
- 14 tabel;
- 1 widok;
- 4 funkcje;
- 4 triggery;
- 24 indeksy;
- 16 polityk;
- 11 FK;
- brak `INSERT INTO`, brak `COPY FROM`, brak JWT/service-role/API key/connection URI.
- DDL zawiera stały adres administratora w politykach, dlatego plik pozostaje prywatny/lokalny.

Użytkownik odtworzył ten schemat w lokalnym Supabase i potwierdził:
- 14 tabel FSM, 1 widok `fsm.stock_balance`;
- 4 funkcje, 4 triggery, 16 polityk;
- RLS na wszystkich 14 tabelach;
- indeks `products_owner_id_id_uidx` istnieje;
- `fsm.stock_balance` zachowuje `security_invoker=true`.

Lokalne migracje:
- Stage 1A utworzył 10 tabel w `store_private`;
- review patch utworzył 3 kolejne tabele;
- po review patch: 13/13 tabel z RLS enabled i FORCE RLS, brak bezpośrednich uprawnień tabel i USAGE dla `anon`, `authenticated`, `service_role`;
- `webhook_events.owner_id` jest nullable;
- cztery powiązania nowych tabel mają `convalidated=true`.

Poprawiony `test_stage1a_integrity.sql` zakończył się komunikatem:
`ALL LOCAL STAGE 1A INTEGRITY TESTS PASSED`.

Użytkownik potwierdził następnie, że fixture testowe zostały wycofane:
- testowe produkty = 0;
- testowe zamówienia = 0;
- rezerwacje testowe = 0;
- testowe zdarzenia webhook = 0;
- testowe zapytania o wydruk = 0.

### Wspólny guard FSM ADMIN + FSM CLIENT — projekt 2026-12-18

Nowy draft:
- `supabase/drafts/20261218_stock_reservation_guard.sql`.

Nowy test behawioralny:
- `supabase/verification/test_stock_reservation_guard.sql`.

Wcześniejszy plik `20261216_stock_reservation_guard.sql` został oznaczony jako SUPERSEDED — nie stosować go.

Nowy draft:
- zmienia `fsm.check_stock_balance()` na `SECURITY DEFINER` właściciela postgres, `search_path = ''`;
- ręcznie sprawdza, czy JWT authenticated ma `owner_id = auth.uid()`; dopuszcza trusted `service_role` i lokalnego `postgres/supabase_admin`;
- przy rozchodzie liczy aktywne rezerwacje i blokuje tylko ruchy ujemne, które naruszyłyby zarezerwowaną ilość lub ujemny stan fizyczny;
- rezerwacje pobierają dokładnie ten sam advisory lock `hashtextextended(owner_id || ':' || product_id, 0)`;
- blokuje zmianę tożsamości rezerwacji i jej DELETE (zwalnianie przez status);
- pozwala na rezerwację/rozchód w tej samej transakcji: najpierw aktualizacja `quantity_fulfilled` lub zwolnienie, potem wpis do `fsm.stock_operations`;
- nie przyznaje bezpośredniego dostępu do prywatnych tabel ani EXECUTE do funkcji triggerów.

**Status nowego draftu:** zapisany, ale NIE zastosowany lokalnie. Jego test behawioralny również nie został jeszcze uruchomiony.

**Krytyczne ograniczenie:** sam test sekwencyjny nie wystarcza. Przed akceptacją wymagany jest rzeczywisty test dwóch równoległych sesji PostgreSQL (rezerwacja kontra rozchód), test roli authenticated z prawidłowym i obcym owner_id, test trusted service_role oraz regresja wszystkich ścieżek FSM ADMIN.

**Nadal poza zakresem nowego patcha:** API/RPC zamówień, wygaśnięcie nieopłaconych rezerwacji, webhook Tpay, Edge Functions, Furgonetka, Storage klienta i dokumenty sprzedaży end-to-end.

## Instrukcja uruchomienia shared stock guard — lokalnie

Po pobraniu najnowszej gałęzi `fsm-client/backend-stage-1` w lokalnym worktree:

```powershell
git fetch origin

git show origin/fsm-client/backend-stage-1:supabase/drafts/20261218_stock_reservation_guard.sql |
  Set-Content -Encoding ASCII .\supabase\drafts\20261218_stock_reservation_guard.sql

git show origin/fsm-client/backend-stage-1:supabase/verification/test_stock_reservation_guard.sql |
  Set-Content -Encoding ASCII .\supabase\verification\test_stock_reservation_guard.sql

docker cp .\supabase\drafts\20261218_stock_reservation_guard.sql supabase_db_flywooki-studio-backend-stage-1:/tmp/stock_reservation_guard.sql

docker exec supabase_db_flywooki-studio-backend-stage-1 psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /tmp/stock_reservation_guard.sql

docker cp .\supabase\verification\test_stock_reservation_guard.sql supabase_db_flywooki-studio-backend-stage-1:/tmp/test_stock_reservation_guard.sql

docker exec supabase_db_flywooki-studio-backend-stage-1 psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f /tmp/test_stock_reservation_guard.sql
```

Nie dodawać `--single-transaction` do psql, ponieważ sam plik patcha zawiera `BEGIN/COMMIT`, a test zawiera `BEGIN/ROLLBACK`.

Pozytywny wynik testu sekwencyjnego powinien zawierać:
`ALL LOCAL STOCK RESERVATION GUARD TESTS PASSED` oraz końcowe `ROLLBACK`.

## Test współbieżności — nadal wymagany

Test `test_stock_reservation_guard.sql` jest sekwencyjny. Nie dowodzi jeszcze wyścigu dwóch połączeń. Po zaliczeniu go należy wykonać osobny test na dwóch niezależnych sesjach PostgreSQL:
- sesja A trzyma blokadę po utworzeniu rezerwacji;
- sesja B próbuje utworzyć rozchód tego samego owner+product;
- po COMMIT sesji A sesja B musi zostać odrzucona, ponieważ naruszałaby aktywną rezerwację.

Należy też przetestować scenariusz odwrotny: najpierw commit rozchodu, a potem próba rezerwacji. Obie operacje muszą być serializowane tym samym kluczem advisory lock.

**Nie uznawać integracji magazynowej za gotową po samym teście sekwencyjnym.**
