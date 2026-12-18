import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft, LifeBuoy, Package, CreditCard, RotateCcw, Store, UserCircle,
  Phone, Mail, MapPin, Clock, ChevronDown, ArrowRight,
} from "lucide-react";
import { SITE, telHref } from "@/lib/site";
import { getSite } from "@/lib/site-server";

export async function generateMetadata(): Promise<Metadata> {
  const { name } = await getSite();
  return {
    title: `Help Center | ${name}`,
    description: `Answers to common questions about orders, payments, returns and selling on ${name}.`,
  };
}

const QUICK_LINKS = [
  { icon: Package, title: "Track an order", text: "See the status of your orders", href: "/account/orders" },
  { icon: RotateCcw, title: "Returns & refunds", text: "Our 7-day return policy", href: "/returns" },
  { icon: Store, title: "Sell with us", text: "Open your own store", href: "/seller/register" },
  { icon: UserCircle, title: "Account settings", text: "Profile, password and photo", href: "/account/settings" },
];

const faqSections = (name: string): { id: string; icon: typeof Package; title: string; items: { q: string; a: React.ReactNode }[] }[] => [
  {
    id: "orders",
    icon: Package,
    title: "Orders & delivery",
    items: [
      {
        q: "How do I track my order?",
        a: <>Sign in and open <Link href="/account/orders" className="text-blue-600 hover:underline">My Orders</Link>. Each order shows its current status, from payment through to delivery.</>,
      },
      {
        q: "How is the delivery fee worked out?",
        a: "Each seller ships their own items. The fee depends on the distance between the seller and your delivery address and on the weight of the items. Some sellers set their own flat delivery fee for a product, and that fee is shown at checkout.",
      },
      {
        q: "Why does my order show more than one delivery fee?",
        a: "When your cart contains items from different sellers, each seller sends their part of the order separately, so each one charges its own delivery fee.",
      },
    ],
  },
  {
    id: "payments",
    icon: CreditCard,
    title: "Payments",
    items: [
      {
        q: "Which payment methods can I use?",
        a: "Mobile Money (MTN MoMo, Telecel/Vodafone Cash, AirtelTigo) and cards, processed securely by Paystack. Cash on delivery is available where the seller offers it.",
      },
      {
        q: "I paid but my order still says pending. What should I do?",
        a: <>Mobile Money confirmations can take a few minutes. If the status has not changed after 30 minutes, <a href="#contact" className="text-blue-600 hover:underline">contact us</a> with your order number and we will check the payment.</>,
      },
    ],
  },
  {
    id: "returns",
    icon: RotateCcw,
    title: "Returns & refunds",
    items: [
      {
        q: "Can I return an item?",
        a: <>Yes. Most items can be returned within 7 days of delivery. Read the full <Link href="/returns" className="text-blue-600 hover:underline">Return &amp; Refund Policy</Link> for the conditions and exceptions.</>,
      },
      {
        q: "How long do refunds take?",
        a: "Mobile Money refunds usually arrive within 3–5 business days after the returned item is inspected. Card refunds take 5–10 business days, depending on your bank.",
      },
    ],
  },
  {
    id: "account",
    icon: UserCircle,
    title: "Your account",
    items: [
      {
        q: "I forgot my password.",
        a: <>Use <Link href="/auth/forgot-password" className="text-blue-600 hover:underline">Forgot password</Link> on the sign-in page. We will email you a link to choose a new one.</>,
      },
      {
        q: "Why was I asked to sign in again?",
        a: "For your security, sessions end after a period of inactivity. Tick “Remember me” when you sign in to stay signed in on your own device. After signing in you are taken back to the page you were on.",
      },
    ],
  },
  {
    id: "selling",
    icon: Store,
    title: "Selling",
    items: [
      {
        q: `How do I become a seller on ${name}?`,
        a: <>Create an account, then <Link href="/seller/register" className="text-blue-600 hover:underline">apply to become a seller</Link>. Our team reviews each application, usually within 1–2 business days. You can follow its progress on the <Link href="/seller/status" className="text-blue-600 hover:underline">application status</Link> page.</>,
      },
      {
        q: "When do I get paid for my sales?",
        a: "Earnings from an order move to your available balance once the order is delivered. You can then request a payout to the Mobile Money or bank account in your seller settings.",
      },
    ],
  },
];

export default async function HelpPage() {
  const { name } = await getSite();
  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white py-12">
        <div className="max-w-5xl mx-auto px-4">
          <Link href="/" className="inline-flex items-center gap-2 text-slate-300 hover:text-white text-sm mb-6 transition-colors">
            <ArrowLeft className="h-4 w-4" />
            Back to Home
          </Link>
          <div className="flex items-center gap-3 mb-3">
            <div className="bg-blue-600 p-2.5 rounded-xl">
              <LifeBuoy className="h-6 w-6 text-white" />
            </div>
            <h1 className="text-3xl font-bold">Help Center</h1>
          </div>
          <p className="text-slate-300 text-sm max-w-2xl">
            Find answers about orders, payments, returns and selling on {name}. Can&apos;t find what you need?{" "}
            <a href="#contact" className="text-yellow-400 hover:underline">Contact our team</a>.
          </p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-10 space-y-12">
        {/* Quick links */}
        <section aria-label="Quick links" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {QUICK_LINKS.map(({ icon: Icon, title, text, href }) => (
            <Link
              key={href}
              href={href}
              className="group bg-white border border-slate-200 rounded-2xl p-5 hover:border-blue-300 hover:shadow-md transition-all"
            >
              <Icon className="h-6 w-6 text-blue-600 mb-3" />
              <p className="font-semibold text-slate-900 flex items-center gap-1">
                {title}
                <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all" />
              </p>
              <p className="text-sm text-slate-500 mt-1">{text}</p>
            </Link>
          ))}
        </section>

        {/* FAQ */}
        <section aria-labelledby="faq-heading" className="space-y-8">
          <h2 id="faq-heading" className="text-2xl font-bold text-slate-900">Frequently asked questions</h2>
          {faqSections(name).map(({ id, icon: Icon, title, items }) => (
            <div key={id} id={id} className="scroll-mt-24">
              <h3 className="flex items-center gap-2 text-lg font-semibold text-slate-800 mb-3">
                <Icon className="h-5 w-5 text-blue-600" />
                {title}
              </h3>
              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {items.map(({ q, a }) => (
                  <details key={q} className="group px-5 py-4">
                    <summary className="flex items-center justify-between gap-4 cursor-pointer list-none font-medium text-slate-900 [&::-webkit-details-marker]:hidden">
                      {q}
                      <ChevronDown className="h-4 w-4 text-slate-400 shrink-0 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="mt-3 text-sm leading-relaxed text-slate-600">{a}</div>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </section>

        {/* Contact */}
        <section id="contact" aria-labelledby="contact-heading" className="scroll-mt-24 bg-slate-900 text-white rounded-3xl p-8">
          <h2 id="contact-heading" className="text-2xl font-bold mb-2">Contact us</h2>
          <p className="text-slate-300 text-sm mb-6">Our support team is happy to help. Include your order number if your question is about an order.</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
            <ul className="space-y-4">
              <li className="flex items-start gap-3">
                <Phone className="h-5 w-5 text-yellow-400 shrink-0 mt-0.5" />
                <div className="flex flex-col gap-1">
                  {SITE.contact.phones.map((phone) => (
                    <a key={phone} href={telHref(phone)} className="hover:text-yellow-400">{phone}</a>
                  ))}
                </div>
              </li>
              <li className="flex items-center gap-3">
                <Mail className="h-5 w-5 text-yellow-400 shrink-0" />
                <a href={`mailto:${SITE.contact.email}`} className="hover:text-yellow-400">{SITE.contact.email}</a>
              </li>
            </ul>
            <ul className="space-y-4">
              <li className="flex items-start gap-3">
                <MapPin className="h-5 w-5 text-yellow-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">{SITE.contact.officeName}</p>
                  <p className="text-slate-300">{SITE.contact.address}</p>
                </div>
              </li>
              <li className="flex items-start gap-3">
                <Clock className="h-5 w-5 text-yellow-400 shrink-0 mt-0.5" />
                <div className="text-slate-300">
                  {SITE.contact.hours.map((line) => <p key={line}>{line}</p>)}
                </div>
              </li>
            </ul>
          </div>
        </section>
      </div>
    </main>
  );
}
