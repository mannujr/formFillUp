import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function firstValue(...values) {
  return values.map((value) => String(value || "").trim()).find(Boolean) || "";
}

export async function GET(request) {
  const url = new URL(request.url);
  const rawLatitude = url.searchParams.get("lat");
  const rawLongitude = url.searchParams.get("lon");
  const latitude = Number(rawLatitude);
  const longitude = Number(rawLongitude);
  if (
    !rawLatitude?.trim()
    || !rawLongitude?.trim()
    || !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || latitude < -90
    || latitude > 90
    || longitude < -180
    || longitude > 180
  ) {
    return NextResponse.json({ detail: "Enter valid GPS latitude and longitude coordinates." }, { status: 400 });
  }

  const configuredUrl = process.env.BHUVAN_VRG_API_URL?.trim();
  const legacyTokenOrUrl = process.env.BHUVAN_VRG_TOKEN?.trim();
  let reverseGeocodeUrl;
  try {
    reverseGeocodeUrl = new URL(
      configuredUrl
        || (legacyTokenOrUrl?.startsWith("https://") ? legacyTokenOrUrl : "https://bhuvan-app1.nrsc.gov.in/api/api_proximity/curl_reverse_village.php"),
    );
  } catch {
    return NextResponse.json({ detail: "BHUVAN_VRG_API_URL must be a valid Bhuvan Village Reverse Geocoding URL." }, { status: 503 });
  }
  if (
    reverseGeocodeUrl.protocol !== "https:"
    || reverseGeocodeUrl.hostname !== "bhuvan-app1.nrsc.gov.in"
    || reverseGeocodeUrl.pathname !== "/api/api_proximity/curl_reverse_village.php"
  ) {
    return NextResponse.json({ detail: "BHUVAN_VRG_API_URL must point to Bhuvan's Village Reverse Geocoding endpoint." }, { status: 503 });
  }

  const token = reverseGeocodeUrl.searchParams.get("token")?.trim()
    || (legacyTokenOrUrl?.startsWith("https://") ? "" : legacyTokenOrUrl);
  if (!token || /^(x+|your[_ -]?bhuvan[_ -]?token)$/i.test(token)) {
    return NextResponse.json(
      { detail: "Bhuvan lookup needs a real access token. Set BHUVAN_VRG_API_URL with your token in frontend/.env.local, then restart the frontend." },
      { status: 503 },
    );
  }

  try {
    reverseGeocodeUrl.searchParams.set("token", token);
    reverseGeocodeUrl.searchParams.set("lat", String(latitude));
    reverseGeocodeUrl.searchParams.set("lon", String(longitude));
    const response = await fetch(reverseGeocodeUrl, {
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error("Bhuvan could not resolve these coordinates. Check the access token and try again.");
    }
    if (payload?.error || payload?.error_description) {
      const providerError = firstValue(payload.error_description, payload.error).toLowerCase();
      if (/token|auth|credential|access|denied|invalid/.test(providerError)) {
        throw new Error("Bhuvan rejected the access token. Confirm it is an active Village Reverse Geocoding token; Bhuvan tokens expire daily.");
      }
      throw new Error("Bhuvan returned an error while resolving these coordinates. Check the token and try again.");
    }
    if (!payload || typeof payload !== "object") {
      throw new Error("Bhuvan returned an unreadable response for these coordinates.");
    }

    const villageRecords = (Array.isArray(payload) ? payload : [payload])
      .filter((record) => record && typeof record === "object");
    const village = villageRecords[0];
    if (!village || typeof village !== "object") {
      return NextResponse.json(
        { detail: "Bhuvan has no village record for these coordinates. Its Village Reverse Geocoding dataset covers Andhra Pradesh and Karnataka." },
        { status: 404 },
      );
    }

    const fields = {
      address_at: firstValue(village.formatted_address, village.address, village.name1, village.village),
      post_office: firstValue(village.post_office, village.postOffice, village.postalOffice),
      gram_panchayat: firstValue(village.gram_panchayat, village.gramPanchayat),
      sub_division: firstValue(village.sub_division, village.subdivision, village.subDistrict, village.sub_district, village.region),
      block: firstValue(village.block),
      district: firstValue(village.district),
      pin_code: firstValue(village.pincode, village.pinCode, village.pin_code, village.postal_code),
    };
    const nearestVillages = [...new Set(villageRecords
      .map((record) => firstValue(record.name1, record.village))
      .filter(Boolean))].slice(0, 4);
    const fieldLabels = {
      address_at: "Address At",
      post_office: "PO",
      gram_panchayat: "Gram Panchayat",
      sub_division: "Sub Division / Postal Region",
      block: "Block",
      district: "District",
      pin_code: "PIN",
    };
    const missingFields = Object.entries(fields)
      .filter(([, value]) => !value)
      .map(([name]) => fieldLabels[name]);
    const availableFields = Object.fromEntries(Object.entries(fields).filter(([, value]) => value));
    if (!Object.keys(availableFields).length) {
      throw new Error("Bhuvan returned no usable address data. Confirm the token is active for Village Reverse Geocoding and the coordinates are in Andhra Pradesh or Karnataka.");
    }

    return NextResponse.json({
      provider: "Bhuvan",
      fields: availableFields,
      village: firstValue(village.name1, village.village),
      nearest_villages: nearestVillages,
      district_headquarters: firstValue(village.dhq_name),
      taluk_headquarters: firstValue(village.thq_name),
      missing_fields: missingFields,
    });
  } catch (error) {
    return NextResponse.json(
      { detail: error.message || "Could not look up this location with Bhuvan." },
      { status: 502 },
    );
  }
}
