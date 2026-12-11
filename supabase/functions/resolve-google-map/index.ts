// @ts-nocheck
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function decodeText(value: string) {
  try {
    return decodeURIComponent(value).replace(/\+/g, " ").replace(/[\u200B]/g, "").trim();
  } catch {
    return value.replace(/\+/g, " ").trim();
  }
}

function extractFromUrl(url: string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  let name = "";
  let address = "";
  let latitude: number | null = null;
  let longitude: number | null = null;

  const atMatch = url.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  const dataMatch = url.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    latitude = Number(atMatch[1]);
    longitude = Number(atMatch[2]);
  } else if (dataMatch) {
    latitude = Number(dataMatch[1]);
    longitude = Number(dataMatch[2]);
  }

  for (const key of ["q", "query", "daddr", "ll"]) {
    const value = parsed.searchParams.get(key);
    if (!value) continue;

    const coord = value.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    if (coord) {
      latitude = Number(coord[1]);
      longitude = Number(coord[2]);
      continue;
    }

    const parts = value.split(/[,、]/).map((part) => part.trim()).filter(Boolean);
    if (!name) name = parts[0] || decodeText(value);
    if (parts.length > 1) address = parts.slice(1).join("、");
  }

  const placeMatch = parsed.pathname.match(/\/place\/([^/]+)(?:\/([^/]+))?/);
  if (placeMatch) {
    name = decodeText(placeMatch[1]);
    if (placeMatch[2]) address = decodeText(placeMatch[2]);
  }

  return { name, address, latitude, longitude, resolvedUrl: url };
}

function extractMeta(html: string, property: string) {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["']`, "i");
  const match = html.match(pattern);
  if (match) return decodeText(match[1].replace(/&amp;/g, "&"));

  const reversePattern = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["']`, "i");
  const reverse = html.match(reversePattern);
  return reverse ? decodeText(reverse[1].replace(/&amp;/g, "&")) : "";
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await request.json();
    const rawUrl = String(body.url || "").trim();
    if (!rawUrl) {
      return new Response(JSON.stringify({ error: "URL is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const response = await fetch(rawUrl, {
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
        "Accept-Language": "ja-JP,ja;q=0.9",
      },
    });

    const resolvedUrl = response.url || rawUrl;
    const html = await response.text();
    const result = extractFromUrl(resolvedUrl) || extractFromUrl(rawUrl) || {
      name: "",
      address: "",
      latitude: null,
      longitude: null,
    };

    const ogTitle = extractMeta(html, "og:title") || extractMeta(html, "twitter:title");
    const ogDescription = extractMeta(html, "og:description") || extractMeta(html, "description");

    if (!result.name) {
      result.name = ogTitle
        .replace(/\s*[·-]\s*(Google Maps|Google マップ).*$/i, "")
        .replace(/\s*\|\s*Google Maps.*$/i, "")
        .trim();
    }
    if (!result.address) result.address = ogDescription;

    return new Response(JSON.stringify({ ...result, resolvedUrl }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
