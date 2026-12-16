'use client';

import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PackageX, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { QueryErrorBanner } from '@/components/admin/AdminUI';
import { adminQueries } from '@/lib/admin-queries';
import { api } from '@/lib/api';
import { Field, SettingsCard, secondaryButton } from './ui';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Remove the demo catalogue the store opened with. Hidden once there is none left. */
export default function SampleDataCard() {
  const queryClient = useQueryClient();
  const { data, error, refetch } = useQuery(adminQueries.sampleData());
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const [categories, setCategories] = useState(false);
  const [removing, setRemoving] = useState(false);

  if (!data) return error && <QueryErrorBanner error={error} onRetry={() => void refetch()} />;
  const removable = data.products - data.soldProducts;
  const openStores = data.stores.filter((s) => s.isActive);
  if (removable + openStores.length + data.coupons === 0) return null;

  const remove = async (e: FormEvent) => {
    e.preventDefault();
    setRemoving(true);
    try {
      const res = await api.removeSampleData({ password, categories });
      if (!res.success || !res.data) {
        toast.error(res.message || 'Failed to remove the sample data');
        return;
      }
      const { products, hiddenProducts } = res.data;
      toast.success(`Sample data removed: ${count(products, 'product')} deleted${hiddenProducts ? `, ${hiddenProducts} hidden` : ''}.`);
      setConfirming(false);
      void queryClient.invalidateQueries({ queryKey: ['admin'] });
    } finally {
      setPassword('');
      setRemoving(false);
    }
  };

  return (
    <SettingsCard id="sample-data" title="Sample data" icon={PackageX}>
      <div className="max-w-2xl space-y-4 text-sm text-slate-300">
        <p>
          The store opened with sample data: {count(data.products, 'product')}, {count(data.stores.length, 'store')}
          {data.stores.length > 0 && ` (${data.stores.map((s) => s.businessName).join(', ')})`} and {count(data.coupons, 'coupon')}.
          Customers can see and order these products, so remove them before real customers start using the store. Deploying a new version never changes or removes them.
        </p>

        {data.blockers.length > 0 ? (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-amber-200">
            <p className="font-medium">Settle these before you remove it:</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {data.blockers.map((b) => <li key={b}>{b}</li>)}
            </ul>
          </div>
        ) : !confirming ? (
          <button type="button" onClick={() => setConfirming(true)} className={secondaryButton}>
            <Trash2 className="w-4 h-4" /> Remove sample data…
          </button>
        ) : (
          <form onSubmit={remove} className="space-y-4 rounded-lg border border-red-500/30 bg-red-500/5 p-4">
            <ul className="list-disc space-y-1 pl-5">
              <li>Deletes {count(removable, 'product')}, the sample coupons and the sample stores with everything they list.</li>
              {data.soldProducts > 0 && (
                <li>{count(data.soldProducts, 'product')} in customers&apos; orders, and the stores that sold them, are closed and hidden instead, to keep the order history.</li>
              )}
              <li>Real sellers, customers and their products are not touched.</li>
            </ul>
            {data.categories > 0 && (
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={categories} onChange={(e) => setCategories(e.target.checked)} className="mt-0.5 h-4 w-4" />
                <span>Also delete sample categories that end up empty. Best left off: sellers need categories to list products, and the dashboard can&apos;t add new ones yet.</span>
              </label>
            )}
            <p className="font-medium text-red-400">This can&apos;t be undone.</p>
            <div className="max-w-md">
              <Field
                id="sample-data-password"
                label="Your password"
                type="password"
                autoComplete="current-password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="flex gap-3">
              <button
                type="submit"
                disabled={removing || !password}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Trash2 className="w-4 h-4" /> {removing ? 'Removing…' : 'Remove sample data'}
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={() => { setConfirming(false); setPassword(''); }}
                className={secondaryButton}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </SettingsCard>
  );
}
