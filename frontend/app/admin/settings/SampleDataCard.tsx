'use client';

import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import type { SampleDataStatus } from '@/types/admin';
import { Field, FormActions, SettingRow, SettingsPanel, dangerOutlineButton } from './ui';

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Whether anything of the demo catalogue is left to remove. The section is hidden otherwise. */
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
        toast.error(res.message || "The sample data wasn't removed. Try again.");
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
    <SettingsPanel id="sample-data" title="Before you go live" tone="danger" description="Clear out what the store opened with.">
      <SettingRow
        id="sample-data-row"
        title="Sample data"
        description="Customers can see and order the demo catalogue, so remove it before real customers arrive. Deploying a new version never brings it back."
      >
        <div className="space-y-4 text-sm text-slate-300">
          <p>
            <span className="font-semibold text-white">{count(data.products, 'product')}</span>,{' '}
            <span className="font-semibold text-white">{count(data.stores.length, 'store')}</span> and{' '}
            <span className="font-semibold text-white">{count(data.coupons, 'coupon')}</span>
            {data.stores.length > 0 && <span className="text-slate-400"> ({data.stores.map((s) => s.businessName).join(', ')})</span>}.
          </p>

          {blocked && (
            <div className="flex gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-amber-100">
              <AlertTriangle className="h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
              <div>
                <p className="font-medium">Settle these first:</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {data.blockers.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {!confirming ? (
            <button type="button" disabled={blocked} onClick={() => setConfirming(true)} className={dangerOutlineButton}>
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove sample data…
            </button>
          ) : (
            <form id="sample-data-form" onSubmit={remove} className="rounded-xl border border-red-500/30 bg-red-500/5 p-4">
              <p className="font-medium text-red-200">This can&apos;t be undone.</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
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
                <label className="mt-4 flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={categories}
                    onChange={(e) => setCategories(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-red-500"
                  />
                  <span>
                    Also delete sample categories that end up empty. Sellers need at least one category to list products: add your own
                    under Categories first.
                  </span>
                </label>
              )}
              <div className="mt-4 max-w-sm">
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
              <FormActions
                form="sample-data-form"
                saving={removing}
                disabled={!password}
                onCancel={cancel}
                label="Remove sample data"
                tone="danger"
              />
            </form>
          )}
        </div>
      </SettingRow>
    </SettingsPanel>
  );
}
