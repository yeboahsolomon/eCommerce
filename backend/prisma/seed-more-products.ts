/**
 * Adds a broader catalogue of demo products to an existing database without
 * touching anything already there. Safe to run repeatedly: products are keyed
 * by slug and skipped if they exist.
 *
 *   npm run db:seed:more
 *
 * - Products are spread round-robin across the active, approved sellers.
 * - A few products carry a seller-set delivery fee to exercise that feature.
 * - Browsing stats (views, sales count, created date) are derived
 *   deterministically from the slug so homepage feeds and the category
 *   collections (New Arrivals, Best Sellers, Trending, Deals) have content.
 * - Repairs product images whose Unsplash URLs no longer resolve.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const img = (id: string) => `https://images.unsplash.com/${id}?w=800&h=800&fit=crop&q=80`;

interface SeedProduct {
  name: string;
  category: string; // category slug
  price: number; // cedis
  compare?: number; // cedis
  stock: number;
  image: string;
  description: string;
  deliveryFee?: number; // cedis, seller-set
  weightInGrams?: number;
}

const PRODUCTS: SeedProduct[] = [
  // ── Electronics ──
  { name: 'Over-Ear Wireless Headphones – Matte Black', category: 'electronics', price: 459, compare: 599, stock: 25, image: img('photo-1505740420928-5e560c06d30e'), weightInGrams: 350,
    description: 'Comfortable over-ear headphones with 40-hour battery life, deep bass and a foldable design. Bluetooth 5.2 with a built-in microphone for calls.' },
  { name: 'Studio Monitor Headphones (Wired)', category: 'electronics', price: 289, stock: 18, image: img('photo-1583394838336-acd977736f90'), weightInGrams: 300,
    description: 'Flat-response wired headphones for music production, podcasting and focused listening. 3.5mm and 6.35mm plugs included.' },
  { name: 'Portable Waterproof Bluetooth Speaker', category: 'electronics', price: 349, compare: 429, stock: 30, image: img('photo-1608043152269-423dbba4e7e1'), weightInGrams: 550,
    description: 'IPX7 waterproof speaker with 12 hours of playtime and punchy 360° sound. Pair two for stereo.' },
  { name: 'Smart Watch – 44mm Black', category: 'electronics', price: 899, compare: 1099, stock: 12, image: img('photo-1546868871-7041f2a55e12'), weightInGrams: 120,
    description: 'Always-on display, heart-rate and sleep tracking, notifications and contactless payments. Up to 18 hours of battery.' },
  { name: 'Fitness Smartwatch with Heart-Rate Monitor (White)', category: 'electronics', price: 319, stock: 40, image: img('photo-1523275335684-37898b6baf30'), weightInGrams: 90,
    description: 'Lightweight fitness watch with 20 sport modes, step counter, SpO2 and 10-day battery life.' },
  { name: '43-inch Full HD Smart TV', category: 'electronics', price: 2899, compare: 3299, stock: 6, image: img('photo-1593359677879-a4bb92f829d1'), weightInGrams: 7500, deliveryFee: 80,
    description: 'Full HD smart TV with built-in streaming apps, 3 HDMI ports and screen mirroring. Wall-mount ready.' },

  // ── Phones ──
  { name: 'Apple iPhone 11 – 64GB (Refurbished)', category: 'phones', price: 3299, compare: 3899, stock: 8, image: img('photo-1511707171634-5f897ff02aa9'), weightInGrams: 300,
    description: 'Certified refurbished iPhone 11 with 6.1" Liquid Retina display, dual camera and 90-day warranty.' },
  { name: 'Apple iPhone 12 Pro – 128GB (Refurbished)', category: 'phones', price: 5499, stock: 5, image: img('photo-1592899677977-9c10ca588bbd'), weightInGrams: 300,
    description: 'Refurbished iPhone 12 Pro with triple camera, 5G and Super Retina XDR display. Battery health above 85%.' },
  { name: 'Android Smartphone 6.6" – 128GB Dual SIM', category: 'phones', price: 1599, compare: 1799, stock: 20, image: img('photo-1598327105666-5b89351aff97'), weightInGrams: 300,
    description: 'Big 6.6" display, 5000mAh battery, 50MP camera and dual SIM slots for MTN and Telecel lines.' },

  // ── Computers & Accessories ──
  { name: 'Slim 15.6-inch Laptop – Core i5 / 8GB / 512GB SSD', category: 'computers-accessories', price: 6499, compare: 7299, stock: 7, image: img('photo-1496181133206-80ce9b88a853'), weightInGrams: 1800, deliveryFee: 50,
    description: 'Everyday laptop for work and school: Intel Core i5, 8GB RAM, fast 512GB SSD and a full-HD display.' },
  { name: 'Apple MacBook Air 13" (M1, 8GB / 256GB)', category: 'computers-accessories', price: 9999, stock: 4, image: img('photo-1517336714731-489689fd1ca8'), weightInGrams: 1300,
    description: 'Fanless MacBook Air with Apple M1 chip, up to 18 hours of battery and a Retina display.' },
  { name: 'Apple MacBook Pro 14" (M3, 16GB / 512GB)', category: 'computers-accessories', price: 21999, stock: 2, image: img('photo-1601524909162-ae8725290836'), weightInGrams: 1600,
    description: 'Pro laptop with Apple M3, 16GB unified memory, Liquid Retina XDR display and 22-hour battery.' },
  { name: 'Wireless Optical Mouse', category: 'computers-accessories', price: 89, compare: 119, stock: 60, image: img('photo-1527864550417-7fd91fc51a46'), weightInGrams: 100,
    description: 'Silent-click wireless mouse with 1600 DPI sensor and 12-month battery life. Plug-and-play USB receiver.' },
  { name: 'Slim Wireless Keyboard (Silver)', category: 'computers-accessories', price: 179, stock: 35, image: img('photo-1587829741301-dc798b83add3'), weightInGrams: 400,
    description: 'Low-profile wireless keyboard with quiet keys, rechargeable battery and multi-device switching.' },

  // ── Fashion ──
  { name: "Men's Classic Cotton T-Shirt – White", category: 'fashion', price: 79, stock: 80, image: img('photo-1521572163474-6864f9cf17ab'), weightInGrams: 200,
    description: '100% combed cotton crew-neck tee with a relaxed fit. Breathable for hot afternoons.' },
  { name: 'Graphic Print T-Shirt – Cream', category: 'fashion', price: 99, compare: 129, stock: 45, image: img('photo-1576566588028-4147f3842f27'), weightInGrams: 200,
    description: 'Soft cotton T-shirt with a bold front print. Pre-shrunk, unisex sizing.' },
  { name: "Women's Lightweight Bomber Jacket – Terracotta", category: 'fashion', price: 289, compare: 359, stock: 14, image: img('photo-1591047139829-d91aecb6caea'), weightInGrams: 600,
    description: 'Lightweight bomber jacket for harmattan mornings and air-conditioned offices. Zip front, ribbed cuffs.' },
  { name: 'Crochet Knit Poncho Top – Cream', category: 'fashion', price: 149, stock: 20, image: img('photo-1434389677669-e08b4cac3105'), weightInGrams: 300,
    description: 'Handmade crochet poncho with fringe hem. Layer over a vest or dress.' },
  { name: "Women's Relaxed Joggers – Blush Pink", category: 'fashion', price: 129, stock: 30, image: img('photo-1594633312681-425c7b97ccd1'), weightInGrams: 350,
    description: 'Soft brushed joggers with an elastic waist and cuffed ankles. Great for lounging or errands.' },
  { name: 'Structured Leather Handbag – Red', category: 'fashion', price: 499, compare: 649, stock: 10, image: img('photo-1584917865442-de89df76afd3'), weightInGrams: 800,
    description: 'Genuine leather top-handle bag with a detachable shoulder strap and gold-tone hardware.' },
  { name: 'Canvas Low-Top Sneakers – Burgundy', category: 'fashion', price: 239, stock: 25, image: img('photo-1525966222134-fcfa99b8ae77'), weightInGrams: 900,
    description: 'Classic canvas sneakers with a cushioned insole and vulcanised rubber sole.' },
  { name: "Women's Pastel Lace-Up Sneakers", category: 'fashion', price: 279, compare: 329, stock: 18, image: img('photo-1595950653106-6c9ebd614d3a'), weightInGrams: 900,
    description: 'Lightweight everyday sneakers in soft pastel tones with breathable mesh panels.' },
  { name: 'Running Sneakers – White/Orange', category: 'fashion', price: 359, stock: 22, image: img('photo-1600185365483-26d7a4cc7519'), weightInGrams: 900,
    description: 'Cushioned running shoes with responsive foam and a grippy outsole for road runs.' },
  { name: 'Classic Aviator Sunglasses', category: 'fashion', price: 119, compare: 159, stock: 40, image: img('photo-1589782182703-2aaa69037b5b'), weightInGrams: 80,
    description: 'Metal-frame aviators with UV400 polarised lenses. Comes with a hard case and cloth.' },
  { name: "Men's Leather Strap Analog Watch", category: 'fashion', price: 329, stock: 15, image: img('photo-1585123334904-845d60e97b29'), weightInGrams: 120,
    description: 'Minimalist analog watch with a stainless case, genuine leather strap and water resistance to 30m.' },

  // ── Groceries ──
  { name: 'Long Grain Parboiled Rice – 5kg', category: 'groceries', price: 135, stock: 100, image: img('photo-1586201375761-83865001e31c'), weightInGrams: 5000, deliveryFee: 15,
    description: 'Stone-free long grain parboiled rice. Cooks fluffy for jollof, waakye and plain rice.' },
  { name: 'Wholewheat Bread Loaf (Fresh Daily)', category: 'groceries', price: 25, stock: 50, image: img('photo-1509440159596-0249088772ff'), weightInGrams: 600, deliveryFee: 5,
    description: 'Freshly baked wholewheat loaf, delivered the same day within town.' },
  { name: 'Fresh Full Cream Milk – 1 Litre', category: 'groceries', price: 32, stock: 70, image: img('photo-1550583724-b2692b85b150'), weightInGrams: 1100,
    description: 'Pasteurised full cream milk. Keep refrigerated after opening.' },
  { name: 'Mixed Tropical Fruit Basket', category: 'groceries', price: 120, compare: 150, stock: 25, image: img('photo-1610832958506-aa56368176cf'), weightInGrams: 4000, deliveryFee: 10,
    description: 'Seasonal basket of pawpaw, mango, oranges, pineapple and bananas from local farms.' },
  { name: 'Fresh Vegetable Box – Family Size', category: 'groceries', price: 95, stock: 30, image: img('photo-1542838132-92c53300491e'), weightInGrams: 5000, deliveryFee: 10,
    description: 'Tomatoes, onions, peppers, garden eggs, carrots and greens — enough for a family for the week.' },

  // ── Home & Kitchen ──
  { name: '1.5L Countertop Blender – 600W', category: 'home-kitchen', price: 389, compare: 459, stock: 16, image: img('photo-1585515320310-259814833e62'), weightInGrams: 2500,
    description: 'Powerful 600W blender with a 1.5L jar, ice-crush setting and stainless steel blades. Great for smoothies and pepper.' },
  { name: 'Electric Coffee Grinder', category: 'home-kitchen', price: 219, stock: 12, image: img('photo-1570222094114-d054a817e56b'), weightInGrams: 1200,
    description: 'Burr coffee grinder with 15 grind settings from espresso to French press.' },
  { name: 'Stainless Steel Cookware Set – 6 Pieces', category: 'home-kitchen', price: 699, compare: 849, stock: 9, image: img('photo-1556911220-bff31c812dba'), weightInGrams: 6000, deliveryFee: 40,
    description: 'Tri-ply stainless steel pots and pans with glass lids. Works on gas, electric and induction.' },

  // ── Beauty & Personal Care ──
  { name: 'Everyday Makeup Kit – Compact & Brushes', category: 'beauty-personal-care', price: 189, compare: 239, stock: 28, image: img('photo-1522335789203-aabd1fc54bc9'), weightInGrams: 400,
    description: 'Pressed powder, blush, highlighter and two brushes in a travel-friendly kit.' },
  { name: 'Makeup Brush Set – 8 Pieces', category: 'beauty-personal-care', price: 99, stock: 40, image: img('photo-1596462502278-27bfdc403348'), weightInGrams: 250,
    description: 'Soft synthetic brushes for foundation, powder, contour and eyes. Cruelty-free.' },
  { name: 'Hydrating Facial Moisturiser – 50ml', category: 'beauty-personal-care', price: 85, stock: 55, image: img('photo-1556228578-8c89e6adf883'), weightInGrams: 120,
    description: 'Lightweight daily moisturiser with hyaluronic acid. Non-greasy, suitable for oily skin.' },
  { name: 'Daily Skincare Trio – Cleanser, Toner, Serum', category: 'beauty-personal-care', price: 229, compare: 279, stock: 20, image: img('photo-1571781926291-c477ebfd024b'), weightInGrams: 450,
    description: 'A simple three-step routine for clear, balanced skin. Fragrance-free.' },
  { name: 'Shea Butter Body Cream – 250ml', category: 'beauty-personal-care', price: 59, stock: 90, image: img('photo-1611930022073-b7a4ba5fcccd'), weightInGrams: 300,
    description: 'Rich body cream made with unrefined Ghanaian shea butter. Deeply moisturising for dry skin.' },
  { name: 'Natural Body Oil Collection', category: 'beauty-personal-care', price: 149, stock: 18, image: img('photo-1612817288484-6f916006741a'), weightInGrams: 500,
    description: 'Coconut, moringa and baobab oils for skin and hair. Cold-pressed and unscented.' },
  { name: 'Vitamin C Face Serum – 30ml', category: 'beauty-personal-care', price: 119, compare: 149, stock: 34, image: img('photo-1617897903246-719242758050'), weightInGrams: 100,
    description: 'Brightening vitamin C serum that evens skin tone and fades dark spots.' },
  { name: 'Gentle Foaming Face Wash – 150ml', category: 'beauty-personal-care', price: 65, stock: 60, image: img('photo-1620916566398-39f1143ab7be'), weightInGrams: 200,
    description: 'Gentle, soap-free face wash that removes dirt and sunscreen without drying.' },
  { name: 'Eau de Parfum for Women – 50ml', category: 'beauty-personal-care', price: 349, stock: 14, image: img('photo-1563170351-be82bc888aa4'), weightInGrams: 250,
    description: 'Floral eau de parfum with notes of jasmine, vanilla and sandalwood. Long-lasting.' },

  // ── Sports & Outdoors ──
  { name: 'Size 5 Match Football', category: 'sports-outdoors', price: 129, compare: 159, stock: 45, image: img('photo-1614632537190-23e4146777db'), weightInGrams: 450,
    description: 'Thermo-bonded size 5 football for grass and astro turf. Consistent flight and touch.' },
  { name: 'Non-Slip Yoga Mat – 6mm', category: 'sports-outdoors', price: 149, stock: 30, image: img('photo-1544367567-0f2fcb009e0b'), weightInGrams: 1200,
    description: 'Extra-thick 6mm yoga and workout mat with a non-slip surface and carry strap.' },
  { name: 'Olympic Barbell with Weight Plates – 50kg', category: 'sports-outdoors', price: 1899, stock: 4, image: img('photo-1517836357463-d25dfeac3438'), weightInGrams: 50000, deliveryFee: 120,
    description: 'Complete home gym set: 7ft Olympic bar with 50kg of rubber-coated plates and spring collars.' },

  // ── Baby & Kids ──
  { name: 'Baby Fleece Bear Onesie (6–12 months)', category: 'baby-kids', price: 89, stock: 26, image: img('photo-1522771930-78848d9293e8'), weightInGrams: 250,
    description: 'Cosy fleece onesie with bear ears and easy snap buttons. Machine washable.' },
  { name: 'Kids Educational Toy Set', category: 'baby-kids', price: 159, compare: 199, stock: 20, image: img('photo-1515488042361-ee00e0ddd4e4'), weightInGrams: 1000,
    description: 'Stacking blocks, shape sorters and soft animals that build motor skills for ages 1–4.' },
  { name: 'Building Blocks Bulk Set – 500 Pieces', category: 'baby-kids', price: 199, stock: 15, image: img('photo-1558060370-d644479cb6f7'), weightInGrams: 1500,
    description: 'Colourful compatible building bricks with wheels, windows and figures. Ages 4+.' },
];

/** Broken image URLs on earlier seed products → verified replacements (null = remove; the UI shows a placeholder). */
const IMAGE_FIXES: Record<string, string | null> = {
  'photo-1590658268037-6bf12f032f55': img('photo-1606220945770-b5b6c2c55bf1'), // TWS earbuds
  'photo-1503341504253-dff4f94032fc': img('photo-1618354691373-d851c5c3a990'), // black T-shirt
  'photo-1474979266404-7f28db3f3248': null, // palm oil — no verified photo
  'photo-1544712903-f85342e403e4': null, // kids tablet — no verified photo
};

function slugify(text: string) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-');
}

/** Small deterministic hash so re-runs produce identical stats. */
function hash(text: string) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return Math.abs(h);
}

async function repairImages() {
  let fixed = 0;
  for (const [brokenId, replacement] of Object.entries(IMAGE_FIXES)) {
    const images = await prisma.productImage.findMany({ where: { url: { contains: brokenId } } });
    for (const image of images) {
      if (replacement) {
        await prisma.productImage.update({ where: { id: image.id }, data: { url: replacement } });
      } else {
        await prisma.productImage.delete({ where: { id: image.id } });
      }
      fixed++;
    }
  }
  return fixed;
}

async function main() {
  // It hands sample products to whichever sellers there are.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('This seed is for development only. On the live site use: npm run db:deploy');
  }
  const sellers = await prisma.sellerProfile.findMany({
    where: { isActive: true },
    orderBy: { createdAt: 'asc' },
    select: { id: true, businessName: true },
  });
  if (sellers.length === 0) {
    throw new Error('No active sellers found. Approve at least one seller before running this seed.');
  }

  const categories = await prisma.category.findMany({ select: { id: true, slug: true } });
  const categoryBySlug = new Map(categories.map((c) => [c.slug, c.id]));

  let created = 0;
  let skipped = 0;
  for (const [index, p] of PRODUCTS.entries()) {
    const slug = slugify(p.name);
    const categoryId = categoryBySlug.get(p.category);
    if (!categoryId) {
      console.warn(`  ↷ category "${p.category}" not found — skipping "${p.name}"`);
      skipped++;
      continue;
    }
    if (await prisma.product.findUnique({ where: { slug } })) {
      skipped++;
      continue;
    }

    const h = hash(slug);
    const daysAgo = h % 45; // spread over ~6 weeks so "New Arrivals" is a real subset
    await prisma.product.create({
      data: {
        name: p.name,
        slug,
        description: p.description,
        priceInPesewas: Math.round(p.price * 100),
        comparePriceInPesewas: p.compare ? Math.round(p.compare * 100) : null,
        stockQuantity: p.stock,
        weightInGrams: p.weightInGrams ?? null,
        deliveryFeeInPesewas: p.deliveryFee !== undefined ? Math.round(p.deliveryFee * 100) : null,
        categoryId,
        sellerId: sellers[index % sellers.length].id,
        isActive: true,
        isSample: true,
        isFeatured: h % 5 === 0,
        views: 20 + (h % 480),
        salesCount: h % 3 === 0 ? 0 : h % 60,
        createdAt: new Date(Date.now() - daysAgo * 86_400_000),
        images: { create: [{ url: p.image, altText: p.name, isPrimary: true, sortOrder: 0 }] },
      },
    });
    created++;
  }

  const repaired = await repairImages();
  console.log(`✅ Products: ${created} created, ${skipped} skipped (already present or no category).`);
  console.log(`✅ Images repaired: ${repaired}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
