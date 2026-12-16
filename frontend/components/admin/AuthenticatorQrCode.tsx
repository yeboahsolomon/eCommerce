'use client';

import Image from 'next/image';
import { Copy } from 'lucide-react';
import { toast } from 'sonner';
import type { TwoFactorSetup } from '@/types/admin';

/** The QR code that adds the admin account to an authenticator app, and the key to type in instead. */
export default function AuthenticatorQrCode({ setup }: { setup: TwoFactorSetup }) {
  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(setup.manualEntryKey.replace(/\s/g, ''));
      toast.success('Key copied');
    } catch {
      toast.error('Could not copy the key');
    }
  };

  return (
    <>
      <div className="mt-3 flex justify-center">
        <div className="bg-white p-2 rounded-lg">
          <Image
            src={setup.qrCodeDataUrl}
            alt={`QR code to add ${setup.accountName} to your authenticator app`}
            width={200}
            height={200}
            unoptimized
          />
        </div>
      </div>
      <p className="text-slate-400 mt-3">Can&apos;t scan it? Enter this key in the app instead:</p>
      <div className="mt-2 flex items-center gap-2">
        <code className="flex-1 px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg font-mono text-xs text-slate-100 break-all select-all">
          {setup.manualEntryKey}
        </code>
        <button
          type="button"
          onClick={copyKey}
          aria-label="Copy key"
          className="p-2 bg-slate-700 hover:bg-slate-600 rounded-lg text-white transition-colors"
        >
          <Copy className="w-4 h-4" />
        </button>
      </div>
    </>
  );
}
