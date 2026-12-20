import { useEffect, useState } from "react";

export default function App() {
  const [status, setStatus] = useState("checking...");

  useEffect(() => {
    fetch("/api/v1/health")
      .then((r) => r.json())
      .then((d) => setStatus(d.data.status))
      .catch(() => setStatus("unreachable"));
  }, []);

  return (
    <div className="grid min-h-screen place-items-center">
      <div className="rounded-2xl bg-white p-8 shadow-sm ring-1 ring-slate-200">
        <h1 className="text-2xl font-semibold tracking-tight">Inventory OMS</h1>
        <p className="mt-2 text-sm text-slate-600">API status: {status}</p>
      </div>
    </div>
  );
}
