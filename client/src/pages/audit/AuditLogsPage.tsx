import { Fragment, useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ScrollText } from "lucide-react";
import { listAuditLogs } from "../../api/audit";
import Badge, { type Tone } from "../../components/Badge";
import Pagination from "../../components/Pagination";
import { getErrorMessage } from "../../lib/error";
import { formatDateTime } from "../../lib/format";
import { btnSecondary, inputCls } from "../../lib/ui";
import DiffView, { fieldLabel } from "./DiffView";

const LIMIT = 15;
const ENTITY_TYPES = ["Product", "Order", "User"] as const;
const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

const ACTIONS: Record<string, { label: string; tone: Tone }> = {
  PRODUCT_CREATED: { label: "Product created", tone: "green" },
  PRODUCT_UPDATED: { label: "Product updated", tone: "blue" },
  PRODUCT_ARCHIVED: { label: "Product archived", tone: "red" },
  STOCK_ADJUSTED: { label: "Stock adjusted", tone: "amber" },
  ORDER_CREATED: { label: "Order created", tone: "green" },
  ORDER_STATUS_CHANGED: { label: "Status changed", tone: "indigo" },
  ORDER_CANCELLED: { label: "Order cancelled", tone: "red" },
USER_UPDATED: { label: "User updated", tone: "blue" },
USER_CREATED: { label: "User created", tone: "green" },
USER_PASSWORD_CHANGED: { label: "Password changed", tone: "amber" },
};

export default function AuditLogsPage() {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState("");
  const [entityIdInput, setEntityIdInput] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const idTrimmed = entityIdInput.trim();
  const idValid = OBJECT_ID.test(idTrimmed);

  const params = {
    page,
    limit: LIMIT,
    entityType: entityType || undefined,
    entityId: idValid ? idTrimmed : undefined,
    from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
    to: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
  };

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["audit-logs", params],
    queryFn: () => listAuditLogs(params),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });

  const items = data?.items ?? [];
  const cols = 6;
  const toggle = (id: string) => setExpanded((cur) => (cur === id ? null : id));

  return (
    <div>
      <h1 className="text-2xl font-semibold tracking-tight">Audit logs</h1>
      <p className="mt-1 text-sm text-slate-600">
        A permanent record of who changed what, with the values before and after.
      </p>

      <div className="mt-6 flex flex-wrap items-start gap-3">
        <select
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by entity type"
          className={`${inputCls} w-auto`}
        >
          <option value="">All entities</option>
          {ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <div>
          <input
            value={entityIdInput}
            onChange={(e) => {
              setEntityIdInput(e.target.value);
              setPage(1);
            }}
            placeholder="Entity ID (24 characters)"
            aria-label="Filter by entity ID"
            className={`${inputCls} w-72 font-mono text-xs`}
          />
          {idTrimmed && !idValid && (
            <p className="mt-1 text-xs text-slate-500">Enter the full 24-character ID to filter.</p>
          )}
        </div>

        <label className="flex items-center gap-2 text-sm text-slate-600">
          From
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
            className={`${inputCls} w-auto`}
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          To
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
            className={`${inputCls} w-auto`}
          />
        </label>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">When</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">By</th>
                <th className="px-4 py-3">Changed</th>
                <th className="w-10 px-4 py-3">
                  <span className="sr-only">Details</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {isLoading &&
                Array.from({ length: 8 }).map((_, i) => (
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
                      <ScrollText className="size-6" />
                    </div>
                    <p className="mt-3 text-sm font-medium">No audit entries found</p>
                    <p className="mt-1 text-sm text-slate-600">Try changing your filters.</p>
                  </td>
                </tr>
              )}

              {items.map((l) => {
                const action = ACTIONS[l.action] ?? { label: l.action, tone: "slate" as Tone };
                const open = expanded === l.id;
                return (
                  <Fragment key={l.id}>
                    <tr
                      onClick={() => toggle(l.id)}
                      className="cursor-pointer border-b border-slate-100 hover:bg-slate-50/60"
                    >
                      <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDateTime(l.createdAt)}</td>
                      <td className="px-4 py-3">
                        <Badge tone={action.tone}>{action.label}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium">{l.entityType}</span>{" "}
                        {l.entityType === "Order" ? (
                          <Link
                            to={`/orders/${l.entityId}`}
                            onClick={(e) => e.stopPropagation()}
                            className="font-mono text-xs text-indigo-700 hover:underline"
                          >
                            …{l.entityId.slice(-6)}
                          </Link>
                        ) : (
                          <span className="font-mono text-xs text-slate-500">…{l.entityId.slice(-6)}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span className="capitalize">{l.actorRole}</span>{" "}
                        <span className="font-mono text-xs text-slate-500">…{l.actorId.slice(-6)}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {l.changedFields.slice(0, 3).map((f) => (
                            <span key={f} className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">
                              {fieldLabel(f)}
                            </span>
                          ))}
                          {l.changedFields.length > 3 && (
                            <span className="text-xs text-slate-500">+{l.changedFields.length - 3}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-400">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggle(l.id);
                          }}
                          aria-expanded={open}
                          aria-label={open ? "Hide details" : "Show details"}
                          className="rounded p-1 hover:bg-slate-100 hover:text-slate-700"
                        >
                          {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                        </button>
                      </td>
                    </tr>
                    {open && (
                      <tr className="border-b border-slate-100 bg-slate-50/60">
                        <td colSpan={cols} className="px-4 py-4">
                          <div className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-500">
                            <span>
                              Entity ID <code className="font-mono text-slate-700">{l.entityId}</code>
                            </span>
                            <span>
                              Actor ID <code className="font-mono text-slate-700">{l.actorId}</code>
                            </span>
                            {l.requestId && (
                              <span>
                                Request <code className="font-mono text-slate-700">{l.requestId}</code>
                              </span>
                            )}
                          </div>
                          <DiffView before={l.before} after={l.after} changedFields={l.changedFields} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {data && data.meta.total > 0 && (
          <Pagination page={page} limit={LIMIT} total={data.meta.total} onPage={setPage} />
        )}
      </div>
    </div>
  );
}