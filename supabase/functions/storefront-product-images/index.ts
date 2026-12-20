const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ALLOWED_ORIGIN = "https://7rzbrwgt6c-a11y.github.io";
const corsHeaders = {"Access-Control-Allow-Origin":ALLOWED_ORIGIN,"Access-Control-Allow-Headers":"apikey, content-type","Access-Control-Allow-Methods":"GET, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
function json(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});}
Deno.serve(async(request:Request)=>{
 if(request.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(request.method!=="GET")return json({error:"Method not allowed"},405);
 if(request.headers.get("origin")!==ALLOWED_ORIGIN)return json({error:"Origin not allowed"},403);
 const publicKey=request.headers.get("apikey")||"";
 if(!SUPABASE_URL||!SERVICE_ROLE_KEY||!publicKey)return json({error:"Image service is not configured"},500);
 const serviceHeaders={apikey:SERVICE_ROLE_KEY,Authorization:`Bearer ${SERVICE_ROLE_KEY}`};
 try{
  // Resolve eligible IDs with the same public key used by the customer storefront.
  const catalogResponse=await fetch(`${SUPABASE_URL}/rest/v1/storefront_products?select=product_id`,{headers:{apikey:publicKey,Authorization:`Bearer ${publicKey}`,"Accept-Profile":"public"}});
  if(!catalogResponse.ok){console.error("Could not read published storefront IDs:",catalogResponse.status,await catalogResponse.text());return json({error:"Could not read storefront catalogue"},502);}
  const catalogRows=await catalogResponse.json() as Array<{product_id:string}>;
  const publishedIds=[...new Set(catalogRows.map(row=>row.product_id).filter(Boolean))];
  if(!publishedIds.length)return json([]);
  const query=new URLSearchParams({select:"product_id,storage_path,file_name,created_at",product_id:`in.(${publishedIds.join(",")})`,order:"created_at.asc"});
  const imagesResponse=await fetch(`${SUPABASE_URL}/rest/v1/product_images?${query}`,{headers:{...serviceHeaders,"Accept-Profile":"fsm"}});
  if(!imagesResponse.ok){console.error("Could not read storefront product images:",imagesResponse.status,await imagesResponse.text());return json({error:"Could not read product images"},502);}
  const rows=await imagesResponse.json() as Array<{product_id:string;storage_path:string;file_name:string|null}>;
  const chosen=new Map<string,typeof rows[number]>();
  for(const row of rows){const old=chosen.get(row.product_id);if(!old||row.file_name?.toLowerCase()==="main.jpg")chosen.set(row.product_id,row);}
  const signed=await Promise.all([...chosen.values()].map(async row=>{
   const path=row.storage_path.split("/").map(encodeURIComponent).join("/");
   const response=await fetch(`${SUPABASE_URL}/storage/v1/object/sign/fsm-product-images/${path}`,{method:"POST",headers:{...serviceHeaders,"Content-Type":"application/json"},body:JSON.stringify({expiresIn:3600})});
   if(!response.ok){console.error("Could not sign an image for a published product:",response.status);return null;}
   const body=await response.json() as {signedURL?:string;signedUrl?:string};
   if(!body.signedURL&&!body.signedUrl)return null;
   const value=body.signedURL||body.signedUrl||"";
   const normalizedPath=value.startsWith("/storage/v1/")?value:value.startsWith("/object/")?"/storage/v1"+value:value.startsWith("/")?"/storage/v1"+value:value;\n   const url=normalizedPath.startsWith("http")?normalizedPath:new URL(normalizedPath,SUPABASE_URL).toString();
   return {product_id:row.product_id,image_url:url};
  }));
  return json(signed.filter(Boolean));
 }catch(error){console.error("Storefront product image request failed:",error);return json({error:"Could not load storefront product images"},500);}
});