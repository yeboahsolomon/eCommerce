"use client";
import Link from "next/link";
import {
MapPin,Phone,Mail,Facebook,Twitter,Instagram,
Youtube,ShieldCheck,Truck,Smartphone,
ArrowRight,Zap,Clock
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

import { SITE,telHref } from "@/lib/site";
import { useSite } from "@/context/SiteContext";
const FOOTER_LINKS = {
  shop: [
    { label: "Shop All Products", href: "/products" },
    { label: "All Stores", href: "/stores" },
    { label: "Today's Deals", href: "/flash-sales" },
    { label: "Track Order", href: "/account/orders" },
    { label: "Become a Seller", href: "/seller/register" },
  ],
  support: [
    { label: "Help Center", href: "/help" },
    { label: "Return Policy", href: "/returns" },
    { label: "Terms & Conditions", href: "/terms" },
    { label: "Privacy Policy", href: "/privacy" },
  ],
};

// Only profiles configured in .env.local (NEXT_PUBLIC_SOCIAL_*) are shown.
const SOCIAL_LINKS = [
  { label: "Facebook", icon: Facebook, href: SITE.social.facebook, bg: "bg-[#1877F2]" },
  { label: "X (Twitter)", icon: Twitter, href: SITE.social.twitter, bg: "bg-[#1DA1F2]" },
  { label: "Instagram", icon: Instagram, href: SITE.social.instagram, bg: "bg-[#E4405F]" },
  { label: "YouTube", icon: Youtube, href: SITE.social.youtube, bg: "bg-[#FF0000]" },
].filter((social) => social.href);

const PAYMENT_METHODS = [
  { name: "MTN MoMo", color: "bg-yellow-400 text-yellow-900" },
  { name: "Vodafone Cash", color: "bg-red-500 text-white" },
  { name: "Cash on Delivery", color: "bg-green-600 text-white" },
  { name: "Bank Transfer", color: "bg-slate-700 text-white" },
];

export default function Footer() {
  const site = useSite();
  const { isAuthenticated } = useAuth();

  const { data: sellerApplication } = useQuery({
    queryKey: ['sellerApplication', isAuthenticated],
    queryFn: async () => {
        if (!isAuthenticated) return null;
        const res = await api.getMySellerApplication();
        return res.success && res.data?.application ? res.data.application : null;
    },
    enabled: isAuthenticated,
  });

  const { data: categories = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
        const res = await api.getCategories();
        return res.success && res.data?.categories ? res.data.categories : [];
    },
  });
  const categoryLinks = [
    ...categories.filter((c) => !c.parentId).slice(0, 5).map((c) => ({ label: c.name, href: `/category/${c.slug}` })),
    { label: "All Categories", href: "/categories" },
  ];

  let shopLinks = FOOTER_LINKS.shop;
  if (!isAuthenticated) {
    shopLinks = shopLinks.filter(link => link.label !== "Become a Seller");
  } else if (sellerApplication) {
    shopLinks = shopLinks.map(link => 
      link.label === "Become a Seller" ? { label: "Seller Status", href: "/seller/status" } : link
    );
  }

  return (
    <footer className="bg-gradient-to-br from-slate-900 to-blue-950 text-white mt-auto relative overflow-hidden">
      
      {/* Top Accent Strip - Ghana Flag Gradient */}
      <div className="h-1.5 w-full bg-gradient-to-r from-red-500 via-yellow-400 to-green-500" />

      <div className="max-w-store mx-auto px-4 lg:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10 lg:gap-8">
          
          {/* Section 1: Brand & Local Identity (4 columns) */}
          <div className="lg:col-span-4 space-y-6">
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-xl bg-blue-600 flex items-center justify-center shadow-lg shadow-blue-600/20 text-white font-bold text-2xl">
                  {site.logoLetter}
                </div>
                <div>
                  <h3 className="text-xl font-bold leading-none tracking-tight text-white">{site.name}</h3>
                  <span className="mt-1 block text-xs text-blue-200 uppercase tracking-widest font-medium">{site.tagline}</span>
                </div>
              </div>
              
              <div className="inline-flex items-center gap-2 bg-white/5 border border-white/10 rounded-full px-3 py-1 w-fit">
                <span className="text-xs font-semibold text-yellow-400 tracking-wide">PROUDLY GHANAIAN</span>
              </div>

              <p className="text-slate-300 text-sm leading-relaxed max-w-sm">
                Your trusted local marketplace serving <span className="text-white font-semibold">Drobo</span>, <span className="text-white font-semibold">Jaman South</span>, and the entire <span className="text-white font-semibold">Bono Region</span>. We bring the market to your phone with ease and reliability.
              </p>

              {/* Social Links */}
              {SOCIAL_LINKS.length > 0 && (
                <div className="flex items-center gap-3 pt-2">
                  {SOCIAL_LINKS.map((social) => (
                    <a
                      key={social.label}
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${site.name} on ${social.label}`}
                      className={`${social.bg} h-8 w-8 rounded-full flex items-center justify-center text-white hover:scale-110 transition-transform shadow-md`}
                    >
                      <social.icon className="h-4 w-4" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Quick Links (2 columns) */}
          <div className="lg:col-span-2">
            <h4 className="text-yellow-400 font-bold text-sm uppercase tracking-wider mb-6 relative inline-block after:content-[''] after:absolute after:left-0 after:-bottom-2 after:w-8 after:h-0.5 after:bg-red-500">
              Quick Links
            </h4>
            <ul className="space-y-3">
              {[...shopLinks, ...FOOTER_LINKS.support.slice(0, 2)].map((link) => (
                <li key={link.href}>
                  <Link prefetch={false} 
                    href={link.href} 
                    className="text-sm text-slate-300 hover:text-white hover:translate-x-1 transition-all flex items-center gap-1"
                  >
                    <ArrowRight className="h-3 w-3 text-slate-500" />
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Section 3: Categories (2 columns) */}
          <div className="lg:col-span-2">
            <h4 className="text-yellow-400 font-bold text-sm uppercase tracking-wider mb-6 relative inline-block after:content-[''] after:absolute after:left-0 after:-bottom-2 after:w-8 after:h-0.5 after:bg-red-500">
              Categories
            </h4>
            <ul className="space-y-3">
              {categoryLinks.map((link) => (
                <li key={link.href}>
                  <Link prefetch={false} 
                    href={link.href} 
                    className="text-sm text-slate-300 hover:text-white hover:translate-x-1 transition-all inline-block"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Section 4: Contact & Newsletter (4 columns) */}
          <div className="lg:col-span-4 space-y-8">
            
            {/* Contact Info */}
            <div>
              <h4 className="text-yellow-400 font-bold text-sm uppercase tracking-wider mb-6 relative inline-block after:content-[''] after:absolute after:left-0 after:-bottom-2 after:w-8 after:h-0.5 after:bg-red-500">
                Contact Us
              </h4>
              <ul className="space-y-4">
                <li className="flex items-start gap-3">
                  <MapPin className="h-5 w-5 text-yellow-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-white font-semibold block text-sm">{SITE.contact.officeName}</span>
                    <span className="text-slate-400 text-sm">{SITE.contact.address}</span>
                  </div>
                </li>
                <li className="flex items-center gap-3">
                  <Phone className="h-5 w-5 text-yellow-400 shrink-0" />
                  <div className="flex flex-col sm:flex-row sm:gap-4">
                    {SITE.contact.phones.map((phone) => (
                      <a key={phone} href={telHref(phone)} className="text-slate-300 hover:text-white text-sm">{phone}</a>
                    ))}
                  </div>
                </li>
                <li className="flex items-center gap-3">
                  <Mail className="h-5 w-5 text-yellow-400 shrink-0" />
                  <a href={`mailto:${SITE.contact.email}`} className="text-slate-300 hover:text-white text-sm">{SITE.contact.email}</a>
                </li>
                <li className="flex items-start gap-3">
                  <Clock className="h-5 w-5 text-yellow-400 shrink-0 mt-0.5" />
                  <div className="text-sm text-slate-400">
                    {SITE.contact.hours.map((line) => <p key={line}>{line}</p>)}
                  </div>
                </li>
              </ul>
            </div>

            {/* Deals call-to-action (replaces a sign-up box that had no backend) */}
            <Link prefetch={false}
              href="/flash-sales"
              className="group flex items-center gap-4 bg-white/5 rounded-xl p-5 border border-white/10 hover:bg-white/10 hover:border-yellow-400/40 transition-colors"
            >
              <span className="h-10 w-10 rounded-full bg-yellow-400 text-slate-900 flex items-center justify-center shrink-0">
                <Zap className="h-5 w-5" />
              </span>
              <span className="flex-1">
                <span className="block text-white font-semibold text-sm">Today&apos;s Flash Sales</span>
                <span className="block text-slate-400 text-xs">Limited-time prices from sellers near you</span>
              </span>
              <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-yellow-400 group-hover:translate-x-1 transition-all" />
            </Link>

          </div>
        </div>

        {/* Payment Methods */}
        <div className="mt-12 pt-8 border-t border-slate-800">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex flex-col items-center md:items-start gap-3">
              <span className="text-xs text-slate-400 uppercase tracking-wider font-semibold">Accepted Payment Methods</span>
              <div className="flex flex-wrap justify-center gap-2">
                {PAYMENT_METHODS.map((method) => (
                  <div 
                    key={method.name} 
                    className={`${method.color} px-3 py-1 rounded-full text-[10px] font-bold shadow-sm flex items-center gap-1.5`}
                  >
                    {method.name.includes("MoMo") && <Smartphone className="h-3 w-3" />}
                    {method.name}
                  </div>
                ))}
              </div>
            </div>
            
            <div className="flex items-center gap-4 text-slate-400 text-xs text-center md:text-right">
              <div className="flex items-center gap-1">
                <ShieldCheck className="h-4 w-4 text-green-500" />
                <span>Secure Shopping</span>
              </div>
              <div className="flex items-center gap-1">
                <Truck className="h-4 w-4 text-blue-500" />
                <span>Fast Delivery</span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-8 pt-8 border-t border-slate-800/50 flex flex-col sm:flex-row justify-between items-center gap-4">
          <p className="text-xs text-slate-500">
            &copy; {new Date().getFullYear()} {site.name}. Serving Jaman South with pride.
          </p>
          <div className="flex items-center gap-6 text-xs text-slate-500 font-medium">
            <Link prefetch={false} href="/privacy" className="hover:text-yellow-400 transition-colors">Privacy</Link>
            <Link prefetch={false} href="/terms" className="hover:text-yellow-400 transition-colors">Terms</Link>
            <Link prefetch={false} href="/returns" className="hover:text-yellow-400 transition-colors">Returns</Link>
            <Link prefetch={false} href="/help" className="hover:text-yellow-400 transition-colors">Help</Link>
          </div>
        </div>

      </div>
    </footer>
  );
}
