# FSM CLIENT — Etap 1: interfejs sklepu

**Gałąź:** `fsm-client/stage-1-storefront`  
**Katalog:** `/client`  
**Status:** prototyp interfejsu — dane demonstracyjne.

## Zakres wykonany

- Oddzielna aplikacja kliencka w katalogu `client/`; nie modyfikuje pliku FSM ADMIN `index.html`.
- Responsywny układ desktop/mobile.
- Identyfikacja FLYWOOKI STUDIO z wykorzystaniem istniejącego logo.
- Kierunek wizualny: ciemne tło, złote akcenty, techniczne tło inspirowane ścieżkami PCB.
- Sekcje: hero, kategorie, katalog, informacja o marce.
- Wyszukiwanie po nazwie i metadanych.
- Filtrowanie kategorii: wszystkie, filamenty, produkty 3D, akcesoria.
- Sortowanie katalogu.
- Koszyk: dodawanie, zmiana ilości, usuwanie pozycji, suma.
- Jawna informacja, że rekordy i ceny są demonstracyjne.

## Granice etapu

- Katalog w `client/app.js` jest lokalnym zestawem demonstracyjnym. Nie jest pobierany z Supabase.
- Brak połączenia z produkcyjnym FSM, brak logowania, rezerwacji, płatności, wysyłki i zapisu zamówień.
- Brak operacji zapisu do bazy i brak modyfikacji FSM ADMIN.
- Przycisk finalizacji pokazuje informację o kolejnym etapie; nie tworzy zamówienia.

## Uruchomienie lokalne

Otwórz `client/index.html` przez lokalny serwer statyczny lub opublikuj repozytorium na hostingu HTTPS. Logo i ikona są pobierane z katalogu głównego repozytorium.

## Kryteria odbioru

1. Strona otwiera się na desktopie i telefonie.
2. Wyszukiwarka, kategorie i sortowanie zmieniają widok katalogu.
3. Dodanie produktu aktualizuje licznik i koszyk.
4. Ilości można zmieniać, a pozycje usuwać.
5. Suma koszyka przelicza się poprawnie.
6. Wersja prezentacyjna nie wysyła żądań zapisu do Supabase i nie zmienia stanów magazynowych.

## Następny etap

Etap 2: zaprojektowanie i podłączenie bezpiecznego źródła publicznych danych produktowych. Wymaga to ustalenia publicznej listy pól i zasad widoczności produktów. Nie należy udostępniać danych wewnętrznych FSM, klucza `service_role`, kosztów zakupu ani pełnych rekordów magazynowych.
