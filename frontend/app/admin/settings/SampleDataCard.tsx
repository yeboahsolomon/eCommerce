'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, PackageX, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { SampleDataStatus } from '@/types/admin';
import { CardFooter, Field, SettingsCard, dangerButton, secondaryButton } from './ui';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Whether anything of the demo catalogue is left to remove. The card and its section are hidden otherwise. */
export function hasSampleData(data: SampleDataStatus) {
  const removable = data.products - data.soldProducts;
  return removable + data.stores.filter((s) => s.isActive).length + data.coupons > 0;
}

/** Remove the demo catalogue the store opened with. */
export default function SampleDataCard({ data }: { data: SampleDataStatus }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const [categories, setCategories] = useState(false);
  const [removing, setRemoving] = useState(false);
  const removable = data.products - data.soldProducts;
  const blocked = data.blockers.length > 0;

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

  const cancel = () => {
    setConfirming(false);
    setPassword('');
  };

  return (
    <SettingsCard
      title="Sample data"
      description="Customers can see and order these, so remove them before real customers start using the store."
      icon={PackageX}
      tone="danger"
      footer={
        confirming ? (
          <CardFooter note={<span className="font-medium text-red-400">This can&apos;t be undone.</span>}>
            <button type="button" disabled={removing} onClick={cancel} className={secondaryButton}>
              Cancel
            </button>
            <button type="submit" form="sample-data-form" disabled={removing || !password} className={dangerButton}>
              <Trash2 className="w-4 h-4" /> {removing ? 'Removing…' : 'Remove sample data'}
            </button>
          </CardFooter>
        ) : (
          <CardFooter note="Deploying a new version never changes or removes it.">
            <button type="button" disabled={blocked} onClick={() => setConfirming(true)} className={secondaryButton}>
              <Trash2 className="w-4 h-4" /> Remove sample data…
            </button>
          </CardFooter>
        )
      }
    >
      <div className="space-y-5 text-sm text-slate-300">
        <dl className="grid grid-cols-3 gap-3">
          {[
            ['Products', data.products],
            ['Stores', data.stores.length],
            ['Coupons', data.coupons],
          ].map(([label, n]) => (
            <div key={label} className="rounded-xl bg-slate-900/50 px-4 py-3">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd className="mt-0.5 text-xl font-semibold text-white tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>
        {data.stores.length > 0 && (
          <p className="text-slate-400">
            Sample stores: <span className="text-slate-200">{data.stores.map((s) => s.businessName).join(', ')}</span>
          </p>
        )}

        {blocked && (
          <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-200">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
            <div>
              <p className="font-medium">Settle these before you remove it:</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {data.blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {confirming && (
          <form id="sample-data-form" onSubmit={remove} className="space-y-4 rounded-xl border border-red-500/30 bg-red-500/5 p-4">
            <ul className="list-disc space-y-1 pl-5">
              <li>Deletes {count(removable, 'product')}, the sample coupons and the sample stores with everything they list.</li>
              {data.soldProducts > 0 && (
                <li>
                  {count(data.soldProducts, 'product')} in customers&apos; orders, and the stores that sold them, are closed and hidden
                  instead, to keep the order history.
                </li>
              )}
              <li>Real sellers, customers and their products are not touched.</li>
            </ul>
            {data.categories > 0 && (
              <label className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={categories}
                  onChange={(e) => setCategories(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-red-500"
                />
                <span>
                  Also delete sample categories that end up empty. Sellers need at least one category to list products: you can add
                  your own under Categories.
                </span>
              </label>
            )}
            <div className="max-w-sm">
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
          </form>
        )}
      </div>
    </SettingsCard>
  );
}
