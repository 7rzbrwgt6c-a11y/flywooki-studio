grant select on table fsm.catalog_categories to service_role;

update fsm.catalog_categories
set enabled = case
  when name = any(array[
    'PLA', 'HS-PLA', 'PLA SILK', 'PLA+', 'PETG', 'ABS', 'ASA', 'TPU',
    'Nylon (PA)', 'PC', 'PLA CF', 'PETG CF', 'PA CF', 'ASA CF'
  ]::text[]) then true
  when name = any(array['PA', 'Inny']::text[]) then false
  else enabled
end
where scope = 'filament';
