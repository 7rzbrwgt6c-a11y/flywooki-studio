const SUPABASE_URL="https://cgjmsdoeiohzefucxrev.supabase.co";
const SUPABASE_KEY="sb_publishable_e5QX0w2YKc26lj9cXgGcNg_O4RFArNb";
const IMAGE_ENDPOINT=SUPABASE_URL+"/functions/v1/storefront-product-images";
const ASSET_ROOT="../assets/filament-types/reference-card-png/";
const state={products:[],categories:[],category:"all",filamentCategory:"",query:"",sort:"featured",cart:new Map(),favorites:new Set(JSON.parse(localStorage.getItem("flywooki-favorites")||"[]")),favoritesOnly:false,images:new Map(),tileImages:new Map(),categoryImages:new Map(),loading:true};
const $=id=>document.getElementById(id);
const money=value=>new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(Number(value)||0);
const esc=value=>String(value??"").replace(/[&<>\"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
const apiHeaders={"apikey":SUPABASE_KEY,"Authorization":"Bearer "+SUPABASE_KEY};
const categoryHeader={"Accept-Profile":"fsm"};
const typeAssets={"PLA":"pla.png","PLA CF":"pla-cf.png","PLA SILK":"pla-silk.png","PLA+":"pla-plus.png","HS-PLA":"hs-pla.png","PLA HS":"hs-pla.png","ABS":"abs.png","ABS+":"abs.png","ASA":"asa.png","ASA CF":"asa-cf.png","NYLON (PA)":"nylon-pa.png","PA":"nylon-pa.png","PA CF":"pa-cf.png","PC":"pc.png","PETG":"petg.png","PETG CF":"petg-cf.png","TPU":"tpu.png"};
function artForName(name){const key=String(name||"").trim().toLocaleUpperCase("pl-PL");return ASSET_ROOT+(typeAssets[key]||"pla.png");}
function categoryName(id){const c=state.categories.find(x=>String(x.id)===String(id));return c?.name||"";}
function productCategory(p){return categoryName(p.categoryId)||p.material||"Produkt";}
function mapProduct(row){const categoryId=row.catalog_subcategory_id||row.catalog_category_id||"";return{id:String(row.product_id),sku:row.cn_code||"",name:row.name||"Produkt",brand:row.manufacturer||"",material:row.material||"",color:row.color||"",categoryId:String(categoryId),rootCategoryId:String(row.catalog_category_id||""),itemType:row.item_type||"product",price:Number(row.sale_price)||0,weight:Number(row.unit_weight)||0,available:row.available===true,bestseller:row.storefront_bestseller===true,isNew:row.storefront_new===true,promotion:row.storefront_promotion===true,shortDescription:row.short_description||"",description:row.full_description||"",specs:row.technical_specs&&typeof row.technical_specs==="object"?row.technical_specs:{},gallery:Array.isArray(row.gallery_urls)?row.gallery_urls:[],deliveryTime:row.delivery_time||"",shippingRequired:row.shipping_required!==false,relatedIds:Array.isArray(row.related_product_ids)?row.related_product_ids.map(String):[],variants:Array.isArray(row.variants)?row.variants:[],featuredRank:Number(row.featured_rank)||999,tileImagePath:row.tile_image_path||"",tileImage:"",image:""};}
async function fetchJson(url,options){const response=await fetch(url,options);const body=await response.text();if(!response.ok)throw new Error("HTTP "+response.status+" "+body.slice(0,240));return body?JSON.parse(body):[];}
async function loadStorefront(){
  const productUrl=SUPABASE_URL+"/rest/v1/storefront_products?select=product_id,name,manufacturer,material,color,cn_code,item_type,sale_price,unit_weight,featured_rank,available,catalog_category_id,catalog_subcategory_id,storefront_bestseller,storefront_new,storefront_promotion,short_description,full_description,technical_specs,gallery_urls,delivery_time,variants,shipping_required,related_product_ids,tile_image_path&order=name.asc";
  const categoryUrl=SUPABASE_URL+"/rest/v1/catalog_categories?select=id,scope,name,parent_id,sort_order,image_path&enabled=eq.true&order=sort_order.asc";
  const results=await Promise.all([fetchJson(productUrl,{headers:apiHeaders,cache:"no-store"}),fetchJson(categoryUrl,{headers:{...apiHeaders,...categoryHeader},cache:"no-store"}),fetchJson(IMAGE_ENDPOINT,{headers:apiHeaders,cache:"no-store"})]);
  state.categories=results[1].filter(c=>c.enabled!==false).map(c=>({...c,id:String(c.id),parentId:c.parent_id||null}));const images=results[2]||{};
  (images.products||[]).forEach(item=>{if(item?.product_id){state.images.set(String(item.product_id),item.image_url||"");if(item.tile_image_url)state.tileImages.set(String(item.product_id),item.tile_image_url);}});
  (images.categories||[]).forEach(item=>{if(item?.category_id)state.categoryImages.set(String(item.category_id),item.image_url||"");});
  state.products=results[0].map(mapProduct).map(p=>({...p,image:state.images.get(p.id)||"",tileImage:state.tileImages.get(p.id)||""}));
  state.loading=false;renderAll();
}
function textCategory(p){return productCategory(p).toLocaleLowerCase("pl-PL");}
function matchesMainCategory(p){
  const c=state.category;if(c==="all")return true;if(c==="filament")return p.itemType==="filament";if(c==="service")return p.itemType==="service";if(c==="promotion")return p.promotion;
  const name=textCategory(p),combined=(name+" "+p.name).toLocaleLowerCase("pl-PL");
  if(c==="keychains")return p.itemType==="product"&&/(brelok|keychain)/i.test(combined);
  if(c==="figures")return p.itemType==="product"&&/(figur|model|statue)/i.test(combined);
  if(c==="accessories")return p.itemType==="product"&&/(akcesor|części|czesci|dysza|narzędzia|narzedzia)/i.test(combined);
  if(c==="mystery")return p.itemType==="product"&&/mystery|mystery box/i.test(combined);
  return true;
}
function matchesProduct(p){
  if(!matchesMainCategory(p))return false;
  if(state.filamentCategory&&p.itemType==="filament"&&p.categoryId!==state.filamentCategory&&p.rootCategoryId!==state.filamentCategory)return false;
  if(state.favoritesOnly&&!state.favorites.has(p.id))return false;
  const q=state.query.toLocaleLowerCase("pl-PL");return !q||(p.name+" "+p.sku+" "+p.material+" "+p.color+" "+p.brand+" "+productCategory(p)).toLocaleLowerCase("pl-PL").includes(q);
}
function getProducts(){let list=state.products.filter(matchesProduct);if(state.sort==="price-asc")list.sort((a,b)=>a.price-b.price);else if(state.sort==="price-desc")list.sort((a,b)=>b.price-a.price);else if(state.sort==="name")list.sort((a,b)=>a.name.localeCompare(b.name,"pl"));else list.sort((a,b)=>(a.featuredRank-b.featuredRank)||a.name.localeCompare(b.name,"pl"));return list;}
function categoryProductCount(category){return state.products.filter(p=>p.itemType==="filament"&&(p.categoryId===String(category.id)||p.rootCategoryId===String(category.id))).length;}
function renderFilamentTypes(){
  const grid=$("filamentTypeGrid"),cats=state.categories.filter(c=>c.scope==="filament"&&!c.parentId);
  if(!cats.length){grid.innerHTML='<div class="empty-state">Brak aktywnych kategorii filamentów w FSM Admin.</div>';return;}
  grid.innerHTML=cats.map((c,index)=>{const src=state.categoryImages.get(c.id)||artForName(c.name);return'<button type="button" class="filament-type-card '+(state.filamentCategory===c.id?"selected":"")+'" data-filament-category="'+esc(c.id)+'" aria-label="Pokaż '+esc(c.name)+'"><img loading="lazy" src="'+esc(src)+'" alt="Filament '+esc(c.name)+'"><span class="filament-type-count">'+categoryProductCount(c)+' produktów</span></button>';}).join("");
}
function visualFor(p){
  const url=p.image||artForName(p.itemType==="filament"?productCategory(p):"PLA");
  return'<img class="product-main-image" src="'+esc(p.image||p.tileImage||url)+'" alt="'+esc(p.name)+'" loading="lazy" onerror="this.onerror=null;this.src=\''+esc(artForName(p.itemType==="filament"?productCategory(p):"PLA"))+'\'">';
}
function tagsFor(p){const a=[];if(p.isNew)a.push('<span class="product-tag new">NOWOŚĆ</span>');if(p.bestseller)a.push('<span class="product-tag">BESTSELLER</span>');if(p.promotion)a.push('<span class="product-tag sale">PROMOCJA</span>');return a.join("");}
function productCard(p,featured){
  const fav=state.favorites.has(p.id),sub=p.itemType==="filament"?(p.material||productCategory(p))+" · "+(p.brand||"")+" · "+(p.weight?((p.weight/1000).toLocaleString("pl-PL")+" kg"):""):(p.brand||productCategory(p));
  return'<article class="product-card '+(featured?"featured-card":"")+'"><button class="favorite-toggle '+(fav?"active":"")+'" type="button" data-favorite="'+esc(p.id)+'" aria-label="'+(fav?"Usuń z ulubionych":"Dodaj do ulubionych")+'">'+(fav?"♥":"♡")+'</button><button type="button" class="product-open" data-open-product="'+esc(p.id)+'"><div class="product-visual">'+tagsFor(p)+visualFor(p)+'</div><div class="product-info"><div class="product-category">'+esc(productCategory(p))+'</div><h3>'+esc(p.name)+'</h3><div class="product-meta">'+esc(sub||p.sku)+'</div></div></button><div class="product-buy"><b class="product-price">'+money(p.price)+'</b><span class="availability '+(p.available?"":"unavailable")+'"><i></i>'+(p.available?"DOSTĘPNY":"NIEDOSTĘPNY")+'</span></div><button class="add-button" type="button" data-add="'+esc(p.id)+'" '+(p.available?"":"disabled")+'>'+(p.available?"🛒 DODAJ DO KOSZYKA":"CHWILOWO NIEDOSTĘPNY")+'</button></article>';
}
function renderFeatured(){
  const featured=state.products.filter(p=>p.isNew||p.bestseller).sort((a,b)=>(a.featuredRank-b.featuredRank)||a.name.localeCompare(b.name,"pl"));
  $("featuredGrid").innerHTML=featured.map(p=>productCard(p,true)).join("");
  $("featuredGrid").hidden=featured.length===0;
  document.querySelector(".featured-products-wrap").classList.toggle("no-featured",!featured.length);
}
function renderProducts(){
  const products=getProducts();$("productGrid").innerHTML=products.map(p=>productCard(p,false)).join("");
  $("resultCount").textContent=products.length+" "+(products.length===1?"produkt":products.length>1&&products.length<5?"produkty":"produktów");const toolbarCount=$("toolbarResultCount");if(toolbarCount)toolbarCount.textContent=$("resultCount").textContent;
  $("emptyState").hidden=products.length!==0;
  $("emptyState").textContent=state.loading?"Pobieranie produktów…":state.products.length?"Brak produktów w tej kategorii. Zmień filtr wyszukiwania.":"W sklepie nie ma jeszcze opublikowanych produktów. Dodaj je w FSM Admin.";
  const title=$("productHeading"),sub=$("resultsHeading");if(state.favoritesOnly){title.innerHTML="TWOJE <em>ULUBIONE</em>";sub.textContent="Ulubione produkty";return;}
  if(state.filamentCategory){const name=categoryName(state.filamentCategory);title.innerHTML="FILAMENT <em>"+esc(name)+"</em>";sub.textContent="Produkty przypisane do "+name;return;}
  const labels={all:"WSZYSTKIE PRODUKTY",filament:"FILAMENTY",service:"ZAMÓW WYDRUK",keychains:"BRELOKI",figures:"FIGURKI",promotion:"PROMOCJE",accessories:"CZĘŚCI I AKCESORIA",mystery:"MYSTERY BOX"};
  title.innerHTML=esc(labels[state.category]||"PRODUKTY");sub.textContent=labels[state.category]||"Katalog produktów";
}
function renderAll(){renderFilamentTypes();renderFeatured();renderProducts();renderCart();$("catalogStatus").textContent="Połączono z Supabase FSM · "+state.products.length+" opublikowanych produktów · kategorie synchronizowane z FSM Admin.";renderSearchSuggestions();}
function showToast(message){const t=$("toast");t.textContent=message;t.classList.add("show");clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>t.classList.remove("show"),2400);}
function toggleFavorite(id){if(state.favorites.has(id))state.favorites.delete(id);else state.favorites.add(id);localStorage.setItem("flywooki-favorites",JSON.stringify([...state.favorites]));renderAll();}
function renderCart(){
  const lines=[...state.cart.values()],qty=lines.reduce((n,x)=>n+x.quantity,0),total=lines.reduce((n,x)=>n+x.product.price*x.quantity,0);
  $("cartCount").textContent=qty;$("cartSubtotal").textContent=money(total);$("checkoutButton").disabled=!qty;$("cartEmpty").hidden=!!qty;
  $("cartItems").innerHTML=lines.map(x=>'<div class="cart-line"><div class="cart-thumb">'+(x.product.image?'<img src="'+esc(x.product.image)+'" alt="">':'◉')+'</div><div><h3>'+esc(x.product.name)+'</h3><small>'+esc(x.product.sku||productCategory(x.product))+'</small><div class="qty-control"><button type="button" data-qty="'+esc(x.product.id)+'" data-delta="-1">−</button><span>'+x.quantity+'</span><button type="button" data-qty="'+esc(x.product.id)+'" data-delta="1">+</button><button type="button" class="remove-item" data-remove="'+esc(x.product.id)+'">Usuń</button></div></div><strong class="cart-line-price">'+money(x.product.price*x.quantity)+'</strong></div>').join("");
}
function openCart(){ $("cartDrawer").classList.add("open");$("cartDrawer").setAttribute("aria-hidden","false");$("drawerBackdrop").hidden=false;document.body.style.overflow="hidden";}
function closeCart(){ $("cartDrawer").classList.remove("open");$("cartDrawer").setAttribute("aria-hidden","true");$("drawerBackdrop").hidden=true;document.body.style.overflow="";}
function closeModal(id){const modal=$(id);if(modal)modal.hidden=true;document.body.style.overflow="";}
function addToCart(id){const p=state.products.find(x=>x.id===id);if(!p||!p.available)return;const old=state.cart.get(id);state.cart.set(id,{product:p,quantity:(old?.quantity||0)+1});renderCart();showToast("Dodano do koszyka: "+p.name);}
function productDetails(id){
  const p=state.products.find(x=>x.id===id);if(!p)return;const related=p.relatedIds.map(r=>state.products.find(x=>x.id===String(r))).filter(Boolean);
  $("productModalContent").innerHTML='<div class="detail-layout"><div class="detail-image">'+visualFor(p)+'</div><div class="detail-copy"><p class="eyebrow">'+esc(productCategory(p))+' · '+esc(p.sku)+'</p><h2 id="productModalTitle">'+esc(p.name)+'</h2><p class="detail-meta">'+esc(p.brand)+' · '+(p.weight?((p.weight/1000).toLocaleString("pl-PL")+" kg"):"")+'</p><p>'+esc(p.description||p.shortDescription||"")+'</p><div class="detail-price">'+money(p.price)+' <span class="availability '+(p.available?"":"unavailable")+'">'+(p.available?"DOSTĘPNY":"NIEDOSTĘPNY")+'</span></div><button class="add-button" type="button" data-add="'+esc(p.id)+'" '+(p.available?"":"disabled")+'>'+(p.available?"DODAJ DO KOSZYKA":"NIEDOSTĘPNY")+'</button>'+(p.deliveryTime?'<p class="detail-delivery">Czas realizacji: '+esc(p.deliveryTime)+'</p>':"")+(Object.keys(p.specs).length?'<h3>Parametry</h3><dl class="spec-list">'+Object.entries(p.specs).map(([k,v])=>'<div><dt>'+esc(k)+'</dt><dd>'+esc(typeof v==="object"?JSON.stringify(v):v)+'</dd></div>').join("")+'</dl>':"")+(related.length?'<h3>Produkty powiązane</h3><div class="related-products-client">'+related.map(x=>'<button type="button" data-open-product="'+esc(x.id)+'">'+esc(x.name)+' · '+money(x.price)+'</button>').join("")+'</div>':"")+'</div></div>';
  $("productModal").hidden=false;document.body.style.overflow="hidden";
}
function openCheckout(){
 const cart=[...state.cart.values()];if(!cart.length)return;const needsShipping=cart.some(x=>x.product.shippingRequired);
 $("checkoutContent").innerHTML='<p class="eyebrow">DANE DO ZAMÓWIENIA</p><h2 id="checkoutTitle">Złóż <em>zamówienie</em></h2><p>Przesłane zamówienie trafi do FSM Admin do potwierdzenia. Płatność i koszt dostawy uzgodnimy osobno.</p><form id="checkoutForm"><label>Imię i nazwisko *<input name="name" required minlength="2" maxlength="160" autocomplete="name"></label><label>E-mail *<input name="email" required type="email" autocomplete="email"></label><label>Telefon<input name="phone" maxlength="40" autocomplete="tel"></label><label>Sposób odbioru<select name="delivery"><option value="shipping">Wysyłka — koszt do uzgodnienia</option><option value="pickup">Odbiór osobisty</option><option value="contact">Do uzgodnienia</option></select></label><div class="shipping-address-fields"><label>Ulica i numer<input name="street" autocomplete="street-address"></label><div><label>Kod pocztowy<input name="postal" autocomplete="postal-code"></label><label>Miejscowość<input name="city" autocomplete="address-level2"></label></div></div><label>Uwagi<textarea name="note" rows="3"></textarea></label><button class="checkout-button" type="submit">WYŚLIJ ZAMÓWIENIE · '+money(cart.reduce((n,x)=>n+x.product.price*x.quantity,0))+'</button><small>Wysłanie formularza tworzy zamówienie oczekujące na potwierdzenie. Nie pobieramy płatności online.</small></form>';
 const form=$("checkoutContent").querySelector("#checkoutForm"),delivery=form.elements.delivery;
 if(!needsShipping){delivery.value="contact";delivery.disabled=true;}else delivery.onchange=()=>{form.querySelector(".shipping-address-fields").hidden=delivery.value!=="shipping";};
 form.querySelector(".shipping-address-fields").hidden=delivery.value!=="shipping";
 form.onsubmit=async e=>{e.preventDefault();const fd=new FormData(form),method=delivery.value;if(method==="shipping"&&(!String(fd.get("street")||"").trim()||!String(fd.get("city")||"").trim()))return showToast("Przy wysyłce wpisz adres i miejscowość.");const items=[...state.cart.values()].map(x=>({product_id:x.product.id,quantity:x.quantity}));const address={street:String(fd.get("street")||"").trim(),postal_code:String(fd.get("postal")||"").trim(),city:String(fd.get("city")||"").trim()};const payload={p_customer_name:String(fd.get("name")||"").trim(),p_customer_email:String(fd.get("email")||"").trim(),p_customer_phone:String(fd.get("phone")||"").trim(),p_delivery_method:method,p_shipping_address:address,p_customer_note:String(fd.get("note")||"").trim(),p_items:items};try{const result=await fetchJson(SUPABASE_URL+"/rest/v1/rpc/create_storefront_order",{method:"POST",headers:{...apiHeaders,"Content-Type":"application/json"},body:JSON.stringify(payload)});state.cart.clear();closeModal("checkoutModal");renderCart();showToast("Zamówienie "+result.order_number+" zapisane. Oczekuje na potwierdzenie.");}catch(error){showToast("Nie udało się wysłać zamówienia. Spróbuj ponownie.");console.error(error);}};
 $("checkoutModal").hidden=false;document.body.style.overflow="hidden";
}
function renderSearchSuggestions(){
 const el=$("searchSuggestions");if(!el)return;const q=state.query.trim().toLocaleLowerCase("pl-PL");if(q.length<1){el.hidden=true;el.innerHTML="";return;}
 const list=state.products.filter(p=>(p.name+" "+p.sku+" "+p.material+" "+p.brand+" "+productCategory(p)).toLocaleLowerCase("pl-PL").includes(q)).slice(0,7);
 el.innerHTML=list.map(p=>'<button type="button" class="search-result" data-open-product="'+esc(p.id)+'"><img src="'+esc(p.image||artForName(productCategory(p)))+'" alt=""><span><b>'+esc(p.name)+'</b><small>'+esc(p.sku)+' · '+esc(productCategory(p))+'</small></span><strong>'+money(p.price)+'</strong></button>').join("")+(list.length?"":'<p class="search-empty">Brak wyników.</p>');el.hidden=false;
}
$("productGrid").addEventListener("click",event=>{const add=event.target.closest("[data-add]"),fav=event.target.closest("[data-favorite]"),open=event.target.closest("[data-open-product]");if(add){addToCart(add.dataset.add);return;}if(fav){toggleFavorite(fav.dataset.favorite);return;}if(open){productDetails(open.dataset.openProduct);return;}});
$("featuredGrid").addEventListener("click",event=>{const add=event.target.closest("[data-add]"),fav=event.target.closest("[data-favorite]"),open=event.target.closest("[data-open-product]");if(add){addToCart(add.dataset.add);return;}if(fav){toggleFavorite(fav.dataset.favorite);return;}if(open){productDetails(open.dataset.openProduct);return;}});
$("productModalContent").addEventListener("click",event=>{const add=event.target.closest("[data-add]"),open=event.target.closest("[data-open-product]");if(add){addToCart(add.dataset.add);return;}if(open)productDetails(open.dataset.openProduct);});
$("searchSuggestions").addEventListener("click",event=>{const open=event.target.closest("[data-open-product]");if(open){$("searchSuggestions").hidden=true;productDetails(open.dataset.openProduct);}});
$("cartItems").addEventListener("click",event=>{const remove=event.target.closest("[data-remove]"),qty=event.target.closest("[data-qty]");if(remove)state.cart.delete(remove.dataset.remove);if(qty){const line=state.cart.get(qty.dataset.qty);if(!line)return;line.quantity+=Number(qty.dataset.delta);if(line.quantity<=0)state.cart.delete(qty.dataset.qty);}renderCart();});
$("categoryGrid").addEventListener("click",event=>{const button=event.target.closest("[data-category]");if(!button)return;state.category=button.dataset.category;state.filamentCategory="";document.querySelectorAll(".category-tile").forEach(tile=>tile.classList.toggle("selected",tile===button));renderProducts();if(state.category==="filament")$("rodzaje-filamentow").scrollIntoView({behavior:"smooth",block:"start"});else $("sklep").scrollIntoView({behavior:"smooth",block:"start"});});
$("filamentTypeGrid").addEventListener("click",event=>{const button=event.target.closest("[data-filament-category]");if(!button)return;state.category="filament";state.filamentCategory=button.dataset.filamentCategory;document.querySelectorAll(".category-tile").forEach(tile=>tile.classList.toggle("selected",tile.dataset.category==="filament"));renderFilamentTypes();renderProducts();$("sklep").scrollIntoView({behavior:"smooth",block:"start"});});
$("searchInput").addEventListener("input",event=>{state.query=event.target.value;renderProducts();renderSearchSuggestions();});
$("sortSelect").addEventListener("change",event=>{state.sort=event.target.value;renderProducts();});
$("favoritesButton").addEventListener("click",event=>{state.favoritesOnly=!state.favoritesOnly;event.currentTarget.classList.toggle("active",state.favoritesOnly);event.currentTarget.setAttribute("aria-pressed",String(state.favoritesOnly));renderProducts();$("sklep").scrollIntoView({behavior:"smooth",block:"start"});});
$("openCart").addEventListener("click",openCart);$("closeCart").addEventListener("click",closeCart);$("drawerBackdrop").addEventListener("click",closeCart);
$("checkoutButton").addEventListener("click",openCheckout);
document.querySelectorAll("[data-close-modal]").forEach(b=>b.addEventListener("click",()=>{closeModal("productModal");closeModal("checkoutModal");}));
document.querySelectorAll(".storefront-modal-backdrop").forEach(backdrop=>backdrop.addEventListener("click",e=>{if(e.target===backdrop)closeModal(backdrop.id);}));
document.addEventListener("keydown",event=>{if(event.key==="Escape"){closeCart();closeModal("productModal");closeModal("checkoutModal");}});
$("year").textContent=new Date().getFullYear();
$("catalogStatus").textContent="Pobieranie aktualnego katalogu z Supabase FSM…";
loadStorefront().catch(error=>{state.loading=false;$("catalogStatus").textContent="Nie udało się pobrać katalogu z FSM. "+error.message;$("emptyState").hidden=false;$("emptyState").textContent="Katalog sklepu jest chwilowo niedostępny. Spróbuj odświeżyć stronę.";renderFilamentTypes();renderFeatured();renderProducts();});
