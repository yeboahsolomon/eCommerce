import { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { config } from '../config/env.js';
import { ApiError } from '../middleware/error.middleware.js';
import { comparePassword, generateSecureToken } from '../utils/helpers.js';
import { emailService } from './email.service.js';
import { PLATFORM_SELLER_SLUG } from './order.service.js';
import { OPEN_RETURN, RETURN_WINDOW_DAYS } from './return.service.js';
import { platformName } from './branding.service.js';

const RETURN_WINDOW_MS = RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000;

type Db = Pick<typeof prisma, 'user' | 'order' | 'returnRequest' | 'dispute' | 'sellerProfile' | 'sellerOrder' | 'payout'>;

/** Accounts made through Google sign-in get a random string here, not a bcrypt hash. */
export const hasPassword = (user: { password: string }) => user.password.startsWith('$2');

/**
 * Make sure it's really the owner before something serious: their password, or
 * a fresh Google sign-in for accounts without one. Answers 400, not 401: the
 * session is fine, and a 401 would sign the person out.
 */
export async function confirmOwner(user: { email: string; password: string }, proof: { password?: string; googleEmail?: string }) {
  if (hasPassword(user)) {
    if (!proof.password || !(await comparePassword(proof.password, user.password))) {
      throw new ApiError(400, 'That password is not correct.');
    }
  } else if (proof.googleEmail?.toLowerCase() !== user.email) {
    throw new ApiError(400, `Confirm with the Google account ${user.email}.`);
  }
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Why this account can't be deleted yet, in words for the person deleting it. */
async function deletionBlockers(db: Db, userId: string): Promise<string[]> {
  const [user, orders, returns, disputes, store] = await Promise.all([
    db.user.findUniqueOrThrow({ where: { id: userId }, select: { role: true } }),
    db.order.count({ where: { userId, status: { notIn: ['DELIVERED', 'CANCELLED', 'REFUNDED', 'FAILED'] } } }),
    db.returnRequest.count({ where: { userId, status: { in: OPEN_RETURN } } }),
    db.dispute.count({ where: { userId, status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
    db.sellerProfile.findUnique({ where: { userId }, select: { id: true, slug: true, wallet: true } }),
  ]);

  const blockers: string[] = [];
  // Otherwise the last admin could lock everyone out of the dashboard.
  if (user.role === 'ADMIN' || user.role === 'SUPERADMIN') blockers.push("Admin accounts can't be deleted here.");
  if (orders) blockers.push(`You have ${count(orders, 'order that is', 'orders that are')} not finished. Wait for delivery, or cancel.`);
  if (returns) blockers.push(`You have ${count(returns, 'open return', 'open returns')}. Wait for the refund, or cancel the return.`);
  if (disputes) blockers.push(`You have ${count(disputes, 'reported problem', 'reported problems')} our team is still looking at.`);
  if (!store) return blockers;

  if (store.slug === PLATFORM_SELLER_SLUG) blockers.push(`This account runs the official ${platformName()} store. Contact support.`);
  const sellerId = store.id;
  const [openSales, returnableSales, saleReturns, saleDisputes, payouts] = await Promise.all([
    db.sellerOrder.count({ where: { sellerId, status: { in: ['PENDING', 'PROCESSING', 'SHIPPED'] } } }),
    db.sellerOrder.count({ where: { sellerId, status: 'DELIVERED', deliveredAt: { gt: new Date(Date.now() - RETURN_WINDOW_MS) } } }),
    db.returnRequest.count({ where: { sellerOrder: { sellerId }, status: { in: OPEN_RETURN } } }),
    db.dispute.count({ where: { sellerId, status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
    db.payout.count({ where: { sellerId, status: { in: ['PENDING', 'PROCESSING'] } } }),
  ]);
  if (openSales) blockers.push(`Your store has ${count(openSales, 'order', 'orders')} to deliver or cancel.`);
  if (returnableSales) blockers.push(`Customers can still return ${count(returnableSales, 'order', 'orders')} your store delivered in the last ${RETURN_WINDOW_DAYS} days.`);
  if (saleReturns) blockers.push(`Your store has ${count(saleReturns, 'open return', 'open returns')}.`);
  if (saleDisputes) blockers.push(`Your store has ${count(saleDisputes, 'reported problem', 'reported problems')} our team is still looking at.`);
  if (payouts) blockers.push(`Your store has ${count(payouts, 'payout', 'payouts')} on the way.`);
  const { currentBalance = 0, pendingBalance = 0 } = store.wallet ?? {};
  if (currentBalance < 0) blockers.push('Your store owes a balance. Contact support to settle it.');
  else if (currentBalance > 0 || pendingBalance !== 0) blockers.push('Your store still has money in its wallet. Withdraw it first.');
  return blockers;
}

/**
 * Remove the person's uploaded files. Only files in their own folder: the
 * addresses come from rows they filled in, so they could point at anyone's.
 */
async function deleteOwnFiles(userId: string, urls: (string | null | undefined)[]) {
  const base = (config.r2.publicUrl || '').replace(/\/+$/, '');
  if (!base) return;
  const keys = urls
    .filter((url): url is string => !!url && [`${base}/avatars/${userId}/`, `${base}/products/${userId}/`, `${base}/reviews/${userId}/`].some((dir) => url.startsWith(dir)))
    .map((url) => url.slice(base.length + 1));
  if (keys.length === 0) return;
  const { r2Service } = await import('./r2.service.js');
  const results = await Promise.allSettled(keys.map((key) => r2Service.deleteFile(key)));
  results.forEach((result, i) => {
    if (result.status === 'rejected') console.error(`[account] Could not delete file ${keys[i]}:`, result.reason);
  });
}

export const accountService = {
  /** Everything we hold about a person, for them to keep. No passwords, tokens or other people's details. */
  async exportData(userId: string) {
    const profile = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, email: true, phone: true, firstName: true, lastName: true, role: true, emailVerified: true,
        phoneVerified: true, avatarUrl: true, createdAt: true, lastLoginAt: true,
      },
    });
    if (!profile) throw new ApiError(404, 'User not found.');

    const product = { select: { name: true, slug: true } };
    const mine = { where: { userId }, omit: { userId: true } } as const;
    const [
      addresses, orders, reviewReports, reviews, sellerReviews, questions, wishlist, cart, stockAlerts,
      notifications, returns, reportedProblems, reportedProducts, sellerApplications, store, followedStores,
    ] = await Promise.all([
      prisma.address.findMany(mine),
      prisma.order.findMany({
        where: { userId },
        // Risk notes are for fraud checks, so they aren't shared.
        omit: { userId: true, internalRiskFlag: true, riskReason: true },
        include: {
          items: {
            select: {
              productName: true, variantName: true, quantity: true, returnedQuantity: true,
              unitPriceInPesewas: true, totalPriceInPesewas: true,
            },
          },
          payment: {
            select: {
              method: true, status: true, amountInPesewas: true, momoPhoneNumber: true, momoNetwork: true,
              cardLast4: true, cardBrand: true, confirmedAt: true,
              refunds: { select: { amountInPesewas: true, reason: true, status: true, createdAt: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.reviewReport.findMany(mine),
      prisma.review.findMany({ ...mine, include: { product } }),
      prisma.sellerReview.findMany({ ...mine, include: { seller: { select: { businessName: true } } } }),
      prisma.productQuestion.findMany({ ...mine, include: { product } }),
      prisma.wishlist.findUnique({ where: { userId }, select: { items: { select: { createdAt: true, note: true, product } } } }),
      prisma.cart.findUnique({ where: { userId }, select: { items: { select: { createdAt: true, quantity: true, product } } } }),
      prisma.stockAlert.findMany({ ...mine, include: { product } }),
      prisma.notification.findMany(mine),
      prisma.returnRequest.findMany({ ...mine, include: { items: { select: { quantity: true, orderItem: { select: { productName: true } } } } } }),
      prisma.dispute.findMany(mine),
      prisma.flaggedProduct.findMany({ ...mine, include: { product } }),
      prisma.sellerApplication.findMany({ where: { userId }, omit: { userId: true, adminNotes: true, reviewedBy: true } }),
      prisma.sellerProfile.findUnique({
        where: { userId },
        omit: { userId: true },
        include: { wallet: { include: { transactions: true } }, payouts: true, products: { omit: { costInPesewas: false } } },
      }),
      prisma.storeFollow.findMany({ where: { userId }, select: { createdAt: true, seller: { select: { businessName: true } } } }),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      note: 'Amounts ending in "InPesewas", and wallet and payout amounts, are in pesewas (100 pesewas = 1 cedi).',
      profile, addresses, orders, returns, reviews, sellerReviews, questions,
      wishlist: wishlist?.items ?? [], cart: cart?.items ?? [], stockAlerts, followedStores, notifications,
      reportedProblems, reportedProducts, reportedReviews: reviewReports, sellerApplications, store,
    };
  },

  async deletionStatus(userId: string) {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { password: true } });
    return { hasPassword: hasPassword(user), blockers: await deletionBlockers(prisma, userId) };
  },

  /**
   * Delete an account. Orders and wallet records have to stay for the sellers
   * and the books, so the user row is kept without anything that identifies
   * the person; everything else of theirs is removed. `googleEmail` is the
   * verified address of a fresh Google sign-in, for accounts without a password.
   */
  async deleteAccount(userId: string, proof: { password?: string; googleEmail?: string }) {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        email: true, firstName: true, password: true, avatarUrl: true,
        reviews: { select: { images: true } },
        sellerProfile: { select: { id: true, idCardImage: true, logoUrl: true, bannerUrl: true } },
        sellerApplications: { select: { ghanaCardImageUrl: true, ghanaCardBackImageUrl: true, businessRegImageUrl: true } },
      },
    });

    await confirmOwner(user, proof);

    const store = user.sellerProfile;
    const own = { where: { userId } };
    try {
      await prisma.$transaction(async (tx) => {
        const blockers = await deletionBlockers(tx, userId);
        if (blockers.length > 0) throw new ApiError(409, blockers.join(' '));

        for (const remove of [
          tx.refreshToken.deleteMany(own), tx.emailVerificationToken.deleteMany(own), tx.passwordResetToken.deleteMany(own),
          tx.address.deleteMany(own), tx.cart.deleteMany(own), tx.wishlist.deleteMany(own), tx.notification.deleteMany(own),
          tx.stockAlert.deleteMany(own), tx.sellerApplication.deleteMany(own), tx.phoneCode.deleteMany(own),
          tx.reviewReport.deleteMany(own), tx.storeFollow.deleteMany(own),
          // The words stay for other shoppers; photos could show the person or their home
          tx.review.updateMany({ ...own, data: { images: [] } }),
          tx.productQuestion.deleteMany({ where: { userId, answeredAt: null } }),
          tx.emailLog.deleteMany({ where: { recipient: user.email } }),
          tx.securityLog.deleteMany({ where: { email: user.email } }),
          // Kept, but no longer about a person
          tx.flaggedProduct.updateMany({ ...own, data: { userId: null } }),
          tx.dispute.updateMany({ ...own, data: { description: null } }),
          tx.returnRequest.updateMany({ ...own, data: { details: '' } }),
          tx.payment.updateMany({
            where: { order: { userId } },
            data: { momoPhoneNumber: null, cardLast4: null, gatewayResponse: Prisma.DbNull },
          }),
          tx.order.updateMany({
            ...own,
            data: {
              shippingFullName: 'Deleted user', shippingPhone: '', shippingStreetAddress: '', shippingArea: null,
              shippingGpsAddress: null, customerEmail: '', customerPhone: '', notes: null,
            },
          }),
        ]) await remove;

        if (store) {
          // Switching the store off also takes its products off the site.
          await tx.sellerProfile.update({
            where: { id: store.id },
            data: {
              isActive: false, businessPhone: '', businessEmail: null, businessAddress: null, description: null,
              logoUrl: null, bannerUrl: null, taxId: null, idCardType: null, idCardNumber: null, idCardImage: null,
              mobileMoneyNumber: null, mobileMoneyName: null, pauseMessage: null, website: null, instagram: null, facebook: null, twitter: null,
            },
          });
          await tx.payout.updateMany({ where: { sellerId: store.id }, data: { destinationNumber: null, destinationName: null } });
          await tx.coupon.updateMany({ where: { sellerId: store.id }, data: { isActive: false } });
        }

        await tx.user.update({
          where: { id: userId },
          data: {
            // Frees the address, so the person can sign up again later.
            email: `deleted-${userId}@deleted.invalid`,
            password: generateSecureToken().hash,
            firstName: 'Deleted', lastName: 'User', phone: null, avatarUrl: null,
            emailVerified: false, phoneVerified: false, status: 'DEACTIVATED',
          },
        });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20_000 });
    } catch (error) {
      // An order or payout came in at the same moment.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ApiError(409, 'Your account just changed. Please try again.');
      }
      throw error;
    }

    await deleteOwnFiles(userId, [
      user.avatarUrl, ...user.reviews.flatMap((r) => r.images), store?.idCardImage, store?.logoUrl, store?.bannerUrl,
      ...user.sellerApplications.flatMap((a) => [a.ghanaCardImageUrl, a.ghanaCardBackImageUrl, a.businessRegImageUrl]),
    ]);
    emailService
      // sendDirect keeps no log, so the address isn't stored again.
      .sendDirect({
        to: user.email,
        subject: `Your ${platformName()} account was deleted`,
        template: 'shopper-update',
        context: {
          name: user.firstName,
          heading: 'Your account was deleted',
          message: "Your account and personal details have been removed. If you didn't do this, contact us right away.",
          buttonText: 'Contact us',
          url: `${config.frontendUrl}/help`,
        },
      })
      .catch((e) => console.error('Account deleted email failed:', e));
  },
};
