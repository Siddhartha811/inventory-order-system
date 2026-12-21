import { formatPaise } from "../../lib/format";

export function fieldLabel(key: string): string {
  const spaced = key
    .replace(/Paise$/, "")
    .replace(/([A-Z])/g, " $1")
    .toLowerCase()
    .trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function formatValue(key: string, value: unknown): string {
  if (value === undefined || value === null || value === "") return "—";
  if (typeof value === "number" && key.endsWith("Paise")) return formatPaise(value);
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

interface DiffViewProps {
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  changedFields: string[];
}

export default function DiffView({ before, after, changedFields }: DiffViewProps) {
  const isCreate = before === null;
  const keys = changedFields.length > 0 ? changedFields : Object.keys(after ?? before ?? {});

  if (keys.length === 0) {
    return <p className="text-sm text-slate-600">No field changes recorded.</p>;
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
          <tr>
            <th className="w-1/4 px-3 py-2">Field</th>
            {!isCreate && <th className="px-3 py-2">Before</th>}
            <th className="px-3 py-2">{isCreate ? "Value" : "After"}</th>
          </tr>
        </thead>
        <tbody>
          {keys.map((k) => (
            <tr key={k} className="border-t border-slate-100 align-top">
              <td className="px-3 py-2 font-medium text-slate-700">{fieldLabel(k)}</td>
              {!isCreate && (
                <td className="bg-red-50/60 px-3 py-2">
                  <pre className="whitespace-pre-wrap break-words font-sans text-red-800">
                    {formatValue(k, before?.[k])}
                  </pre>
                </td>
              )}
              <td className={isCreate ? "px-3 py-2" : "bg-emerald-50/60 px-3 py-2"}>
                <pre
                  className={
                    isCreate
                      ? "whitespace-pre-wrap break-words font-sans text-slate-800"
                      : "whitespace-pre-wrap break-words font-sans text-emerald-800"
                  }
                >
                  {formatValue(k, after?.[k])}
                </pre>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}