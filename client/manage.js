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
   api("products?select=id,owner_id,name,cn_code,item_type,sale_price,active&item_type=eq.filament&order=name.asc",access),
   api("storefront_publications?select=owner_id,product_id,is_published,featured_rank&owner_id=eq."+encodeURIComponent(user.id),access),
   api("stock_balance?select=product_id,stock_quantity",access)
  ]);
  const byId=new Map(published.map(row=>[String(row.product_id),row]));
  const stockById=new Map(balances.map(row=>[String(row.product_id),Number(row.stock_quantity)||0]));
  state.textContent="Zalogowano do FSM. Lista pochodzi z bieżącego katalogu ADMIN; stany odczytuję z księgi magazynowej.";
  list.innerHTML=products.map(p=>{
   const publication=byId.get(String(p.id)),isPublished=!!publication?.is_published,disabled=!p.active;
   return '<article class="manage-row"><div><h2>'+esc(p.name)+'</h2><p>'+esc(p.cn_code||"Bez kodu")+' · '+"Filament"+' · '+new Intl.NumberFormat("pl-PL",{style:"currency",currency:"PLN"}).format(Number(p.sale_price||0))+' · '+esc(stockById.get(String(p.id))??0)+" szt. w FSM · "+(disabled?"nieaktywny":"aktywny")+'</p><p class="'+(isPublished?"published":"unpublished")+'">'+(isPublished?"OPUBLIKOWANY":"NIEOPUBLIKOWANY")+'</p></div><button type="button" data-publish="'+esc(p.id)+'" '+(disabled?"disabled":"")+'>'+(isPublished?"COFNIJ PUBLIKACJĘ":"PUBLIKUJ W SKLEPIE")+'</button></article>';
  }).join("")||'<p class="manage-note">Brak produktów w katalogu FSM.</p>';
  list.addEventListener("click",async event=>{
   const button=event.target.closest("[data-publish]");if(!button)return;
   button.disabled=true;
   try{
    const id=button.dataset.publish,current=byId.get(id),product=products.find(item=>String(item.id)===id);
    await api("storefront_publications?on_conflict=owner_id%2Cproduct_id",access,{method:"POST",prefer:"resolution=merge-duplicates,return=representation",body:{owner_id:product.owner_id,product_id:product.id,is_published:!current?.is_published,featured_rank:current?.featured_rank||0}});
    location.reload();
   }catch(error){state.textContent=error.message;button.disabled=false;}
  });
 }catch(error){state.textContent=error.message;list.innerHTML="";}
}
load();
