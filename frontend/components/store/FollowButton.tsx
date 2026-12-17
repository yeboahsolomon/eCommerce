"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/api";
import { loginHref } from "@/lib/auth-redirect";
import { cn } from "@/lib/utils";

const button = "inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold disabled:opacity-60";

/** Follow a store to hear about its new products. The store's owner gets a link to change it instead. */
export default function FollowButton({ slug }: { slug: string }) {
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const queryKey = ["store-follow", slug];

  const { data: status } = useQuery({
    queryKey,
    queryFn: async () => {
      const res = await api.getFollowStatus(slug);
      if (!res.success || !res.data) throw new Error(res.message);
      return res.data;
    },
    enabled: isAuthenticated,
  });
  const following = isAuthenticated && !!status?.following;

  const toggle = useMutation({
    mutationFn: async () => {
      const res = await (following ? api.unfollowStore(slug) : api.followStore(slug));
      if (!res.success) throw new Error(res.message || "That didn't work. Try again.");
    },
    onSuccess: () => {
      queryClient.setQueryData(queryKey, { isOwner: false, following: !following });
      void queryClient.invalidateQueries({ queryKey: ["stores"] });
      toast.success(following ? "You no longer follow this store" : "Following. We'll tell you about new products.");
      router.refresh(); // the number of followers
    },
    onError: (error) => toast.error(error.message),
  });

  if (isAuthenticated && status?.isOwner) {
    return (
      <Link href="/seller/dashboard/settings" className={cn(button, "bg-blue-600 text-white hover:bg-blue-700")}>
        <Pencil className="h-4 w-4" aria-hidden="true" /> Edit store
      </Link>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={following}
      disabled={toggle.isPending}
      onClick={() => (isAuthenticated ? toggle.mutate() : router.push(loginHref(`/shop/${slug}`)))}
      className={cn(button, following ? "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50" : "bg-blue-600 text-white hover:bg-blue-700")}
    >
      {following ? <Check className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
      {following ? "Following" : "Follow"}
    </button>
  );
}
