"use client";

import Link from "next/link";
import { useState,useEffect } from "react";
import { ShoppingBag,Menu,Heart,Search as SearchIcon,ArrowLeft } from "lucide-react";
import { motion } from "framer-motion";
import { useCart } from "@/context/CartContext";
import { useAuth } from "@/context/AuthContext";
import { useWishlist } from "@/context/WishlistContext";

import { Category } from "@/types";

import { cn } from "@/lib/utils";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

// Sub-components
import Search from "@/components/shared/header/Search";
import AccountDropdown from "@/components/shared/header/AccountDropdown";
import MegaMenu from "@/components/shared/header/MegaMenu";
import MiniCart from "@/components/shared/header/MiniCart";
import MobileMenu from "@/components/shared/header/MobileMenu";
import { NotificationBell } from "@/components/dashboard/NotificationBell";

import { SITE } from "@/lib/site";
export default function Header() {
  const { itemCount, subtotal } = useCart();
  const { items: wishlistItems } = useWishlist();
  const { isAuthenticated, isLoading } = useAuth();
  // Categories fetched via React Query below
  
  // UI States
  const [isMegaMenuOpen, setIsMegaMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isMiniCartOpen, setIsMiniCartOpen] = useState(false);
  // Phones: the search icon opens a search box across the header
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  
  // Scroll & Sticky State
  const [isScrolled, setIsScrolled] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [lastScrollY, setLastScrollY] = useState(0);

  const pathname = usePathname();

  // ... inside component
  const { data: categoriesData } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
        const res = await api.getCategories();
        if (res.success && res.data?.categories) {
            return res.data.categories;
        }
        return [];
    }
  });

  const { data: sellerApplication } = useQuery({
    queryKey: ['sellerApplication', isAuthenticated],
    queryFn: async () => {
        if (!isAuthenticated) return null;
        const res = await api.getMySellerApplication();
        return res.success && res.data?.application ? res.data.application : null;
    },
    enabled: isAuthenticated,
  });

  const categories = categoriesData || [];
  // Biggest top-level categories, shown as quick links in the nav bar
  const topCategories = [...categories]
    .filter((c: Category) => !c.parentId)
    .sort((a: Category, b: Category) => (b.productCount ?? 0) - (a.productCount ?? 0))
    .slice(0, 5);

  // Scroll Handler
  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      
      // Sticky state
      setIsScrolled(currentScrollY > 20);

      // Show/Hide logic
      if (currentScrollY < 10) {
        setIsVisible(true);
      } else if (currentScrollY > lastScrollY && currentScrollY > 100) {
        // Scrolling down
        setIsVisible(false);
      } else {
        // Scrolling up
        setIsVisible(true);
      }
      
      setLastScrollY(currentScrollY);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [lastScrollY]);

  // Close menus on route change (adjusting state during render, as React
  // recommends, rather than in an effect).
  const [menusPath, setMenusPath] = useState(pathname);
  if (menusPath !== pathname) {
    setMenusPath(pathname);
    setIsMegaMenuOpen(false);
    setIsMobileMenuOpen(false);
    setIsMiniCartOpen(false);
    setIsSearchOpen(false);
  }

  return (
    <>
      {/* 2. MAIN HEADER */}
      <header 
        className={cn(
            "fixed top-0 left-0 right-0 z-40 transition-all duration-300",
            isScrolled ? "bg-white/95 backdrop-blur-md shadow-sm border-b border-slate-200" : "bg-white border-b border-slate-200",
            isVisible || isSearchOpen ? "translate-y-0" : "-translate-y-full"
        )}
      >
        <div className={cn(
             "max-w-store mx-auto px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8 transition-all duration-300",
             isScrolled ? "h-[60px]" : "h-[72px]"
        )}>
          
          {/* Phone search: covers the header row while open */}
          {isSearchOpen && (
            <div className="md:hidden absolute inset-x-0 top-0 z-10 flex items-center gap-1 bg-white px-2" style={{ height: isScrolled ? 60 : 72 }}>
              <button type="button" onClick={() => setIsSearchOpen(false)} aria-label="Close search" className="shrink-0 p-2.5 text-slate-600 hover:bg-slate-100 rounded-full">
                <ArrowLeft className="h-6 w-6" />
              </button>
              <Search autoFocus className="flex-1 max-w-none" onDone={() => setIsSearchOpen(false)} onCancel={() => setIsSearchOpen(false)} />
            </div>
          )}

          {/* LEFT: Mobile Menu & Logo */}
          <div className="flex items-center gap-1 sm:gap-3 lg:gap-8 shrink-0">
             {/* Mobile Hamburger */}
             <button 
                onClick={() => setIsMobileMenuOpen(true)}
                className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-full"
             >
                <Menu className="h-6 w-6" />
             </button>

             {/* LOGO */}
             <Link href="/" className="flex items-center gap-2 group shrink-0">
                <div className="h-9 w-9 lg:h-10 lg:w-10 rounded-xl bg-blue-600 flex items-center justify-center transform group-hover:scale-110 transition-transform duration-200 shadow-lg shadow-blue-600/20">
                    <span className="text-white font-bold text-xl lg:text-2xl">{SITE.logoLetter}</span>
                </div>
                <div className="flex flex-col leading-none">
                    <span className="font-bold text-lg lg:text-xl tracking-tight text-slate-900">{SITE.name}</span>
                    {!isScrolled && <span className="text-[10px] text-slate-500 font-medium tracking-wider uppercase hidden sm:block">Online Mall</span>}
                </div>
             </Link>
          </div>

          {/* CENTER: Search Bar (tablet and up) */}
          <div className="hidden md:block flex-1 max-w-2xl lg:px-4">
             <Search />
          </div>

          {/* RIGHT: Utilities */}
          <div className="flex items-center gap-1 lg:gap-4 shrink-0">
             
             {/* Search (phones; tablets and up have the search bar) */}
             <button type="button" onClick={() => setIsSearchOpen(true)} aria-label="Search" aria-expanded={isSearchOpen} className="md:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-full">
                <SearchIcon className="h-6 w-6" />
             </button>

             {/* Wishlist (tablet and up) */}
             <Link href="/account/wishlist" aria-label="Wishlist" className="hidden md:flex items-center gap-2 p-2 hover:bg-slate-100 rounded-lg group transition-colors relative">
                 <div className="relative">
                   <Heart className="h-6 w-6 text-slate-600 group-hover:text-red-500 transition-colors" />
                   {wishlistItems.length > 0 && (
                     <motion.span 
                        key={wishlistItems.length}
                        initial={{ scale: 0.5, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="absolute -top-1.5 -right-1.5 h-4 w-4 bg-red-600 text-white text-[10px] font-bold flex items-center justify-center rounded-full shadow-sm ring-2 ring-white"
                     >
                        {wishlistItems.length > 99 ? '99+' : wishlistItems.length}
                     </motion.span>
                   )}
                 </div>
                 <span className="hidden xl:block text-xs font-bold text-slate-600 group-hover:text-red-600">Wishlist</span>
             </Link>

             {/* Notifications (signed-in shoppers) */}
             <NotificationBell />

             {/* Cart */}
             <button 
                onClick={() => setIsMiniCartOpen(true)}
                aria-label="Open cart"
                className="relative flex items-center gap-2 hover:bg-slate-100 p-2 rounded-lg transition-colors group"
             >
                <div className="relative">
                   <ShoppingBag className="h-6 w-6 text-slate-600 group-hover:text-blue-600 transition-colors" />
                   {itemCount > 0 && (
                      <motion.span 
                        key={itemCount}
                        initial={{ scale: 0.5, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="absolute -top-1.5 -right-1.5 h-4 w-4 bg-red-600 text-white text-[10px] font-bold flex items-center justify-center rounded-full shadow-sm ring-2 ring-white"
                      >
                         {itemCount > 99 ? '99+' : itemCount}
                      </motion.span>
                   )}
                </div>
                <div className="hidden xl:flex flex-col items-start leading-tight">
                   <span className="text-xs text-slate-500">My Cart</span>
                   <span className="text-sm font-bold text-slate-900 flex items-center gap-1">
                      ₵{subtotal.toLocaleString()}
                   </span>
                </div>
             </button>

             {/* Account */}
             <div className="hidden md:block pl-2 border-l border-slate-200 ml-1 lg:ml-2">
                <AccountDropdown sellerApplication={sellerApplication} />
             </div>
          </div>
        </div>

        {/* 3. CATEGORY NAVIGATION BAR (Desktop Only) - Hides on Scroll */}
        <div className={cn(
            "border-t border-slate-100 bg-white hidden md:block overflow-hidden transition-all duration-300 ease-in-out",
            isScrolled ? "h-0 opacity-0 border-none" : "h-12 opacity-100"
        )}>
           <div className="max-w-store mx-auto px-4 lg:px-6 h-full flex items-center gap-4 lg:gap-8">
              {/* Mega Menu Trigger */}
              <div 
                className="h-full flex items-center"
                onMouseEnter={() => setIsMegaMenuOpen(true)}
              >
                 <button 
                   onClick={() => setIsMegaMenuOpen((open) => !open)}
                   aria-expanded={isMegaMenuOpen}
                   className={cn(
                       "flex items-center gap-2 text-sm font-extrabold uppercase tracking-wide px-4 h-8 rounded-md transition-colors",
                       isMegaMenuOpen ? "bg-slate-100 text-blue-600" : "text-slate-900 hover:text-blue-600 hover:bg-slate-50"
                   )}
                 >
                    <Menu className="h-4 w-4" /> All Categories
                 </button>
                 
                 {/* Mega Menu Component */}
                 <MegaMenu 
                    categories={categories} 
                    isVisible={isMegaMenuOpen} 
                    onClose={() => setIsMegaMenuOpen(false)} 
                 />
              </div>

               <nav className="flex items-center gap-5 lg:gap-6 text-sm font-medium text-slate-600 min-w-0 flex-1">
                 <Link href="/flash-sales" className="text-red-500 font-bold hover:text-red-600 transition-colors shrink-0">
                    Today&apos;s Deals
                 </Link>
                 <Link href="/search?sort=rating" className="hover:text-blue-600 transition-colors shrink-0">Best Sellers</Link>
                 <Link href="/search?sort=newest" className="hover:text-blue-600 transition-colors shrink-0">New Arrivals</Link>

                 {/* Top categories fill the rest of the bar on wide screens */}
                 {topCategories.length > 0 && (
                   <>
                     <div className="hidden xl:block h-4 w-px bg-slate-200 shrink-0" />
                     {topCategories.map((c) => (
                       <Link
                         key={c.id}
                         href={`/category/${c.slug}`}
                         className="hidden xl:block hover:text-blue-600 transition-colors whitespace-nowrap"
                       >
                         {c.name}
                       </Link>
                     ))}
                   </>
                 )}

                 {/* Become a Seller - Auth Only */}
                 {!isLoading && isAuthenticated && (
                    <Link href={sellerApplication ? "/seller/status" : "/seller/register"} className="ml-auto hover:text-purple-600 transition-colors font-semibold shrink-0">
                       {sellerApplication ? "Seller Status" : "Become a Seller"}
                    </Link>
                 )}
               </nav>
           </div>
        </div>
      </header>

      {/* Dims the page behind the phone search; a tap closes it */}
      {isSearchOpen && (
        <div className="md:hidden fixed inset-0 z-30 bg-slate-900/40" onClick={() => setIsSearchOpen(false)} aria-hidden="true" />
      )}
      
      {/* Spacers to prevent content jumping */}
      <div className={cn("transition-all duration-300", isScrolled ? "h-[60px]" : "h-[72px] md:h-[120px]")} />

      {/* Overlays */}
      <MobileMenu 
        isOpen={isMobileMenuOpen} 
        onClose={() => setIsMobileMenuOpen(false)} 
        categories={categories} 
        sellerApplication={sellerApplication}
      />
      
      <MiniCart 
        isOpen={isMiniCartOpen} 
        onClose={() => setIsMiniCartOpen(false)} 
      />
    </>
  );
}
