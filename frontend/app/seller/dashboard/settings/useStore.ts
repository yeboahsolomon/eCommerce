import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import type { SellerProfile, SellerProfileUpdate } from "@/types/seller";

/** The signed-in seller's own store, shared by the dashboard's menu and Settings. */
export function useStore() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-store", user?.id],
    enabled: user?.role === "SELLER",
    queryFn: async () => {
      const res = await api.getSellerProfile();
      if (!res.success || !res.data) throw new Error(res.message || "Could not load your store");
      return res.data;
    },
  });
}

/** Save some of the store's settings. Returns an error message, or null when saved. */
export function useSaveStore() {
  const queryClient = useQueryClient();
  return async (changes: SellerProfileUpdate): Promise<string | null> => {
    const res = await api.updateSellerProfile(changes);
    if (!res.success || !res.data) return res.errors?.[0]?.message || res.message || "Could not save. Please try again.";
    const { profile } = res.data;
    queryClient.setQueriesData<{ profile: SellerProfile; hasPassword: boolean }>({ queryKey: ["my-store"] }, (old) =>
      old && { ...old, profile: { ...old.profile, ...profile } });
    return null;
  };
}
