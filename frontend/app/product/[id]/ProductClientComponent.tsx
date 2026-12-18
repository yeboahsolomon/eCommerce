"use client";

import Image from "next/image";
import Link from "next/link";
import { api } from "@/lib/api";
import { useCart } from "@/context/CartContext";
import { useWishlist } from "@/context/WishlistContext";
import { Product } from "@/types";
import { toast } from "sonner";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "next/navigation";
import ReportDialog from "@/components/ReportDialog";
import { Star, ShieldCheck, Truck, RotateCcw, ShoppingCart, ChevronRight, 
  Minus, Plus, Heart, Share2, ImageOff, Loader2, CheckCircle, BadgeCheck, X, MapPin, Store, Flag, Scale
} from "lucide-react";
import { use, useState, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import ImageZoom from "@/components/product/ImageZoom";
import ProductReviews, { Stars } from "@/components/product/ProductReviews";
import ProductQuestions from "@/components/product/ProductQuestions";
import StockAlertButton from "@/components/product/StockAlertButton";
import RecentlyViewed, { rememberProduct } from "@/components/product/RecentlyViewed";
import ProductCarousel from "@/components/ui/ProductCarousel";
import { cn, variantInStock } from "@/lib/utils";
import { toggleCompare, useCompare } from "@/lib/compare";


import { useSite } from "@/context/SiteContext";
/** Cheapest automatic delivery fee (same town, zone 1 in the backend's delivery.service). */
const MIN_DELIVERY_FEE_PESEWAS = 800;
/** Largest quantity offered in the picker. */
const MAX_PICK_QUANTITY = 10;

/** The product as this page uses it, whether it came from the server or from the browser */
function normalizeProduct(p: Product): Product {
  return {
    ...p,
    image: p.images?.[0]?.url || null,
    averageRating: Number(p.averageRating) || 0,
    inStock: p.inStock ?? ((p.stockQuantity ?? 0) > 0),
  };
}

export default function ProductClient({ params, initialProduct }: { params: Promise<{ id: string }>; initialProduct?: Product | null }) {
  const site = useSite();
  const { id } = use(params);
  const { addItem, cart, updateQuantity } = useCart();
  
  // Built on the server with the product already in it: shown at once, and readable by search engines
  const [product, setProduct] = useState<Product | null>(() => (initialProduct ? normalizeProduct(initialProduct) : null));
  const [isLoading, setIsLoading] = useState(!initialProduct);
  const { isInWishlist, toggleWishlist } = useWishlist();
  const isWishlisted = product ? isInWishlist(product.id) : false;
  const isCompared = useCompare().some((p) => p.id === product?.id);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [isSellerModalOpen, setIsSellerModalOpen] = useState(false);
  const [pickQuantity, setPickQuantity] = useState(1);
  const { isAuthenticated } = useAuth();
  const router = useRouter();
  const [isReporting, setIsReporting] = useState(false);

  // Set default variant
  useEffect(() => {
    if (product?.variants && product.variants.length > 0 && !selectedVariantId) {
      const available = product.variants.find(v => variantInStock(product, v)) || product.variants[0];
      setSelectedVariantId(available.id);
    }
  }, [product, selectedVariantId]);

  const selectedVariant = product?.variants?.find(v => v.id === selectedVariantId);

  useEffect(() => {
    if (initialProduct && initialProduct.isActive !== false) rememberProduct(normalizeProduct(initialProduct));
  }, [initialProduct]);

  // Only when the server couldn't show it: the browser asks with the visitor's sign-in
  // (a seller looking at their own hidden product), or tries again after a failure.
  useEffect(() => {
    if (initialProduct) return;
    const fetchProduct = async () => {
      setIsLoading(true);
      try {
        const res = await api.getProduct(id);
        if (res.success && res.data?.product) {
          const normalizedProduct = normalizeProduct(res.data.product);
          setProduct(normalizedProduct);
          if (normalizedProduct.isActive !== false) rememberProduct(normalizedProduct);
        } else {
          setProduct(null);
        }
      } catch {
        setProduct(null);
      } finally {
        setIsLoading(false);
      }
    };

    fetchProduct();
  }, [id, initialProduct]);

  const { data: related = [] } = useQuery({
    queryKey: ["related-products", product?.id],
    queryFn: async () =>
      ((await api.getRelatedProducts(product!.id)).data ?? []).map((p) => ({ ...p, averageRating: Number(p.averageRating) || 0 })),
    enabled: !!product,
  });

  const sellerId = product?.seller?.id;
  const { data: sellerRating } = useQuery({
    queryKey: ["seller-rating", sellerId],
    queryFn: async () => (await api.getSellerRating(sellerId!)).data?.summary ?? null,
    enabled: !!sellerId,
  });

  const cartItem = cart?.items?.find((item) => item.productId === product?.id && item.variantId === (selectedVariantId || undefined));
  const quantity = cartItem ? cartItem.quantity : 0;

  const handleAddToCart = useCallback(() => {
    if (!product) return;
    if (product.hasVariants && !selectedVariantId) {
      toast.error("Please select an option");
      return;
    }
    addItem(product.id, pickQuantity, product, selectedVariantId || undefined);
    setPickQuantity(1);
  }, [addItem, product, selectedVariantId, pickQuantity]);

  const handleUpdateQuantity = useCallback((newQty: number) => {
    if (!product || !cartItem) return;
    updateQuantity(cartItem.id, newQty);
  }, [product, cartItem, updateQuantity]);

  const handleWishlist = async () => {
    if (!product) return;
    await toggleWishlist(product);
  };

  const handleShare = async () => {
    if (navigator.share && product) {
      try {
        await navigator.share({
          title: product.name,
          text: `Check out ${product.name} on ${site.name}!`,
          url: window.location.href,
        });
      } catch {
        // User cancelled
      }
    } else {
      navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied to clipboard!");
    }
  };

  // Loading state
  if (isLoading) {
    return (
      <div className="flex justify-center items-center min-h-[60vh]">
        <Loader2 className="h-10 w-10 animate-spin text-blue-600" />
      </div>
    );
  }

  // Not found
  if (!product) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
        <ImageOff className="h-16 w-16 text-slate-300 mb-4" />
        <h2 className="text-2xl font-bold text-slate-900 mb-2">Product Not Found</h2>
        <p className="text-slate-500 mb-6">The product you&apos;re looking for doesn&apos;t exist or has been removed.</p>
        <Link href="/products" className="bg-blue-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-blue-700 transition">
          Browse Products
        </Link>
      </div>
    );
  }

  const currentPrice = selectedVariant?.priceInPesewas || product.priceInPesewas;
  const currentComparePrice = selectedVariant?.comparePriceInPesewas || product.comparePriceInPesewas;
  const currentStock = selectedVariant ? variantInStock(product, selectedVariant) : product.inStock;
  const sellerRatingText = sellerRating?.totalReviews
    ? `${sellerRating.averageRating.toFixed(1)} out of 5 (${sellerRating.totalReviews} rating${sellerRating.totalReviews === 1 ? "" : "s"})`
    : "No ratings yet";

  const discount = currentComparePrice
    ? Math.round(((currentComparePrice - currentPrice) / currentComparePrice) * 100)
    : 0;

  const images = product.images && product.images.length > 0 
    ? product.images 
    : product.image 
      ? [{ id: "main", url: product.image, altText: product.name, isPrimary: true }]
      : [];

  const AddToCartButton = ({ className }: { className?: string }) => {
    if (quantity > 0) {
      return (
        <div className={`flex items-center justify-between bg-white border-2 border-blue-600 rounded-xl overflow-hidden h-14 ${className}`}>
          <button
            onClick={() => handleUpdateQuantity(quantity - 1)}
            className="h-full px-5 text-blue-600 hover:bg-blue-50 transition active:scale-95 flex items-center justify-center"
          >
            <Minus className="h-5 w-5" />
          </button>
          <span className="font-bold text-xl text-slate-900 w-12 text-center">{quantity}</span>
          <button
            onClick={() => handleUpdateQuantity(quantity + 1)}
            className="h-full px-5 text-blue-600 hover:bg-blue-50 transition active:scale-95 flex items-center justify-center"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>
      );
    }

    // Before adding: choose how many (capped by stock when the seller tracks it)
    const stockCap = product.trackInventory === false || product.allowBackorder
      ? MAX_PICK_QUANTITY
      : Math.max(1, Math.min(MAX_PICK_QUANTITY, selectedVariant?.stockQuantity ?? product.stockQuantity ?? MAX_PICK_QUANTITY));
    return (
      <div className={`flex flex-wrap gap-3 ${className}`}>
        {product.isActive && currentStock && (
          <div className="flex items-center bg-white border-2 border-slate-200 rounded-xl h-14 shrink-0" aria-label="Quantity">
            <button
              onClick={() => setPickQuantity((q) => Math.max(1, q - 1))}
              disabled={pickQuantity <= 1}
              aria-label="Decrease quantity"
              className="h-full px-3.5 text-slate-600 hover:bg-slate-50 rounded-l-xl disabled:opacity-40"
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-8 text-center font-bold text-slate-900" aria-live="polite">{pickQuantity}</span>
            <button
              onClick={() => setPickQuantity((q) => Math.min(stockCap, q + 1))}
              disabled={pickQuantity >= stockCap}
              aria-label="Increase quantity"
              className="h-full px-3.5 text-slate-600 hover:bg-slate-50 rounded-r-xl disabled:opacity-40"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        )}
      <button 
        onClick={handleAddToCart}
        disabled={!product.isActive || !currentStock}
        className="flex-1 whitespace-nowrap px-4 bg-blue-600 text-white h-14 rounded-xl font-bold hover:bg-blue-700 transition shadow-lg shadow-blue-200 flex items-center justify-center gap-2 active:scale-[0.98] text-lg disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <ShoppingCart className="h-5 w-5 shrink-0" />
        {!product.isActive ? "Not Available" : currentStock ? "Add to Cart" : "Out of Stock"}
      </button>
      </div>
    );
  };

  return (
    <div className="min-h-screen pb-24 md:pb-12">
      {/* Breadcrumb */}
      <div className="max-w-store mx-auto px-4 py-4 flex flex-wrap items-center text-sm text-slate-500 gap-2">
        <Link href="/" className="hover:text-blue-600 transition-colors">Home</Link>
        <ChevronRight className="h-4 w-4 text-slate-400 flex-shrink-0" />
        <Link href={product.category?.slug ? `/category/${product.category.slug}` : "/products"} className="hover:text-blue-600 transition-colors">{product.category?.name || "Products"}</Link>
        <ChevronRight className="h-4 w-4 text-slate-400 flex-shrink-0" />
        <span className="text-slate-900 font-medium truncate max-w-[200px] sm:max-w-md">{product.name}</span>
      </div>

      {!product.isActive && (
        <div className="max-w-store mx-auto px-4 mb-6">
          <div className="bg-yellow-50 border border-yellow-200 text-yellow-800 px-4 py-3 rounded-lg flex items-center gap-2">
            <ShieldCheck className="h-5 w-5" />
            <span className="font-medium">This product is currently inactive and cannot be purchased.</span>
          </div>
        </div>
      )}

      <div className="max-w-store mx-auto px-4 grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* LEFT COLUMN: Images and buying */}
        <div className="lg:col-span-9 space-y-8">
          
          {/* Product Overview Card */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col md:flex-row">
            
            {/* ===== IMAGE GALLERY ===== */}
            <div className="relative w-full md:w-1/2 bg-slate-50 border-b md:border-b-0 md:border-r border-slate-100 flex flex-col">
              {/* Action Buttons */}
              <div className="absolute top-4 right-4 z-10 flex flex-col gap-2">
                <button
                  onClick={handleWishlist}
                  className={`h-10 w-10 rounded-full bg-white/90 backdrop-blur-sm shadow-md flex items-center justify-center transition-all hover:scale-110 ${
                    isWishlisted ? "text-red-500" : "text-slate-400 hover:text-red-500"
                  }`}
                >
                  <Heart className={`h-5 w-5 ${isWishlisted ? "fill-current" : ""}`} />
                </button>
                <button
                  onClick={handleShare}
                  className="h-10 w-10 rounded-full bg-white/90 backdrop-blur-sm shadow-md flex items-center justify-center text-slate-400 hover:text-blue-600 transition-all hover:scale-110"
                >
                  <Share2 className="h-5 w-5" />
                </button>
                <button
                  onClick={() => toggleCompare(product)}
                  aria-pressed={isCompared}
                  aria-label="Compare this product"
                  title={isCompared ? "Remove from comparison" : "Compare"}
                  className={`h-10 w-10 rounded-full shadow-md flex items-center justify-center transition-all hover:scale-110 ${
                    isCompared ? "bg-blue-600 text-white" : "bg-white/90 backdrop-blur-sm text-slate-400 hover:text-blue-600"
                  }`}
                >
                  <Scale className="h-5 w-5" />
                </button>
              </div>

              {discount > 0 && (
                <span className="absolute top-4 left-4 z-10 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-bold text-white shadow-sm">
                  -{discount}%
                </span>
              )}

              <ImageZoom
                images={images.map(img => ({ url: img.url, alt: img.altText || product.name }))}
                productName={product.name}
              />
            </div>

            {/* ===== PRODUCT INFO ===== */}
            <div className="flex-1 p-6 lg:p-8 flex flex-col">
              <div className="flex-1">
                {/* Seller Badge */}
                {product.seller && (
                  <Link href={product.seller.slug ? `/shop/${product.seller.slug}` : "/stores"} className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-2 rounded-full mb-3">
                    {product.seller.isVerified ? <BadgeCheck className="h-3.5 w-3.5" aria-label="Verified seller" /> : <Store className="h-3.5 w-3.5" aria-hidden="true" />}
                    {product.seller.businessName}
                  </Link>
                )}

                <h1 className="text-2xl lg:text-3xl font-bold text-slate-900 leading-tight mb-3">{product.name}</h1>
                
                {/* Rating & Stock */}
                <div className="flex items-center flex-wrap gap-3 mb-6">
                  <Stars value={product.averageRating} />
                  <a href="#reviews" className="text-sm text-blue-600 font-medium hover:underline">
                    {product.reviewCount ? `${product.reviewCount} review${product.reviewCount === 1 ? "" : "s"}` : "No reviews yet"}
                  </a>
                  <span className="text-xs text-slate-300">|</span>
                  {currentStock ? (
                    <span className="text-sm text-green-600 font-medium flex items-center gap-1">
                      <CheckCircle className="h-3.5 w-3.5" /> In Stock
                    </span>
                  ) : (
                    <span className="text-sm text-red-500 font-medium">Out of Stock</span>
                  )}
                </div>

                {/* Variants Selection */}
                {product.variants && product.variants.length > 0 && (
                  <div className="mb-6">
                    <h3 className="text-sm font-semibold text-slate-900 mb-3">Available Options</h3>
                    <div className="flex flex-wrap gap-2">
                      {product.variants.map((variant) => (
                        <button
                          key={variant.id}
                          onClick={() => setSelectedVariantId(variant.id)}
                          className={cn(
                            "px-4 py-2 rounded-xl text-sm font-medium border-2 transition-all",
                            selectedVariantId === variant.id 
                              ? "border-blue-600 text-blue-700 bg-blue-50/50" 
                              : "border-slate-200 text-slate-700 hover:border-slate-300",
                            !variantInStock(product, variant) && "line-through text-slate-400"
                          )}
                        >
                          {variant.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Price Section */}
                <div className="border-t border-b border-slate-100 py-6 mb-8">
                  <div className="flex items-baseline gap-3 mb-2">
                    <span className="text-3xl lg:text-4xl font-bold text-slate-900">₵{(currentPrice / 100).toLocaleString()}</span>
                    {currentComparePrice && (
                      <span className="text-lg text-slate-400 line-through">₵{(currentComparePrice / 100).toLocaleString()}</span>
                    )}
                  </div>
                  {currentComparePrice && (
                    <p className="text-sm text-orange-600 font-medium">
                      You save ₵{((currentComparePrice - currentPrice) / 100).toLocaleString()}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 mt-3 flex items-center gap-1">
                    <Truck className="h-3 w-3" />
                    {product.deliveryFeeInPesewas === 0
                      ? "Free delivery"
                      : typeof product.deliveryFeeInPesewas === "number"
                        ? `+ ₵${(product.deliveryFeeInPesewas / 100).toFixed(2)} delivery`
                        : `+ delivery from ₵${(MIN_DELIVERY_FEE_PESEWAS / 100).toFixed(2)}, based on your location`}
                  </p>
                </div>


              </div>

              {/* Action Buttons */}
              <div className="flex gap-3 mt-auto">
                <div className="flex-1">
                  <AddToCartButton className="w-full" />
                  {product.isActive && !currentStock && (
                    <StockAlertButton productId={product.id} variantName={selectedVariant?.name} />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Sidebar */}
        <div className="lg:col-span-3 space-y-6">
           
           {/* Delivery Info */}
           <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5">
              <h4 className="font-bold text-slate-900 mb-4 text-sm uppercase tracking-wide">Delivery & Returns</h4>
              
              <div className="space-y-5">
                 <div className="flex gap-3">
                    <div className="bg-blue-50 p-2.5 rounded-lg h-fit flex-shrink-0">
                       <Truck className="h-5 w-5 text-blue-600" />
                    </div>
                    <div>
                       <p className="font-bold text-slate-900 text-sm">Door Delivery</p>
                       <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                         {product.deliveryFeeInPesewas === 0
                           ? "Free delivery from this seller"
                           : typeof product.deliveryFeeInPesewas === "number"
                             ? `Delivery fee: ₵${(product.deliveryFeeInPesewas / 100).toFixed(2)} per order`
                             : "Delivery fee calculated at checkout from your location"}
                         <br />
                         Estimated 2-5 business days
                       </p>
                    </div>
                 </div>

                 <div className="flex gap-3 pt-4 border-t border-slate-100">
                    <div className="bg-blue-50 p-2.5 rounded-lg h-fit flex-shrink-0">
                       <RotateCcw className="h-5 w-5 text-blue-600" />
                    </div>
                    <div>
                       <p className="font-bold text-slate-900 text-sm">Return Policy</p>
                       <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                         Free return within 7 days for most items.
                       </p>
                    </div>
                 </div>
              </div>
           </div>

           {/* Seller Info */}
           <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5">
              <h4 className="font-bold text-slate-900 mb-4 text-sm uppercase tracking-wide">Seller Information</h4>
              <div className="flex items-center gap-3 mb-4">
                 <div className="h-12 w-12 bg-slate-900 text-white flex items-center justify-center rounded-full font-bold text-lg">
                    {product.seller?.businessName?.[0] || 'G'}
                 </div>
                 <div>
                    <p className="font-bold text-sm text-slate-900">{product.seller?.businessName || site.officialStoreName}</p>
                    <p className="text-xs text-slate-500">{sellerRatingText}</p>
                 </div>
              </div>
              <button 
                 onClick={() => setIsSellerModalOpen(true)}
                 className="w-full py-2.5 border border-slate-300 text-slate-700 rounded-lg text-sm font-medium hover:bg-slate-50 hover:border-slate-400 transition-colors"
              >
                 View Profile
              </button>
           </div>
        </div>

        {/* FULL WIDTH: details, reviews and questions use the whole row */}
        <div className="lg:col-span-12 space-y-8">
          {/* ===== PRODUCT DETAILS ===== */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-4 bg-slate-50">
              <h3 className="font-bold text-slate-900 text-lg">Product Details</h3>
            </div>
            <div className="p-6 lg:p-8 text-slate-600 leading-relaxed space-y-6">
              {product.description ? (
                <p className="text-base whitespace-pre-line">{product.description}</p>
              ) : (
                <p className="text-base">
                  Experience the best quality with the {product.name}. Designed to meet your needs 
                  with premium materials and excellent craftsmanship. Perfect for everyday use.
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  if (isAuthenticated) setIsReporting(true);
                  else router.push(`/auth/login?redirect=${encodeURIComponent(`/product/${id}`)}`);
                }}
                className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-red-600"
              >
                <Flag className="h-4 w-4" /> Report this product
              </button>
              {isReporting && (
                <ReportDialog
                  title="Report this product"
                  reasons={["Counterfeit or fake", "Prohibited or unsafe item", "Misleading description or photos", "Wrong price", "Offensive content", "Other"]}
                  onClose={() => setIsReporting(false)}
                  onSubmit={async ({ reason, description }) => {
                    const res = await api.reportProduct(product.id, { reason, description });
                    if (res.success) toast.success("Thank you. We will check this product.");
                    else toast.error(res.message || "Couldn't send your report");
                    return res.success;
                  }}
                />
              )}
            </div>
          </div>

          <ProductReviews
            productId={product.id}
            productName={product.name}
            onRatingChange={async () => {
              const fresh = (await api.getProduct(product.id)).data?.product;
              if (fresh) setProduct((p) => p && { ...p, averageRating: Number(fresh.averageRating) || 0, reviewCount: fresh.reviewCount });
            }}
          />
          {product.seller && <ProductQuestions productId={product.id} />}
        </div>

      </div>

      <div className="max-w-store mx-auto px-4 mt-12 space-y-12">
        <ProductCarousel title="You May Also Like" products={related} />
        <RecentlyViewed excludeId={product.id} />
      </div>

      {/* Seller Profile Modal */}
      {isSellerModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={() => setIsSellerModalOpen(false)}></div>
          <div className="relative bg-white w-full max-w-md rounded-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="bg-slate-50 px-6 py-4 border-b border-slate-100 flex justify-between items-center">
              <h3 className="font-bold text-slate-900 text-lg">Seller Profile</h3>
              <button onClick={() => setIsSellerModalOpen(false)} className="p-2 -mr-2 bg-slate-200 hover:bg-slate-300 rounded-full text-slate-600 transition-colors">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6">
              <div className="flex items-center gap-5 mb-6">
                <div className="h-20 w-20 bg-slate-900 text-white flex items-center justify-center rounded-2xl font-bold text-3xl shadow-md border-4 border-white">
                   {product.seller?.logoUrl ? (
                      <Image src={product.seller.logoUrl} alt={product.seller.businessName} width={80} height={80} className="rounded-2xl object-cover h-20 w-20" />
                   ) : (
                      product.seller?.businessName?.[0] || 'G'
                   )}
                </div>
                <div className="flex-1">
                   <h4 className="font-bold text-xl text-slate-900">{product.seller?.businessName || site.officialStoreName}</h4>
                   {product.seller?.isVerified && (
                     <div className="flex items-center gap-1.5 mt-1 text-sm text-green-600 font-medium">
                       <BadgeCheck className="h-4 w-4" /> Verified Seller
                     </div>
                   )}
                </div>
              </div>

              <div className="space-y-3 mb-8">
                <div className="flex items-start gap-4 p-4 rounded-xl bg-slate-50 border border-slate-100">
                   <div className="mt-0.5 bg-yellow-100 text-yellow-600 p-2 rounded-lg">
                      <Star className="h-5 w-5 fill-current" />
                   </div>
                   <div>
                      <p className="font-bold text-slate-900">Seller rating</p>
                      <p className="text-xs text-slate-500 mt-1">{sellerRatingText}</p>
                   </div>
                </div>
                <div className="flex items-start gap-4 p-4 rounded-xl bg-slate-50 border border-slate-100">
                   <div className="mt-0.5 bg-blue-100 text-blue-600 p-2 rounded-lg">
                      <MapPin className="h-5 w-5" />
                   </div>
                   <div>
                      <p className="font-bold text-slate-900">Location</p>
                      <p className="text-xs text-slate-500 mt-1 capitalize">
                         {product.seller?.businessAddress 
                             ? `${product.seller.businessAddress}${product.seller.ghanaRegion ? `, ${product.seller.ghanaRegion}` : ''}`
                             : (product.seller?.ghanaRegion || "Ghana")}
                      </p>
                   </div>
                </div>
              </div>

              {product.seller?.slug && (
                 <Link href={`/shop/${product.seller.slug}`}
                       onClick={() => setIsSellerModalOpen(false)}
                       className="w-full flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white py-3.5 rounded-xl font-bold transition-all active:scale-[0.98]">
                    <Store className="h-5 w-5" /> Visit store
                 </Link>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

