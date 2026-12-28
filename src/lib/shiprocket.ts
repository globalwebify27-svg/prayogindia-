/**
 * Shiprocket Rate & Serviceability Engine (Single Source of Truth)
 *
 * Calculates chargeable weight from product weight & dimensions:
 *   volumetricWeightKg = (L × W × H) / 5000
 *   chargeableWeightKg = max(deadWeightKg, volumetricWeightKg)
 *
 * When SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD are configured, queries
 * Shiprocket's live courier serviceability API and caches the JWT token.
 * When unconfigured (e.g., local dev before credentials are added), returns
 * no fabricated courier rates — only computed chargeable weight and a clear notice.
 */

export interface ShiprocketCourierOption {
  courierId: number | string;
  courierName: string;
  rate: number;
  etd: string;
  estimatedDeliveryDays: number;
  isSurface: boolean;
  rating: number;
  codAvailable: boolean;
  isRecommended?: boolean;
}

export interface ChargeableWeightResult {
  deadWeightGrams: number;
  deadWeightKg: number;
  volumetricWeightKg: number;
  chargeableWeightKg: number;
  chargeableWeightGrams: number;
  appliedBasis: "dead" | "volumetric";
}

export interface ShiprocketRateResult {
  success: boolean;
  configured: boolean;
  source: "shiprocket" | "fallback";
  notice?: string;
  pickupPostcode: string;
  deliveryPostcode: string;
  weight: ChargeableWeightResult;
  dimensionsCm: { length: number; width: number; height: number };
  couriers: ShiprocketCourierOption[];
  recommended: ShiprocketCourierOption | null;
  fastest: ShiprocketCourierOption | null;
  surfaceRate: number | null;
  airRate: number | null;
}

const DEFAULT_PICKUP_POSTCODE = "834001"; // Ranchi Central Hub
const TOKEN_TTL_MS = 8 * 24 * 60 * 60 * 1000; // Shiprocket tokens last 10 days; refresh after 8
const RATE_CACHE_TTL_MS = 2 * 60 * 1000; // 2 min cache for identical pincode + weight + dims

let cachedToken: { token: string; expiresAt: number } | null = null;
const rateCache = new Map<
  string,
  { result: ShiprocketRateResult; expiresAt: number }
>();

export function isShiprocketConfigured(): boolean {
  const email = process.env.SHIPROCKET_EMAIL?.trim();
  const password = process.env.SHIPROCKET_PASSWORD?.trim();
  return Boolean(
    email &&
      password &&
      email !== "YOUR_SHIPROCKET_EMAIL" &&
      password !== "YOUR_SHIPROCKET_PASSWORD",
  );
}

export function getShiprocketPickupPostcode(): string {
  const pin = process.env.SHIPROCKET_PICKUP_POSTCODE?.replace(/\D/g, "") || "";
  return pin.length === 6 ? pin : DEFAULT_PICKUP_POSTCODE;
}

/**
 * Standard Shiprocket volumetric formula: (L × W × H in cm) / 5000 = kg
 */
export function calculateChargeableWeight(
  deadWeightGrams: number,
  lengthCm = 0,
  widthCm = 0,
  heightCm = 0,
): ChargeableWeightResult {
  const safeDeadGm = Math.max(50, Number(deadWeightGrams) || 0);
  const deadWeightKg = round3(safeDeadGm / 1000);
  const l = Math.max(0, Number(lengthCm) || 0);
  const w = Math.max(0, Number(widthCm) || 0);
  const h = Math.max(0, Number(heightCm) || 0);
  const volumetricWeightKg = l > 0 && w > 0 && h > 0 ? round3((l * w * h) / 5000) : 0;
  const appliedBasis = volumetricWeightKg > deadWeightKg ? "volumetric" : "dead";
  const chargeableWeightKg = Math.max(deadWeightKg, volumetricWeightKg);

  return {
    deadWeightGrams: Math.round(safeDeadGm),
    deadWeightKg,
    volumetricWeightKg,
    chargeableWeightKg,
    chargeableWeightGrams: Math.round(chargeableWeightKg * 1000),
    appliedBasis,
  };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

async function getShiprocketToken(): Promise<string | null> {
  if (!isShiprocketConfigured()) return null;
  if (cachedToken && cachedToken.expiresAt > Date.now()) {
    return cachedToken.token;
  }

  const res = await fetch(
    "https://apiv2.shiprocket.in/v1/external/auth/login",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: process.env.SHIPROCKET_EMAIL,
        password: process.env.SHIPROCKET_PASSWORD,
      }),
    },
  );

  if (!res.ok) {
    throw new Error(`Shiprocket auth failed (HTTP ${res.status})`);
  }

  const data = (await res.json()) as { token?: string };
  if (!data.token) {
    throw new Error("Shiprocket auth response did not include a token");
  }

  cachedToken = {
    token: data.token,
    expiresAt: Date.now() + TOKEN_TTL_MS,
  };
  return data.token;
}

function buildEmptyRateResult(params: {
  pickupPostcode: string;
  deliveryPostcode: string;
  weight: ChargeableWeightResult;
  dimensionsCm: { length: number; width: number; height: number };
  notice: string;
}): ShiprocketRateResult {
  return {
    success: true,
    configured: isShiprocketConfigured(),
    source: "fallback",
    notice: params.notice,
    pickupPostcode: params.pickupPostcode,
    deliveryPostcode: params.deliveryPostcode,
    weight: params.weight,
    dimensionsCm: params.dimensionsCm,
    couriers: [],
    recommended: null,
    fastest: null,
    surfaceRate: null,
    airRate: null,
  };
}

export async function getShiprocketShippingRates(params: {
  deliveryPostcode: string;
  deadWeightGrams: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  isCod?: boolean;
  hasBatteryOrHazardous?: boolean;
  subtotal?: number;
  pickupPostcode?: string;
}): Promise<ShiprocketRateResult> {
  const deliveryPostcode = (params.deliveryPostcode || "").replace(/\D/g, "");
  const pickupPostcode = (
    params.pickupPostcode || getShiprocketPickupPostcode()
  ).replace(/\D/g, "");
  const length = Math.max(0, Number(params.lengthCm) || 0);
  const width = Math.max(0, Number(params.widthCm) || 0);
  const height = Math.max(0, Number(params.heightCm) || 0);
  const isCod = Boolean(params.isCod);
  const hasBatteryOrHazardous = Boolean(params.hasBatteryOrHazardous);
  const subtotal = Math.max(0, Number(params.subtotal) || 0);

  const weight = calculateChargeableWeight(
    params.deadWeightGrams,
    length,
    width,
    height,
  );
  const dimensionsCm = { length, width, height };

  if (deliveryPostcode.length !== 6) {
    return {
      success: false,
      configured: isShiprocketConfigured(),
      source: isShiprocketConfigured() ? "shiprocket" : "fallback",
      notice: "Enter a valid 6-digit delivery PIN code.",
      pickupPostcode,
      deliveryPostcode,
      weight,
      dimensionsCm,
      couriers: [],
      recommended: null,
      fastest: null,
      surfaceRate: null,
      airRate: null,
    };
  }

  const cacheKey = `${pickupPostcode}:${deliveryPostcode}:${weight.chargeableWeightKg}:${length}x${width}x${height}:${isCod ? 1 : 0}:${hasBatteryOrHazardous ? 1 : 0}:${subtotal}`;
  const cached = rateCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  if (!isShiprocketConfigured()) {
    return buildEmptyRateResult({
      pickupPostcode,
      deliveryPostcode,
      weight,
      dimensionsCm,
      notice:
        "Shiprocket credentials not configured yet. Add SHIPROCKET_EMAIL & SHIPROCKET_PASSWORD in .env.local to fetch live courier rates.",
    });
  }

  try {
    const token = await getShiprocketToken();
    const qs = new URLSearchParams({
      pickup_postcode: pickupPostcode,
      delivery_postcode: deliveryPostcode,
      weight: String(weight.chargeableWeightKg),
      cod: isCod ? "1" : "0",
    });
    if (length > 0 && width > 0 && height > 0) {
      qs.set("length", String(length));
      qs.set("breadth", String(width));
      qs.set("height", String(height));
    }

    const res = await fetch(
      `https://apiv2.shiprocket.in/v1/external/courier/serviceability/?${qs.toString()}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      },
    );

    if (!res.ok) {
      throw new Error(`Shiprocket serviceability API returned HTTP ${res.status}`);
    }

    const json = (await res.json()) as {
      data?: {
        available_courier_companies?: Array<{
          courier_company_id: number;
          courier_name: string;
          rate: number;
          etd?: string;
          estimated_delivery_days?: string | number;
          is_surface?: boolean;
          rating?: number;
          cod?: number;
        }>;
      };
    };

    const rawCouriers = json.data?.available_courier_companies || [];
    const couriers: ShiprocketCourierOption[] = rawCouriers
      .filter((c) => {
        const isSurface = Boolean(c.is_surface) || c.courier_name.toLowerCase().includes("surface");
        return hasBatteryOrHazardous ? isSurface : true;
      })
      .map((c) => {
        const isSurface =
          Boolean(c.is_surface) ||
          c.courier_name.toLowerCase().includes("surface");
        return {
          courierId: c.courier_company_id,
          courierName: c.courier_name,
          rate: Math.round(Number(c.rate) || 0),
          etd: c.etd || `${c.estimated_delivery_days || "3-5"} days`,
          estimatedDeliveryDays:
            parseInt(String(c.estimated_delivery_days || "4"), 10) || 4,
          isSurface,
          rating: Number(c.rating || 4.5),
          codAvailable: c.cod === 1,
        };
      })
      .sort((a, b) => a.rate - b.rate);

    if (couriers[0]) couriers[0].isRecommended = true;
    const fastest =
      [...couriers].sort(
        (a, b) => a.estimatedDeliveryDays - b.estimatedDeliveryDays,
      )[0] || null;
    const surface = couriers.find((c) => c.isSurface) || null;
    const air = couriers.find((c) => !c.isSurface) || null;

    const result: ShiprocketRateResult = {
      success: true,
      configured: true,
      source: "shiprocket",
      pickupPostcode,
      deliveryPostcode,
      weight,
      dimensionsCm,
      couriers,
      recommended: couriers[0] || null,
      fastest,
      surfaceRate: surface ? surface.rate : null,
      airRate: air ? air.rate : null,
    };

    if (rateCache.size >= 100) {
      const firstKey = rateCache.keys().next().value;
      if (firstKey !== undefined) rateCache.delete(firstKey);
    }
    rateCache.set(cacheKey, { result, expiresAt: Date.now() + RATE_CACHE_TTL_MS });

    return result;
  } catch (err) {
    console.warn("[Shiprocket] Rate lookup failed:", err);
    return buildEmptyRateResult({
      pickupPostcode,
      deliveryPostcode,
      weight,
      dimensionsCm,
      notice: `Shiprocket API unavailable (${err instanceof Error ? err.message : "network error"}). Live courier rates could not be fetched.`,
    });
  }
}
