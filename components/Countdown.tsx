"use client";

import { useEffect, useState } from "react";

const UNITS = [
  ["Days", 86400],
  ["Hours", 3600],
  ["Minutes", 60],
  ["Seconds", 1],
] as const;

/** Live countdown to `endsAt` (Unix seconds): days, hours, minutes, seconds. */
export function Countdown({ endsAt, label = "Offer ends in" }: { endsAt: number; label?: string }) {
  // null until mounted, so the server HTML and the first client render match.
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const left = now === null ? null : Math.max(0, Math.floor(endsAt - now / 1000));
  if (left === 0) return <p className="countdown-ended">This offer has ended.</p>;

  const endLabel = new Date(endsAt * 1000).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

  return (
    <div className="countdown" role="timer" aria-label={label}>
      <p className="countdown-label">{label}</p>
      <ol>
        {UNITS.map(([name, size], i) => {
          const value = left === null ? null : i === 0 ? Math.floor(left / size) : Math.floor((left % UNITS[i - 1][1]) / size);
          return (
            <li key={name}>
              <b suppressHydrationWarning>{value === null ? "--" : String(value).padStart(2, "0")}</b>
              <span>{name}</span>
            </li>
          );
        })}
      </ol>
      {now !== null && <p className="countdown-end">Ends {endLabel}</p>}
    </div>
  );
}
