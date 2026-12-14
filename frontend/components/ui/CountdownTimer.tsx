"use client";
import { useState } from "react";
import { useNow } from "@/lib/client-hooks";

interface CountdownTimerProps {
  /** Target date as ISO string or Date */
  targetDate?: string | Date;
  /** Or specify hours from now */
  hoursFromNow?: number;
  /** Visual variant: 'dark' = white text (for dark bg), 'light' = dark text (for light bg) */
  variant?: 'dark' | 'light';
}

interface TimeLeft {
  hours: number;
  minutes: number;
  seconds: number;
}

export default function CountdownTimer({ targetDate, hoursFromNow = 12, variant = 'dark' }: CountdownTimerProps) {
  // The relative target is fixed when the timer first renders in the browser
  // (the initializer runs again on the client, so it uses the client's clock).
  const [relativeTarget] = useState(() => Date.now() + hoursFromNow * 60 * 60 * 1000);
  const targetTime = targetDate ? new Date(targetDate).getTime() : relativeTarget;

  // Null until hydrated, then ticks every second.
  const now = useNow(1000);
  const isMounted = now !== null;

  const diff = now === null ? 0 : Math.max(0, targetTime - now);
  const timeLeft: TimeLeft = {
    hours: Math.floor(diff / (1000 * 60 * 60)),
    minutes: Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60)),
    seconds: Math.floor((diff % (1000 * 60)) / 1000),
  };

  if (!isMounted) {
    // Return a stable initial render (e.g., zeroes) to match server if needed, 
    // or nothing if layout shift is acceptable. 
    // Matching the structure but with placeholders is best for CLS.
    return (
      <div className="flex items-center gap-1 opacity-0">
        <TimeBlock value="00" label="Hrs" variant={variant} />
        <span className={`font-bold text-lg ${variant === 'light' ? 'text-slate-800' : 'text-white'}`}>:</span>
        <TimeBlock value="00" label="Min" variant={variant} />
        <span className={`font-bold text-lg ${variant === 'light' ? 'text-slate-800' : 'text-white'}`}>:</span>
        <TimeBlock value="00" label="Sec" variant={variant} />
      </div>
    );
  }

  const pad = (n: number) => n.toString().padStart(2, "0");

  return (
    <div className="flex items-center gap-1">
      <TimeBlock value={pad(timeLeft.hours)} label="Hrs" variant={variant} />
      <span className={`font-bold text-lg animate-pulse ${variant === 'light' ? 'text-slate-800' : 'text-white'}`}>:</span>
      <TimeBlock value={pad(timeLeft.minutes)} label="Min" variant={variant} />
      <span className={`font-bold text-lg animate-pulse ${variant === 'light' ? 'text-slate-800' : 'text-white'}`}>:</span>
      <TimeBlock value={pad(timeLeft.seconds)} label="Sec" variant={variant} />
    </div>
  );
}

function TimeBlock({ value, label, variant = 'dark' }: { value: string; label: string; variant?: 'dark' | 'light' }) {
  const isDark = variant === 'dark';
  return (
    <div className="flex flex-col items-center">
      <span className={`font-bold text-lg sm:text-xl px-2.5 py-1 rounded-lg min-w-[44px] text-center tabular-nums ${
        isDark 
          ? 'bg-white/20 backdrop-blur-sm text-white' 
          : 'bg-slate-900 text-white'
      }`}>
        {value}
      </span>
      <span className={`text-[10px] mt-1 uppercase tracking-wider font-medium ${
        isDark ? 'text-white/70' : 'text-slate-500'
      }`}>{label}</span>
    </div>
  );
}

