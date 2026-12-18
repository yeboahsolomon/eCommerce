'use client';

import { useState } from 'react';
import { keepPreviousData, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { unwrap, useDebouncedValue } from '@/lib/admin-queries';
import { toDateTimeLocal } from '@/lib/datetime-local';
import { QueryErrorBanner } from '@/components/admin/AdminUI';
import ConfirmationModal from '@/components/admin/ConfirmationModal';
import { api } from '@/lib/api';
import { toast } from 'sonner';
import type { Coupon } from '@/types';
import { useSite } from "@/context/SiteContext";
import {
Tag,Plus,Search,Edit2,Trash2,Check,X,
Percent,DollarSign,Copy,ChevronLeft,ChevronRight
} from 'lucide-react';

interface CouponForm {
  code: string;
  discountType: 'percentage' | 'fixed';
  /** Percent, or cedis for a fixed amount */
  discountValue: number | '';
  /** Amounts are typed in cedis and sent in pesewas */
  minOrder: number | '';
  maxDiscount: number | '';
  usageLimit: number | '';
  expiresAt: string;
  isActive: boolean;
  paidByPlatform: boolean;
}

const DEFAULT_FORM: CouponForm = {
  code: '',
  discountType: 'percentage',
  discountValue: 10,
  minOrder: '',
  maxDiscount: '',
  usageLimit: '',
  expiresAt: '',
  isActive: true,
  paidByPlatform: false,
};

const toPesewas = (cedis: number | '') => Math.round(Number(cedis) * 100);
const optionalNumber = (text: string): number | '' => (text === '' ? '' : Number(text));

function formatDate(dateStr: string) {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function isExpired(coupon: Coupon) {
  if (!coupon.expiresAt) return false;
  return new Date(coupon.expiresAt) < new Date();
}

export default function AdminCouponsPage() {
  const site = useSite();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<CouponForm>(DEFAULT_FORM);
  const [toDeactivate, setToDeactivate] = useState<Coupon | null>(null);
  const debouncedSearch = useDebouncedValue(search.trim());

  // Fetch coupons
  const { data, isPending: isLoading, isError, error, refetch } = useQuery({
    queryKey: ['admin', 'coupons', page, debouncedSearch, filter],
    queryFn: () => unwrap(api.getAdminCoupons({ page, limit: 15, search: debouncedSearch || undefined, status: filter !== 'all' ? filter : undefined })),
    placeholderData: keepPreviousData,
  });

  const coupons = data?.coupons || [];
  const pagination = data?.pagination;

  // Create mutation
  const createMutation = useMutation({
    mutationFn: (data: Record<string, unknown>) => api.createCoupon(data),
    onSuccess: (res) => {
      if (res.success) {
        toast.success('Coupon created!');
        queryClient.invalidateQueries({ queryKey: ['admin', 'coupons'] });
        closeModal();
      } else {
        toast.error(res.message || 'Failed to create coupon');
      }
    },
  });

  // Update mutation
  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => api.updateCoupon(id, data),
    onSuccess: (res) => {
      if (res.success) {
        toast.success('Coupon updated!');
        queryClient.invalidateQueries({ queryKey: ['admin', 'coupons'] });
        closeModal();
      } else {
        toast.error(res.message || 'Failed to update coupon');
      }
    },
  });

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteCoupon(id),
    onSuccess: (res) => {
      if (!res.success) {
        toast.error(res.message || 'Failed to deactivate coupon');
        return;
      }
      toast.success('Coupon deactivated');
      queryClient.invalidateQueries({ queryKey: ['admin', 'coupons'] });
    },
  });

  const openCreateModal = () => {
    setForm(DEFAULT_FORM);
    setEditingId(null);
    setShowModal(true);
  };

  const openEditModal = (coupon: Coupon) => {
    setForm({
      code: coupon.code,
      discountType: coupon.discountType,
      discountValue: coupon.discountType === 'fixed' ? coupon.discountValue / 100 : coupon.discountValue,
      minOrder: coupon.minOrderInPesewas ? coupon.minOrderInPesewas / 100 : '',
      maxDiscount: coupon.maxDiscountInPesewas ? coupon.maxDiscountInPesewas / 100 : '',
      usageLimit: coupon.usageLimit || '',
      expiresAt: toDateTimeLocal(coupon.expiresAt),
      isActive: coupon.isActive,
      paidByPlatform: coupon.paidByPlatform,
    });
    setEditingId(coupon.id);
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingId(null);
    setForm(DEFAULT_FORM);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: Record<string, unknown> = {
      code: form.code,
      discountType: form.discountType,
      discountValue: form.discountType === 'fixed' ? toPesewas(form.discountValue) : form.discountValue,
      minOrderInPesewas: toPesewas(form.minOrder),
      isActive: form.isActive,
      paidByPlatform: form.paidByPlatform,
      // An empty field means "no limit", also when editing one that had a limit.
      maxDiscountInPesewas: form.discountType === 'percentage' && form.maxDiscount ? toPesewas(form.maxDiscount) : null,
      usageLimit: form.usageLimit || null,
      expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
    };

    if (editingId) {
      updateMutation.mutate({ id: editingId, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Tag className="h-6 w-6 text-blue-400" />
            Coupon Management
          </h1>
          <p className="text-slate-400 text-sm mt-1">Create and manage discount codes</p>
        </div>
        <button
          onClick={openCreateModal}
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 transition-colors w-fit"
        >
          <Plus className="h-4 w-4" />
          Create Coupon
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search by code..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="w-full bg-slate-800 border border-slate-700 text-white placeholder-slate-500 rounded-lg py-2 pl-10 pr-4 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="flex gap-2">
          {['all', 'active', 'expired'].map((f) => (
            <button
              key={f}
              onClick={() => { setFilter(f); setPage(1); }}
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                filter === f ? 'bg-blue-600 text-white' : 'bg-slate-700 text-slate-400 hover:bg-slate-600'
              }`}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {isError && <QueryErrorBanner error={error} onRetry={() => void refetch()} />}

      {/* Coupons Table */}
      <div className="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-slate-500">Loading coupons...</div>
        ) : isError ? null : coupons.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Tag className="h-10 w-10 text-slate-600 mx-auto" />
            <p className="text-slate-400 font-medium">No coupons found</p>
            <p className="text-slate-500 text-sm">Create your first coupon to get started.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-900/40 border-b">
                <tr>
                  <th className="text-left py-3 px-4 font-semibold text-slate-400">Code</th>
                  <th className="text-left py-3 px-4 font-semibold text-slate-400">Discount</th>
                  <th className="text-left py-3 px-4 font-semibold text-slate-400 hidden md:table-cell">Min Order</th>
                  <th className="text-left py-3 px-4 font-semibold text-slate-400 hidden md:table-cell">Usage</th>
                  <th className="text-left py-3 px-4 font-semibold text-slate-400 hidden lg:table-cell">Expires</th>
                  <th className="text-left py-3 px-4 font-semibold text-slate-400">Status</th>
                  <th className="text-right py-3 px-4 font-semibold text-slate-400">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-700/50">
                {coupons.map((coupon: Coupon) => {
                  const expired = isExpired(coupon);
                  return (
                    <tr key={coupon.id} className="hover:bg-slate-700/30 transition-colors">
                      <td className="py-3 px-4">
                        <button
                          onClick={() => { navigator.clipboard.writeText(coupon.code); toast.success('Code copied!'); }}
                          className="flex items-center gap-1.5 font-mono font-bold text-blue-400 hover:text-blue-900 bg-blue-500/10 px-2 py-1 rounded"
                        >
                          {coupon.code} <Copy className="h-3 w-3 text-blue-400" />
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1">
                          {coupon.discountType === 'percentage' ? (
                            <>
                              <Percent className="h-3.5 w-3.5 text-green-500" />
                              <span className="font-semibold">{coupon.discountValue}%</span>
                            </>
                          ) : (
                            <>
                              <DollarSign className="h-3.5 w-3.5 text-green-500" />
                              <span className="font-semibold">GH₵{(coupon.discountValue / 100).toFixed(2)}</span>
                            </>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">{coupon.paidByPlatform ? `Paid by ${site.name}` : 'Paid by sellers'}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-400 hidden md:table-cell">
                        {coupon.minOrderInPesewas ? `GH₵${(coupon.minOrderInPesewas / 100).toFixed(2)}` : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-400 hidden md:table-cell">
                        {coupon.usageCount}/{coupon.usageLimit || '∞'}
                      </td>
                      <td className="py-3 px-4 text-slate-400 hidden lg:table-cell">
                        {coupon.expiresAt ? formatDate(coupon.expiresAt) : 'Never'}
                      </td>
                      <td className="py-3 px-4">
                        {expired ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium bg-red-500/10 text-red-400 px-2 py-1 rounded-full">
                            <X className="h-3 w-3" /> Expired
                          </span>
                        ) : coupon.isActive ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium bg-green-500/10 text-green-400 px-2 py-1 rounded-full">
                            <Check className="h-3 w-3" /> Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium bg-slate-700 text-slate-400 px-2 py-1 rounded-full">
                            Inactive
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => openEditModal(coupon)}
                            className="p-1.5 rounded-lg hover:bg-blue-500/10 text-slate-400 hover:text-blue-400 transition-colors"
                            title="Edit"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                          {coupon.isActive && (
                            <button
                              onClick={() => setToDeactivate(coupon)}
                              aria-label={`Deactivate coupon ${coupon.code}`}
                              className="p-1.5 rounded-lg hover:bg-red-500/10 text-slate-400 hover:text-red-400 transition-colors"
                              title="Deactivate"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {pagination && pagination.pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t bg-slate-900/40">
            <p className="text-sm text-slate-400">{pagination.total} total coupons</p>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="p-1.5 rounded hover:bg-slate-600 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-sm text-slate-400 px-2">
                Page {page} of {pagination.pages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
                disabled={page === pagination.pages}
                className="p-1.5 rounded hover:bg-slate-600 disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={closeModal}>
          <div
            className="bg-slate-800 rounded-xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b">
              <h2 className="text-lg font-bold text-white">
                {editingId ? 'Edit Coupon' : 'Create New Coupon'}
              </h2>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {/* Code */}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Coupon Code</label>
                <input
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                  placeholder="SAVE20"
                  required
                  className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Discount Type + Value */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Type</label>
                  <select
                    value={form.discountType}
                    onChange={(e) => setForm({ ...form, discountType: e.target.value as CouponForm['discountType'] })}
                    className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="percentage">Percentage (%)</option>
                    <option value="fixed">Fixed Amount (₵)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Value</label>
                  <input
                    type="number"
                    value={form.discountValue}
                    onChange={(e) => setForm({ ...form, discountValue: optionalNumber(e.target.value) })}
                    min={form.discountType === 'percentage' ? 1 : 0.01}
                    max={form.discountType === 'percentage' ? 100 : undefined}
                    step={form.discountType === 'percentage' ? 1 : 0.01}
                    required
                    className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <p className="text-xs text-slate-500 mt-0.5">
                    {form.discountType === 'percentage' ? 'e.g. 10 = 10% off' : 'In cedis, e.g. 10 = GH₵10 off'}
                  </p>
                </div>
              </div>

              {/* Min order + usage limit */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Min Order (₵)</label>
                  <input
                    type="number"
                    value={form.minOrder}
                    onChange={(e) => setForm({ ...form, minOrder: optionalNumber(e.target.value) })}
                    min={0}
                    step={0.01}
                    placeholder="None"
                    className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1">Usage Limit</label>
                  <input
                    type="number"
                    value={form.usageLimit}
                    onChange={(e) => setForm({ ...form, usageLimit: e.target.value ? Number(e.target.value) : '' })}
                    min={1}
                    placeholder="Unlimited"
                    className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {form.discountType === 'percentage' && (
                <div>
                  <label htmlFor="coupon-max-discount" className="block text-sm font-medium text-slate-300 mb-1">Max Discount (₵)</label>
                  <input
                    id="coupon-max-discount"
                    type="number"
                    value={form.maxDiscount}
                    onChange={(e) => setForm({ ...form, maxDiscount: optionalNumber(e.target.value) })}
                    min={0.01}
                    step={0.01}
                    placeholder="No maximum"
                    className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}

              {/* Who pays */}
              <div>
                <label htmlFor="coupon-paid-by" className="block text-sm font-medium text-slate-300 mb-1">Who pays for the discount?</label>
                <select
                  id="coupon-paid-by"
                  value={form.paidByPlatform ? 'platform' : 'sellers'}
                  onChange={(e) => setForm({ ...form, paidByPlatform: e.target.value === 'platform' })}
                  className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="sellers">The sellers</option>
                  <option value="platform">{site.name}</option>
                </select>
                <p className="text-xs text-slate-500 mt-0.5">
                  {form.paidByPlatform
                    ? 'Sellers earn the same as without the coupon.'
                    : 'Each seller gives up their share of the discount. Commission is charged on the reduced price.'}
                  {editingId && ' A change applies to new orders only.'}
                </p>
              </div>

              {/* Expiry */}
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1">Expires At</label>
                <input
                  type="datetime-local"
                  value={form.expiresAt}
                  onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
                  className="w-full bg-slate-900 border border-slate-600 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <p className="text-xs text-slate-500 mt-0.5">Leave empty for no expiry</p>
              </div>

              {/* Active toggle */}
              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-blue-400 focus:ring-blue-500"
                />
                <span className="text-sm font-medium text-slate-300">Active</span>
              </label>

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-sm font-medium text-slate-400 hover:bg-slate-700 rounded-lg transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50 transition-colors"
                >
                  {createMutation.isPending || updateMutation.isPending
                    ? 'Saving...'
                    : editingId ? 'Update Coupon' : 'Create Coupon'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={!!toDeactivate}
        title="Deactivate coupon"
        message={`Deactivate ${toDeactivate?.code}? Shoppers can't use it any more; orders that already used it are unchanged.`}
        confirmLabel="Deactivate"
        onConfirm={() => {
          if (toDeactivate) deleteMutation.mutate(toDeactivate.id);
          setToDeactivate(null);
        }}
        onCancel={() => setToDeactivate(null)}
        isDangerous
      />
    </div>
  );
}
