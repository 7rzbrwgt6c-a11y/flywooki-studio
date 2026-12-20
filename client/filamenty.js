/* Katalog materiału — rzeczywiste kategorie katalogowe z publicznego widoku Supabase. */
(() => {
 const BASE="https://cgjmsdoeiohzefucxrev.supabase.co",KEY="sb_publishable_e5QX0w2YKc26lj9cXgGcNg_O4RFArNb";
 const $=id=>document.getElementById(id);
 const safe=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const money=v=>new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(Number(v)||0);
 const categoryIds={"PLA":"filament-pla","PLA SILK":"filament-pla-silk","PLA+":"filament-pla-plus","PETG":"filament-petg","ABS":"filament-abs","ASA":"filament-asa","TPU":"filament-tpu","NYLON (PA)":"filament-nylon-pa","PA":"filament-pa","PC":"filament-pc","PLA CF":"filament-pla-cf","PETG CF":"filament-petg-cf","PA CF":"filament-pa-cf","ASA CF":"filament-asa-cf"};
 const requested=new URLSearchParams(location.search).get("typ")||"";
 const categoryId=categoryIds[requested.toLocaleUpperCase("pl")];
 $("materialTitle").textContent=requested?("Filament "+requested):"Filamenty";
 document.title=$("materialTitle").textContent+" | FLYWOOKI STUDIO";
 async function load(){
  const status=$("filamentStatus"),grid=$("filamentProducts"),empty=$("filamentEmpty");
  try{
   const fields="product_id,name,manufacturer,material,color,cn_code,item_type,sale_price,unit_weight,available,catalog_category_id,short_description,full_description,technical_specs,gallery_urls,delivery_time,variants";
   let url=BASE+"/rest/v1/storefront_products?select="+fields+"&item_type=eq.filament&order=name.asc";
   if(categoryId)url+="&catalog_category_id=eq."+encodeURIComponent(categoryId);
   else if(requested)throw new Error("Nieznany rodzaj filamentu: "+requested);
   const res=await fetch(url,{headers:{apikey:KEY,"Accept-Profile":"public"},cache:"no-store"});
   if(!res.ok)throw new Error("Supabase HTTP "+res.status+" "+(await res.text()).slice(0,200));
   const rows=await res.json();
   const filtered=requested?rows.filter(p=>p.catalog_category_id===categoryId):rows;
   const imageRes=await fetch(BASE+"/functions/v1/storefront-product-images",{headers:{apikey:KEY},cache:"no-store"});
   const imageRows=imageRes.ok?await imageRes.json():[];
   const images=new Map(imageRows.map(x=>[String(x.product_id),String(x.image_url||"")]));
   grid.innerHTML=filtered.map(p=>{
    const image=images.get(String(p.product_id));
    const weight=Number(p.unit_weight)>0?(Number(p.unit_weight)/1000).toLocaleString("pl-PL",{maximumFractionDigits:2})+" kg":"";
    const meta=[p.material,p.manufacturer,p.color,weight].filter(Boolean).map(safe).join(" · ");
    return '<article class="filament-product-tile" role="link" tabindex="0" data-open-product="'+safe(p.product_id)+'"><div class="filament-product-photo">'+(image?'<img src="'+safe(image)+'" alt="'+safe(p.name)+'" loading="lazy">':'<span class="product-image-fallback"><span>◇</span><small>Zdjęcie wkrótce</small></span>')+'</div><div class="filament-product-details"><h2>'+safe(p.name)+'</h2><div class="filament-product-meta">'+meta+'</div><p class="filament-product-meta">'+safe(p.short_description||"")+'</p><div class="filament-product-bottom"><strong class="filament-product-price">'+money(p.sale_price)+'</strong><span class="filament-stock '+(p.available?"":"out")+'">'+(p.available?"DOSTĘPNY":"CHWILOWO NIEDOSTĘPNY")+'</span></div></div></article>';
   }).join("");
   grid.querySelectorAll("img").forEach(img=>img.addEventListener("error",()=>{const f=document.createElement("span");f.className="product-image-fallback";f.innerHTML="<span>◇</span><small>Zdjęcie niedostępne</small>";img.replaceWith(f)},{once:true}));
   grid.addEventListener("click",e=>{const card=e.target.closest("[data-open-product]");if(card)location.href="./produkt.html?id="+encodeURIComponent(card.dataset.openProduct)});
   grid.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){const card=e.target.closest("[data-open-product]");if(card){e.preventDefault();location.href="./produkt.html?id="+encodeURIComponent(card.dataset.openProduct)}}});
   empty.hidden=filtered.length>0;
   status.textContent="Katalog pobrany z Supabase · "+filtered.length+" produktów"+(requested?" · "+requested:"")+".";
  }catch(e){console.error(e);status.textContent="Nie udało się pobrać katalogu: "+e.message;empty.hidden=false;}
 }
 load();
})();