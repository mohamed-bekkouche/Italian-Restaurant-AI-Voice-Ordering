"use client";

export function ConnectionStatus({ status }: { status: string }) {
  const labels: Record<string, string> = {
    idle: "Idle",
    connecting: "Connecting...",
    connected: "Connected",
    disconnected: "Disconnected",
    error: "Error",
  };
  const colors: Record<string, string> = {
    idle: "text-amber-600",
    connecting: "text-amber-500 animate-pulse",
    connected: "text-emerald-600",
    disconnected: "text-amber-600",
    error: "text-rose-600",
  };
  const dots: Record<string, string> = {
    idle: "bg-amber-400",
    connecting: "bg-amber-400 animate-pulse",
    connected: "bg-emerald-500",
    disconnected: "bg-amber-400",
    error: "bg-rose-500",
  };
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-amber-200 bg-amber-50 text-xs font-semibold">
      <span
        className={`w-2 h-2 rounded-full ${colors[status] || colors.idle} ${dots[status] || dots.idle}`}
      />
      <span>{labels[status] || status}</span>
    </div>
  );
}
