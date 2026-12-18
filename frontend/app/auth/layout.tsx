import Link from "next/link";
import { ShieldCheck, Truck, Smartphone, RotateCcw } from "lucide-react";
import { getSite } from "@/lib/site-server";

const BENEFITS = [
  { icon: ShieldCheck, text: "Buyer protection on every order" },
  { icon: Smartphone, text: "Pay with MoMo, card or cash on delivery" },
  { icon: Truck, text: "Delivery across all 16 regions" },
  { icon: RotateCcw, text: "Easy 7-day returns" },
];

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const site = await getSite();
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4 sm:p-6">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl md:grid-cols-[1fr_1.1fr]">
        {/* Brand panel (desktop) */}
        <aside className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-blue-700 via-blue-600 to-indigo-700 p-10 text-white md:flex">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/10" />
          <div className="pointer-events-none absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-white/5" />

          <Link href="/" className="relative flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-xl font-bold text-blue-700 shadow-lg">
              {site.logoLetter}
            </span>
            <span>
              <span className="block text-xl font-bold leading-none">{site.name}</span>
              <span className="mt-1 block text-xs font-medium uppercase tracking-widest text-blue-100">{site.tagline}</span>
            </span>
          </Link>

          <div className="relative space-y-6">
            <h2 className="text-3xl font-bold leading-tight">
              Shop from trusted sellers, delivered to your door.
            </h2>
            <ul className="space-y-3">
              {BENEFITS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-center gap-3 text-sm text-blue-50">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
                    <Icon className="h-4 w-4" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>

          <p className="relative text-xs text-blue-100">
            &copy; {new Date().getFullYear()} {site.name}
          </p>
        </aside>

        {/* Form panel */}
        <main className="flex flex-col justify-center">
          {/* Compact brand (mobile) */}
          <Link href="/" className="flex items-center justify-center gap-2 pt-8 md:hidden">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-lg font-bold text-white">
              {site.logoLetter}
            </span>
            <span className="text-lg font-bold text-slate-900">{site.name}</span>
          </Link>
          {children}
        </main>
      </div>
    </div>
  );
}
