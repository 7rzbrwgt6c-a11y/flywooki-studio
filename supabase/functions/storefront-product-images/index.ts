const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ALLOWED_ORIGIN = "https://7rzbrwgt6c-a11y.github.io";
const corsHeaders = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Vary": "Origin",
  "Cache-Control": "no-store",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function signedUrlFromStorage(value: string) {
  if (/^https:\/\//i.test(value)) return value;
  const path = value.startsWith("/storage/v1/")
    ? value
    : "/storage/v1" + (value.startsWith("/") ? value : "/" + value);
  return new URL(path, SUPABASE_URL).toString();
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "GET") {
    return json({ error: "Method not allowed" }, 405);
  }
  // The endpoint is public only for the published customer storefront.
  if (request.headers.get("origin") !== ALLOWED_ORIGIN) {
    return json({ error: "Origin not allowed" }, 403);
  }
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return json({ error: "Image service is not configured" }, 500);
  }

  const serviceHeaders = {
    apikey: SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
  };

  try {
    // The safe public view is the sole source of eligible product IDs.
    const catalogResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/storefront_products?select=product_id`,
      { headers: { ...serviceHeaders, "Accept-Profile": "public" } },
    );
    if (!catalogResponse.ok) {
      console.error("Could not read published storefront IDs:", catalogResponse.status);
      return json({ error: "Could not read storefront catalogue" }, 502);
    }
    const catalogRows = await catalogResponse.json() as Array<{ product_id: string }>;
    const publishedIds = [...new Set(catalogRows.map((row) => row.product_id).filter(Boolean))];
    if (publishedIds.length === 0) return json([]);

    const imageQuery = new URLSearchParams({
      select: "product_id,storage_path,file_name,created_at",
      product_id: `in.(${publishedIds.join(",")})`,
      order: "created_at.asc",
    });
    const imagesResponse = await fetch(
      `${SUPABASE_URL}/rest/v1/product_images?${imageQuery.toString()}`,
      { headers: { ...serviceHeaders, "Accept-Profile": "fsm" } },
    );
    if (!imagesResponse.ok) {
      console.error("Could not read storefront product images:", imagesResponse.status);
      return json({ error: "Could not read product images" }, 502);
    }

    const imageRows = await imagesResponse.json() as Array<{
      product_id: string;
      storage_path: string;
      file_name: string | null;
      created_at: string;
    }>;
    // Prefer a file explicitly named main.jpg; otherwise take the earliest image.
    const chosen = new Map<string, typeof imageRows[number]>();
    for (const row of imageRows) {
      const current = chosen.get(row.product_id);
      if (!current || row.file_name?.toLowerCase() === "main.jpg") {
        chosen.set(row.product_id, row);
      }
    }

    const result = await Promise.all([...chosen.values()].map(async (row) => {
      const encodedPath = row.storage_path.split("/").map(encodeURIComponent).join("/");
      const signResponse = await fetch(
        `${SUPABASE_URL}/storage/v1/object/sign/fsm-product-images/${encodedPath}`,
        {
          method: "POST",
          headers: { ...serviceHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ expiresIn: 3600 }),
        },
      );
      if (!signResponse.ok) {
        console.error("Could not sign an image for a published product:", signResponse.status);
        return null;
      }
      const payload = await signResponse.json() as { signedURL?: string; signedUrl?: string };
      const value = payload.signedURL || payload.signedUrl;
      return value ? { product_id: row.product_id, image_url: signedUrlFromStorage(value) } : null;
    }));

    return json(result.filter(Boolean));
  } catch (error) {
    console.error("Storefront product image request failed:", error);
    return json({ error: "Could not load storefront product images" }, 500);
  }
});
