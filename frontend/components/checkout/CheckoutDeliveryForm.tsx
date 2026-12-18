import { Input } from "@/components/ui/Input";
import { GHANA_REGIONS } from "@/lib/constants";
import { Controller, type Control, type FieldErrors, type UseFormRegister } from "react-hook-form";
import OptionPicker from "@/components/ui/OptionPicker";
import { CheckoutFormValues } from "@/lib/validations/schema";

interface CheckoutDeliveryFormProps {
  register: UseFormRegister<CheckoutFormValues>;
  control: Control<CheckoutFormValues>;
  errors: FieldErrors<CheckoutFormValues>;
}

export default function CheckoutDeliveryForm({ register, control, errors }: CheckoutDeliveryFormProps) {
  return (
    <>
      {/* Contact */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100 mb-6">
        <h2 className="text-lg font-bold text-slate-900 mb-4">Contact Information</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input label="Full Name" placeholder="Kwame Mensah" {...register("fullName")} error={errors.fullName?.message} />
          <Input label="Phone Number" placeholder="054XXXXXXX" {...register("phone")} error={errors.phone?.message} />
          <div className="md:col-span-2">
            <Input label="Email Address" type="email" placeholder="kwame@example.com" {...register("email")} error={errors.email?.message} />
          </div>
        </div>
      </div>

      {/* Shipping Address */}
      <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-100 mb-6">
        <h2 className="text-lg font-bold text-slate-900 mb-4">Delivery Details</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Controller
            name="region"
            defaultValue=""
            control={control}
            render={({ field }) => (
              <OptionPicker
                ref={field.ref}
                name={field.name}
                label="Region"
                placeholder="Select region"
                options={GHANA_REGIONS}
                value={field.value ?? ""}
                onChange={field.onChange}
                onBlur={field.onBlur}
                error={errors.region?.message}
              />
            )}
          />
          <Input label="City / Town" placeholder="Accra" {...register("city")} error={errors.city?.message} />
          <div className="md:col-span-2">
            <Input label="Street Name / Landmark" placeholder="Near the Catholic Church" {...register("address")} error={errors.address?.message} />
          </div>
          <div className="md:col-span-2">
            <Input label="GhanaPost GPS (Optional)" placeholder="GA-183-8164" {...register("gpsAddress")} error={errors.gpsAddress?.message} />
            <p className="text-[10px] text-slate-400 mt-1">Helps our riders find you faster.</p>
          </div>
        </div>
      </div>
    </>
  );
}
