// Settings card: days without a touch before a deal is quiet, per stage, for
// both books (spec 2026-12-10 pipeline quiet limits). Saves into the
// priority_rules setting and keeps its other keys. Blank = never quiet.
import { useEffect, useState } from "react";
import { supabase, isDemoMode } from "../lib/supabase";
import { DEFAULT_RULES } from "../lib/priorityQueue";
import { refreshPriorityQueue } from "../lib/usePriorityQueue";
import Button from "./ui/Button";

const BOOKS = [
  [
    "Bayway",
    [
      "New Lead",
      "Attempted",
      "Contacted/Working",
      "Application/Estimate Sent",
      "Application Received",
      "Pre-Approved",
      "Disclosed",
      "Processing",
      "Clear to Close",
      "Nurture / Credit Repair",
    ],
  ],
  [
    "MPG",
    [
      "Not Contacted",
      "Initial Lead Follow Up",
      "Open",
      "Submitted",
      "Approved",
    ],
  ],
];
const DEFAULTS = DEFAULT_RULES.quiet_days_by_stage;
const toForm = (map) =>
  Object.fromEntries(
    Object.keys(DEFAULTS).map((s) => [
      s,
      map?.[s] === null ? "" : String(map?.[s] ?? DEFAULTS[s]),
    ]),
  );
// Blank = never quiet (null). Returns { map } or { bad: stage } for a non-numeric box.
function fromForm(form) {
  const map = {};
  for (const [s, v] of Object.entries(form)) {
    const text = String(v).trim();
    if (text === "") {
      map[s] = null;
      continue;
    }
    const n = Number(text);
    if (!Number.isFinite(n)) return { bad: s };
    map[s] = Math.max(0, Math.round(n));
  }
  return { map };
}

export default function QuietLimits() {
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(() => toForm(DEFAULTS));
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isDemoMode) return undefined;
    let live = true;
    Promise.resolve(
      supabase
        .from("settings")
        .select("value")
        .eq("key", "priority_rules")
        .maybeSingle(),
    ).then(({ data, error }) => {
      if (!live) return;
      if (error) return setStatus(`Could not load: ${error.message}`);
      setSaved(data?.value || {});
      setForm(toForm(data?.value?.quiet_days_by_stage));
    });
    return () => {
      live = false;
    };
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await doSave();
    } finally {
      setSaving(false);
    }
  };

  const doSave = async () => {
    if (isDemoMode) return setStatus("Not saved: demo mode");
    if (!saved) return setStatus("Still loading the saved rules");
    const { map, bad } = fromForm(form);
    if (bad)
      return setStatus(`Not saved: ${bad} needs a number of days or a blank`);
    // Re-read just before writing so a key saved elsewhere since load is kept.
    const fresh = await supabase
      .from("settings")
      .select("value")
      .eq("key", "priority_rules")
      .maybeSingle();
    if (fresh.error) return setStatus(`Not saved: ${fresh.error.message}`);
    const value = { ...(fresh.data?.value || saved), quiet_days_by_stage: map };
    const { error } = await supabase
      .from("settings")
      .upsert({ key: "priority_rules", value }, { onConflict: "key" });
    setStatus(error ? `Not saved: ${error.message}` : "Saved");
    if (!error) {
      setSaved(value);
      refreshPriorityQueue().catch(() => {});
    }
  };

  return (
    <section className="mt-4 max-w-xl rounded-card border border-line bg-panel p-5 text-body">
      <h3 className="text-ui font-semibold">Quiet limits</h3>
      <p className="mt-1 text-muted">
        Days without a touch before a deal turns red and joins Going quiet.
        Leave a box blank for never.
      </p>
      {BOOKS.map(([book, stages]) => (
        <div key={book} className="mt-4">
          <div className="text-micro font-semibold uppercase tracking-[.5px] text-dim">
            {book}
          </div>
          {stages.map((s) => (
            <label
              key={s}
              className="mt-2 flex items-center justify-between gap-3 text-body"
            >
              <span>{s}</span>
              <span className="flex items-center gap-1.5 text-muted">
                <input
                  aria-label={`${s}: days without a touch`}
                  data-stage={s}
                  inputMode="numeric"
                  value={form[s]}
                  onChange={(e) => {
                    setStatus(null);
                    setForm((f) => ({ ...f, [s]: e.target.value }));
                  }}
                  className="num w-16 rounded-lg border border-line2 bg-panel px-2 py-1.5 text-right"
                />
                days
              </span>
            </label>
          ))}
        </div>
      ))}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button onClick={save} disabled={!saved || saving}>
          Save limits
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            setStatus(null);
            setForm(toForm(DEFAULTS));
          }}
        >
          Reset to defaults
        </Button>
        {status && <span className="text-caption text-dim">{status}</span>}
      </div>
    </section>
  );
}
