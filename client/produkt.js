/* Product detail page — reads the published Supabase catalogue and sends add-to-cart intent to storefront. */
(() => {
 const BASE="https://cgjmsdoeiohzefucxrev.supabase.co",KEY="sb_publishable_e5QX0w2YKc26lj9cXgGcNg_O4RFArNb";
 const $=id=>document.getElementById(id),safe=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const money=v=>new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(Number(v)||0);
 const id=new URLSearchParams(location.search).get("id");
 let product=null,images=[],selectedVariant=null;
 function render(){
  const root=$("productDetailRoot"),variants=Array.isArray(product.variants)?product.variants:[];
  const variant=variants.find(v=>String(v.id)===String(selectedVariant))||null;
  const price=variant?.price_override!==null&&variant?.price_override!==undefined?Number(variant.price_override):Number(product.sale_price)||0;
  const variantStock=variant?.stock_quantity===null||variant?.stock_quantity===undefined?null:Number(variant.stock_quantity);
  const available=variantStock===null?Boolean(product.available):variantStock>0;
  const meta=[product.material,product.manufacturer,product.color,Number(product.unit_weight)>0?(Number(product.unit_weight)/1000).toLocaleString("pl-PL",{maximumFractionDigits:2})+" kg":""].filter(Boolean).map(safe).join(" · ");
  const allImages=[...new Set([images[0]||"",...(product.gallery_urls||[]),...variants.map(v=>v.image_url||"")].filter(Boolean))];
  const main=allImages[0]||"";
  const specs=product.technical_specs&&typeof product.technical_specs==="object"?Object.entries(product.technical_specs):[];
  root.innerHTML='<div class="product-detail-layout"><section class="product-detail-gallery"><div class="product-detail-main-image">'+(main?'<img id="productMainImage" src="'+safe(main)+'" alt="'+safe(product.name)+'">':'<span class="product-image-fallback"><span>◇</span><small>Zdjęcie wkrótce</small></span>')+'</div><div class="product-detail-thumbs">'+allImages.map((url,i)=>'<button type="button" class="'+(i===0?"active":"")+'" data-gallery-image="'+safe(url)+'"><img src="'+safe(url)+'" alt="Zdjęcie '+(i+1)+'"></button>').join("")+'</div></section><section class="product-detail-info"><h1>'+safe(product.name)+'</h1><div class="product-detail-meta">'+meta+'</div><div class="product-detail-price" id="detailPrice">'+money(price)+'</div><div class="product-detail-status '+(available?"":"out")+'" id="detailAvailability">'+(available?"DOSTĘPNY":"CHWILOWO NIEDOSTĘPNY")+(variantStock!==null?" · stan: "+variantStock:"")+'</div>'+(variants.length?'<label for="productVariant">Wybierz wariant</label><select id="productVariant">'+variants.map(v=>'<option value="'+safe(v.id)+'" '+(String(v.id)===String(selectedVariant)?"selected":"")+'>'+safe(v.name)+(v.sku?" · "+safe(v.sku):"")+(v.option_values&&Object.keys(v.option_values).length?" · "+safe(Object.entries(v.option_values).map(([k,val])=>k+": "+val).join(", ")):"")+(v.price_override!==null&&v.price_override!==undefined?" · "+money(v.price_override):"")+'</option>').join("")+'</select>':'')+'<div class="product-detail-actions"><button type="button" id="detailAdd" '+(available?"":"disabled")+'>Dodaj do koszyka</button><button type="button" class="secondary" id="detailBuy" '+(available?"":"disabled")+'>Kup teraz</button></div><button type="button" class="product-favorite-button" id="detailFavorite" aria-pressed="false"></button><div class="product-description">'+safe(product.full_description||product.short_description||"Opis produktu zostanie uzupełniony.")+'</div>'+(product.delivery_time?'<p class="product-detail-meta"><b>Czas realizacji:</b> '+safe(product.delivery_time)+'</p>':'')+(specs.length?'<h3>Parametry techniczne</h3><table class="product-specs">'+specs.map(([k,v])=>'<tr><td>'+safe(k)+'</td><td>'+safe(typeof v==="object"?JSON.stringify(v):v)+'</td></tr>').join("")+'</table>':'')+'</section></div>';
  root.querySelectorAll("[data-gallery-image]").forEach(b=>b.addEventListener("click",()=>{const img=$("productMainImage");if(img)img.src=b.dataset.galleryImage;root.querySelectorAll("[data-gallery-image]").forEach(x=>x.classList.toggle("active",x===b));}));
  $("productVariant")?.addEventListener("change",e=>{selectedVariant=e.target.value;render()});
  const add=()=>{const chosen=variants.find(v=>String(v.id)===String(selectedVariant));localStorage.setItem("flywooki-cart-pending",JSON.stringify({id:String(product.product_id),quantity:1,variantId:chosen?.id||null,variantName:chosen?.name||null,price:chosen?.price_override??product.sale_price}));location.href="./index.html#sklep";};
  $("detailAdd").onclick=add;$("detailBuy").onclick=add;
  const favoriteButton=$("detailFavorite"),favoriteKey="flywooki-favorites";
  const getFavorites=()=>{try{const value=JSON.parse(localStorage.getItem(favoriteKey)||"[]");return Array.isArray(value)?value.map(String):[]}catch{return[]}};
  const syncFavoriteButton=()=>{const saved=getFavorites().includes(String(product.product_id));favoriteButton.textContent=saved?"♥ W ulubionych":"♡ Dodaj do ulubionych";favoriteButton.setAttribute("aria-pressed",saved?"true":"false");favoriteButton.classList.toggle("is-favorite",saved);};
  syncFavoriteButton();
  favoriteButton.onclick=()=>{const ids=getFavorites(),productId=String(product.product_id),saved=ids.includes(productId),next=saved?ids.filter(value=>value!==productId):[...ids,productId];localStorage.setItem(favoriteKey,JSON.stringify(next));syncFavoriteButton();};
 }
 async function load(){
  if(!id){$("productDetailStatus").textContent="Brak identyfikatora produktu.";return;}
  try{
   const fields="product_id,name,manufacturer,material,color,cn_code,item_type,sale_price,unit_weight,available,catalog_category_id,short_description,full_description,technical_specs,gallery_urls,delivery_time,variants";
   const url=BASE+"/rest/v1/storefront_products?select="+fields+"&product_id=eq."+encodeURIComponent(id);
   const res=await fetch(url,{headers:{apikey:KEY,"Accept-Profile":"public"},cache:"no-store"});
   if(!res.ok)throw new Error("Supabase HTTP "+res.status);
   const rows=await res.json();if(!rows.length)throw new Error("Produkt nie istnieje lub nie jest opublikowany.");
   product=rows[0];selectedVariant=product.variants?.[0]?.id||null;
   const ir=await fetch(BASE+"/functions/v1/storefront-product-images",{headers:{apikey:KEY},cache:"no-store"});
   if(ir.ok){const list=await ir.json();images=list.filter(x=>String(x.product_id)===String(id)).map(x=>String(x.image_url||"")).filter(Boolean);}
   $("productDetailStatus").textContent="Karta produktu pobrana z Supabase.";
   document.title=product.name+" | FLYWOOKI STUDIO";render();
  }catch(e){console.error(e);$("productDetailStatus").textContent="Nie udało się otworzyć produktu."; $("productDetailRoot").innerHTML='<div class="product-detail-error">'+safe(e.message)+'</div>';}
 }
 load();
})();