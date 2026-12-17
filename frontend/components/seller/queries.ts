import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/context/AuthContext";
import { api, type ApiResponse } from "@/lib/api";

/** The data of an answer, or an error with the server's explanation. */
export async function unwrap<T>(answer: Promise<ApiResponse<T>>): Promise<T> {
  const res = await answer;
  if (!res.success) throw new Error(res.errors?.[0]?.message || res.message || "Something went wrong. Please try again.");
  return res.data as T;
}

/** Every seller query key starts with "seller", so one change can refresh them all. */
export function useRefreshSeller() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("seller") });
}

/** What is waiting for the seller. Checked every minute, so new orders show up by themselves. */
export function useTasks() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["seller-tasks"],
    queryFn: () => unwrap(api.getSellerTasks()),
    enabled: user?.role === "SELLER",
    refetchInterval: 60_000,
  });
}
