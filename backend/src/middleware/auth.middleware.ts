import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config/env.js";
import prisma from "../config/database.js";
import { ApiError } from "./error.middleware.js";

// Extend Express Request type to include user
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        role: string;
        emailVerified: boolean;
        sellerProfile?: {
          id: string;
          isActive: boolean;
        } | null;
      };
    }
  }
}

interface JwtPayload {
  userId: string;
  email: string;
  roles: string[];
  emailVerified: boolean;
}

/**
 * Middleware to authenticate JWT token
 */
export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    let token;

    if (req.cookies && req.cookies.accessToken) {
      token = req.cookies.accessToken;
    } else if (
      req.headers.authorization &&
      req.headers.authorization.startsWith("Bearer ")
    ) {
      token = req.headers.authorization.split(" ")[1];
    }

    if (!token) {
      throw new ApiError(401, "Authentication required. Please login.");
    }

    // Verify token
    const decoded = jwt.verify(token, config.jwtSecret) as JwtPayload;

    // Check if user still exists
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        role: true,
        emailVerified: true,
        status: true,
        sellerProfile: { select: { id: true, isActive: true } },
      },
    });

    if (!user) {
      throw new ApiError(401, "User no longer exists.");
    }
    // An admin can suspend an account while its access token is still valid.
    if (user.status === "SUSPENDED" || user.status === "DEACTIVATED") {
      throw new ApiError(401, "This account is not active.");
    }

    // Attach user to request
    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      emailVerified: user.emailVerified,
      sellerProfile: user.sellerProfile,
    };

    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      next(new ApiError(401, "Invalid or expired token."));
    } else {
      next(error);
    }
  }
}

/**
 * Sellers only. There is deliberately no "or admin" here: store accounts have
 * no admin powers, whatever their role. Admins sign in separately, with an
 * authenticator code (see admin-auth.middleware.ts).
 */
export function requireSeller(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user) {
    next(new ApiError(401, "Authentication required."));
    return;
  }

  if (req.user.role !== "SELLER") {
    next(new ApiError(403, "Seller access required."));
    return;
  }

  next();
}

/** For the seller dashboard: a seller whose store exists, so `req.user.sellerProfile` is set. */
export function requireSellerStore(req: Request, res: Response, next: NextFunction): void {
  requireSeller(req, res, (error?: unknown) => {
    if (error) return next(error);
    next(req.user?.sellerProfile ? undefined : new ApiError(404, "Seller profile not found"));
  });
}

/**
 * Middleware to require step-up authentication (recent password verification)
 */
export async function requireStepUpAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  if (!req.user) {
    next(new ApiError(401, "Authentication required."));
    return;
  }

  try {
    const stepUpToken = req.cookies.stepUpToken;
    if (!stepUpToken) {
      next(new ApiError(401, "STEP_UP_REQUIRED"));
      return;
    }

    const decoded = jwt.verify(stepUpToken, config.jwtSecret) as JwtPayload;

    if (decoded.userId !== req.user.id) {
      next(new ApiError(401, "STEP_UP_REQUIRED"));
      return;
    }

    next();
  } catch (error) {
    next(new ApiError(401, "STEP_UP_REQUIRED"));
  }
}

/**
 * Optional authentication - attaches user if token valid, continues otherwise
 */
export async function optionalAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    let token;

    if (req.cookies && req.cookies.accessToken) {
      token = req.cookies.accessToken;
    } else if (
      req.headers.authorization &&
      req.headers.authorization.startsWith("Bearer ")
    ) {
      token = req.headers.authorization.split(" ")[1];
    }

    if (!token) {
      return next();
    }

    const decoded = jwt.verify(token, config.jwtSecret) as JwtPayload;

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: {
        id: true,
        email: true,
        role: true,
        emailVerified: true,
        status: true,
        sellerProfile: { select: { id: true, isActive: true } },
      },
    });

    if (user && user.status !== "SUSPENDED" && user.status !== "DEACTIVATED") {
      req.user = {
        id: user.id,
        email: user.email,
        role: user.role,
        emailVerified: user.emailVerified,
        sellerProfile: user.sellerProfile,
      };
    }

    next();
  } catch {
    // Token invalid, continue without user
    next();
  }
}

// Alias for backward compatibility
export const authMiddleware = authenticate;
