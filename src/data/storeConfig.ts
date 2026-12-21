// src/data/storeConfig.ts
// Prayog India — Physical Store Configuration for Walk-in Shopping System

export type StoreId = "ranchi" | "patna" | "delhi" | "mumbai";

export interface StoreConfig {
  id: StoreId;
  name: string;
  shortName: string;
  city: string;
  address: string;
  phone: string;
  timings: string;
  terminalKey: string; // Activation key required on manager POS
  kioskUrl: string; // Customer-facing kiosk URL
  accentColor: string; // Primary brand accent for this store
  accentLight: string; // Light bg variant
  managerDevice: string; // Device label for manager POS
  gstin: string;
  mapUrl: string;
  isCentralInventory?: boolean; // Ranchi Main Branch = Central Inventory for Website, Mobile App, and Ranchi Walk-in
}

export const STORES: Record<StoreId, StoreConfig> = {
  ranchi: {
    id: "ranchi",
    name: "Prayog India Central Experience Hub",
    shortName: "Ranchi Central Hub",
    city: "Ranchi, Jharkhand",
    address:
      "Plot 42, Tech Innovation Corridor, Main Road, Ranchi, JH - 834001",
    phone: "+91 98765 43210",
    timings: "10:00 AM – 8:00 PM (Open 7 Days)",
    terminalKey: "PRG-RANCHI-POS-2026",
    kioskUrl: "/walk-in/ranchi",
    accentColor: "#2563EB",
    accentLight: "#EFF6FF",
    managerDevice: "TAB-RNC-01",
    gstin: "20AAGCP8845K1Z2",
    mapUrl: "https://maps.google.com/?q=Ranchi,Jharkhand",
    isCentralInventory: true, // Central Inventory Hub
  },
  patna: {
    id: "patna",
    name: "Prayog India Robotics & STEM Branch",
    shortName: "Patna Branch",
    city: "Patna, Bihar",
    address: "Boring Road Tech Plaza, Near Science College, Patna, BR - 800001",
    phone: "+91 98123 45678",
    timings: "10:30 AM – 7:30 PM (Mon – Sat)",
    terminalKey: "PRG-PATNA-POS-2026",
    kioskUrl: "/walk-in/patna",
    accentColor: "#7C3AED",
    accentLight: "#F5F3FF",
    managerDevice: "TAB-PAT-02",
    gstin: "10AAGCP8845K1Z3",
    mapUrl: "https://maps.google.com/?q=Patna,Bihar",
    isCentralInventory: false,
  },
  delhi: {
    id: "delhi",
    name: "Prayog India NCR Innovation Center",
    shortName: "Delhi NCR Center",
    city: "New Delhi, NCR",
    address: "Okhla Industrial Area Phase-III, New Delhi – 110020",
    phone: "+91 98333 44455",
    timings: "10:00 AM – 7:00 PM (Mon – Sat)",
    terminalKey: "PRG-DELHI-POS-2026",
    kioskUrl: "/walk-in/delhi",
    accentColor: "#059669",
    accentLight: "#ECFDF5",
    managerDevice: "TAB-DEL-03",
    gstin: "07AAGCP8845K1Z4",
    mapUrl: "https://maps.google.com/?q=Okhla,NewDelhi",
    isCentralInventory: false,
  },
  mumbai: {
    id: "mumbai",
    name: "Prayog India Western Robotics Center",
    shortName: "Mumbai Center",
    city: "Mumbai, Maharashtra",
    address: "MIDC Andheri East, Mumbai, MH - 400093",
    phone: "+91 98222 33344",
    timings: "10:00 AM – 8:00 PM (Mon – Sat)",
    terminalKey: "PRG-MUMBAI-POS-2026",
    kioskUrl: "/walk-in/mumbai",
    accentColor: "#EA580C",
    accentLight: "#FFF7ED",
    managerDevice: "TAB-BOM-04",
    gstin: "27AAGCP8845K1Z5",
    mapUrl: "https://maps.google.com/?q=Mumbai,Maharashtra",
    isCentralInventory: false,
  },
};

export const ALL_STORE_IDS: StoreId[] = ["ranchi", "patna", "delhi", "mumbai"];

// ─────────────────────────────────────────
// Walk-in Session Types (shared across kiosk and POS)
// ─────────────────────────────────────────

export type PaymentMethod = "CASH" | "UPI";
export type SessionStatus =
  "PENDING" | "ACCEPTED" | "PROCESSING" | "PAID" | "CANCELLED";

export interface WalkInCartItem {
  productId: string;
  name: string;
  sku: string;
  image: string;
  price: number; // Per unit price after customer type discount
  mrp: number;
  quantity: number;
}

export interface WalkInSession {
  id: string; // e.g. "WI-RNC-1725012345678"
  storeId: StoreId;
  status: SessionStatus;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  paymentMethod: PaymentMethod;
  items: WalkInCartItem[];
  subtotal: number;
  gstAmount: number;
  total: number;
  notes: string;
  createdAt: string; // ISO timestamp
  updatedAt: string;
  invoiceNo?: string;
  changeAmount?: number; // For cash: change to give back
  cashReceived?: number;
}

// In-memory session cache synchronized with server-side /api/pos/sessions API
let inMemorySessions: WalkInSession[] = [];

// BroadcastChannel name for real-time cross-tab sync
export const POS_BROADCAST_CHANNEL = "prayog_pos_live";

// ─────────────────────────────────────────
// Utilities for session storage & server sync
// ─────────────────────────────────────────

export function getAllSessions(): WalkInSession[] {
  return inMemorySessions;
}

export function setAllSessions(sessions: WalkInSession[]): void {
  inMemorySessions = sessions;
}

export function getStoreSessionsPending(storeId: StoreId): WalkInSession[] {
  return getAllSessions().filter(
    (s) =>
      s.storeId === storeId &&
      (s.status === "PENDING" ||
        s.status === "ACCEPTED" ||
        s.status === "PROCESSING"),
  );
}

export function saveSession(session: WalkInSession): void {
  const all = [...inMemorySessions];
  const idx = all.findIndex((s) => s.id === session.id);
  if (idx >= 0) {
    all[idx] = session;
  } else {
    all.unshift(session);
  }
  inMemorySessions = all.slice(0, 100);
}

export async function fetchStoreSessionsFromServer(
  storeId: StoreId,
): Promise<WalkInSession[]> {
  if (typeof window === "undefined") return [];
  try {
    const res = await fetch(
      `/api/pos/sessions?storeId=${encodeURIComponent(storeId)}`,
    );
    const data = await res.json();
    if (data?.success && Array.isArray(data.sessions)) {
      setAllSessions(data.sessions);
      return data.sessions;
    }
  } catch (err) {
    console.warn("Failed to fetch sessions from server:", err);
  }
  return inMemorySessions.filter((s) => s.storeId === storeId);
}

export async function syncSessionToServer(
  storeId: StoreId,
  session: WalkInSession,
): Promise<boolean> {
  saveSession(session);
  if (typeof window === "undefined") return true;
  try {
    const res = await fetch("/api/pos/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ storeId, session }),
    });
    const data = await res.json();
    return !!data?.success;
  } catch (err) {
    console.warn("Failed to sync session to server:", err);
    return false;
  }
}

export function generateSessionId(storeId: StoreId): string {
  const prefix = storeId.slice(0, 3).toUpperCase();
  return `WI-${prefix}-${Date.now()}`;
}

export function generateInvoiceNo(storeId: StoreId): string {
  const prefix = storeId.slice(0, 3).toUpperCase();
  return `POS-${prefix}-${Date.now().toString().slice(-7)}`;
}


// ─────────────────────────────────────────
// Physical Store Branch Directory & Devices
// ─────────────────────────────────────────

export interface StoreDevice {
  id: string;
  deviceName: string;
  deviceModel: string;
  token: string;
  assignedStaff: string;
  status: "Active / Paired" | "Suspended" | "Pending Activation";
  lastActiveAt: string;
}

export interface PhysicalStoreBranch {
  id: string;
  code: "RANCHI" | "PATNA" | "DELHI" | "MUMBAI" | string;
  name: string;
  type: "Central Main Hub & Store" | "Physical Branch Store";
  isCentralHub: boolean;
  address: string;
  city: string;
  state: string;
  pincode: string;
  contactPhone: string;
  contactEmail: string;
  storeManager: string;
  operatingHours: string;
  status: "Operational" | "Coming Soon" | "Maintenance";
  authorizedDevices: StoreDevice[];
  totalStockUnits: number;
  monthlyWalkInRevenue: number;
}

export const INITIAL_STORES: PhysicalStoreBranch[] = [
  {
    id: "str-ranchi-01",
    code: "RANCHI",
    name: "Prayog India Ranchi Main Branch & Central Hub",
    type: "Central Main Hub & Store",
    isCentralHub: true,
    address: "Plot 42, Tech Innovation Corridor, Main Road",
    city: "Ranchi",
    state: "Jharkhand",
    pincode: "834001",
    contactPhone: "+91 94311 02931",
    contactEmail: "ranchi.hub@prayogindia.com",
    storeManager: "Abhishek Kumar",
    operatingHours: "09:30 AM - 08:30 PM (7 Days)",
    status: "Operational",
    totalStockUnits: 8450,
    monthlyWalkInRevenue: 1285000,
    authorizedDevices: [
      {
        id: "dev-rnc-01",
        deviceName: "Front POS Terminal 1",
        deviceModel: 'Apple iPad Pro 11" (Store Counter)',
        token: "PRG_POS_AUTH_RNC_TAB01",
        assignedStaff: "Shahnawaz Abbas",
        status: "Active / Paired",
        lastActiveAt: "Just now",
      },
      {
        id: "dev-rnc-kiosk-01",
        deviceName: "Ranchi Tablet (Store Shopping Device #1)",
        deviceModel: "Samsung Galaxy Tab S9 FE (Kiosk Stand)",
        token: "PRG_KIOSK_AUTH_RNC_TAB01",
        assignedStaff: "Ranchi Store Kiosk Desk",
        status: "Active / Paired",
        lastActiveAt: "Just now",
      },
      {
        id: "dev-rnc-02",
        deviceName: "B2B Quotation Desk Tablet",
        deviceModel: "Samsung Galaxy Tab S9",
        token: "PRG_POS_AUTH_RNC_TAB02",
        assignedStaff: "Emraan Hassan",
        status: "Active / Paired",
        lastActiveAt: "12 mins ago",
      },
    ],
  },
  {
    id: "str-patna-02",
    code: "PATNA",
    name: "Prayog India Patna Robotics & STEM Branch",
    type: "Physical Branch Store",
    isCentralHub: false,
    address: "Boring Road Tech Plaza, Near Science College",
    city: "Patna",
    state: "Bihar",
    pincode: "800001",
    contactPhone: "+91 98123 45678",
    contactEmail: "patna.branch@prayogindia.com",
    storeManager: "Jay Prakash",
    operatingHours: "10:00 AM - 08:00 PM (Mon - Sat)",
    status: "Operational",
    totalStockUnits: 1420,
    monthlyWalkInRevenue: 435000,
    authorizedDevices: [
      {
        id: "dev-pat-01",
        deviceName: "Patna Billing Desk Tab",
        deviceModel: "iPad Air 5th Gen",
        token: "PRG_POS_AUTH_PAT_TAB01",
        assignedStaff: "Rohan Mehta",
        status: "Active / Paired",
        lastActiveAt: "25 mins ago",
      },
      {
        id: "dev-pat-kiosk-01",
        deviceName: "Patna Tablet (Store Shopping Device #1)",
        deviceModel: "Lenovo Tab P12 (Kiosk Stand)",
        token: "PRG_KIOSK_AUTH_PAT_TAB01",
        assignedStaff: "Patna Store Kiosk Desk",
        status: "Active / Paired",
        lastActiveAt: "Just now",
      },
    ],
  },
  {
    id: "str-delhi-03",
    code: "DELHI",
    name: "Prayog India NCR Innovation Center",
    type: "Physical Branch Store",
    isCentralHub: false,
    address: "Okhla Industrial Area Phase-III",
    city: "New Delhi",
    state: "Delhi NCR",
    pincode: "110020",
    contactPhone: "+91 98333 44455",
    contactEmail: "delhi.ncr@prayogindia.com",
    storeManager: "Vikramaditya Sahay",
    operatingHours: "10:00 AM - 07:30 PM (Mon - Sat)",
    status: "Operational",
    totalStockUnits: 980,
    monthlyWalkInRevenue: 610000,
    authorizedDevices: [
      {
        id: "dev-del-01",
        deviceName: "NCR Retail Counter Tab",
        deviceModel: "Lenovo Tab P12 Pro",
        token: "PRG_POS_AUTH_DEL_TAB01",
        assignedStaff: "Anjali Singhal",
        status: "Active / Paired",
        lastActiveAt: "1 hour ago",
      },
      {
        id: "dev-del-kiosk-01",
        deviceName: "Delhi Tablet (Store Shopping Device #1)",
        deviceModel: "iPad Air 5th Gen (Kiosk Stand)",
        token: "PRG_KIOSK_AUTH_DEL_TAB01",
        assignedStaff: "Delhi Store Kiosk Desk",
        status: "Active / Paired",
        lastActiveAt: "Just now",
      },
    ],
  },
  {
    id: "str-mumbai-04",
    code: "MUMBAI",
    name: "Prayog India Western Robotics Center",
    type: "Physical Branch Store",
    isCentralHub: false,
    address: "MIDC Andheri East, Mumbai",
    city: "Mumbai",
    state: "Maharashtra",
    pincode: "400093",
    contactPhone: "+91 98999 11223",
    contactEmail: "mumbai@prayogindia.com",
    storeManager: "Siddharth Rao",
    operatingHours: "10:00 AM - 08:00 PM",
    status: "Operational",
    totalStockUnits: 650,
    monthlyWalkInRevenue: 320000,
    authorizedDevices: [
      {
        id: "dev-bom-kiosk-01",
        deviceName: "Mumbai Tablet (Store Shopping Device #1)",
        deviceModel: "Samsung Galaxy Tab S9 (Kiosk Stand)",
        token: "PRG_KIOSK_AUTH_BOM_TAB01",
        assignedStaff: "Mumbai Store Kiosk Desk",
        status: "Active / Paired",
        lastActiveAt: "Just now",
      },
    ],
  },
];
