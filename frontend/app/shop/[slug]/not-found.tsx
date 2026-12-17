import Link from "next/link";
import { Store } from "lucide-react";

export default function StoreNotFound() {
  return (
    <div className="flex flex-col items-center px-4 py-20 text-center">
      <Store className="h-12 w-12 text-slate-400" aria-hidden="true" />
      <h1 className="mt-4 text-2xl font-bold text-slate-900">Store not found</h1>
      <p className="mt-2 max-w-md text-slate-600">The link may be wrong, or the store has closed.</p>
      <Link href="/stores" className="mt-6 inline-flex h-11 items-center rounded-xl bg-blue-600 px-6 font-semibold text-white hover:bg-blue-700">
        See all stores
      </Link>
    </div>
  );
}
