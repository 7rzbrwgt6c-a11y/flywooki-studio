// FSM CLIENT — Stage 1 storefront prototype.
// Product records below are demo fixtures only. No Supabase writes or live stock operations.
const demoProducts = [
  {id:"demo-pla-001",name:"PLA Basic — Black",category:"filament",categoryLabel:"Filament",meta:"PLA • 1,75 mm • 1 kg",price:69.90,tag:"BESTSELLER",visual:"spool",featured:1},
  {id:"demo-petg-002",name:"PETG Technical — Clear",category:"filament",categoryLabel:"Filament",meta:"PETG • 1,75 mm • 1 kg",price:84.90,tag:"TECH SERIES",visual:"spool",featured:2},
  {id:"demo-asa-003",name:"ASA Pro — Graphite",category:"filament",categoryLabel:"Filament",meta:"ASA • 1,75 mm • 1 kg",price:99.00,tag:"OUTDOOR",visual:"spool",featured:3},
  {id:"demo-pla-004",name:"PLA Silk — Gold",category:"filament",categoryLabel:"Filament",meta:"PLA SILK • 1,75 mm • 1 kg",price:89.90,tag:"SPECIAL",visual:"spool",featured:4},
  {id:"demo-part-005",name:"Uchwyt warsztatowy MOD-01",category:"product",categoryLabel:"Produkt 3D",meta:"Wydruk 3D • PETG",price:34.00,tag:"3D PRODUCT",visual:"part",featured:5},
  {id:"demo-part-006",name:"Organizer modułowy",category:"product",categoryLabel:"Produkt 3D",meta:"Wydruk 3D • PLA",price:49.00,tag:"DESIGN",visual:"cube",featured:6},
  {id:"demo-acc-007",name:"Dysza mosiężna 0,4 mm",category:"accessory",categoryLabel:"Akcesoria",meta:"Mosiądz • V6",price:12.50,tag:"ACCESSORY",visual:"nozzle",featured:7},
  {id:"demo-acc-008",name:"Zestaw narzędzi do druku",category:"accessory",categoryLabel:"Akcesoria",meta:"Zestaw • 5 elementów",price:27.90,tag:"WORKSHOP",visual:"tools",featured:8},
  {id:"demo-service-009",name:"Usługa druku 3D — wycena",category:"service",categoryLabel:"Usługa druku 3D",meta:"Wydruk na podstawie pliku • PLA / PETG / ASA",price:25.00,tag:"NA ZAMÓWIENIE",visual:"service",featured:9,orderNote:"Cena przykładowa za usługę startową. Ostateczna wycena zależy od materiału, czasu druku i przygotowania modelu."},
  {id:"demo-service-010",name:"Projektowanie modelu 3D",category:"service",categoryLabel:"Usługa projektowa",meta:"Modelowanie • dopasowanie • prototyp",price:60.00,tag:"PROJEKT 3D",visual:"design",featured:10,orderNote:"Cena przykładowa. Zakres i koszt projektu ustalane indywidualnie."},
  {id:"demo-custom-011",name:"Element montażowy — na wymiar",category:"custom",categoryLabel:"Produkt na zamówienie",meta:"Personalizowany wymiar • wybór materiału",price:39.00,tag:"CUSTOM MADE",visual:"custom",featured:11,orderNote:"Produkt wykonywany na zamówienie. Wymiary i parametry wymagają potwierdzenia przed realizacją."},
  {id:"demo-custom-012",name:"Personalizowany organizer",category:"custom",categoryLabel:"Produkt na zamówienie",meta:"Projekt pod konkretny układ • druk 3D",price:55.00,tag:"MADE TO ORDER",visual:"cube",featured:12,orderNote:"Cena demonstracyjna. Ostateczna cena zależy od projektu i specyfikacji."}
];

const state = {category:"all",query:"",sort:"featured",cart:new Map()};
const $ = (id) => document.getElementById(id);
const money = (value) => new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(value);
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function visualMarkup(product){
  if(product.visual==="service") return '<div class="product-abstract service-visual">3D<br><small>PRINT</small></div>';
  if(product.visual==="design") return '<div class="product-abstract">⌘<small>CAD</small></div>';
  if(product.visual==="custom") return '<div class="product-abstract">✧<small>CUSTOM</small></div>';
  if(product.visual==="spool") return '<div class="spool"><div class="spool-core"></div><div class="spool-label">FLYWOOKI<br><small>ENGINEERED FILAMENT</small></div></div>';
  const symbols={part:"⌘",cube:"⬡",nozzle:"◢",tools:"⚒",service:"3D",design:"⌘",custom:"✧"};
  return '<div class="product-abstract">'+(symbols[product.visual]||"◇")+'</div>';
}

function filteredProducts(){
  let list=demoProducts.filter(p=>(state.category==="all"||p.category===state.category)&&
    (p.name+" "+p.meta+" "+p.categoryLabel).toLocaleLowerCase("pl").includes(state.query));
  if(state.sort==="price-asc") list.sort((a,b)=>a.price-b.price);
  else if(state.sort==="price-desc") list.sort((a,b)=>b.price-a.price);
  else if(state.sort==="name") list.sort((a,b)=>a.name.localeCompare(b.name,"pl"));
  else list.sort((a,b)=>a.featured-b.featured);
  return list;
}

function renderProducts(){
  const products=filteredProducts();
  $("resultCount").textContent=products.length+" "+(products.length===1?"produkt":products.length>1&&products.length<5?"produkty":"produktów");
  $("productGrid").innerHTML=products.map(p=>`
    <article class="product-card">
      <div class="product-visual">${p.tag?'<span class="product-tag">'+escapeHTML(p.tag)+'</span>':""}${visualMarkup(p)}</div>
      <div class="product-info">
        <div class="product-category">${escapeHTML(p.categoryLabel)}</div>
        <h3>${escapeHTML(p.name)}</h3>
        <div class="product-meta">${escapeHTML(p.meta)}</div>
        <div class="product-buy"><div class="product-price">${money(p.price)}<small>${p.category==="service"||p.category==="custom"?"cena orientacyjna":"cena przykładowa"}</small></div>
          <button class="add-button" type="button" data-add="${escapeHTML(p.id)}">DODAJ +</button></div>
      </div>
    </article>`).join("");
  $("emptyState").hidden=products.length!==0;
}

function renderCart(){
  const lines=[...state.cart.values()];
  const quantity=lines.reduce((sum,line)=>sum+line.quantity,0);
  const total=lines.reduce((sum,line)=>sum+line.product.price*line.quantity,0);
  $("cartCount").textContent=quantity;
  $("cartSubtotal").textContent=money(total);
  $("checkoutButton").disabled=quantity===0;
  $("cartEmpty").hidden=quantity!==0;
  $("cartItems").innerHTML=lines.map(({product,quantity})=>`
    <div class="cart-line">
      <div class="cart-thumb">${product.visual==="spool"?"◉":product.visual==="tools"?"⚒":"◇"}</div>
      <div><h3>${escapeHTML(product.name)}</h3><small>${escapeHTML(product.meta)}</small>
        <div class="qty-control"><button type="button" data-qty="${product.id}" data-delta="-1" aria-label="Zmniejsz ilość">−</button><span>${quantity}</span><button type="button" data-qty="${product.id}" data-delta="1" aria-label="Zwiększ ilość">+</button><button type="button" class="remove-item" data-remove="${product.id}">Usuń</button></div>
      </div><div class="cart-line-price">${money(product.price*quantity)}</div>
    </div>`).join("");
}

function showToast(message){
  const toast=$("toast");toast.textContent=message;toast.classList.add("show");
  window.clearTimeout(showToast.timer);showToast.timer=window.setTimeout(()=>toast.classList.remove("show"),2200);
}
function openCart(){ $("cartDrawer").classList.add("open");$("cartDrawer").setAttribute("aria-hidden","false");$("drawerBackdrop").hidden=false;document.body.style.overflow="hidden"; }
function closeCart(){ $("cartDrawer").classList.remove("open");$("cartDrawer").setAttribute("aria-hidden","true");$("drawerBackdrop").hidden=true;document.body.style.overflow=""; }

$("productGrid").addEventListener("click",(event)=>{
  const button=event.target.closest("[data-add]");if(!button)return;
  const product=demoProducts.find(p=>p.id===button.dataset.add);if(!product)return;
  if(product.orderNote) showToast(product.orderNote);
  const existing=state.cart.get(product.id);
  state.cart.set(product.id,{product,quantity:(existing?.quantity||0)+1});
  renderCart();showToast("Dodano do koszyka: "+product.name);
});
$("cartItems").addEventListener("click",(event)=>{
  const remove=event.target.closest("[data-remove]");
  const qty=event.target.closest("[data-qty]");
  if(remove) state.cart.delete(remove.dataset.remove);
  if(qty){
    const line=state.cart.get(qty.dataset.qty);if(!line)return;
    line.quantity+=Number(qty.dataset.delta);
    if(line.quantity<=0)state.cart.delete(qty.dataset.qty);
  }
  renderCart();
});
$("categoryGrid").addEventListener("click",(event)=>{
  const button=event.target.closest("[data-category]");if(!button)return;
  state.category=button.dataset.category;
  document.querySelectorAll(".category-tile").forEach(tile=>tile.classList.toggle("selected",tile===button));
  renderProducts();document.getElementById("sklep").scrollIntoView({behavior:"smooth",block:"start"});
});
$("searchInput").addEventListener("input",(event)=>{state.query=event.target.value.trim().toLocaleLowerCase("pl");renderProducts();});
$("sortSelect").addEventListener("change",(event)=>{state.sort=event.target.value;renderProducts();});
$("openCart").addEventListener("click",openCart);
$("closeCart").addEventListener("click",closeCart);
$("drawerBackdrop").addEventListener("click",closeCart);
document.addEventListener("keydown",(event)=>{if(event.key==="Escape")closeCart();});
$("checkoutButton").addEventListener("click",()=>showToast("Demo: zamówienia i wycena usług nie są jeszcze wysyłane. Skontaktuj się w sprawie indywidualnej realizacji."));
$("year").textContent=new Date().getFullYear();
renderProducts();renderCart();
