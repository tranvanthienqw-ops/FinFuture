"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Prediction = { title: string; message: string; category: string; averageAmount: number };

export default function SmartDetectionTracker() {
  const router = useRouter();
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let startedAt = 0;
    let sent = sessionStorage.getItem("ff_smart_detection_checked") === "1";

    const stop = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    const check = async () => {
      if (sent || document.visibilityState !== "visible") return;
      sent = true;
      sessionStorage.setItem("ff_smart_detection_checked", "1");
      const visibleSeconds = Math.max(8, Math.round((Date.now() - startedAt) / 1000));
      try {
        const response = await fetch("/api/smart-detection/activity", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visibleSeconds })
        });
        const data = await response.json();
        if (response.ok && data.prompted && data.prediction) setPrediction(data.prediction);
      } catch {
        // Retry in a later app session.
      }
    };
    const start = () => {
      if (sent || timer || document.visibilityState !== "visible") return;
      startedAt = Date.now();
      timer = setTimeout(() => { timer = null; void check(); }, 10000);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") start();
      else stop();
    };

    document.addEventListener("visibilitychange", onVisibility);
    start();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  async function dismiss() {
    setBusy(true);
    try {
      await fetch("/api/smart-detection/feedback", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer: "no" })
      });
    } finally {
      setPrediction(null);
      setBusy(false);
    }
  }

  if (!prediction) return null;
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="ff-smart-title">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-indigo-100 text-xl dark:bg-indigo-950">✦</div>
          <div><p className="text-xs font-bold tracking-wider text-indigo-600">FINFUTURE AI</p><h2 id="ff-smart-title" className="text-lg font-bold text-slate-900 dark:text-white">{prediction.title}</h2></div>
        </div>
        <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">{prediction.message}</p>
        <p className="mt-3 text-xs text-slate-500">Danh mục có thể liên quan: {prediction.category}</p>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button type="button" onClick={() => router.push("/smart-detection")} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white">Có, kiểm tra</button>
          <button type="button" onClick={() => void dismiss()} disabled={busy} className="rounded-xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">Không phải</button>
        </div>
      </section>
    </div>
  );
}
