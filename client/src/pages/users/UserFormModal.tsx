import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import Modal from "../../components/Modal";
import Field from "../../components/Field";
import { createUser } from "../../api/users";
import { getErrorMessage } from "../../lib/error";
import { ROLES, ROLE_INFO } from "../../lib/roles";
import { btnPrimary, btnSecondary, inputCls } from "../../lib/ui";

const schema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(80, "At most 80 characters"),
  email: z.string().trim().min(1, "Email is required").email("Enter a valid email"),
  password: z.string().min(8, "At least 8 characters").max(72, "At most 72 characters"),
  role: z.enum(ROLES),
});
type FormValues = z.infer<typeof schema>;

function UserForm({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const [show, setShow] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", email: "", password: "", role: "staff" },
  });

  const mutation = useMutation({
    mutationFn: (v: FormValues) => createUser(v),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast.success(`${u.name} was added`);
      onClose();
    },
    onError: (err) => setServerError(getErrorMessage(err)),
  });

  const onSubmit = handleSubmit((values) => {
    setServerError(null);
    mutation.mutate(values);
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {serverError && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
          {serverError}
        </div>
      )}

      <Field label="Full name" htmlFor="name" error={errors.name?.message}>
        <input id="name" autoComplete="off" className={inputCls} {...register("name")} />
      </Field>

      <Field label="Email" htmlFor="email" error={errors.email?.message}>
        <input id="email" type="email" autoComplete="off" className={inputCls} {...register("email")} />
      </Field>

      <Field
        label="Temporary password"
        htmlFor="password"
        error={errors.password?.message}
        hint="Share it with the user securely."
      >
        <div className="relative">
          <input
            id="password"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            className={`${inputCls} pr-10`}
            {...register("password")}
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "Hide password" : "Show password"}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-500 hover:text-slate-900"
          >
            {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        </div>
      </Field>

      <Field label="Role" htmlFor="role" error={errors.role?.message}>
        <select id="role" className={inputCls} {...register("role")}>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_INFO[r].label}
            </option>
          ))}
        </select>
      </Field>

      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onClose} className={btnSecondary}>
          Cancel
        </button>
        <button type="submit" disabled={mutation.isPending} className={btnPrimary}>
          {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
          Add user
        </button>
      </div>
    </form>
  );
}

export default function UserFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} title="New user" onClose={onClose}>
      <UserForm onClose={onClose} />
    </Modal>
  );
}