'use client';

import { Copy, Download } from 'lucide-react';
import { toast } from 'sonner';

/**
 * One-time recovery codes, shown once, with copy and download. Each code
 * signs in once in place of an authenticator code.
 */
export default function RecoveryCodesList({ codes, accountLabel }: { codes: string[]; accountLabel?: string }) {
  const text = codes.join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Recovery codes copied');
    } catch {
      toast.error('Could not copy. Select the codes and copy them by hand.');
    }
  };

  const download = () => {
    const header = [
      'Admin recovery codes',
      accountLabel ? `Account: ${accountLabel}` : null,
      `Created: ${new Date().toLocaleString()}`,
      'Each code signs in once in place of an authenticator code. Keep them somewhere safe.',
      '',
    ]
      .filter((line) => line !== null)
      .join('\n');
    const blob = new Blob([`${header}\n${text}\n`], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'admin-recovery-codes.txt';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <ul className="grid grid-cols-2 gap-2 p-4 bg-slate-900 border border-slate-700 rounded-lg font-mono text-sm text-slate-100">
        {codes.map((code) => (
          <li key={code} className="text-center tracking-wider select-all">
            {code}
          </li>
        ))}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={copy}
          className="flex items-center justify-center gap-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 text-white text-sm font-medium rounded-lg transition-colors"
        >
          <Copy className="w-4 h-4" /> Copy
        </button>
        <button
          type="button"
          onClick={download}
          className="flex items-center justify-center gap-2 px-3 py-2 bg-slate-700 hover:bg-slate-600 text-white text-sm font-medium rounded-lg transition-colors"
        >
          <Download className="w-4 h-4" /> Download
        </button>
      </div>
    </div>
  );
}
