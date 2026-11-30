import type { ReactElement } from "react";

export function App(): ReactElement {
  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex items-center justify-center">
      <div className="rounded-xl border border-slate-200 bg-white px-6 py-5 shadow-sm">
        <h1 className="text-lg font-semibold">catchem — Nuzlocke Tracker</h1>
        <p className="text-sm text-slate-500 mt-1">App scaffold ready.</p>
      </div>
    </div>
  );
}
