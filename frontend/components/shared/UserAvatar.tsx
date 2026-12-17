import Image from "next/image";
import { cn } from "@/lib/utils";
import type { User } from "@/types";

/** The signed-in person's photo, or their first initial when they have none. */
export default function UserAvatar({ user, className }: { user?: Pick<User, "firstName" | "avatarUrl"> | null; className?: string }) {
  return (
    <div className={cn("relative h-10 w-10 shrink-0 overflow-hidden rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold", className)}>
      {user?.avatarUrl ? (
        <Image src={user.avatarUrl} alt="" fill sizes="40px" className="object-cover" unoptimized />
      ) : (
        user?.firstName?.[0]?.toUpperCase() || "U"
      )}
    </div>
  );
}
