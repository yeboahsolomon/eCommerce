"use client";

import { useState,useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { api } from "@/lib/api";
import { toast } from "sonner";
import { Loader2,Save,Upload,Store } from "lucide-react";
import { useDropzone } from "react-dropzone";
import Image from "next/image";

const settingsSchema = z.object({
  businessName: z.string().min(3, "Store name is required"),
  description: z.string().optional(),
  businessPhone: z.string().min(10, "Phone number is required"),
  businessEmail: z.string().email("Invalid email").optional().or(z.literal("")),
  mobileMoneyProvider: z.enum(["MTN", "TELECEL", "AIRTELTIGO"]).optional().or(z.literal("")),
  mobileMoneyNumber: z
    .string()
    .regex(/^0\d{9}$/, "Enter a 10-digit number starting with 0")
    .optional()
    .or(z.literal("")),
  logoUrl: z.string().optional(),
  bannerUrl: z.string().optional(),
});

type SettingsData = z.infer<typeof settingsSchema>;

export default function SellerSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);
  const [bannerUploading, setBannerUploading] = useState(false);

  const { register, handleSubmit, setValue, watch, reset, formState: { errors } } = useForm<SettingsData>({
    resolver: zodResolver(settingsSchema),
  });

  const logoUrl = watch("logoUrl");
  const bannerUrl = watch("bannerUrl");

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const res = await api.getSellerProfile();
        if (res.success && res.data) {
          const p = res.data.profile;
          reset({
            businessName: p.businessName,
            businessPhone: p.businessPhone,
            businessEmail: p.businessEmail ?? "",
            description: p.description ?? "",
            logoUrl: p.logoUrl ?? undefined,
            bannerUrl: p.bannerUrl ?? undefined,
            mobileMoneyProvider: (p.mobileMoneyProvider as SettingsData["mobileMoneyProvider"]) ?? "",
            mobileMoneyNumber: p.mobileMoneyNumber ?? "",
          });
        } else {
          toast.error(res.message || "Could not load your store settings");
        }
      } catch {
        toast.error("Could not load your store settings");
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, [reset]);

  const onUploadLogo = async (files: File[]) => {
    if (files.length === 0) return;
    setLogoUploading(true);
    try {
      const res = await api.uploadImage(files[0], 'avatar');
      if (res.success && res.data) {
        setValue("logoUrl", res.data.url);
        toast.success("Logo uploaded");
      }
    } catch {
      toast.error("Upload failed");
    } finally {
      setLogoUploading(false);
    }
  };

  const onUploadBanner = async (files: File[]) => {
    if (files.length === 0) return;
    setBannerUploading(true);
    try {
      const res = await api.uploadImage(files[0], 'avatar'); // Using avatar type for now
      if (res.success && res.data) {
        setValue("bannerUrl", res.data.url);
        toast.success("Banner uploaded");
      }
    } catch {
      toast.error("Upload failed");
    } finally {
      setBannerUploading(false);
    }
  };

  const { getRootProps: getLogoProps, getInputProps: getLogoInput } = useDropzone({
    onDrop: onUploadLogo,
    accept: { 'image/*': [] },
    maxFiles: 1
  });

  const { getRootProps: getBannerProps, getInputProps: getBannerInput } = useDropzone({
    onDrop: onUploadBanner,
    accept: { 'image/*': [] },
    maxFiles: 1
  });

  const onSubmit = async (data: SettingsData) => {
    setSubmitting(true);
    try {
      // Empty optional fields are left out so they don't fail the API's validation.
      const res = await api.updateSellerProfile({
        businessName: data.businessName,
        businessPhone: data.businessPhone,
        description: data.description ?? "",
        ...(data.businessEmail ? { businessEmail: data.businessEmail } : {}),
        ...(data.logoUrl ? { logoUrl: data.logoUrl } : {}),
        ...(data.bannerUrl ? { bannerUrl: data.bannerUrl } : {}),
        ...(data.mobileMoneyProvider ? { mobileMoneyProvider: data.mobileMoneyProvider } : {}),
        ...(data.mobileMoneyNumber ? { mobileMoneyNumber: data.mobileMoneyNumber } : {}),
      });
      if (res.success) toast.success("Settings saved");
      else toast.error(res.message || "Failed to save settings");
    } catch {
      toast.error("Failed to save settings");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="h-96 flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-blue-600" /></div>;
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Store Settings</h1>
        <p className="text-slate-500">Manage your store profile and appearance</p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
        
        {/* Appearance */}
        <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-6">
           <h3 className="font-bold text-slate-900 border-b border-slate-100 pb-4">Appearance</h3>
           
           <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              <div>
                 <label className="block text-sm font-medium text-slate-700 mb-2">Store Logo</label>
                 <div {...getLogoProps()} className="border-2 border-dashed border-slate-300 rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 transition aspect-square w-40 relative overflow-hidden bg-slate-50">
                    <input {...getLogoInput()} />
                    {logoUrl ? (
                       <Image sizes="160px" src={logoUrl} alt="Logo" fill className="object-cover" unoptimized />
                    ) : (
                       <div className="text-center">
                          {logoUploading ? <Loader2 className="w-6 h-6 animate-spin text-blue-600 mb-2" /> : <Store className="w-8 h-8 text-slate-300 mb-2 mx-auto" />}
                          <span className="text-xs text-slate-500">Upload Logo</span>
                       </div>
                    )}
                 </div>
              </div>

              <div>
                 <label className="block text-sm font-medium text-slate-700 mb-2">Store Banner</label>
                 <div {...getBannerProps()} className="border-2 border-dashed border-slate-300 rounded-xl p-4 flex flex-col items-center justify-center cursor-pointer hover:bg-slate-50 transition h-40 w-full relative overflow-hidden bg-slate-50">
                    <input {...getBannerInput()} />
                    {bannerUrl ? (
                       <Image sizes="(max-width: 768px) 100vw, 768px" src={bannerUrl} alt="Banner" fill className="object-cover" unoptimized />
                    ) : (
                       <div className="text-center">
                          {bannerUploading ? <Loader2 className="w-6 h-6 animate-spin text-blue-600 mb-2" /> : <Upload className="w-8 h-8 text-slate-300 mb-2 mx-auto" />}
                          <span className="text-xs text-slate-500">Upload Banner (Cover Image)</span>
                       </div>
                    )}
                 </div>
              </div>
           </div>
        </div>

        {/* Basic Info */}
        <div className="bg-white p-6 rounded-2xl border border-slate-100 shadow-sm space-y-6">
           <h3 className="font-bold text-slate-900 border-b border-slate-100 pb-4">Store Information</h3>
           
           <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="md:col-span-2">
                 <label className="block text-sm font-medium text-slate-700 mb-1">Store Name</label>
                 <input {...register("businessName")} className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500" />
                 {errors.businessName && <p className="text-red-500 text-xs mt-1">{errors.businessName.message}</p>}
              </div>

              <div>
                 <label className="block text-sm font-medium text-slate-700 mb-1">Business Phone</label>
                 <input {...register("businessPhone")} className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500" />
                 {errors.businessPhone && <p className="text-red-500 text-xs mt-1">{errors.businessPhone.message}</p>}
              </div>

              <div>
                 <label className="block text-sm font-medium text-slate-700 mb-1">Business Email</label>
                 <input {...register("businessEmail")} className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500" />
                 {errors.businessEmail && <p className="text-red-500 text-xs mt-1">{errors.businessEmail.message}</p>}
              </div>

              <div>
                 <label className="block text-sm font-medium text-slate-700 mb-1">Mobile Money Network</label>
                 <select {...register("mobileMoneyProvider")} className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 bg-white">
                    <option value="">Select network</option>
                    <option value="MTN">MTN MoMo</option>
                    <option value="TELECEL">Telecel Cash</option>
                    <option value="AIRTELTIGO">AirtelTigo Money</option>
                 </select>
              </div>

              <div>
                 <label className="block text-sm font-medium text-slate-700 mb-1">Mobile Money Number (for payouts)</label>
                 <input {...register("mobileMoneyNumber")} inputMode="numeric" placeholder="0241234567" className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500" />
                 {errors.mobileMoneyNumber && <p className="text-red-500 text-xs mt-1">{errors.mobileMoneyNumber.message}</p>}
              </div>

              <div className="md:col-span-2">
                 <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
                 <textarea {...register("description")} rows={4} className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-100 focus:border-blue-500 resize-none" />
              </div>
           </div>
        </div>

        <div className="flex justify-end">
           <button type="submit" disabled={submitting} className="bg-blue-600 text-white px-8 py-3 rounded-xl font-bold hover:bg-blue-700 transition disabled:opacity-70 disabled:cursor-not-allowed flex items-center gap-2">
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Changes
           </button>
        </div>
      </form>
    </div>
  );
}
