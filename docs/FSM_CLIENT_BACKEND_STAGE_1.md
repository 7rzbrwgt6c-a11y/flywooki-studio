# FSM CLIENT — backend stage 1

**Repository:** `7rzbrwgt6c-a11y/flywooki-studio`  
**Branch:** `fsm-client/backend-stage-1`  
**Baseline reviewed:** `main`, FSM v0.6.6 (the source and schema audit in the project handoff)  
**Status:** design only; no production database or FSM ADMIN application code changed.

## 1. Confirmed product decisions

- FSM CLIENT is a public storefront; FSM ADMIN remains the inventory and operations interface.
- Guest checkout is supported; customer accounts are optional.
- Storefront variants map to existing individual rows in `fsm.products`; no duplicate stock catalog.
- Store availability is physical stock minus active reservations.
- Stock is reserved only after confirmed payment.
- Physical stock is deducted only when the employee confirms release/issue of the order.
- On confirmation of release in FSM ADMIN, the sales document is created automatically in the same backend transaction as stock issue and reservation settlement.
- Delivery methods:
  - courier to customer address;
  - carrier pickup point selected on the Furgonetka map;
  - personal pickup at one centrally configured pickup address.
- Personal pickup has no Furgonetka shipment and currently has a proposed delivery cost of PLN 0; final commercial configuration remains to be confirmed.
- Furgonetka integration should use the existing account templates where the supported API allows it. The legacy package-template endpoints are deprecated, so the integration must detect unavailability and fail safely rather than silently creating a parallel template system.
- Tpay is the payment provider. A browser success redirect is not proof of payment; only a verified server-side notification can confirm payment.

## 2. System boundaries

### Existing authoritative schema: `fsm`

Continue using existing:
- `fsm.products` for product/SKU records and current sales price;
- `fsm.stock_balance` for physical stock read model;
- `fsm.stock_operations` as the immutable stock movement ledger;
- `fsm.sales_documents` and `fsm.sales_items` for the sales document generated at fulfillment.

Do not create a second product catalog, physical stock ledger, or independent sales-document system.

### New private store schema: `store_private`

Proposed entities:
- `product_publication`: public storefront grouping, slug, copy, SEO fields, publication state;
- `product_variants`: mapping of a publication to one existing `fsm.products` row, plus storefront variant attributes and sort order;
- `product_gallery`: multiple storefront images per publication;
- `orders`: order header, customer snapshot, totals, delivery selection, separate order/payment/fulfillment states;
- `order_items`: immutable line snapshots and FK to the original FSM product;
- `stock_reservations`: per-order/per-SKU reserved quantities and lifecycle;
- `payments`: provider, transaction ID, amount, currency, status and timestamps;
- `shipments`: carrier/service, Furgonetka package ID, tracking and shipment state;
- `order_events`: append-only order audit trail;
- `webhook_events`: provider event IDs, verification and processing outcome;
- `order_sales_documents` (or equivalent FK mapping): explicit relation between an online order and its generated `fsm.sales_documents` row.

Table names and column definitions remain subject to the final schema/export review.

## 3. Critical inventory rules

### Availability

`available_qty = physical_qty - active_reserved_qty`

A reservation does not create a stock movement and does not change `fsm.stock_balance`.

### Reservation after payment

The verified Tpay webhook calls one idempotent backend operation that:
1. verifies provider transaction ID, order binding, amount and currency;
2. locks all affected product/SKU rows in deterministic order;
3. recalculates physical stock and active reservations;
4. reserves all order lines or none;
5. records the payment and reservation events in the same transaction.

If stock is insufficient, no partial reservation is allowed. The order enters a stock-conflict/manual-resolution path and must not be marked ready for fulfillment. Refund handling is a separate idempotent Tpay operation.

### Preventing FSM ADMIN from consuming reserved stock

The existing physical-stock guard alone does not protect reserved quantities. Before go-live, all stock-out operations from both FSM ADMIN and online fulfillment must use a shared per-SKU serialization/locking strategy and enforce:

`physical_qty - active_reserved_qty - requested_issue_qty >= 0`

The online fulfillment transaction must settle the corresponding reservation and write the physical stock movement atomically. Ordinary FSM ADMIN stock issues must not be able to consume quantities reserved for paid online orders.

The existing immutable `fsm.stock_operations` ledger remains the only physical movement ledger. No UPDATE/DELETE of stock operations.

## 4. Automatic sales document at release

The FSM ADMIN action is **Confirm release / issue**. It triggers one server-side transaction:

1. authorize the FSM ADMIN operator;
2. lock the order and all relevant SKUs;
3. verify paid status, reservation status and fulfillable quantities;
4. create one `fsm.sales_documents` header;
5. create `fsm.sales_items` rows with historical item snapshots;
6. create exactly one `sale` stock operation per issued SKU, referencing the created sales document using the existing document-reference convention;
7. record the order-to-sales-document mapping;
8. settle/consume the reservations;
9. append an order event and update fulfillment/order state.

If any step fails, the whole transaction rolls back. An idempotency key and unique order-to-document mapping prevent a second document or duplicate stock issue on retries.

**Still unresolved:** the default `sales_documents.document_type` and document numbering/series must be selected from the existing FSM configuration and legal/business requirements. Do not hardcode a type based on assumption.

## 5. Delivery model

Store the chosen delivery method as a typed value:
- `courier`;
- `pickup_point`;
- `personal_pickup`.

Persist a checkout-time snapshot:
- courier: receiver address and selected service;
- pickup point: provider, point code/ID, name, address, country and any provider-specific original point ID;
- personal pickup: the configured pickup-place ID plus a snapshot of its display name/address.

Changing the centrally configured personal-pickup address must not rewrite existing orders.

Furgonetka checkout service selection and merchant package templates are distinct concepts. The checkout selects a delivery service / pickup point; FSM ADMIN uses the merchant's saved package template when creating the parcel. The integration must not assume a deprecated template-list endpoint is reliable.

## 6. Backend API / RPC responsibilities

Public client calls only controlled server operations:
- `list_storefront_catalog`;
- `get_storefront_product`;
- `quote_checkout`;
- `create_store_order`;
- `create_tpay_transaction`;
- `get_customer_order_status`.

Provider callbacks and staff-only actions:
- `handle_tpay_notification`;
- `reserve_paid_order`;
- `release_order_reservation`;
- `fulfill_store_order`;
- `create_furgonetka_shipment`;
- `refresh_shipment_status`;
- `cancel_store_order`.

Names are logical API contracts, not deployed functions.

## 7. Security constraints

- No `service_role` key or provider secret in browser code.
- Customers must not inherit the existing FSM ADMIN `authenticated` access model.
- `store_private` is not directly exposed to `anon` or storefront customers.
- Public catalog responses expose only approved fields; never purchase cost, margin, supplier data, internal notes or raw stock ledger.
- Guest order access requires a separate high-entropy access token or verified email/OTP; order number/UUID alone is not authorization.
- RLS, schema USAGE, table grants and function EXECUTE privileges must be tested using real JWT roles.
- Every state transition and staff action is audited.

## 8. Required implementation gates

Do not write or run production migrations until these are available and reviewed:
1. current full SQL definitions for the relevant `fsm` tables, views, constraints, indexes, functions and triggers;
2. current RLS policies and schema/table/function grants;
3. exact current FSM ADMIN source and sales-document creation path;
4. confirmation of test Supabase project/environment;
5. chosen document type, numbering series and tax/accounting rules;
6. confirmation of the central personal-pickup address and Furgonetka API/template capability.

No credentials, access tokens, database passwords or `service_role` keys should be put in this repository or chat.

## 9. Acceptance tests

- Two simultaneous purchases for the last unit: at most one reservation succeeds.
- An ordinary FSM ADMIN stock issue cannot consume a paid order's reserved unit.
- Duplicate Tpay webhook does not create another reservation or payment transition.
- Wrong amount/currency/order binding is rejected.
- Stock conflict after successful payment does not create a partial reservation or sales document.
- Repeated fulfillment request creates one sales document and one stock issue only.
- Any failure during fulfillment rolls back document, items, stock movement and reservation settlement together.
- Personal pickup creates no Furgonetka shipment.
- Pickup-point checkout persists a stable point identifier and address snapshot.
- Historical order snapshots remain unchanged after product, price or pickup-address edits.
- Customer cannot read another customer's order or any private FSM inventory fields.

## 10. Current state

This branch contains a backend design document only. No SQL migration, Edge Function, production database mutation, or FSM ADMIN source modification has been performed.


## 11. Etap 1A — projekt migracji SQL

Przygotowano roboczą migrację:
- `supabase/migrations/20261207100000_store_private_stage1a.sql`

Przygotowano również wyłącznie odczytowy preflight:
- `supabase/verification/verify_stage1a_prerequisites.sql`

Migracja projektuje tabele publikacji produktów, wariantów, galerii, zamówień, pozycji zamówień, rezerwacji, płatności, wysyłek, zdarzeń zamówień i webhooków. Dodaje tenant-safe klucze obce do `fsm.products(owner_id,id)`, indeksy, ograniczenia integralności oraz domyślną odmowę bezpośredniego dostępu przez RLS i brak grantów dla ról klienckich.

**Status:** plik migracji zapisany i ponownie odczytany z gałęzi GitHub. Nie został uruchomiony na żadnej bazie Supabase. Nie zmieniono istniejących triggerów ani tabel FSM.

Przed wykonaniem wymagane są wyniki preflight, weryfikacja wersji PostgreSQL (migracja używa składni kolumnowej `ON DELETE SET NULL` dostępnej od PostgreSQL 15), potwierdzenie, że `store_private` nie istnieje i nie jest wystawiony przez PostgREST, oraz test na środowisku staging.

Funkcje RPC, automatyczne rezerwacje i atomowe wydanie nie są częścią tej migracji — zostaną zaprojektowane po potwierdzeniu rzeczywistego schematu i modelu uprawnień.


## 12. Etap 1B — wynik preflight Supabase

Wyniki przekazane z SQL Editor:
- `fsm.products`: 20 rekordów, 0 pustych `owner_id`, 0 duplikatów pary `(owner_id,id)`.
- Kolumny tabeli `fsm.products` potwierdzone; typy `id` i `owner_id` to UUID, `sale_price` to `numeric(12,2)`, `unit_weight` to `numeric(12,3)`, `item_type` to `text`.
- Role `anon`, `authenticated`, `postgres`, `service_role` istnieją; `anon` i `authenticated` nie omijają RLS, `service_role` i `postgres` mają BYPASSRLS.
- `fsm.products` ma RLS włączone, FORCE RLS wyłączone oraz politykę `owner_products` z warunkiem `owner_id = auth.uid()` dla USING i WITH CHECK.
- Granty `fsm.products`: `authenticated` ma SELECT/INSERT/UPDATE/DELETE; w sprawdzonym widoku nie wykazano grantów dla `anon` ani `service_role`; `postgres` ma uprawnienia administracyjne.
- PostgreSQL `17.12` — spełnia wymóg PostgreSQL 15+.
- Schemat `store_private` nie istniał w chwili kontroli.
- Początkowo brakowało indeksu unikalnego dokładnie na `(owner_id,id)`. Następnie w bazie utworzono i potwierdzono indeks `fsm.products_owner_id_id_uidx`, unikalny i prawidłowy. Istniejący PK `products_pkey(id)` pozostał bez zmian.

**Uwaga o zmianie bazy:** indeks `products_owner_id_id_uidx` został utworzony bezpośrednio w SQL Editor. Jest to jedyna potwierdzona zmiana schematu wynikająca z tej kontroli. Nie uruchomiono migracji `store_private` i nie zmieniono tabel, triggerów ani kodu FSM ADMIN.

Migracja Stage 1A została dostosowana do dokładnej nazwy już istniejącego indeksu i używa `CREATE UNIQUE INDEX IF NOT EXISTS`, aby nie próbować tworzyć drugiego, równoważnego indeksu. Zmiana została zapisana na gałęzi `fsm-client/backend-stage-1`.

**Ograniczenie:** preflight potwierdza tylko sprawdzone elementy. Nie zastępuje pełnego eksportu definicji tabel, widoków, funkcji, triggerów, polityk i grantów wymaganych przed testem integracyjnym. Nie stanowi też wykonania ani walidacji migracji przez silnik PostgreSQL.
