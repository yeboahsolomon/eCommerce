import { Router, Request, Response, NextFunction } from 'express';
import { OAuth2Client } from 'google-auth-library';
import prisma from '../config/database.js';
import { config } from '../config/env.js';
import { ApiError } from '../middleware/error.middleware.js';
import { ApiResponseHandler } from '../utils/response.js';
import { generateToken, generateRefreshToken, generateSecureToken } from '../utils/helpers.js';
import { hashToken } from '../utils/token.helpers.js';
import { setAuthCookies } from '../utils/auth-cookies.js';

const router = Router();
const googleClient = new OAuth2Client(config.googleClientId);

/** Check a Google ID token was issued for this shop, and return what it says. */
export async function verifyGoogleCredential(credential: string) {
  if (!config.googleClientId) {
    // Without a client ID, verifyIdToken would skip the audience check and
    // accept a Google token minted for any app — refuse instead.
    throw new ApiError(503, 'Google sign-in is not configured on the server (GOOGLE_CLIENT_ID).');
  }
  const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: config.googleClientId });
  return ticket.getPayload();
}

router.post(
  '/google',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { credential } = req.body;

      if (!credential) {
        throw new ApiError(400, 'Google ID token is required.');
      }

      const payload = await verifyGoogleCredential(credential);
      
      if (!payload || !payload.email) {
        throw new ApiError(401, 'Invalid Google token payload.');
      }

      const { email, given_name, family_name, picture, sub } = payload;
      const normalizedEmail = email.toLowerCase();

      // Find user
      let user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });

      if (!user) {
        // Register new user
        // Generate a random password for social login users (they won't use it)
        const dummyPassword = generateSecureToken().hash.substring(0, 32); 

        user = await prisma.user.create({
          data: {
            email: normalizedEmail,
            // We still need a password field in the DB due to schema constraints, 
            // though we could make it optional in schema.prisma. For now, random string.
            password: dummyPassword, 
            firstName: given_name || 'User',
            lastName: family_name || '',
            avatarUrl: picture,
            role: 'BUYER',
            status: 'ACTIVE',
            emailVerified: true, // Google verifies emails
            cart: { create: {} },
          },
        });
      } else {
        // Refuse suspended/deactivated accounts before touching their record
        if (user.status !== 'ACTIVE') {
          throw new ApiError(403, 'Your account has been suspended or deactivated.');
        }

        // Update user if they haven't verified email or don't have avatar
        const updates: any = {};
        if (!user.emailVerified) updates.emailVerified = true;
        if (!user.avatarUrl && picture) updates.avatarUrl = picture;
        updates.lastLoginAt = new Date();

        if (Object.keys(updates).length > 0) {
          user = await prisma.user.update({
            where: { id: user.id },
            data: updates,
          });
        }
      }

      if (user.status !== 'ACTIVE') {
        throw new ApiError(403, 'Your account has been suspended or deactivated.');
      }

      // Generate tokens
      const accessToken = generateToken({
        userId: user.id,
        email: user.email,
        roles: [user.role],
        emailVerified: user.emailVerified,
      });

      const refreshToken = generateRefreshToken({ userId: user.id });
      const refreshTokenHash = hashToken(refreshToken);

      await prisma.refreshToken.create({
        data: {
          userId: user.id,
          token: refreshTokenHash,
          expiresAt: new Date(Date.now() + config.refreshTokenExpiresIn),
        },
      });

      // Social sign-in keeps the user signed in (7-day persistent session)
      setAuthCookies(res, accessToken, refreshToken, true);

      return ApiResponseHandler.success(res, {
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          phone: user.phone,
          role: user.role,
          emailVerified: user.emailVerified,
          phoneVerified: user.phoneVerified,
          avatarUrl: user.avatarUrl,
        },
      }, 'Google login successful!');

    } catch (error) {
      if (error instanceof ApiError) return next(error);
      // Token verification failures from google-auth-library
      console.warn('Google sign-in rejected:', (error as Error).message);
      next(new ApiError(401, 'Google sign-in failed. Please try again.'));
    }
  }
);

/** The verified address of a fresh Google sign-in, used to confirm it's the owner. */
export async function confirmedGoogleEmail(credential: string): Promise<string | undefined> {
  const google = await verifyGoogleCredential(credential).catch((error) => {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, 'Google sign-in failed. Please try again.');
  });
  return google?.email;
}

export default router;
