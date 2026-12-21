create or replace view public.storefront_products as
select p.id as product_id,p.name,p.manufacturer,p.material,p.color,p.cn_code,p.item_type,p.sale_price,p.unit_weight,pub.featured_rank,
 coalesce(av.is_available,false) as available,
 p.catalog_category_id,p.catalog_subcategory_id,p.storefront_bestseller,p.storefront_new,p.storefront_promotion,
 coalesce(d.short_description,'') as short_description,coalesce(d.full_description,'') as full_description,
 coalesce(d.technical_specs,'{}'::jsonb) as technical_specs,coalesce(d.gallery_urls,'{}'::text[]) as gallery_urls,
 coalesce(d.delivery_time,'') as delivery_time,coalesce(v.variants,'[]'::jsonb) as variants,
 coalesce(d.shipping_required,true) as shipping_required,coalesce(d.related_product_ids,'{}'::uuid[]) as related_product_ids,
 coalesce(d.tile_image_path,'') as tile_image_path
from fsm.products p
join fsm.storefront_publications pub on pub.product_id=p.id and pub.is_published
left join fsm.storefront_availability av on av.product_id=p.id
left join fsm.product_storefront_details d on d.product_id=p.id
left join lateral(select jsonb_agg(jsonb_build_object('id',pv.id,'sku',pv.sku,'name',pv.name,'option_values',pv.option_values,'price_override',pv.price_override,'stock_quantity',pv.stock_quantity,'image_url',pv.image_url,'sort_order',pv.sort_order) order by pv.sort_order,pv.name) as variants from fsm.product_variants pv where pv.product_id=p.id and pv.is_active) v on true
where p.active and p.deleted_at is null and p.item_type=any(array['filament','product','service']::text[]);
create or replace function public.create_storefront_order(
 p_customer_name text,
 p_customer_email text,
 p_customer_phone text,
 p_delivery_method text,
 p_shipping_address jsonb,
 p_customer_note text,
 p_items jsonb
) returns jsonb
language plpgsql
security definer
set search_path = fsm, public
as $function$
declare
 v_owner uuid;
 v_order uuid := gen_random_uuid();
 v_number text;
 v_line jsonb;
 v_product_id uuid;
 v_product record;
 v_qty integer;
 v_subtotal numeric(12,2) := 0;
 v_lines jsonb := '[]'::jsonb;
begin
 if length(trim(coalesce(p_customer_name,''))) < 2 or length(trim(coalesce(p_customer_name,''))) > 160 then
  raise exception 'Podaj imię i nazwisko.';
 end if;
 if length(trim(coalesce(p_customer_email,''))) < 5 or length(trim(coalesce(p_customer_email,''))) > 254 or position('@' in p_customer_email)=0 then
  raise exception 'Podaj poprawny adres e-mail.';
 end if;
 if p_delivery_method not in ('shipping','pickup','contact') then
  raise exception 'Nieprawidłowa metoda odbioru.';
 end if;
 if p_delivery_method='shipping' and (
   length(trim(coalesce(p_shipping_address->>'street',''))) < 2
   or length(trim(coalesce(p_shipping_address->>'city',''))) < 2
 ) then
  raise exception 'Dla wysyłki podaj ulicę i miejscowość.';
 end if;
 if jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>50 then
  raise exception 'Koszyk musi zawierać od 1 do 50 pozycji.';
 end if;
 begin
  v_product_id := (p_items->0->>'product_id')::uuid;
 exception when others then
  raise exception 'Nieprawidłowy produkt w koszyku.';
 end;
 select p.owner_id into v_owner
 from fsm.products p
 join fsm.storefront_publications pub on pub.product_id=p.id and pub.is_published
 where p.id=v_product_id and p.active and p.deleted_at is null
   and p.item_type=any(array['filament','product','service']::text[]);
 if v_owner is null then raise exception 'Produkt nie jest dostępny w sklepie.'; end if;
 for v_line in select value from jsonb_array_elements(p_items) loop
  begin
   v_product_id := (v_line->>'product_id')::uuid;
   v_qty := (v_line->>'quantity')::integer;
  exception when others then
   raise exception 'Pozycja koszyka ma nieprawidłowe dane.';
  end;
  if v_qty<1 or v_qty>99 then raise exception 'Ilość produktu musi wynosić od 1 do 99.'; end if;
  select p.id,p.owner_id,p.name,p.cn_code,p.item_type,p.sale_price,p.unit_weight,
    coalesce(d.shipping_required,true) as shipping_required,
    coalesce(a.is_available,false) as available
  into v_product
  from fsm.products p
  join fsm.storefront_publications pub on pub.product_id=p.id and pub.is_published
  left join fsm.storefront_availability a on a.product_id=p.id
  left join fsm.product_storefront_details d on d.product_id=p.id
  where p.id=v_product_id and p.owner_id=v_owner and p.active and p.deleted_at is null
    and p.item_type=any(array['filament','product','service']::text[]);
  if not found or not v_product.available then
   raise exception 'Produkt został wyłączony lub nie jest już dostępny: %',v_line->>'product_id';
  end if;
  if v_product.sale_price is null or v_product.sale_price<0 then raise exception 'Produkt nie ma prawidłowej ceny.'; end if;
  v_subtotal := v_subtotal+(v_product.sale_price*v_qty);
  v_lines := v_lines||jsonb_build_array(jsonb_build_object(
   'product_id',v_product.id,'sku',coalesce(v_product.cn_code,''),'product_name',v_product.name,
   'quantity',v_qty,'unit_price',v_product.sale_price,'line_total',v_product.sale_price*v_qty,
   'item_snapshot',jsonb_build_object('item_type',v_product.item_type,'unit_weight',v_product.unit_weight,'shipping_required',v_product.shipping_required)
  ));
 end loop;
 v_number := 'FS-'||to_char(now(),'YYMMDD')||'-'||upper(substr(replace(v_order::text,'-',''),1,6));
 insert into fsm.storefront_orders(id,owner_id,order_number,customer_name,customer_email,customer_phone,delivery_method,shipping_address,customer_note,subtotal,shipping_cost,total)
 values(v_order,v_owner,v_number,trim(p_customer_name),lower(trim(p_customer_email)),left(trim(coalesce(p_customer_phone,'')),40),p_delivery_method,coalesce(p_shipping_address,'{}'::jsonb),left(trim(coalesce(p_customer_note,'')),1000),round(v_subtotal,2),0,round(v_subtotal,2));
 insert into fsm.storefront_order_items(owner_id,order_id,product_id,sku,product_name,quantity,unit_price,line_total,item_snapshot)
 select v_owner,v_order,(x->>'product_id')::uuid,x->>'sku',x->>'product_name',(x->>'quantity')::integer,(x->>'unit_price')::numeric,(x->>'line_total')::numeric,x->'item_snapshot'
 from jsonb_array_elements(v_lines) x;
 return jsonb_build_object('id',v_order,'order_number',v_number,'total',round(v_subtotal,2),'payment_status','pending','fulfillment_status','new');
end $function$;
