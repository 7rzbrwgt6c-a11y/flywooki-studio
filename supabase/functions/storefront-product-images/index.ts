const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ALLOWED_ORIGIN = "https://7rzbrwgt6c-a11y.github.io";
const corsHeaders = {"Access-Control-Allow-Origin":ALLOWED_ORIGIN,"Access-Control-Allow-Headers":"apikey, content-type","Access-Control-Allow-Methods":"GET, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
function json(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});}
function signedUrl(value:string){const normalized=value.startsWith("/storage/v1/")?value:value.startsWith("/object/")?"/storage/v1"+value:value.startsWith("/")?"/storage/v1"+value:value;return normalized.startsWith("http")?normalized:new URL(normalized,SUPABASE_URL).toString();}
Deno.serve(async(request:Request)=>{
 if(request.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
 if(request.method!=="GET")return json({error:"Method not allowed"},405);
 if(request.headers.get("origin")!==ALLOWED_ORIGIN)return json({error:"Origin not allowed"},403);
 const publicKey=request.headers.get("apikey")||"";
 if(!SUPABASE_URL||!SERVICE_ROLE_KEY||!publicKey)return json({error:"Image service is not configured"},500);
 const serviceHeaders={apikey:SERVICE_ROLE_KEY,Authorization:`Bearer ${SERVICE_ROLE_KEY}`};
 const sign=async(path:string)=>{const encoded=path.split("/").map(encodeURIComponent).join("/");const response=await fetch(`${SUPABASE_URL}/storage/v1/object/sign/fsm-product-images/${encoded}`,{method:"POST",headers:{...serviceHeaders,"Content-Type":"application/json"},body:JSON.stringify({expiresIn:3600})});if(!response.ok){console.error("Could not sign an image belonging to a published product/category:",response.status);return null;}const body=await response.json() as {signedURL?:string;signedUrl?:string};const value=body.signedURL||body.signedUrl||"";return value?signedUrl(value):null;};
 try{
  // Resolve only currently published products using the anonymous storefront view and supplied public key.
  const catalogResponse=await fetch(`${SUPABASE_URL}/rest/v1/storefront_products?select=product_id,catalog_category_id,catalog_subcategory_id,tile_image_path`,{headers:{apikey:publicKey,Authorization:`Bearer ${publicKey}`,"Accept-Profile":"public"}});
  if(!catalogResponse.ok){console.error("Could not read published storefront IDs:",catalogResponse.status,await catalogResponse.text());return json({error:"Could not read storefront catalogue"},502);}
  const catalogRows=await catalogResponse.json() as Array<{product_id:string;catalog_category_id:string|null;catalog_subcategory_id:string|null;tile_image_path:string|null}>;
  const publishedIds=[...new Set(catalogRows.map(row=>row.product_id).filter(Boolean))];
  if(!publishedIds.length)return json({products:[],categories:[]});
  const query=new URLSearchParams({select:"product_id,storage_path,file_name,created_at",product_id:`in.(${publishedIds.join(",")})`,order:"created_at.asc"});
  const imagesResponse=await fetch(`${SUPABASE_URL}/rest/v1/product_images?${query}`,{headers:{...serviceHeaders,"Accept-Profile":"fsm"}});
  if(!imagesResponse.ok){console.error("Could not read storefront product images:",imagesResponse.status,await imagesResponse.text());return json({error:"Could not read product images"},502);}
  const rows=await imagesResponse.json() as Array<{product_id:string;storage_path:string;file_name:string|null}>;
  const chosen=new Map<string,typeof rows[number]>();for(const row of rows){const old=chosen.get(row.product_id);if(!old||row.file_name?.toLowerCase()==="main.jpg")chosen.set(row.product_id,row);}
  const productMap=new Map(catalogRows.map(row=>[row.product_id,row]));
  const products=await Promise.all([...publishedIds].map(async id=>{const main=chosen.get(id),tile=productMap.get(id)?.tile_image_path||null;const [image_url,tile_image_url]=await Promise.all([main?sign(main.storage_path):Promise.resolve(null),tile?sign(tile):Promise.resolve(null)]);return{product_id:id,image_url,tile_image_url};}));
  const categoryIds=[...new Set(catalogRows.flatMap(row=>[row.catalog_category_id,row.catalog_subcategory_id]).filter((id):id is string=>!!id))];
  const categories: Array<{category_id:string;image_url:string}>=[];
  if(categoryIds.length){
   const categoryQuery=new URLSearchParams({select:"id,image_path",id:`in.(${categoryIds.join(",")})`,enabled:"eq.true"});
   const categoryResponse=await fetch(`${SUPABASE_URL}/rest/v1/catalog_categories?${categoryQuery}`,{headers:{...serviceHeaders,"Accept-Profile":"fsm"}});
   if(!categoryResponse.ok){console.error("Could not read published storefront category art:",categoryResponse.status,await categoryResponse.text());return json({error:"Could not read category images"},502);}
   const categoryRows=await categoryResponse.json() as Array<{id:string;image_path:string|null}>;
   const signedCategories=await Promise.all(categoryRows.filter(row=>row.image_path).map(async row=>({category_id:row.id,image_url:await sign(row.image_path!)})));
   categories.push(...signedCategories.filter((row):row is {category_id:string;image_url:string}=>!!row.image_url));
  }
  return json({products,categories});
 }catch(error){console.error("Storefront product image request failed:",error);return json({error:"Could not load storefront images"},500);}
});