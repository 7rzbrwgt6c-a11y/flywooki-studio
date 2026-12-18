# FSM CLIENT — projekt wspólnego zabezpieczenia rezerwacji i rozchodu magazynowego

**Data analizy:** 2026-12-16  
**Zakres:** projekt docelowej logiki; bez zmian w bazie i w kodzie FSM ADMIN.  
**Zbadany kod FSM ADMIN:** `main/index.html`, blob `e55c77c4c88043b09e835e3cbe6472afd11416b4`.

> Ten dokument jest specyfikacją do przygotowania i testów na lokalnym PostgreSQL. Nie jest zatwierdzoną ani uruchomioną migracją.

## 1. Co zostało potwierdzone w FSM ADMIN

W aktualnym `main/index.html` zapis operacji magazynowych do Supabase odbywa się przez wspólny helper `ctx.postRows('stock_operations', ...)`. Helper wysyła żądanie POST do REST API Supabase z tokenem zalogowanego użytkownika i profilem schematu `fsm`.

Wyszukane ścieżki zapisów obejmują m.in.:
- uzgadnianie operacji magazynowych dokumentów zakupowych;
- przenoszenie historii magazynowej;
- inicjalizację stanu początkowego produktów.

Zapis przechodzi przez tabelę `fsm.stock_operations`, dlatego trigger PostgreSQL na tej tabeli jest wspólnym punktem kontroli niezależnie od tego, która ścieżka FSM ADMIN tworzy operację. Nie należy dodawać osobnego magazynu sklepu ani polegać na walidacji wyłącznie w przeglądarce.

FSM ADMIN pomija pole `owner_id` w części zapisów i polega na domyślnym `auth.uid()`; trigger musi zachować zgodność z tą ścieżką i nie może zakładać, że klient przeglądarkowy podaje właściciela.

## 2. Stan obecnego triggera

W produkcyjnym DDL funkcja `fsm.check_stock_balance()`:
- jest `SECURITY INVOKER`;
- ma pusty `search_path`;
- pobiera blokadę `pg_advisory_xact_lock(hashtextextended(owner_id || ':' || product_id, 0))`;
- oblicza sumę `fsm.stock_operations.quantity_change` dla owner + product;
- odrzuca operację, która powoduje fizyczny stan poniżej zera.

Nie odczytuje `store_private.stock_reservations`. Z tego powodu aktualnie chroni stan fizyczny, ale nie ilość zarezerwowaną dla zamówień sklepu.

## 3. Docelowy niezmiennik dostępności

Dla każdej pary `owner_id + product_id`:

```text
physical_stock = SUM(fsm.stock_operations.quantity_change)

active_reserved =
  SUM(quantity_reserved - quantity_fulfilled)
  dla reservation_status IN ('reserved', 'partially_fulfilled')

available_stock = physical_stock - active_reserved
```

Warunek dla nowego rozchodu `delta < 0`:

```text
physical_stock + delta >= active_reserved
```

Warunek dla nowej lub zwiększonej rezerwacji:

```text
active_reserved_after <= physical_stock
```

Rezerwacja nie tworzy operacji magazynowej i nie zmienia widoku `fsm.stock_balance`. Widok nadal przedstawia stan fizyczny. Sklep powinien wyświetlać stan dostępny jako stan fizyczny minus aktywne rezerwacje.

## 4. Wspólna blokada — obowiązkowa

Każda ścieżka, która tworzy, zwiększa, zmniejsza, zwalnia lub realizuje rezerwację, musi pobierać dokładnie ten sam advisory lock co `fsm.check_stock_balance()`:

```sql
pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended(
    p_owner_id::text || ':' || p_product_id::text,
    0
  )
)
```

Dla zamówienia z wieloma produktami blokady należy pobierać w stabilnej kolejności UUID produktu. Ogranicza to ryzyko deadlocków.

Trigger na `fsm.stock_operations` musi:
1. pozyskać wspólną blokadę;
2. odczytać fizyczny stan po uwzględnieniu dotychczasowych operacji;
3. policzyć aktywne rezerwacje;
4. przy rozchodzie odrzucić zmianę, jeśli stan po rozchodzie byłby mniejszy od aktywnych rezerwacji;
5. nadal blokować fizyczny stan ujemny;
6. zwracać błąd bez zapisywania ruchu magazynowego.

Trigger na `store_private.stock_reservations` musi:
1. pozyskać ten sam lock;
2. przy INSERT/UPDATE policzyć pozostałe aktywne rezerwacje, wyłączając starą wersję aktualizowanego rekordu;
3. dodać ilość wynikającą z nowej wersji rekordu, jeśli jego status jest aktywny;
4. odrzucić transakcję, gdy suma rezerwacji przekroczy fizyczny stan;
5. nie pozwalać na zmianę `owner_id`, `product_id`, `order_id` i `order_item_id` istniejącej rezerwacji; korekta powinna być realizowana kontrolowaną ścieżką zwolnienia i utworzenia nowego rekordu.

## 5. Granica bezpieczeństwa i SECURITY DEFINER

Trigger magazynowy musi odczytać prywatne rezerwacje, choć `anon`, `authenticated` i `service_role` nie mają `USAGE` ani bezpośrednich uprawnień w `store_private`.

Nie wolno rozwiązać tego przez przyznanie tych ról dostępu do całego schematu lub wszystkich tabel.

Do oceny lokalnej pozostaje wąska funkcja triggera `SECURITY DEFINER`, własność zaufanej roli i stały pusty `search_path`. Przed zmianą trzeba:
- jawnie zweryfikować tożsamość `NEW.owner_id` względem `auth.uid()` dla roli `authenticated`;
- rozpoznać wyłącznie zaufany kontekst `service_role` dla operacji serwerowych;
- pozostawić polityki RLS na `fsm.stock_operations` i wymusić ich sprawdzenie dla żądania użytkownika;
- ograniczyć możliwość bezpośredniego wywołania funkcji i nie zwracać liczby rezerwacji przez publiczne RPC;
- zachować `SET search_path = ''` i pełne kwalifikowanie nazw obiektów;
- przetestować działanie z rolami authenticated, service_role i lokalnym postgres, w tym zachowanie RLS oraz `auth.uid()`.

Zmiana funkcji `fsm.check_stock_balance()` z SECURITY INVOKER na SECURITY DEFINER jest zmianą bezpieczeństwa, nie kosmetyczną. Nie wolno jej wdrażać bez testów i przeglądu.

## 6. Atomowa realizacja rezerwacji

Zmiana rezerwacji na fulfilled/released nie może być dostępna jako dowolny, osobny update z aplikacji. Inaczej system mógłby zwolnić rezerwację bez fizycznego rozchodu.

Docelowy zaufany endpoint bazy/API powinien w jednej transakcji:
1. sprawdzić status zamówienia i płatności;
2. pobrać blokady produktów w stabilnej kolejności;
3. sprawdzić pozostałe ilości rezerwacji;
4. zwiększyć `quantity_fulfilled` lub zwolnić niewykorzystaną część;
5. utworzyć odpowiadające operacje `fsm.stock_operations` z ujemną ilością, z unikalnym `client_operation_id`;
6. powiązać operację z zamówieniem/dokumentem przez `reference_id` i notatkę audytową;
7. zapisać zdarzenie zamówienia;
8. zatwierdzić całość jednym COMMIT.

Błąd dowolnego kroku musi wycofać zarówno zmianę rezerwacji, jak i operację fizyczną. Powtórzenie tego samego żądania nie może utworzyć drugiego rozchodu.

## 7. Moment rozchodu — wymaga decyzji biznesowej

Rekomendowany podział:
- utworzenie zamówienia i oczekiwanie na Tpay: ilość zostaje zarezerwowana, fizyczny stan się nie zmienia;
- poprawny podpis i potwierdzona płatność: zamówienie przechodzi do paid/confirmed, rezerwacja pozostaje aktywna;
- anulowanie lub wygaśnięcie nieopłaconego zamówienia: rezerwacja zostaje zwolniona;
- faktyczne wydanie towaru z magazynu: w transakcji zmniejszana jest rezerwacja i tworzony jest fizyczny rozchód.

Trzeba zatwierdzić, czy „faktyczne wydanie” oznacza przekazanie paczki przewoźnikowi, czy wcześniejsze wydanie magazynowe/picking, oraz analogiczny moment przy odbiorze osobistym.

## 8. Test współbieżności — warunek odbioru

Wymagany test z dwoma niezależnymi połączeniami PostgreSQL:

Scenariusz A — rezerwacja pierwsza:
1. fizyczny stan produktu wynosi 5;
2. transakcja A rezerwuje 3 i zatwierdza;
3. transakcja B próbuje utworzyć rozchód 3;
4. B musi zostać odrzucona, ponieważ po rozchodzie pozostałoby 2 przy aktywnej rezerwacji 3.

Scenariusz B — rozchód pierwszy:
1. fizyczny stan produktu wynosi 5;
2. transakcja B blokuje produkt i zatwierdza rozchód 3;
3. transakcja A próbuje zarezerwować 3;
4. A musi zostać odrzucona, ponieważ fizyczny stan wynosi już 2.

Scenariusz C — realizacja:
1. fizyczny stan = 5, aktywna rezerwacja = 3;
2. zaufana funkcja realizuje rezerwację 3 i tworzy rozchód -3;
3. po COMMIT fizyczny stan = 2, aktywna rezerwacja = 0;
4. powtórzenie tego samego klucza idempotencji nie zmienia już stanu ani historii.

Każdy scenariusz musi być wykonany na lokalnym PostgreSQL, na dwóch sesjach. Sam test pojedynczej transakcji nie potwierdza blokad.

## 9. Dalsza kolejność

1. Napisać lokalny draft funkcji triggera i triggera rezerwacji.
2. Przetestować zachowanie RLS i tożsamości użytkownika.
3. Uruchomić testy dwóch równoległych połączeń.
4. Przeprowadzić regresję FSM ADMIN: przyjęcie, zakup, rozchód, korekta, migracja historii i idempotencja.
5. Zaprojektować zaufany endpoint rezerwacji i atomowej realizacji.
6. Dopiero po odbiorze lokalnym rozważać integrację API FSM CLIENT.

**Status po analizie:** wspólny punkt zapisu FSM ADMIN został wskazany. Nie zmieniono jeszcze `fsm.check_stock_balance()`, triggerów, RLS, grantów, FSM ADMIN ani produkcyjnego Supabase.

## Aktualizacja projektu — draft wspólnego guardu 2026-12-18

Użytkownik zakończył wcześniej:
- Stage 1A integrity test: `ALL LOCAL STAGE 1A INTEGRITY TESTS PASSED`;
- potwierdzenie braku fixture po rollback: produkty, zamówienia, rezerwacje, webhooki i zapytania o wydruk = 0.

Przygotowano nowy draft:
- `supabase/drafts/20261218_stock_reservation_guard.sql`;
- test zachowania `supabase/verification/test_stock_reservation_guard.sql`.

Starszy draft `supabase/drafts/20261216_stock_reservation_guard.sql` jest oznaczony jako SUPERSEDED — nie stosować.

### Co robi nowy draft

1. Zmienia `fsm.check_stock_balance()` na `SECURITY DEFINER` właściciela postgres, z pustym `search_path`.
2. Jawnie weryfikuje `NEW.owner_id = auth.uid()` dla roli `authenticated`; dopuszcza trusted `service_role` oraz połączenie administracyjne `postgres/supabase_admin`. Pozostałe konteksty są odrzucane.
3. Liczy aktywne rezerwacje jako `SUM(quantity_reserved - quantity_fulfilled)` dla statusów `reserved` i `partially_fulfilled`.
4. Blokuje ujemny ruch, który obniżyłby fizyczny stan poniżej aktywnych rezerwacji lub poniżej zera.
5. Przy dodaniu/zwiększeniu rezerwacji pobiera dokładnie ten sam advisory lock `hashtextextended(owner_id || ':' || product_id, 0)` i odrzuca rezerwację ponad stan fizyczny.
6. Zmiana tożsamości rezerwacji (owner/product/order/item) jest niedozwolona; usunięcie rekordu jest odrzucane. Zwolnienie jest zmianą statusu.
7. Identyczny, już zapisany ruch magazynowy może być pominięty w triggerze po porównaniu klucza idempotencji i niezmiennych pól; reuse tego samego klucza z innym payloadem jest błędem.
8. Nie daje żadnej roli aplikacyjnej bezpośredniego dostępu do prywatnych tabel ani EXECUTE do funkcji triggerów.

### Status bezpieczeństwa

To zmienia dotychczasową granicę bezpieczeństwa z SECURITY INVOKER na SECURITY DEFINER, więc trzeba zweryfikować:
- tenant check dla JWT authenticated;
- brak możliwości przypisania obcego owner_id;
- zachowanie trusted service_role wyłącznie w serwerowym kontekście;
- brak bezpośrednich uprawnień i EXECUTE dla anon/authenticated/service_role;
- działanie z Supabase REST/PostgREST, nie tylko przez superuser SQL Editor.

### Ważna reguła fulfillment

Funkcja triggera stock operation pobiera ten sam advisory lock co trigger rezerwacji. Zaufana funkcja realizacji musi w JEDNEJ transakcji najpierw zmniejszyć pozostałą rezerwację (lub ustawić fulfilled/released), a następnie dodać ujemną operację do `fsm.stock_operations`. Oba triggery używają tego samego locka, więc kolejność ta nie pozwala ADMIN-owi równolegle wydać tej samej ilości.

### Niezmienny ogranicznik statusu

Guard liczy wyłącznie `reservation_status IN ('reserved','partially_fulfilled')`. Nie wygasza sam rezerwacji na podstawie `orders.expires_at` ani statusu płatności. Przyszłe API/worker musi jawnie zwolnić rezerwację po nieudanej płatności, anulowaniu lub wygaśnięciu. Jest to fail-closed: może czasowo blokować zapas, ale nie powinno pozwalać na oversell.

### Test behawioralny

`test_stock_reservation_guard.sql` jest transakcyjny i kończy się ROLLBACK. Sprawdza konfigurację SECURITY DEFINER, właściciela funkcji, pusty `search_path`, brak bezpośredniego EXECUTE, aktywność triggera, nadrezerwację, blokowanie rozchodu zarezerwowanego zapasu, dostępny rozchód, retry tej samej operacji, atomowe fulfillment, blokadę fizycznego stanu ujemnego i zakaz usuwania rezerwacji.

**Status:** oba pliki zapisane na gałęzi dokumentacyjnej; nowy patch nie został jeszcze zastosowany lokalnie, a test nie został uruchomiony.

**Warunek odbioru:** po pozytywnych testach sekwencyjnych konieczny jest rzeczywisty test dwóch równoległych połączeń PostgreSQL (rezerwacja kontra rozchód) i regresja FSM ADMIN. Bez tego nie wolno uznać integracji magazynowej za gotową.
