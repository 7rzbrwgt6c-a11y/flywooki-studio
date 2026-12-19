const SUPABASE_URL="https://cgjmsdoeiohzefucxrev.supabase.co";
const SUPABASE_KEY="sb_publishable_e5QX0w2YKc26lj9cXgGcNg_O4RFArNb";
const state=document.getElementById("manageState"),list=document.getElementById("manageList");
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function token(){
 let access=localStorage.getItem("fsm_sb_access_token"),expires=Number(localStorage.getItem("fsm_sb_expires_at")||0);
 if(access&&(!expires||expires>Date.now()+60000))return access;
 const refresh=localStorage.getItem("fsm_sb_refresh_token");
 if(!refresh)throw new Error("Zaloguj się najpierw do FSM ADMIN, a potem otwórz tę stronę ponownie.");
 const response=await fetch(SUPABASE_URL+"/auth/v1/token?grant_type=refresh_token",{method:"POST",headers:{apikey:SUPABASE_KEY,"Content-Type":"application/json"},body:JSON.stringify({refresh_token:refresh})});
 const session=await response.json().catch(()=>({}));
 if(!response.ok||!session.access_token)throw new Error("Sesja FSM wygasła. Zaloguj się ponownie w panelu ADMIN.");
 localStorage.setItem("fsm_sb_access_token",session.access_token);
 if(session.refresh_token)localStorage.setItem("fsm_sb_refresh_token",session.refresh_token);
 if(session.expires_in)localStorage.setItem("fsm_sb_expires_at",String(Date.now()+Number(session.expires_in)*1000));
 return session.access_token;
}
async function api(path,access,options={}){
 const response=await fetch(SUPABASE_URL+"/rest/v1/"+path,{method:options.method||"GET",headers:{apikey:SUPABASE_KEY,Authorization:"Bearer "+access,"Accept-Profile":"fsm","Content-Profile":"fsm","Content-Type":"application/json",Prefer:options.prefer||"return=representation"},body:options.body?JSON.stringify(options.body):undefined});
 const body=await response.text();
 if(!response.ok)throw new Error("Błąd Supabase "+response.status+": "+body.slice(0,240));
 return body?JSON.parse(body):[];
}
async function load(){
 try{
  const access=await token();
  const who=await fetch(SUPABASE_URL+"/auth/v1/user",{headers:{apikey:SUPABASE_KEY,Authorization:"Bearer "+access}});
  const user=await who.json().catch(()=>({}));
  if(!who.ok||!user.id)throw new Error("Nie udało się potwierdzić sesji administratora.");
  const [products,published,balances]=await Promise.all([
   api("products?select=id,owner_id,name,cn_code,item_type,sale_price,active&order=name.asc",access),
   api("storefront_publications?select=owner_id,product_id,is_published,featured_rank&owner_id=eq."+encodeURIComponent(user.id),access),
   api("stock_balance?select=product_id,stock_quantity",access)
  ]);
  const byId=new Map(published.map(row=>[String(row.product_id),row]));
  const stockById=new Map(balances.map(row=>[String(row.product_id),Number(row.stock_quantity)||0]));
  const money=value=>new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(Number(value||0));
  state.textContent="Lista pochodzi z bieżącego katalogu FSM ADMIN. Stany fizycznych towarów są liczone z dziennika magazynowego.";
  list.innerHTML=products.map(p=>{
   const publication=byId.get(String(p.id)),isPublished=!!publication?.is_published;
   const type=String(p.item_type||"product").toLowerCase();
   const isFilament=type==="filament",isService=type==="service",hasPhysicalStock=!isService;
   const canPublish=isFilament||isService,disabled=!p.active;
   const stock=stockById.get(String(p.id))??0;
   const kind=isFilament?"FILAMENT":"USŁUGĘ";
   const offerControl=canPublish
    ?'<button type="button" data-publish="'+esc(p.id)+'" '+(disabled?"disabled":"")+'>'+(isPublished?"COFNIJ PUBLIKACJĘ":"WYSTAW "+kind)+'</button>'
    :'<span class="unpublished">TYP POZA OFERTĄ SKLEPU</span>';
   const stockSummary=hasPhysicalStock
    ?'<b data-stock-current>'+esc(stock)+' szt. w FSM</b>'
    :'<b>Usługa · bez stanu magazynowego</b>';
   const stockControls=hasPhysicalStock
    ?'<div class="manage-controls"><label>Stan fizyczny po spisie<input type="number" min="0" step="1" inputmode="numeric" data-stock-count value="'+esc(stock)+'"></label><button type="button" class="secondary" data-stocktake="'+esc(p.id)+'">ZAPISZ SPIS</button>'+offerControl+'</div>'
    :'<div class="manage-controls">'+offerControl+'</div>';
   const publicationStatus=canPublish
    ?'<p class="'+(isPublished?"published":"unpublished")+'">'+(isPublished?"OPUBLIKOWANY W KLIENCIE":"NIEOPUBLIKOWANY")+'</p>'
    :'';
   return '<article class="manage-row" data-product="'+esc(p.id)+'"><div class="manage-product"><h2>'+esc(p.name)+'</h2><p>'+esc(p.cn_code||"Bez kodu")+' · '+esc(type)+' · '+money(p.sale_price)+' · '+stockSummary+'</p>'+publicationStatus+'</div>'+stockControls+'</article>';
  }).join("")||'<p class="manage-note">Brak kartotek w katalogu FSM.</p>';
  list.addEventListener("click",async event=>{
   const publish=event.target.closest("[data-publish]");
   if(publish){
    publish.disabled=true;
    try{
     const id=publish.dataset.publish,current=byId.get(id),product=products.find(item=>String(item.id)===id);
     await api("storefront_publications?on_conflict=owner_id%2Cproduct_id",access,{method:"POST",prefer:"resolution=merge-duplicates,return=representation",body:{owner_id:product.owner_id,product_id:product.id,is_published:!current?.is_published,featured_rank:current?.featured_rank||0}});
     location.reload();
    }catch(error){state.textContent=error.message;publish.disabled=false;}
    return;
   }
   const stockButton=event.target.closest("[data-stocktake]");
   if(!stockButton)return;
   const row=stockButton.closest(".manage-row"),input=row?.querySelector("[data-stock-count]"),productId=stockButton.dataset.stocktake;
   const product=products.find(item=>String(item.id)===productId),counted=Number(input?.value);
   if(!product||product.item_type==="service"||!Number.isSafeInteger(counted)||counted<0){state.textContent="Wpisz nieujemną, całkowitą ilość policzoną fizycznie.";return;}
   if(!confirm("Zapisz spis dla „"+product.name+"”: "+counted+" szt.? Do dziennika trafi wyłącznie korekta różnicy."))return;
   stockButton.disabled=true;
   const pendingKey="fsm_stocktake_pending_"+productId;
   let pending=null;try{pending=JSON.parse(localStorage.getItem(pendingKey)||"null")}catch{}
   if(!pending||pending.counted!==counted){pending={counted,operationId:crypto.randomUUID()};localStorage.setItem(pendingKey,JSON.stringify(pending));}
   try{
    const result=await api("rpc/apply_stocktake",access,{method:"POST",body:{p_product_id:productId,p_counted_quantity:counted,p_operation_id:pending.operationId}});
    localStorage.removeItem(pendingKey);
    const outcome=Array.isArray(result)?result[0]:result;
    const change=Number(outcome?.quantity_change)||0;
    state.textContent=change===0?"Stan już odpowiada spisowi; nie dodano korekty.":"Spis zapisany. Korekta: "+(change>0?"+":"")+change+" szt.";
    const stockText=row?.querySelector("[data-stock-current]");
    if(stockText)stockText.textContent=counted+" szt. w FSM";
    if(input)input.value=String(counted);
    stockButton.disabled=false;
   }catch(error){state.textContent=error.message;stockButton.disabled=false;}
  });
 }catch(error){state.textContent=error.message;list.innerHTML="";}
}
load();
