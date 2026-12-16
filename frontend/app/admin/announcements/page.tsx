"use client";

import { useState } from "react";
import { 
  Megaphone, Send, Save, Users, Store, Globe,
  Trash2, PowerOff, Power, Eye, AlertCircle, Pencil
} from "lucide-react";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { adminQueries } from "@/lib/admin-queries";
import { toDateTimeLocal } from "@/lib/datetime-local";
import { QueryErrorBanner } from "@/components/admin/AdminUI";
import ConfirmationModal from "@/components/admin/ConfirmationModal";
import type { Announcement } from "@/types/admin";

export default function AnnouncementsPage() {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [target, setTarget] = useState<Announcement["target"]>("ALL");
  const [status, setStatus] = useState<Announcement["status"]>("ACTIVE");
  const [expiresAt, setExpiresAt] = useState("");
  const [editing, setEditing] = useState<Announcement | null>(null);
  const queryClient = useQueryClient();
  const announcementsQuery = useQuery(adminQueries.announcements());
  const announcements = announcementsQuery.data ?? [];
  const isLoading = announcementsQuery.isPending;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toDelete, setToDelete] = useState<Announcement | null>(null);

  const refresh = () => void queryClient.invalidateQueries({ queryKey: ["admin", "announcements"] });

  const resetForm = () => {
    setEditing(null);
    setTitle("");
    setMessage("");
    setTarget("ALL");
    setStatus("ACTIVE");
    setExpiresAt("");
  };

  const startEdit = (announcement: Announcement) => {
    setEditing(announcement);
    setTitle(announcement.title);
    setMessage(announcement.message);
    setTarget(announcement.target);
    setStatus(announcement.status);
    setExpiresAt(toDateTimeLocal(announcement.expiresAt));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSave = async () => {
    if (!title.trim() || !message.trim()) {
      toast.error("Add a title and a message first");
      return;
    }
    setIsSubmitting(true);
    try {
      const input = {
        title: title.trim(),
        message: message.trim(),
        target,
        status,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      };
      const res = editing ? await api.updateAdminAnnouncement(editing.id, input) : await api.createAdminAnnouncement(input);
      if (!res.success) {
        // Keep what was typed so nothing is lost.
        toast.error(res.message || "Failed to save announcement");
        return;
      }
      toast.success(editing ? "Announcement updated" : status === "ACTIVE" ? "Announcement published" : "Announcement saved as inactive");
      resetForm();
      refresh();
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (id: string, currentStatus: string) => {
    const newStatus = currentStatus === "INACTIVE" ? "ACTIVE" : "INACTIVE";
    const res = await api.updateAdminAnnouncement(id, { status: newStatus });
    if (!res.success) {
      toast.error(res.message || "Failed to update status");
      return;
    }
    toast.success(newStatus === "ACTIVE" ? "Announcement turned on" : "Announcement turned off");
    refresh();
  };

  const handleDelete = async (announcement: Announcement) => {
    setToDelete(null);
    const res = await api.deleteAdminAnnouncement(announcement.id);
    if (!res.success) {
      toast.error(res.message || "Failed to delete announcement");
      return;
    }
    toast.success("Announcement deleted");
    if (editing?.id === announcement.id) resetForm();
    refresh();
  };

  const getStatusBadge = ({ status, expiresAt }: Announcement) => {
    if (status === "ACTIVE" && expiresAt && new Date(expiresAt) <= new Date()) {
      return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-red-500/15 text-red-400 border border-red-500/30 uppercase">Expired</span>;
    }
    switch(status) {
      case "ACTIVE": return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-green-500/15 text-green-400 border border-green-500/30 uppercase">Active</span>;
      case "INACTIVE": return <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-slate-500/15 text-slate-400 border border-slate-500/30 uppercase">Inactive</span>;
    }
  };

  const getTargetIcon = (targetType: Announcement["target"]) => {
    switch(targetType) {
      case "ALL": return <Globe className="w-3.5 h-3.5" />;
      case "BUYERS": return <Users className="w-3.5 h-3.5" />;
      case "SELLERS": return <Store className="w-3.5 h-3.5" />;
    }
  };

  return (
    <div className="space-y-6">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-white tracking-tight">Announcements</h1>
        <p className="text-sm text-slate-400 mt-1">Write messages for buyers, sellers, or all users.</p>
      </div>

      {announcementsQuery.isError && (
        <QueryErrorBanner error={announcementsQuery.error} onRetry={() => announcementsQuery.refetch()} />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Create Form */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-slate-800 rounded-xl border border-slate-700/50 p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-white mb-5 flex items-center gap-2">
              <Megaphone className="w-5 h-5 text-blue-400" />
              {editing ? "Edit Announcement" : "Create Announcement"}
            </h2>
            
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1.5">Announcement Title</label>
                <input 
                  type="text" 
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Flash Sale This Weekend!"
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-1.5">Message</label>
                <textarea 
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Write your announcement details here..."
                  rows={4}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors resize-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1.5">Target Audience</label>
                  <select 
                    value={target}
                    onChange={(e) => setTarget(e.target.value as Announcement["target"])}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                  >
                    <option value="ALL">All Users</option>
                    <option value="BUYERS">Buyers Only</option>
                    <option value="SELLERS">Sellers Only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-300 mb-1.5">When</label>
                  <select 
                    value={status}
                    onChange={(e) => setStatus(e.target.value as Announcement["status"])}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                  >
                    <option value="ACTIVE">Publish now</option>
                    <option value="INACTIVE">Save as inactive, turn on later</option>
                  </select>
                </div>
              </div>
              
              <div>
                <label htmlFor="announcement-expiry" className="block text-sm font-medium text-slate-300 mb-1.5">Stop showing on (optional)</label>
                <input
                  id="announcement-expiry"
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                  className="w-full sm:w-auto bg-slate-900 border border-slate-700 rounded-lg px-4 py-2 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors [color-scheme:dark]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-3">
                {editing && (
                  <button type="button" onClick={resetForm} className="px-4 py-2.5 text-sm font-medium text-slate-300 bg-slate-700 hover:bg-slate-600 rounded-lg transition-colors">
                    Cancel
                  </button>
                )}
                <button onClick={handleSave} disabled={isSubmitting} className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium rounded-lg transition-colors shadow-lg shadow-blue-600/20">
                  {status === "ACTIVE" ? <Send className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                  {editing ? "Save Changes" : status === "ACTIVE" ? "Publish Announcement" : "Save Announcement"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Live Preview Panel */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-slate-800 rounded-xl border border-slate-700/50 p-6 shadow-sm sticky top-6">
            <h2 className="text-lg font-semibold text-white mb-5 flex items-center gap-2">
              <Eye className="w-5 h-5 text-slate-400" />
              Live Preview
            </h2>
            <div className="bg-slate-900 rounded-lg border border-slate-700 p-4 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-1 h-full bg-blue-500"></div>
              <div className="flex gap-3">
                <div className="bg-blue-500/10 p-2 rounded-full h-fit flex-shrink-0">
                  <Megaphone className="w-4 h-4 text-blue-400" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-200">
                    {title || "Your Title Here"}
                  </h4>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    {message || "Your announcement message will preview here."}
                  </p>
                  <div className="mt-3 flex items-center gap-2 text-[10px] font-medium text-slate-500 uppercase tracking-wider">
                    <span className="flex items-center gap-1.5 bg-slate-800 px-2 py-1 rounded border border-slate-700">
                      {getTargetIcon(target)} {target}
                    </span>
                    <span>•</span>
                    <span>Just now</span>
                  </div>
                </div>
              </div>
            </div>
            <div className="mt-4 flex items-start gap-2 text-xs text-slate-500">
              <AlertCircle className="w-4 h-4 flex-shrink-0 text-slate-400" />
              <p>Shown at the top of the store until the visitor closes it. Guests see announcements for buyers.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Active Announcements Table */}
      <div className="bg-slate-800 rounded-xl border border-slate-700/50 overflow-hidden shadow-sm mt-8">
        <div className="p-5 border-b border-slate-700/50">
          <h2 className="font-semibold text-white">Manage Announcements</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-900/40 text-slate-400 uppercase text-xs font-semibold border-b border-slate-700/50">
              <tr>
                <th className="py-3.5 px-5">Title</th>
                <th className="py-3.5 px-5">Target</th>
                <th className="py-3.5 px-5">Status</th>
                <th className="py-3.5 px-5">Date Posted</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {isLoading ? (
                <tr><td colSpan={5} className="py-8 text-center text-slate-500">Loading announcements...</td></tr>
              ) : announcements.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-slate-500">No announcements found.</td></tr>
              ) : announcements.map((announcement) => (
                <tr key={announcement.id} className="hover:bg-slate-700/20 transition-colors group">
                  <td className="py-4 px-5 font-medium text-white max-w-xs truncate" title={announcement.title}>
                    {announcement.title}
                  </td>
                  <td className="py-4 px-5 text-slate-300">
                    <div className="flex items-center gap-1.5 text-xs">
                      {getTargetIcon(announcement.target)}
                      {announcement.target}
                    </div>
                  </td>
                  <td className="py-4 px-5">{getStatusBadge(announcement)}</td>
                  <td className="py-4 px-5 text-slate-400 text-xs">
                    {new Date(announcement.date).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}
                  </td>
                  <td className="py-4 px-5 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => startEdit(announcement)} className="p-1.5 text-blue-400 hover:bg-blue-500/10 rounded-lg transition-colors" title="Edit" aria-label={`Edit "${announcement.title}"`}>
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button onClick={() => handleToggleStatus(announcement.id, announcement.status)} className="p-1.5 text-orange-400 hover:bg-orange-500/10 rounded-lg transition-colors" title={announcement.status === "INACTIVE" ? "Turn on" : "Turn off"} aria-label={`Turn ${announcement.status === "INACTIVE" ? "on" : "off"} "${announcement.title}"`}>
                        {announcement.status === "INACTIVE" ? <Power className="w-4 h-4" /> : <PowerOff className="w-4 h-4" />}
                      </button>
                      <button onClick={() => setToDelete(announcement)} className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg transition-colors" title="Delete" aria-label={`Delete "${announcement.title}"`}>
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmationModal
        isOpen={!!toDelete}
        title="Delete announcement"
        message={`Delete "${toDelete?.title}"? It stops showing in the store and can't be restored.`}
        confirmLabel="Delete"
        onConfirm={() => toDelete && handleDelete(toDelete)}
        onCancel={() => setToDelete(null)}
        isDangerous
      />
    </div>
  );
}
