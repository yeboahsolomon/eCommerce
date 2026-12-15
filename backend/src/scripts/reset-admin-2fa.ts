import { PrismaClient } from '@prisma/client';
import dotenv from 'dotenv';
import path from 'path';

// ─────────────────────────────────────────────────────────────
// Turn off two-factor authentication for one admin, for when they
// have lost both their authenticator app and their recovery codes.
// At their next sign-in they must set up an authenticator again
// (two-factor stays required), any lockout is cleared, and they are
// signed out everywhere.
//
//   npm run admin:reset-2fa -- admin@example.com
//
// Run it only after confirming the person's identity another way:
// whoever can run this on the server can let anyone in.
// ─────────────────────────────────────────────────────────────

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const prisma = new PrismaClient();

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error('Usage: npm run admin:reset-2fa -- <admin email>');
    process.exit(1);
  }

  const admin = await prisma.superAdmin.findUnique({ where: { email } });
  if (!admin) {
    console.error(`No admin with the email ${email}.`);
    process.exit(1);
  }

  await prisma.superAdmin.update({
    where: { id: admin.id },
    data: {
      twoFactorEnabled: false,
      twoFactorSecret: null,
      twoFactorPendingSecret: null,
      twoFactorLastStep: null,
      twoFactorEnabledAt: null,
      twoFactorRecoveryCodes: [],
      failedLoginAttempts: 0,
      lockedUntil: null,
    },
  });

  // Sign them out everywhere: whoever has the lost phone may have more.
  await prisma.adminSession.updateMany({ where: { adminId: admin.id, status: 'ACTIVE' }, data: { status: 'TERMINATED' } });

  await prisma.adminLog.create({
    data: {
      adminId: admin.id,
      adminEmail: admin.email,
      action: 'RESET_2FA',
      targetCollection: 'super_admin',
      targetId: admin.id,
      metadata: { via: 'reset-admin-2fa script' },
    },
  });

  console.log(`Two-factor authentication reset for ${admin.email}. They will set up an authenticator at their next sign-in.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
