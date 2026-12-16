import type { Request } from 'express';
import type { Prisma, Role, AccountStatus } from '@prisma/client';
import { ApiError } from '../middleware/error.middleware.js';
import { prisma } from '../config/database.js';
import { logAdminActivity, type AdminAction } from './admin-activity.service.js';
import { clearAllProductCaches } from './product.service.js';

export class AdminUserService {
  /**
   * Get a paginated list of users with optional filtering
   */
  async getUsers(page: number = 1, limitValue: number = 20, search?: string, status?: AccountStatus, role?: Role) {
    const limit = Math.min(limitValue, 100);
    const where: Prisma.UserWhereInput = {};

    if (search) {
      where.OR = [
        { email: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search } },
      ];
    }

    if (status) where.status = status;
    if (role) where.role = role;

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          phone: true,
          role: true,
          status: true,
          emailVerified: true,
          createdAt: true,
          lastLoginAt: true,
          _count: { select: { orders: true, reviews: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);

    return {
      users: users.map((u) => ({
        ...u,
        orderCount: u._count.orders,
        reviewCount: u._count.reviews,
        _count: undefined,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  }

  /**
   * Get exhaustive user details including recent orders and seller profile
   */
  async getUserDetail(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        role: true,
        status: true,
        emailVerified: true,
        avatarUrl: true,
        createdAt: true,
        lastLoginAt: true,
        _count: { select: { orders: true, reviews: true } },
        orders: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            totalInPesewas: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
        sellerProfile: {
          select: {
            id: true,
            businessName: true,
            isVerified: true,
            isActive: true,
          },
        },
      },
    });

    if (!user) {
      throw new ApiError(404, 'User not found');
    }

    return user;
  }

  /** Change the account's status; a seller's store opens and closes with it. */
  private async setStatus(userId: string, status: AccountStatus) {
    const { user, stores } = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { status },
        select: { id: true, email: true, status: true },
      });
      const stores = await tx.sellerProfile.updateMany({ where: { userId }, data: { isActive: status === 'ACTIVE' } });
      return { user, stores };
    });
    if (stores.count > 0) await clearAllProductCaches();
    return user;
  }

  /**
   * Update a user's status (e.g. ACTIVE, SUSPENDED, DEACTIVATED)
   */
  async updateUserStatus(userId: string, status: AccountStatus, req: Request) {
    const user = await this.setStatus(userId, status);

    const actionMap: Record<AccountStatus, AdminAction> = {
      ACTIVE: 'ACTIVATE_USER',
      SUSPENDED: 'SUSPEND_USER',
      DEACTIVATED: 'DEACTIVATE_USER',
    };

    logAdminActivity({
      req,
      action: actionMap[status],
      entityType: 'user',
      entityId: userId,
      details: { newStatus: status },
    });

    return user;
  }

  /**
   * Perform a soft-delete (deactivation) of a user
   */
  async deactivateUser(userId: string, req: Request) {
    const user = await this.setStatus(userId, 'DEACTIVATED');

    logAdminActivity({
      req,
      action: 'DELETE_USER',
      entityType: 'user',
      entityId: userId,
      details: { email: user.email },
    });

    return true;
  }
}

export const adminUserService = new AdminUserService();
