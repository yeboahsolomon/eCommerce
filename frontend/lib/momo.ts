import type { MobileMoneyProvider } from "@/types/seller";

/** Mobile money networks, by the name customers and sellers know them. */
export const MOMO_NETWORKS: Record<MobileMoneyProvider, string> = { MTN: "MTN MoMo", TELECEL: "Telecel Cash", AIRTELTIGO: "AirtelTigo Money" };

export const momoNetwork = (id: string | null | undefined) => (id && id in MOMO_NETWORKS ? MOMO_NETWORKS[id as MobileMoneyProvider] : id || null);
