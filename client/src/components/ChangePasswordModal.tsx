import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import Modal from "./Modal";
import Field from "./Field";
import { changePassword } from "../api/auth";
import { getErrorMessage } from "../lib/error";
import { btnPrimary, btnSecondary, inputCls } from "../lib/ui";

const schema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(8, "At least 8 characters").max(72, "At most 72 characters"),
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: "Choose a different password",
    path: ["newPassword"],
  });
type FormValues = z.infer<typeof schema>;

function PasswordForm({ onClose }: { onClose: () => void }) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      await changePassword(values.currentPassword, values.newPassword);
      toast.success("Password changed. Your other devices were signed out.");
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {serverError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
          {serverError}
        </div>
      )}

      <Field label="Current password" htmlFor="currentPassword" error={errors.currentPassword?.message}>
        <input
          id="currentPassword"
          type="password"
          autoComplete="current-password"
          className={inputCls}
          {...register("currentPassword")}
        />
      </Field>

      <Field label="New password" htmlFor="newPassword" error={errors.newPassword?.message} hint="8 to 72 characters">
        <input
          id="newPassword"
          type="password"
          autoComplete="new-password"
          className={inputCls}
          {...register("newPassword")}
        />
      </Field>

      <Field label="Confirm new password" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
        <input
          id="confirmPassword"
          type="password"
          autoComplete="new-password"
          className={inputCls}
          {...register("confirmPassword")}
        />
      </Field>

      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onClose} className={btnSecondary}>
          Cancel
        </button>
        <button type="submit" disabled={isSubmitting} className={btnPrimary}>
          {isSubmitting && <Loader2 className="size-4 animate-spin" />}
          Change password
        </button>
      </div>
    </form>
  );
}

export default function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} title="Change password" onClose={onClose}>
      <PasswordForm onClose={onClose} />
    </Modal>
  );
}