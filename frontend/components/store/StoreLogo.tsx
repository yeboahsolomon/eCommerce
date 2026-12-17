import Image from "next/image";
import { cn } from "@/lib/utils";

/** The store's logo, or its first letter. The size comes from `className`. */
export default function StoreLogo({ store, className }: { store: { businessName: string; logoUrl?: string | null }; className?: string }) {
  return (
    <div className={cn("relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-slate-900 font-bold text-white", className)}>
      {store.logoUrl
        ? <Image src={store.logoUrl} alt={`${store.businessName} logo`} fill sizes="96px" className="bg-white object-cover" />
        : <span aria-hidden="true">{store.businessName.charAt(0).toUpperCase()}</span>}
    </div>
  );
}
