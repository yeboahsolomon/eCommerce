import { z } from 'zod';
import { GHANA_REGIONS } from '../constants/ghana-regions.js';

// ==================== SHARED SCHEMAS ====================

/**
 * The schema for an update: every field optional, and a field that isn't sent
 * stays out of the result. Plain `.partial()` still fills in the defaults
 * meant for new records, so hiding a product also set its stock to 0.
 */
function forUpdate<T extends z.ZodRawShape>(schema: z.ZodObject<T>) {
  const shape = Object.fromEntries(
    Object.entries(schema.shape).map(([key, field]) => [key, field instanceof z.ZodDefault ? field.unwrap() : field]),
  ) as unknown as T;
  return z.object(shape).partial();
}

// Ghana phone regex: 0XX or +233XX format
const ghanaPhoneSchema = z.string().regex(
  /^(\+233|0)(23|24|25|54|55|59|27|57|26|56|20|50)\d{7}$/,
  'Invalid Ghana phone number (e.g. 0244123456 or +233244123456)'
);

// Simplified for development ease - re-enable strict rules for production
const passwordSchema = z
  .string()
  .min(6, 'Password must be at least 6 characters');

// ==================== AUTH SCHEMAS ====================

export const registerSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: passwordSchema,
  firstName: z.string().min(2, 'First name must be at least 2 characters'),
  lastName: z.string().min(2, 'Last name must be at least 2 characters'),
  phone: z.string().regex(/^(\+233|0)(23|24|25|54|55|59|27|57|26|56|20|50)\d{7}$/, 'Invalid Ghana phone number').optional(),
});

export const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional(),
});

export const verifyEmailSchema = z.object({
  token: z.string().min(1, 'Verification token is required'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required'),
  newPassword: passwordSchema,
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordSchema,
});

export const stepUpSchema = z.object({
  password: z.string().min(1, 'Password is required'),
});

// ==================== ADDRESS SCHEMAS ====================

export const createAddressSchema = z.object({
  label: z.string().min(1, 'Label is required'),
  type: z.enum(['HOME', 'WORK', 'OTHER'] as const).optional().default('HOME'),
  fullName: z.string().min(2, 'Full name is required'),
  phone: z.string().regex(/^(\+233|0)(23|24|25|54|55|59|27|57|26|56|20|50)\d{7}$/, 'Invalid Ghana phone number'),
  region: z.string().min(1, 'Region is required'),
  city: z.string().min(2, 'City is required'),
  area: z.string().optional(),
  streetAddress: z.string().min(5, 'Street address is required'),
  gpsAddress: z.string().regex(/^[A-Z]{2}-\d{3,4}-\d{4}$/).optional().or(z.literal('')),
  isDefault: z.boolean().optional().default(false),
});

// ==================== SELLER SCHEMAS ====================

/** Optional text: an empty box clears what was saved. */
const clearable = <T extends z.ZodType<string>>(schema: T) =>
  z.union([z.literal('').transform(() => null), schema]).nullable();

/** A profile on a social site: "@shop", "shop" and a full link all save as "shop". */
const socialHandle = clearable(
  z
    .string()
    .trim()
    .transform((v) => v.replace(/^(https?:\/\/)?([\w-]+\.)*(instagram|facebook|twitter|x)\.com\//i, '').replace(/^@/, '').replace(/[/?#].*$/, ''))
    .pipe(z.string().regex(/^[\w.-]{1,60}$/, 'Enter the username only, like my_shop')),
);

// What a seller may change about their own store. Identity papers, the shop
// address and the payout account are not here: those have their own rules.
export const updateSellerProfileSchema = z.object({
  businessName: z.string().trim().min(3, 'Store name must be at least 3 characters').max(60, 'Store name can be at most 60 characters'),
  description: clearable(z.string().trim().max(1000, 'Description can be at most 1000 characters')),
  logoUrl: clearable(z.string().url()),
  bannerUrl: clearable(z.string().url()),
  businessPhone: ghanaPhoneSchema,
  businessEmail: clearable(z.string().trim().email('Invalid business email')),
  businessAddress: clearable(z.string().trim().max(200, 'Address can be at most 200 characters')),
  ghanaRegion: z.enum(GHANA_REGIONS),
  website: clearable(z.url({ protocol: /^https?$/, error: 'Enter a full web address, like https://myshop.com' }).max(200)),
  instagram: socialHandle,
  facebook: socialHandle,
  twitter: socialHandle,
  isPaused: z.boolean(),
  pauseMessage: clearable(z.string().trim().max(200, 'Message can be at most 200 characters')),
  emailNewOrders: z.boolean(),
  emailLowStock: z.boolean(),
}).partial();

export const payoutAccountSchema = z.object({
  mobileMoneyProvider: z.enum(['MTN', 'TELECEL', 'AIRTELTIGO'] as const),
  mobileMoneyNumber: z.string().trim().regex(/^0[25]\d{8}$/, 'Enter a 10-digit mobile number starting with 0'),
  mobileMoneyName: z.string().trim().min(2, 'Enter the name the account is registered to').max(100),
  // Proof it's the owner: whichever of these the account signs in with
  password: z.string().max(200).optional(),
  googleCredential: z.string().max(5000).optional(),
});

// ==================== PRODUCT SCHEMAS ====================

/** Photos a seller can give one product (frontend/components/seller/product-form/schema.ts has the same) */
export const MAX_PRODUCT_IMAGES = 5;

export const createProductSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  description: z.string().optional(),
  priceInPesewas: z.number().int().positive('Price must be positive'),
  // null removes the "was" price
  comparePriceInPesewas: z.number().int().positive().nullish(),
  costInPesewas: z.number().int().positive().optional(),
  categoryId: z.string().cuid('Invalid category ID'),
  sellerId: z.string().cuid('Invalid seller ID').optional(),
  stockQuantity: z.number().int().nonnegative().optional().default(0),
  lowStockThreshold: z.number().int().nonnegative().optional().default(5),
  trackInventory: z.boolean().optional().default(true),
  allowBackorder: z.boolean().optional().default(false),
  sku: z.string().trim().max(60).nullish().transform((v) => (v === '' ? null : v)),
  barcode: z.string().optional(),
  metaTitle: z.string().optional(),
  metaDescription: z.string().optional(),
  isActive: z.boolean().optional().default(true),
  isFeatured: z.boolean().optional().default(false),
  weightInGrams: z.number().int().positive().nullish(),
  // Seller-set delivery fee in pesewas; null/omitted = calculate automatically
  deliveryFeeInPesewas: z
    .number()
    .int()
    .nonnegative('Delivery fee cannot be negative')
    .max(500000, 'Delivery fee cannot exceed ₵5,000')
    .nullable()
    .optional(),
  images: z
    .array(z.string().trim().min(1).max(2000))
    .max(MAX_PRODUCT_IMAGES, `A product can have up to ${MAX_PRODUCT_IMAGES} photos`)
    .optional(),
  variants: z.array(z.object({
    // Given for an option that already exists, so it is changed instead of replaced
    id: z.string().cuid().optional(),
    name: z.string().trim().min(1, 'Give every option a name').max(100),
    sku: z.string().optional(),
    // null: same price as the product
    priceInPesewas: z.number().int().positive().nullish(),
    comparePriceInPesewas: z.number().int().positive().optional(),
    stockQuantity: z.number().int().nonnegative().optional().default(0),
    lowStockThreshold: z.number().int().nonnegative().optional().default(5),
    weightInGrams: z.number().int().positive().optional(),
    options: z.record(z.string(), z.string()).optional(),
  })).max(100, 'A product can have up to 100 options').optional(),
});

export const updateProductSchema = forUpdate(createProductSchema);

export const productQuerySchema = z.object({
  page: z.string().regex(/^\d+$/).transform(Number).optional(),
  limit: z.string().regex(/^\d+$/).transform(Number).optional(),
  category: z.string().optional(),
  search: z.string().optional(),
  inStock: z.enum(['true', 'false']).optional(),
  minPrice: z.string().regex(/^\d+$/).transform(Number).optional(), // In pesewas
  maxPrice: z.string().regex(/^\d+$/).transform(Number).optional(), // In pesewas
  sortBy: z.enum(['priceInPesewas', 'averageRating', 'createdAt', 'name', 'salesCount'] as const).optional(),
  order: z.enum(['asc', 'desc'] as const).optional(),
  featured: z.enum(['true', 'false'] as const).optional(),
  seller: z.string().max(100).optional(),
  // Seller's region; several may be given comma-separated
  region: z.string().max(300).optional(),
  minRating: z.string().regex(/^[1-5]$/).optional(),
  onSale: z.enum(['true', 'false'] as const).optional(),
});

export const productFacetsQuerySchema = z.object({
  category: z.string().max(100).optional(),
  search: z.string().max(200).optional(),
  seller: z.string().max(100).optional(),
});

// ==================== CART SCHEMAS ====================

export const addToCartSchema = z.object({
  productId: z.string().cuid('Invalid product ID'),
  variantId: z.string().cuid('Invalid variant ID').optional(),
  quantity: z.number().int().positive('Quantity must be at least 1').optional().default(1),
});

export const updateCartItemSchema = z.object({
  quantity: z.number().int().positive('Quantity must be at least 1'),
});

// ==================== ORDER SCHEMAS ====================

export const createOrderSchema = z.object({
  // Shipping Address
  shippingFullName: z.string().min(2, 'Name is too short'),
  shippingPhone: z.string().regex(/^(\+233|0)(23|24|25|54|55|59|27|57|26|56|20|50)\d{7}$/, 'Invalid Ghana phone number'),
  shippingRegion: z.string().min(1, 'Please select a region'),
  shippingCity: z.string().min(2, 'City is required'),
  shippingArea: z.string().optional(),
  shippingStreetAddress: z.string().min(5, 'Street address is required'),
  shippingGpsAddress: z.string().regex(/^[A-Z]{2}-\d{3,4}-\d{4}$/).optional().or(z.literal('')),
  
  // Contact
  customerEmail: z.string().email('Invalid email address'),
  customerPhone: z.string().regex(/^(\+233|0)(23|24|25|54|55|59|27|57|26|56|20|50)\d{7}$/, 'Invalid Ghana phone number'),
  
  // Payment
  paymentMethod: z.enum(['MOMO_MTN', 'MOMO_VODAFONE', 'MOMO_AIRTELTIGO', 'CARD', 'BANK_TRANSFER', 'CASH_ON_DELIVERY'] as const),
  momoPhoneNumber: z.string().optional(),
  
  // Delivery
  deliveryMethod: z.string().optional().default('standard'),
  deliveryNotes: z.string().optional(),
  
  // Coupon
  couponCode: z.string().trim().max(50).optional(),
});

// ==================== SELLER APPLICATION SCHEMAS ====================



// Ghana Card format: GHA-XXXXXXXXX-X (9 digits then 1 check digit)
const ghanaCardSchema = z.string().regex(
  /^GHA-\d{9}-\d$/,
  'Invalid Ghana Card number (format: GHA-XXXXXXXXX-X)'
);

// Import the canonical region list — single source of truth
// eslint-disable-next-line @typescript-eslint/no-unused-vars

export const sellerApplicationSchema = z.object({
  storeName: z.string()
    .min(3, 'Store name must be at least 3 characters')
    .max(100, 'Store name must be at most 100 characters'),
  businessType: z.enum(['INDIVIDUAL', 'BUSINESS'] as const, {
    message: 'Business type must be INDIVIDUAL or BUSINESS',
  }),
  businessEmail: z.string().email('Invalid business email'),
  businessPhone: ghanaPhoneSchema,
  ghanaCardNumber: ghanaCardSchema,
  businessAddress: z.string().min(5, 'Business address must be at least 5 characters'),
  ghanaRegion: z.string().min(1, 'Region is required'),
  mobileMoneyNumber: ghanaPhoneSchema,
  mobileMoneyProvider: z.enum(['MTN', 'TELECEL', 'AIRTELTIGO'] as const, {
    message: 'Provider must be MTN, TELECEL, or AIRTELTIGO',
  }),
  // Document URLs (optional in schema because they might be uploaded as files)
  ghanaCardImageUrl: z.string().optional(),
  ghanaCardBackImageUrl: z.string().optional(),
  businessRegImageUrl: z.string().optional(),
});

export const adminRejectApplicationSchema = z.object({
  reason: z.string().min(10, 'Rejection reason must be at least 10 characters').max(1000),
});

export const adminRequestInfoSchema = z.object({
  notes: z.string().min(10, 'Notes must be at least 10 characters').max(1000),
});

// ==================== CATEGORY SCHEMAS ====================

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(60, 'Name can be at most 60 characters'),
  description: z.string().trim().max(500).optional(),
  parentId: z.string().cuid().optional().nullable(),
  isActive: z.boolean().optional().default(true),
});

export const updateCategorySchema = forUpdate(createCategorySchema);

// ==================== PAYMENT SCHEMAS ====================

export const paymentCallbackSchema = z.object({
  reference: z.string(),
  status: z.enum(['success', 'failed', 'cancelled'] as const),
  gatewayResponse: z.record(z.string(), z.unknown()).optional(),
});

// ==================== ID PARAM SCHEMA ====================

export const idParamSchema = z.object({
  id: z.string().cuid('Invalid ID'),
});

// ==================== TYPE EXPORTS ====================

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyEmailInput = z.infer<typeof verifyEmailSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type StepUpInput = z.infer<typeof stepUpSchema>;
export type CreateAddressInput = z.infer<typeof createAddressSchema>;
export type PayoutAccountInput = z.infer<typeof payoutAccountSchema>;
export type UpdateSellerProfileInput = z.infer<typeof updateSellerProfileSchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ProductQueryInput = z.infer<typeof productQuerySchema>;
export type AddToCartInput = z.infer<typeof addToCartSchema>;
export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;
export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type PaymentCallbackInput = z.infer<typeof paymentCallbackSchema>;
export type SellerApplicationInput = z.infer<typeof sellerApplicationSchema>;
export type AdminRejectInput = z.infer<typeof adminRejectApplicationSchema>;
export type AdminRequestInfoInput = z.infer<typeof adminRequestInfoSchema>;
