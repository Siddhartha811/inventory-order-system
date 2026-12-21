import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Search, UserCheck, UserCog, UserPlus, UserX, Users } from "lucide-react";
import clsx from "clsx";
import { useAuth } from "../../auth/AuthContext";
import { listUsers, updateUser } from "../../api/users";
import Badge from "../../components/Badge";
import Modal from "../../components/Modal";
import Pagination from "../../components/Pagination";
import { getErrorMessage } from "../../lib/error";
import { formatDateTime } from "../../lib/format";
import { ROLES, ROLE_INFO } from "../../lib/roles";
import { btnDanger, btnPrimary, btnSecondary, inputCls } from "../../lib/ui";
import { useDebounce } from "../../lib/useDebounce";
import type { Role } from "../../types/api";
import type { ManagedUser } from "../../types/user";
import RoleModal from "./RoleModal";
import UserFormModal from "./UserFormModal";

const LIMIT = 10;
type StatusFilter = "all" | "active" | "inactive";

const initials = (name: string) =>
  name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

export default function UsersPage() {
  const { user: me } = useAuth();
  const qc = useQueryClient();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounce(searchInput.trim(), 300);
  const [role, setRole] = useState<Role | "">("");
  const [status, setStatus] = useState<StatusFilter>("all");

  const [creating, setCreating] = useState(false);
  const [roleTarget, setRoleTarget] = useState<ManagedUser | null>(null);
  const [toggleTarget, setToggleTarget] = useState<ManagedUser | null>(null);

  const params = {
    page,
    limit: LIMIT,
    search: search || undefined,
    role: role || undefined,
    isActive: status === "all" ? undefined : status === "active",
  };

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["users", params],
    queryFn: () => listUsers(params),
    placeholderData: keepPreviousData,
  });

  const toggleMut = useMutation({
    mutationFn: (u: ManagedUser) => updateUser(u.id, { isActive: !u.isActive }),
    onSuccess: (_d, u) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      toast.success(u.isActive ? `${u.name} was deactivated` : `${u.name} was reactivated`);
      setToggleTarget(null);
    },
    onError: (err) => toast.error(getErrorMessage(err)),
  });

  const items = data?.items ?? [];
  const cols = 5;

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
          <p className="mt-1 text-sm text-slate-600">Manage who can sign in and what they can do.</p>
        </div>
        <button className={btnPrimary} onClick={() => setCreating(true)}>
          <UserPlus className="size-4" />
          New user
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <input
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name or email"
            aria-label="Search users"
            className={`${inputCls} pl-9`}
          />
        </div>
        <select
          value={role}
          onChange={(e) => {
            setRole(e.target.value as Role | "");
            setPage(1);
          }}
          aria-label="Filter by role"
          className={`${inputCls} w-auto`}
        >
          <option value="">All roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_INFO[r].label}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as StatusFilter);
            setPage(1);
          }}
          aria-label="Filter by status"
          className={`${inputCls} w-auto`}
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Joined</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading &&
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    {Array.from({ length: cols }).map((__, j) => (
                      <td key={j} className="px-4 py-4">
                        <div className="h-4 w-24 animate-pulse rounded bg-slate-200" />
                      </td>
                    ))}
                  </tr>
                ))}

              {isError && (
                <tr>
                  <td colSpan={cols} className="px-4 py-12 text-center">
                    <p className="text-sm text-red-700">{getErrorMessage(error)}</p>
                    <button className={`${btnSecondary} mt-4`} onClick={() => refetch()}>
                      Try again
                    </button>
                  </td>
                </tr>
              )}

              {!isLoading && !isError && items.length === 0 && (
                <tr>
                  <td colSpan={cols} className="px-4 py-14 text-center">
                    <div className="mx-auto grid size-12 place-items-center rounded-full bg-slate-100 text-slate-500">
                      <Users className="size-6" />
                    </div>
                    <p className="mt-3 text-sm font-medium">No users found</p>
                    <p className="mt-1 text-sm text-slate-600">Try changing your search or filters.</p>
                  </td>
                </tr>
              )}

              {items.map((u) => {
                const isMe = u.id === me?.id;
                return (
                  <tr key={u.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={clsx(
                            "grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold",
                            u.isActive ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500"
                          )}
                        >
                          {initials(u.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 font-medium">
                            {u.name}
                            {isMe && <Badge tone="indigo">You</Badge>}
                          </p>
                          <p className="truncate text-xs text-slate-500">{u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={ROLE_INFO[u.role].tone}>{ROLE_INFO[u.role].label}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.isActive ? "green" : "slate"}>{u.isActive ? "Active" : "Inactive"}</Badge>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{formatDateTime(u.createdAt)}</td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => setRoleTarget(u)}
                          disabled={isMe}
                          aria-label={`Change role for ${u.name}`}
                          title={isMe ? "You can't change your own role" : "Change role"}
                          className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                        >
                          <UserCog className="size-4" />
                        </button>
                        <button
                          onClick={() => setToggleTarget(u)}
                          disabled={isMe}
                          aria-label={`${u.isActive ? "Deactivate" : "Reactivate"} ${u.name}`}
                          title={isMe ? "You can't change your own status" : u.isActive ? "Deactivate" : "Reactivate"}
                          className={clsx(
                            "rounded-lg p-2 text-slate-500 transition disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent",
                            u.isActive ? "hover:bg-red-50 hover:text-red-700" : "hover:bg-emerald-50 hover:text-emerald-700"
                          )}
                        >
                          {u.isActive ? <UserX className="size-4" /> : <UserCheck className="size-4" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {data && data.meta.total > 0 && (
          <Pagination page={page} limit={LIMIT} total={data.meta.total} onPage={setPage} />
        )}
      </div>

      <UserFormModal open={creating} onClose={() => setCreating(false)} />
      <RoleModal user={roleTarget} onClose={() => setRoleTarget(null)} />

      <Modal
        open={toggleTarget !== null}
        title={toggleTarget?.isActive ? "Deactivate user?" : "Reactivate user?"}
        onClose={() => setToggleTarget(null)}
      >
        <p className="text-sm text-slate-600">
          {toggleTarget?.isActive ? (
            <>
              <span className="font-medium text-slate-900">{toggleTarget?.name}</span> will be signed out and won’t be
              able to log in until you reactivate them. Their history is kept.
            </>
          ) : (
            <>
              <span className="font-medium text-slate-900">{toggleTarget?.name}</span> will be able to sign in again.
            </>
          )}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <button className={btnSecondary} onClick={() => setToggleTarget(null)}>
            Cancel
          </button>
          <button
            className={toggleTarget?.isActive ? btnDanger : btnPrimary}
            disabled={toggleMut.isPending}
            onClick={() => toggleTarget && toggleMut.mutate(toggleTarget)}
          >
            {toggleMut.isPending && <Loader2 className="size-4 animate-spin" />}
            {toggleTarget?.isActive ? "Deactivate" : "Reactivate"}
          </button>
        </div>
      </Modal>
    </div>
  );
}