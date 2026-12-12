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
    if (parts.length === 1) {
      const split = splitNameAndAddress(value);
      if (split.name) name = split.name;
      if (split.address) address = split.address;
    }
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

function splitNameAndAddress(text: string) {
  const value = decodeText(text).replace(/\+/g, " ").replace(/\u3000/g, " ").trim();
  if (!value) return { name: "", address: "" };

  const removePostalCode = (address: string) =>
    address
      .replace(/^〒?\d{3}-?\d{4}\s*/, "")
      .replace(/^日本[、,\s]+/, "")
      .trim();

  const postalAtStart = value.match(/^〒?\d{3}-?\d{4}\s+(.+)$/);
  if (postalAtStart) {
    const remainder = postalAtStart[1].replace(/\s+/g, " ").trim();
    const pieces = remainder.split(/\s+/);

    if (pieces.length >= 2) {
      const possibleName = pieces.at(-1);
      const possibleAddress = pieces.slice(0, -1).join(" ").trim();
      if (/^(日本[、,\s]*)?(北海道|東京都|(?:大阪|京都)府|.{2,3}県)/.test(possibleAddress)) {
        return { name: possibleName, address: removePostalCode(possibleAddress) };
      }
    }

    const prefectureMatch = remainder.match(/(北海道|東京都|(?:大阪|京都)府|.{2,3}県)/);
    if (prefectureMatch?.index != null) {
      const beforeName = remainder.slice(0, prefectureMatch.index);
      const storeText = remainder.slice(prefectureMatch.index);
      const storePieces = storeText.split(/\s+/);
      if (storePieces.length >= 2) {
        const possibleAddress = storePieces.slice(0, -1).join(" ").trim();
        const possibleName = storePieces.at(-1);
        if (possibleAddress && possibleName) {
          return { name: possibleName, address: removePostalCode(`${beforeName}${possibleAddress}`) };
        }
      }
    }

    return { name: "", address: removePostalCode(remainder) };
  }

  const addrStartMatch = value.match(
    /\s+(〒?\d{3}-?\d{4}.*|日本[、,\s]+.*|(?:北海道|東京都|(?:大阪|京都)府|.{2,3}県)[^\s]*[市区町村郡].*)$/
  );
  if (addrStartMatch && addrStartMatch.index > 0) {
    return {
      name: value.slice(0, addrStartMatch.index).trim(),
      address: removePostalCode(addrStartMatch[1].trim()),
    };
  }

  if (/^(日本[、,\s]*)?(北海道|東京都|(?:大阪|京都)府|.{2,3}県)/.test(value)) {
    return { name: "", address: removePostalCode(value) };
  }

  return { name: value, address: "" };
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

    const { name: qName, address: qAddress } = splitNameAndAddress(parsed.searchParams.get("q") || "");
    if (qName && !result.name) result.name = qName;
    if (qAddress && !result.address) result.address = qAddress;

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
