"use client";

import { useEffect, useState, useCallback } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:4000";

type LangFilter = "all" | "darija" | "italian" | "english" | "french";

type Summary = {
  totalConversations: number;
  completedSessions: number;
  failedSessions: number;
  avgFirstResponseLatencyMs: number;
  p95FirstResponseLatencyMs: number;
  totalOrders: number;
  confirmedOrders: number;
  orderConversionRate: number;
  avgOrderValue: number;
  totalToolCalls: number;
  totalToolErrors: number;
  errorRate: number;
};

type SessionRow = {
  id: string;
  sessionId: string;
  language: string;
  status: string;
  startTime: string;
  endTime: string | null;
  durationMs: number | null;
  customerTurns: number;
  assistantTurns: number;
  firstResponseLatencyMs: number | null;
  toolCalls: number;
  toolErrors: number;
  geminiErrors: number;
  orderCreated: boolean;
  orderConfirmed: boolean;
  orderCancelled: boolean;
  orderTotal: number | null;
  orderItemsCount: number;
  createdAt: string;
};

type LatencyPoint = {
  timestamp: string;
  latencyMs: number;
  language: string;
};

type LangStat = {
  language: string;
  sessions: number;
  avgFirstResponseLatencyMs: number;
  p95FirstResponseLatencyMs: number;
  totalOrders: number;
  confirmedOrders: number;
  orderConversionRate: number;
  avgOrderValue: number;
  toolErrors: number;
  toolCalls: number;
  errorRate: number;
};

type OverTimePoint = {
  timestamp: string;
  conversations: number;
  confirmedOrders: number;
};

export default function AnalyticsPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [latencyOverTime, setLatencyOverTime] = useState<LatencyPoint[]>([]);
  const [byLanguage, setByLanguage] = useState<LangStat[]>([]);
  const [overTime, setOverTime] = useState<OverTimePoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterLang, setFilterLang] = useState<LangFilter>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [dateRange, setDateRange] = useState<{ start: string; end: string }>({
    start: "",
    end: "",
  });

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, sessRes, latRes, langRes, timeRes] = await Promise.all([
        fetch(`${API_BASE}/api/analytics/summary`),
        fetch(
          `${API_BASE}/api/analytics/sessions?${
            new URLSearchParams({
              language: filterLang !== "all" ? filterLang : "",
              status: filterStatus !== "all" ? filterStatus : "",
              startDate: dateRange.start,
              endDate: dateRange.end,
              limit: "50",
            } as { [key: string]: string }
          ).toString()
        }`),
        fetch(`${API_BASE}/api/analytics/latency-over-time`),
        fetch(`${API_BASE}/api/analytics/by-language`),
        fetch(`${API_BASE}/api/analytics/over-time`),
      ]);

      const [sum, sess, lat, lang, time] = await Promise.all([
        sumRes.json(),
        sessRes.json(),
        latRes.json(),
        langRes.json(),
        timeRes.json(),
      ]);

      setSummary(sum);
      setSessions(sess);
      setLatencyOverTime(lat);
      setByLanguage(lang);
      setOverTime(time);
    } catch (err) {
      console.error("Failed to fetch analytics:", err);
    } finally {
      setLoading(false);
    }
  }, [filterLang, filterStatus, dateRange.start, dateRange.end]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  if (loading) {
    return (
      <div className="min-h-screen bg-amber-50 p-6">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-2xl font-bold text-amber-900 mb-6">
            Analytics Dashboard
          </h1>
          <div className="animate-pulse text-amber-600">
            Loading analytics...
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-amber-50 p-6">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold text-amber-900">
              Analytics Dashboard
            </h1>
            <p className="text-amber-600 text-sm">
              Voice assistant conversation metrics and quality insights
            </p>
          </div>
          <div className="flex gap-2">
            <select
              value={filterLang}
              onChange={(e) => setFilterLang(e.target.value as LangFilter)}
              className="bg-white border border-amber-200 text-amber-900 text-sm rounded px-2 py-1"
            >
              <option value="all">All Languages</option>
              <option value="darija">Algerian Darija</option>
              <option value="italian">Italian</option>
              <option value="english">English</option>
              <option value="french">French</option>
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="bg-white border border-amber-200 text-amber-900 text-sm rounded px-2 py-1"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="disconnected">Disconnected</option>
            </select>
            <input
              type="date"
              value={dateRange.start}
              onChange={(e) =>
                setDateRange({ ...dateRange, start: e.target.value })
              }
              className="bg-white border border-amber-200 text-amber-900 text-sm rounded px-2 py-1"
            />
            <input
              type="date"
              value={dateRange.end}
              onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
              className="bg-white border border-amber-200 text-amber-900 text-sm rounded px-2 py-1"
            />
            <button
              onClick={fetchAnalytics}
              className="bg-amber-900 hover:bg-amber-800 text-white text-sm px-3 py-1 rounded"
            >
              Refresh
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <KpiCard
            title="Total Conversations"
            value={summary?.totalConversations ?? 0}
            subtitle="Sessions started"
            color="amber"
          />
          <KpiCard
            title="Avg First Response"
            value={`${summary?.avgFirstResponseLatencyMs ?? 0} ms`}
            subtitle="Customer → Assistant"
            color="emerald"
          />
          <KpiCard
            title="P95 Latency"
            value={`${summary?.p95FirstResponseLatencyMs ?? 0} ms`}
            subtitle="95th percentile"
            color="rose"
          />
          <KpiCard
            title="Order Conversion"
            value={`${summary?.orderConversionRate ?? 0}%`}
            subtitle="Confirmed / Created"
            color="emerald"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          {/* Avg Order Value */}
          <div className="bg-white border border-amber-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-amber-900 mb-2">
              Average Order Value
            </h3>
            <div className="text-2xl font-bold text-amber-900">
              €{(summary?.avgOrderValue ?? 0).toFixed(2)}
            </div>
          </div>

          {/* Error Rate */}
          <div className="bg-white border border-amber-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-amber-900 mb-2">
              Tool Error Rate
            </h3>
            <div className="text-2xl font-bold text-amber-900">
              {summary?.errorRate ?? 0}%
            </div>
            <p className="text-xs text-amber-500 mt-1">
              {summary?.totalToolErrors ?? 0} errors /{" "}
              {summary?.totalToolCalls ?? 0} calls
            </p>
          </div>

          {/* Failed Sessions */}
          <div className="bg-white border border-amber-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-amber-900 mb-2">
              Failed / Disconnected
            </h3>
            <div className="text-2xl font-bold text-amber-900">
              {summary?.failedSessions ?? 0}
            </div>
          </div>
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <div className="bg-white border border-amber-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-amber-900 mb-4">
              First Response Latency Over Time
            </h3>
            <div className="h-64">
              <LatencyChart points={latencyOverTime} />
            </div>
          </div>
          <div className="bg-white border border-amber-200 rounded-xl p-5">
            <h3 className="text-sm font-semibold text-amber-900 mb-4">
              Conversations & Confirmed Orders
            </h3>
            <div className="h-64">
              <OverTimeChart points={overTime} />
            </div>
          </div>
        </div>

        {/* Performance by Language */}
        <div className="bg-white border border-amber-200 rounded-xl p-5 mb-6">
          <h3 className="text-sm font-semibold text-amber-900 mb-4">
            Performance by Language
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-amber-600 border-b border-amber-200">
                  <th className="text-left pb-2">Language</th>
                  <th className="text-right pb-2">Sessions</th>
                  <th className="text-right pb-2">Avg Latency (ms)</th>
                  <th className="text-right pb-2">P95 Latency (ms)</th>
                  <th className="text-right pb-2">Conv. Rate</th>
                  <th className="text-right pb-2">Avg Order</th>
                  <th className="text-right pb-2">Error Rate</th>
                </tr>
              </thead>
              <tbody>
                {byLanguage.map((stat) => (
                  <tr key={stat.language} className="border-b border-amber-100">
                    <td className="py-2 text-amber-900 font-medium">
                      {stat.language}
                    </td>
                    <td className="py-2 text-right">{stat.sessions}</td>
                    <td className="py-2 text-right">
                      {stat.avgFirstResponseLatencyMs.toFixed(1)}
                    </td>
                    <td className="py-2 text-right">
                      {stat.p95FirstResponseLatencyMs.toFixed(1)}
                    </td>
                    <td className="py-2 text-right">
                      {stat.orderConversionRate}%
                    </td>
                    <td className="py-2 text-right">
                      €{stat.avgOrderValue.toFixed(2)}
                    </td>
                    <td className="py-2 text-right">{stat.errorRate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Recent Sessions Table */}
        <div className="bg-white border border-amber-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-amber-900 mb-4">
            Recent Sessions
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-amber-600 border-b border-amber-200">
                  <th className="text-left pb-2">Time</th>
                  <th className="text-left pb-2">Language</th>
                  <th className="text-left pb-2">Status</th>
                  <th className="text-right pb-2">Duration (ms)</th>
                  <th className="text-right pb-2">Turns</th>
                  <th className="text-right pb-2">Latency (ms)</th>
                  <th className="text-right pb-2">Order</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => (
                  <tr key={s.id} className="border-b border-amber-100">
                    <td className="py-2 text-amber-900 text-xs">
                      {new Date(s.startTime).toLocaleString()}
                    </td>
                    <td className="py-2 text-amber-700 text-xs">
                      {s.language}
                    </td>
                    <td className="py-2 text-xs">
                      <span
                        className={`px-1.5 py-0.5 rounded text-xs ${
                          s.status === "completed"
                            ? "bg-emerald-100 text-emerald-700"
                            : s.status === "failed" ||
                              s.status === "disconnected"
                            ? "bg-rose-100 text-rose-700"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="py-2 text-right text-xs">
                      {s.durationMs ?? "—"}
                    </td>
                    <td className="py-2 text-right text-xs">
                      {s.customerTurns + s.assistantTurns}
                    </td>
                    <td className="py-2 text-right text-xs">
                      {s.firstResponseLatencyMs ??
                        "—"}
                    </td>
                    <td className="py-2 text-right text-xs">
                      {s.orderConfirmed ? "Confirmed" : s.orderCreated ? "Draft" : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  title,
  value,
  subtitle,
  color,
}: {
  title: string;
  value: string | number;
  subtitle: string;
  color: "amber" | "emerald" | "rose";
}) {
  const colorMap: Record<string, string> = {
    amber: "bg-amber-50 border-amber-200 text-amber-900",
    emerald: "bg-emerald-50 border-emerald-200 text-emerald-900",
    rose: "bg-rose-50 border-rose-200 text-rose-900",
  };
  return (
    <div className={`bg-white border rounded-xl p-4 ${colorMap[color]}`}>
      <h3 className="text-xs font-semibold opacity-70 mb-1">{title}</h3>
      <div className="text-2xl font-bold">{value}</div>
      <p className="text-xs opacity-60 mt-1">{subtitle}</p>
    </div>
  );
}

function LatencyChart({ points }: { points: LatencyPoint[] }) {
  if (points.length === 0) {
    return <div className="h-full flex items-center justify-center text-amber-400 text-sm">No data</div>;
  }

  const maxLatency = Math.max(...points.map((p) => p.latencyMs), 1);
  const barHeight = (h: number) => Math.max(4, (h / maxLatency) * 100);

  return (
    <div className="flex items-end justify-between h-full gap-2">
      {points.map((p, i) => (
        <div
          key={i}
          className="flex flex-col items-center gap-1"
          title={`${new Date(p.timestamp).toLocaleString()}: ${p.latencyMs.toFixed(0)}ms (${p.language})`}
        >
          <div
            className="w-full bg-amber-200 rounded-t"
            style={{ height: `${barHeight(p.latencyMs)}%` }}
          />
          <span className="text-[10px] text-amber-500">
            {p.latencyMs.toFixed(0)}
          </span>
        </div>
      ))}
    </div>
  );
}

function OverTimeChart({ points }: { points: OverTimePoint[] }) {
  if (points.length === 0) {
    return <div className="h-full flex items-center justify-center text-amber-400 text-sm">No data</div>;
  }

  const maxConv = Math.max(...points.map((p) => p.conversations), 1);

  return (
    <div className="flex items-end justify-between h-full gap-2">
      {points.map((p, i) => (
        <div
          key={i}
          className="flex flex-col items-center gap-1"
          title={`${new Date(p.timestamp).toLocaleDateString()}: ${p.conversations} conversations, ${p.confirmedOrders} confirmed`}
        >
          <div
            className="w-full bg-amber-200 rounded-t"
            style={{ height: `${(p.conversations / maxConv) * 100}%` }}
          />
          <span className="text-[10px] text-amber-500">
            {p.conversations}
          </span>
        </div>
      ))}
    </div>
  );
}
