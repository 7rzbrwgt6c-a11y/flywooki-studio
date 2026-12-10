# FSM CLIENT — decyzja i bramka integracyjna (10.12.2026)

## Potwierdzony cel
FSM CLIENT jest pełnoprawnym sklepem internetowym połączonym z FSM ADMIN i Supabase. Nie jest osobnym demonstratorem ani drugim magazynem.

## Ustalenia z repozytorium
- Główna gałąź `main` publikuje FSM ADMIN z `index.html`.
- FSM CLIENT ma osobny punkt wejścia `/client/`; nie wolno zastępować nim głównego panelu.
- Istnieją gałęzie `fsm-client/stage-1-storefront`, `fsm-client/stage-2-services-and-info` i `fsm-client/backend-stage-1`. Mają rozdzielone treści; nie wolno zakładać, że dowolna z nich jest już wdrożona na `main`.
- Sklep w `stage-2-services-and-info` ma 12 rekordów demo, koszyk w pamięci JS, przycisk checkout wyświetlający komunikat. Nie wysyła zamówień ani nie łączy się z Supabase.
- W backendowej gałęzi istnieje projekt migracji `store_private` oraz odczytowy skrypt `verify_stage1c_sales_stock.sql`. Migracja nie została uruchomiona w bazie.
- Model prywatny wiąże publikację/wariant z istniejącymi `fsm.products`; fizyczny stan ma pochodzić z `fsm.stock_balance`, ruchy z `fsm.stock_operations`, dokumenty końcowe z `fsm.sales_documents` i `fsm.sales_items`.
- Obecny przepływ FSM ADMIN synchronizuje dokument sprzedaży, pozycje i ruchy magazynowe osobnymi REST calls. Nie jest to jedna transakcja. Samo dodanie tabel rezerwacji nie zabezpiecza przed równoległym rozchodem w ADMIN.
- Założenia projektowe: rezerwacja dopiero po zweryfikowanym webhooku Tpay; fizyczny rozchód dopiero przy potwierdzonym wydaniu w FSM ADMIN; wtedy dokument sprzedaży i stock operation muszą powstać atomowo.
- Tpay redirect przeglądarki nie jest potwierdzeniem płatności. Furgonetka dla kuriera/punktu odbioru; odbiór osobisty bez etykiety kurierskiej.

## Blokada wdrożenia
Nie wykonywać migracji i nie tworzyć endpointów produkcyjnych, dopóki nie otrzymamy wyników wszystkich 9 sekcji `supabase/verification/verify_stage1c_sales_stock.sql` z docelowego Supabase i nie potwierdzimy, że wersja FSM ADMIN w repozytorium jest zgodna z wersją eksploatowaną. Nie umieszczać sekretów, JWT ani klucza service_role w repozytorium.

## Wynik bieżącego przeglądu
Brak połączenia narzędziowego do Supabase w tej sesji — nie wykonano SQL na bazie. GitHub zapewnił wyłącznie odczyt i zapis repozytorium. Nie dokonano żadnej zmiany produkcyjnej ani wdrożenia.
