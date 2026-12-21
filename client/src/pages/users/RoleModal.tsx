import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import Modal from "../../components/Modal";
import { updateUser } from "../../api/users";
import { getErrorMessage } from "../../lib/error";
import { ROLES, ROLE_INFO } from "../../lib/roles";
import { btnPrimary, btnSecondary } from "../../lib/ui";
import type { Role } from "../../types/api";
import type { ManagedUser } from "../../types/user";

function RoleForm({ user, onClose }: { user: ManagedUser; onClose: () => void }) {
  const qc = useQueryClient();
  const [role, setRole] = useState<Role>(user.role);
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: () => updateUser(user.id, { role }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast.success(`${user.name} is now ${ROLE_INFO[role].label}`);
      onClose();
    },
    onError: (err) => setError(getErrorMessage(err)),
  });

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        <span className="font-medium text-slate-900">{user.name}</span> · {user.email}
      </p>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <fieldset className="space-y-3">
        <legend className="sr-only">Role</legend>
        {ROLES.map((r) => (
          <label key={r} className="block cursor-pointer">
            <input
              type="radio"
              name="role"
              checked={role === r}
              onChange={() => setRole(r)}
              className="peer sr-only"
            />
            <div className="rounded-lg border border-slate-300 p-4 transition peer-checked:border-indigo-600 peer-checked:bg-indigo-50 peer-checked:ring-2 peer-checked:ring-indigo-200 peer-focus-visible:ring-2 peer-focus-visible:ring-indigo-400">
              <p className="text-sm font-medium">{ROLE_INFO[r].label}</p>
              <p className="mt-0.5 text-sm text-slate-600">{ROLE_INFO[r].description}</p>
            </div>
          </label>
        ))}
      </fieldset>

      <p className="text-xs text-slate-500">The new role applies when their session next refreshes (within 15 minutes).</p>

      <div className="flex justify-end gap-3 pt-2">
        <button type="button" onClick={onClose} className={btnSecondary}>
          Cancel
        </button>
        <button
          type="button"
          disabled={mutation.isPending || role === user.role}
          onClick={() => {
            setError(null);
            mutation.mutate();
          }}
          className={btnPrimary}
        >
          {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
          Save role
        </button>
      </div>
    </div>
  );
}

export default function RoleModal({ user, onClose }: { user: ManagedUser | null; onClose: () => void }) {
  return (
    <Modal open={user !== null} title="Change role" onClose={onClose}>
      {user && <RoleForm user={user} onClose={onClose} />}
    </Modal>
  );
}