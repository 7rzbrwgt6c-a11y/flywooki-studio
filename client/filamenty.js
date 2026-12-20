/* FLYWOOKI STUDIO — dynamic product list by material, sourced from the published Supabase catalogue. */
(() => {
 const SUPABASE_URL="https://cgjmsdoeiohzefucxrev.supabase.co";
 const PUBLISHABLE_KEY="sb_publishable_e5QX0w2YKc26lj9cXgGcNg_O4RFArNb";
 const $=id=>document.getElementById(id);
 const safe=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;',"'":"&#39;"}[c]));
 const money=value=>new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(Number(value)||0);
 const requested=new URLSearchParams(location.search).get("typ")||"";
 const normalize=value=>String(value||"").trim().toLocaleLowerCase("pl").replace(/\s+/g," ");
 const matches=(material,wanted)=>{
  const m=normalize(material),w=normalize(wanted);
  if(w==="nylon (pa)")return ["nylon (pa)","nylon","pa"].includes(m);
  return m===w;
 };
 $("materialTitle").textContent=requested?("Filament "+requested):"Filamenty";
 document.title=($("materialTitle").textContent)+" | FLYWOOKI STUDIO";
 async function load(){
  const status=$("filamentStatus"),grid=$("filamentProducts"),empty=$("filamentEmpty");
  if(!requested){status.textContent="Wybierz rodzaj filamentu na stronie głównej.";empty.hidden=false;return;}
  try{
   const fields="product_id,name,manufacturer,material,color,item_type,sale_price,unit_weight,available";
   const url=SUPABASE_URL+"/rest/v1/storefront_products?select="+fields+"&item_type=eq.filament&order=name.asc";
   const response=await fetch(url,{headers:{apikey:PUBLISHABLE_KEY,"Accept-Profile":"public"},cache:"no-store"});
   if(!response.ok)throw new Error("Katalog Supabase: HTTP "+response.status);
   const rows=await response.json();
   const products=rows.filter(p=>matches(p.material,requested));
   let imageMap=new Map();
   if(products.length){
    const imageResponse=await fetch(SUPABASE_URL+"/functions/v1/storefront-product-images",{headers:{apikey:PUBLISHABLE_KEY},cache:"no-store"});
    if(imageResponse.ok){
     const imageRows=await imageResponse.json();
     imageMap=new Map(imageRows.map(row=>[String(row.product_id),String(row.image_url||"")]).filter(row=>row[1]));
    }else console.warn("Nie udało się pobrać zdjęć:",imageResponse.status);
   }
   grid.innerHTML=products.map(p=>{
    const image=imageMap.get(String(p.product_id));
    const weight=Number(p.unit_weight)>0?Number(p.unit_weight/1000).toLocaleString("pl-PL",{maximumFractionDigits:2})+" kg":"";
    const meta=[p.material,p.manufacturer,p.color,weight].filter(Boolean).map(safe).join(" · ");
    const photo=image?'<img src="'+safe(image)+'" alt="'+safe(p.name)+'" loading="lazy">':'<span class="product-image-fallback" role="img" aria-label="Brak zdjęcia"><span>◇</span><small>Zdjęcie wkrótce</small></span>';
    return '<article class="filament-product-tile"><div class="filament-product-photo">'+photo+'</div><div class="filament-product-details"><h2>'+safe(p.name)+'</h2><div class="filament-product-meta">'+meta+'</div><div class="filament-product-bottom"><strong class="filament-product-price">'+money(p.sale_price)+'</strong><span class="filament-stock '+(p.available?"":"out")+'">'+(p.available?"DOSTĘPNY":"CHWILOWO NIEDOSTĘPNY")+'</span></div></div></article>';
   }).join("");
   grid.querySelectorAll("img").forEach(img=>img.addEventListener("error",()=>{
    const fallback=document.createElement("span");fallback.className="product-image-fallback";fallback.innerHTML="<span>◇</span><small>Zdjęcie niedostępne</small>";img.replaceWith(fallback);
   },{once:true}));
   empty.hidden=products.length>0;
   status.textContent="Katalog pobrany z Supabase · "+products.length+" produktów "+requested+".";
  }catch(error){
   console.error(error);status.textContent="Nie udało się pobrać katalogu. Spróbuj odświeżyć stronę.";empty.hidden=false;
  }
 }
 load();
})();