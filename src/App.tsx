import { useEffect, useMemo, useRef, useState } from "react";

type TxType = "income" | "expense";
type Role = "viewer" | "admin";
type View = "dashboard" | "transactions" | "insights";

type Transaction = {
  id: string;
  date: string;
  description: string;
  category: string;
  amount: number;
  type: TxType;
  merchant?: string;
};

const CATEGORIES = [
  "Salary",
  "Freelance",
  "Investments",
  "Food & Dining",
  "Transport",
  "Housing",
  "Utilities",
  "Healthcare",
  "Entertainment",
  "Shopping",
  "Education",
  "Travel",
] as const;



const SAMPLE_TXS: Transaction[] = [];

const fmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

function useLocalStorage<T>(key: string, initial: T) {
  const [state, setState] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {}
  }, [key, state]);
  return [state, setState] as const;
}

function formatDate(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function monthKey(iso: string) {
  const d = new Date(iso + "T00:00:00");
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function idb() {
  return Math.random().toString(36).slice(2, 9);
}

const palette = ["#6366f1", "#06b6d4", "#f59e0b", "#ef4444", "#10b981", "#8b5cf6", "#ec4899", "#14b8a6"];

function stringToColor(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % palette.length;
  return palette[h];
}

export default function App() {
  if (typeof window !== "undefined" && !localStorage.getItem("fin-reset-v2")) {
    localStorage.removeItem("fin-txs");
    localStorage.setItem("fin-reset-v2", "1");
  }

  const [dark, setDark] = useLocalStorage<boolean>("fin-dark", true);
  const [role, setRole] = useLocalStorage<Role>("fin-role", "viewer");
  const [txs, setTxs] = useLocalStorage<Transaction[]>("fin-txs", SAMPLE_TXS);

  const [query, setQuery] = useState("");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | TxType>("all");
  const [sortBy, setSortBy] = useState<"date" | "amount">("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [monthFilter, setMonthFilter] = useState<string>("all");
  const [showAdd, setShowAdd] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<View>("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      }
      if (e.key === "/") {
        const t = e.target as HTMLElement;
        if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const months = useMemo(() => {
    const set = new Set(txs.map((t) => monthKey(t.date)));
    return Array.from(set).sort();
  }, [txs]);

  const filtered = useMemo(() => {
    let out = txs.slice();
    if (query.trim()) {
      const q = query.toLowerCase();
      out = out.filter(
        (t) =>
          t.description.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          (t.merchant || "").toLowerCase().includes(q)
      );
    }
    if (catFilter !== "all") out = out.filter((t) => t.category === catFilter);
    if (typeFilter !== "all") out = out.filter((t) => t.type === typeFilter);
    if (monthFilter !== "all") out = out.filter((t) => monthKey(t.date) === monthFilter);
    out.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "date") cmp = a.date.localeCompare(b.date);
      else cmp = a.amount - b.amount;
      return sortDir === "asc" ? cmp : -cmp;
    });
    return out;
  }, [txs, query, catFilter, typeFilter, monthFilter, sortBy, sortDir]);

  const totals = useMemo(() => {
    const income = txs.filter((t) => t.type === "income").reduce((s, t) => s + t.amount, 0);
    const expenses = txs.filter((t) => t.type === "expense").reduce((s, t) => s + t.amount, 0);
    const balance = income - expenses;
    return { income, expenses, balance };
  }, [txs]);

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    txs.forEach((t) => {
      if (t.type === "expense") {
        map.set(t.category, (map.get(t.category) || 0) + t.amount);
      }
    });
    return Array.from(map.entries())
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [txs]);

  const monthlySeries = useMemo(() => {
    const map = new Map<string, { income: number; expense: number; balance: number }>();
    const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    sorted.forEach((t) => {
      const k = monthKey(t.date);
      const cur = map.get(k) || { income: 0, expense: 0, balance: 0 };
      if (t.type === "income") {
        cur.income += t.amount;
        running += t.amount;
      } else {
        cur.expense += t.amount;
        running -= t.amount;
      }
      cur.balance = running;
      map.set(k, cur);
    });
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, v]) => ({ month, ...v }));
  }, [txs]);

  const highestCategory = byCategory[0];
  const lastTwo = monthlySeries.slice(-2);
  const mom = lastTwo.length === 2 ? ((lastTwo[1].expense - lastTwo[0].expense) / Math.max(1, lastTwo[0].expense)) * 100 : 0;

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 1800);
  }

  function addTx(tx: Omit<Transaction, "id">) {
    const newTx: Transaction = { ...tx, id: idb() };
    setTxs((p) => [newTx, ...p]);
    showToast("Transaction added");
  }

  function updateTx(tx: Transaction) {
    setTxs((p) => p.map((x) => (x.id === tx.id ? tx : x)));
    showToast("Transaction updated");
  }

  function deleteTx(id: string) {
    setTxs((p) => p.filter((x) => x.id !== id));
    showToast("Transaction deleted");
  }

  function exportCSV() {
    const header = ["id", "date", "description", "category", "type", "amount", "merchant"];
    const rows = txs.map((t) =>
      [t.id, t.date, t.description, t.category, t.type, t.amount.toFixed(2), t.merchant || ""]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(",")
    );
    const csv = [header.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "transactions.csv";
    a.click();
    URL.revokeObjectURL(url);
    showToast("Exported CSV");
  }

  const navItems: { view: View; label: string; icon: React.ReactNode }[] = [
    {
      view: "dashboard",
      label: "Dashboard",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <rect x="3" y="3" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      ),
    },
    {
      view: "transactions",
      label: "Transactions",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path d="M4 6h16M4 10h10M4 14h7M4 18h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      view: "insights",
      label: "Insights",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
          <path d="M12 8v4l3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      ),
    },
  ];

  const pageTitle: Record<View, { title: string; sub: string }> = {
    dashboard: { title: "Dashboard", sub: "Overview of your finances" },
    transactions: { title: "Transactions", sub: "All your financial activity" },
    insights: { title: "Insights", sub: "Patterns and observations" },
  };

  const D = dark;

  return (
    <div style={{ minHeight: "100vh", display: "flex", width: "100%", background: D ? "#0b0f14" : "#f0f2f8", color: D ? "#f4f4f5" : "#18181b", fontFamily: "system-ui, -apple-system, sans-serif" }}>

      {sidebarOpen && (
        <div
          style={{ position: "fixed", inset: 0, zIndex: 30, background: "rgba(0,0,0,0.5)" }}
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside style={{
        position: "fixed",
        left: 0,
        top: 0,
        zIndex: 40,
        height: "100%",
        width: 240,
        display: "flex",
        flexDirection: "column",
        borderRight: `1px solid ${D ? "#27272a" : "#e5e7eb"}`,
        background: D ? "#0d1117" : "#ffffff",
        transform: sidebarOpen ? "translateX(0)" : undefined,
        transition: "transform 0.3s",
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "24px 20px 20px" }}>
          <div style={{ position: "relative", flexShrink: 0 }}>
            <div style={{ position: "absolute", inset: -4, borderRadius: 14, background: "linear-gradient(135deg,#6366f1,#06b6d4)", opacity: 0.7, filter: "blur(4px)" }} />
            <div style={{ position: "relative", width: 40, height: 40, borderRadius: 12, background: D ? "#030712" : "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" style={{ color: "#818cf8" }}>
                <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h13A2.5 2.5 0 0 1 21 7.5v9A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5v-9Z" stroke="currentColor" strokeWidth="1.5" />
                <path d="M7 9h10M7 13h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, letterSpacing: 0.3, color: D ? "#f4f4f5" : "#18181b" }}>zorvyn</div>
            <div style={{ fontSize: 11, marginTop: -2, color: D ? "#71717a" : "#a1a1aa" }}>Finance Dashboard</div>
          </div>
        </div>

        <nav style={{ flex: 1, padding: "0 12px", display: "flex", flexDirection: "column", gap: 4 }}>
          {navItems.map(({ view, label, icon }) => {
            const active = activeView === view;
            return (
              <button
                key={view}
                onClick={() => { setActiveView(view); setSidebarOpen(false); }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  width: "100%",
                  padding: "10px 12px",
                  borderRadius: 12,
                  border: "none",
                  cursor: "pointer",
                  fontSize: 14,
                  fontWeight: 500,
                  textAlign: "left",
                  transition: "all 0.15s",
                  background: active ? "linear-gradient(90deg,#6366f1,#06b6d4)" : "transparent",
                  color: active ? "#ffffff" : D ? "#a1a1aa" : "#71717a",
                  boxShadow: active ? "0 4px 12px rgba(99,102,241,0.25)" : "none",
                }}
                onMouseEnter={(e) => {
                  if (!active) {
                    (e.currentTarget as HTMLButtonElement).style.background = D ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.05)";
                    (e.currentTarget as HTMLButtonElement).style.color = D ? "#f4f4f5" : "#18181b";
                  }
                }}
                onMouseLeave={(e) => {
                  if (!active) {
                    (e.currentTarget as HTMLButtonElement).style.background = "transparent";
                    (e.currentTarget as HTMLButtonElement).style.color = D ? "#a1a1aa" : "#71717a";
                  }
                }}
              >
                <span style={{ color: active ? "#fff" : D ? "#71717a" : "#9ca3af", display: "flex" }}>{icon}</span>
                {label}
                {active && <span style={{ marginLeft: "auto", width: 6, height: 6, borderRadius: "50%", background: "rgba(255,255,255,0.7)" }} />}
              </button>
            );
          })}
        </nav>

        <div style={{ margin: "0 12px 20px", borderRadius: 14, border: `1px solid ${D ? "#27272a" : "#e5e7eb"}`, background: D ? "rgba(24,24,27,0.5)" : "#f9fafb", padding: 12 }}>
          <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: 1.5, color: D ? "#71717a" : "#9ca3af", marginBottom: 8 }}>Role</div>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            style={{ width: "100%", borderRadius: 8, border: `1px solid ${D ? "#3f3f46" : "#e5e7eb"}`, padding: "6px 8px", fontSize: 12, outline: "none", background: D ? "#27272a" : "#ffffff", color: D ? "#e4e4e7" : "#374151", cursor: "pointer" }}
          >
            <option value="viewer">Viewer</option>
            <option value="admin">Admin</option>
          </select>
          <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: D ? "#71717a" : "#9ca3af" }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: role === "admin" ? "#34d399" : "#fbbf24", flexShrink: 0 }} />
            {role === "admin" ? "Can edit & add" : "Read-only mode"}
          </div>
        </div>
      </aside>

      <div style={{ display: "flex", minHeight: "100vh", width: "100%", flexDirection: "column", paddingLeft: 240 }}>
        <header style={{
          position: "sticky",
          top: 0,
          zIndex: 30,
          display: "flex",
          height: 56,
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: `1px solid ${D ? "#27272a" : "#e5e7eb"}`,
          padding: "0 24px",
          background: D ? "rgba(13,17,23,0.92)" : "rgba(255,255,255,0.92)",
          backdropFilter: "blur(16px)",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              onClick={() => setSidebarOpen(true)}
              style={{ width: 32, height: 32, borderRadius: 8, border: `1px solid ${D ? "#27272a" : "#e5e7eb"}`, background: "transparent", cursor: "pointer", display: "none", alignItems: "center", justifyContent: "center", color: D ? "#a1a1aa" : "#6b7280" }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
            </button>
            <div>
              <div style={{ fontSize: 14, fontWeight: 600, color: D ? "#f4f4f5" : "#18181b" }}>{pageTitle[activeView].title}</div>
              <div style={{ fontSize: 11, color: D ? "#71717a" : "#9ca3af" }}>{pageTitle[activeView].sub}</div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, borderRadius: 12, border: `1px solid ${D ? "#27272a" : "#e5e7eb"}`, padding: "6px 10px", background: D ? "rgba(24,24,27,0.6)" : "#ffffff" }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ opacity: 0.5, color: D ? "#a1a1aa" : "#6b7280" }}><path d="M21 21l-4.3-4.3M10 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search… (/ or ⌘K)"
                style={{ width: 176, background: "transparent", border: "none", outline: "none", fontSize: 12, color: D ? "#e4e4e7" : "#374151" }}
              />
              {query && <button onClick={() => setQuery("")} style={{ fontSize: 11, opacity: 0.5, cursor: "pointer", background: "none", border: "none", color: "inherit" }}>✕</button>}
            </div>

            <button
              onClick={() => setDark((d) => !d)}
              title={dark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                border: `1px solid ${D ? "#3f3f46" : "#e5e7eb"}`,
                background: D ? "#1c1c1e" : "#ffffff",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: D ? "#facc15" : "#f59e0b",
                transition: "all 0.2s",
                boxShadow: D ? "none" : "0 1px 3px rgba(0,0,0,0.08)",
              }}
            >
              {D ? (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="12" cy="12" r="4.5" />
                  <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" style={{ color: "#6366f1" }}>
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              )}
            </button>

            <button
              onClick={exportCSV}
              style={{ height: 36, display: "flex", alignItems: "center", gap: 6, borderRadius: 10, border: `1px solid ${D ? "#27272a" : "#e5e7eb"}`, padding: "0 12px", fontSize: 12, fontWeight: 500, cursor: "pointer", background: D ? "rgba(24,24,27,0.6)" : "#ffffff", color: D ? "#a1a1aa" : "#6b7280", transition: "all 0.15s" }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
              Export
            </button>

            {role === "admin" && (
              <button
                onClick={() => setShowAdd(true)}
                style={{ height: 36, borderRadius: 10, background: "linear-gradient(90deg,#6366f1,#06b6d4)", padding: "0 14px", fontSize: 12, fontWeight: 600, color: "#fff", border: "none", cursor: "pointer", boxShadow: "0 4px 12px rgba(99,102,241,0.3)", transition: "filter 0.15s" }}
              >
                + New
              </button>
            )}
          </div>
        </header>

        <main style={{ flex: 1, padding: 24 }}>
          {activeView === "dashboard" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 16 }}>
                <SummaryCard title="Total Balance" value={fmt.format(totals.balance)} dark={D} subtitle="Across all accounts" icon="balance" />
                <SummaryCard title="Total Income" value={fmt.format(totals.income)} dark={D} subtitle="This period" icon="income" />
                <SummaryCard title="Total Expenses" value={fmt.format(totals.expenses)} dark={D} subtitle="This period" icon="expense" />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 16 }}>
                <Card dark={D}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: D ? "#f4f4f5" : "#18181b" }}>Balance Trend</div>
                      <div style={{ fontSize: 12, marginTop: 2, color: D ? "#71717a" : "#9ca3af" }}>Monthly running balance</div>
                    </div>
                    <div style={{ display: "flex", gap: 12, fontSize: 12, color: D ? "#a1a1aa" : "#6b7280" }}>
                      <LegendDot color="#6366f1" label="Balance" />
                      <LegendDot color="#06b6d4" label="Income" />
                      <LegendDot color="#f43f5e" label="Expense" />
                    </div>
                  </div>
                  <TrendChart data={monthlySeries} dark={D} />
                </Card>

                <Card dark={D}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: D ? "#f4f4f5" : "#18181b" }}>Spending Breakdown</div>
                      <div style={{ fontSize: 12, marginTop: 2, color: D ? "#71717a" : "#9ca3af" }}>By category (expenses)</div>
                    </div>
                    <div style={{ fontSize: 12, color: D ? "#71717a" : "#9ca3af" }}>{byCategory.length} categories</div>
                  </div>
                  <DonutChart data={byCategory.slice(0, 6)} dark={D} />
                  <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 6 }}>
                    {byCategory.slice(0, 6).map((c, i) => (
                      <CategoryRow key={c.category} category={c.category} amount={c.amount} color={palette[i % palette.length]} total={byCategory.slice(0, 6).reduce((s, x) => s + x.amount, 0)} dark={D} />
                    ))}
                    {byCategory.length === 0 && <div style={{ fontSize: 13, color: D ? "#71717a" : "#9ca3af" }}>No expense data yet.</div>}
                  </div>
                </Card>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 16 }}>
                <Card dark={D}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 20 }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 600, color: D ? "#f4f4f5" : "#18181b" }}>Expenses by Category</div>
                      <div style={{ fontSize: 12, marginTop: 2, color: D ? "#71717a" : "#9ca3af" }}>Total money spent per category</div>
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#f43f5e" }}>{fmt.format(totals.expenses)}</div>
                  </div>
                  {byCategory.length === 0 ? (
                    <div style={{ padding: "32px 0", textAlign: "center", fontSize: 13, color: D ? "#71717a" : "#9ca3af" }}>No expense transactions yet.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                      {byCategory.map((c, i) => {
                        const pct = totals.expenses > 0 ? (c.amount / totals.expenses) * 100 : 0;
                        const color = palette[i % palette.length];
                        return (
                          <ExpenseCategoryRow key={c.category} category={c.category} amount={c.amount} pct={pct} color={color} dark={D} />
                        );
                      })}
                    </div>
                  )}
                </Card>

                <Card dark={D}>
                  <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 12, color: D ? "#f4f4f5" : "#18181b" }}>Quick Actions</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <ActionButton label="Add income" onClick={() => { if (role !== "admin") return showToast("Switch to Admin role"); setEditing({ id: "", date: new Date().toISOString().slice(0, 10), description: "", category: "Salary", amount: 0, type: "income" }); setShowAdd(true); }} dark={D} />
                    <ActionButton label="Add expense" onClick={() => { if (role !== "admin") return showToast("Switch to Admin role"); setEditing({ id: "", date: new Date().toISOString().slice(0, 10), description: "", category: "Food & Dining", amount: 0, type: "expense" }); setShowAdd(true); }} dark={D} />
                    <ActionButton label="Export CSV" onClick={exportCSV} dark={D} />
                    <ActionButton label="Reset demo" onClick={() => { setTxs(SAMPLE_TXS); showToast("Demo data restored"); }} dark={D} />
                  </div>
                  <div style={{ marginTop: 16, fontSize: 11, color: D ? "#71717a" : "#9ca3af" }}>
                    Press <kbd style={{ borderRadius: 4, border: `1px solid ${D ? "#3f3f46" : "#e5e7eb"}`, background: D ? "#27272a" : "#f9fafb", padding: "1px 5px", fontFamily: "monospace", fontSize: 11 }}>/</kbd> or <kbd style={{ borderRadius: 4, border: `1px solid ${D ? "#3f3f46" : "#e5e7eb"}`, background: D ? "#27272a" : "#f9fafb", padding: "1px 5px", fontFamily: "monospace", fontSize: 11 }}>⌘K</kbd> to search.
                  </div>
                </Card>
              </div>
            </div>
          )}

          {activeView === "transactions" && (
            <div style={{ borderRadius: 16, border: `1px solid ${D ? "#27272a" : "#e5e7eb"}`, background: D ? "rgba(24,24,27,0.6)" : "#ffffff", overflow: "hidden", boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
              <div style={{ borderBottom: `1px solid ${D ? "#27272a" : "#e5e7eb"}`, padding: "16px 20px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: D ? "#f4f4f5" : "#18181b" }}>All Transactions</div>
                    <div style={{ fontSize: 12, marginTop: 2, color: D ? "#71717a" : "#9ca3af" }}>{filtered.length} results</div>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                    <FilterSelect value={monthFilter} onChange={setMonthFilter} dark={D}>
                      <option value="all">All months</option>
                      {months.map((m) => <option key={m} value={m}>{m}</option>)}
                    </FilterSelect>
                    <FilterSelect value={catFilter} onChange={setCatFilter} dark={D}>
                      <option value="all">All categories</option>
                      {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </FilterSelect>
                    <FilterSelect value={typeFilter} onChange={(v) => setTypeFilter(v as "all" | TxType)} dark={D}>
                      <option value="all">All types</option>
                      <option value="income">Income</option>
                      <option value="expense">Expense</option>
                    </FilterSelect>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button onClick={() => setSortBy("date")} style={{ borderRadius: 8, border: `1px solid ${sortBy === "date" ? "#6366f1" : D ? "#27272a" : "#e5e7eb"}`, padding: "6px 10px", fontSize: 12, cursor: "pointer", background: sortBy === "date" ? "#6366f1" : D ? "rgba(24,24,27,0.6)" : "#f9fafb", color: sortBy === "date" ? "#fff" : D ? "#a1a1aa" : "#6b7280" }}>Date</button>
                      <button onClick={() => setSortBy("amount")} style={{ borderRadius: 8, border: `1px solid ${sortBy === "amount" ? "#6366f1" : D ? "#27272a" : "#e5e7eb"}`, padding: "6px 10px", fontSize: 12, cursor: "pointer", background: sortBy === "amount" ? "#6366f1" : D ? "rgba(24,24,27,0.6)" : "#f9fafb", color: sortBy === "amount" ? "#fff" : D ? "#a1a1aa" : "#6b7280" }}>Amount</button>
                      <button onClick={() => setSortDir((d) => d === "asc" ? "desc" : "asc")} title="Toggle sort direction" style={{ width: 32, height: 32, borderRadius: 8, border: `1px solid ${D ? "#27272a" : "#e5e7eb"}`, cursor: "pointer", background: D ? "rgba(24,24,27,0.6)" : "#f9fafb", color: D ? "#a1a1aa" : "#6b7280", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none"><path d={sortDir === "asc" ? "M12 5v14m0 0l-4-4m4 4l4-4" : "M12 19V5m0 0l-4 4m4-4l4 4"} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "80px 1fr 140px 80px 100px", gap: 8, padding: "8px 20px", borderBottom: `1px solid ${D ? "#27272a" : "#f3f4f6"}`, background: D ? "rgba(9,9,11,0.4)" : "#f9fafb", fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: 1, color: D ? "#71717a" : "#9ca3af" }}>
                <div>Date</div>
                <div>Description</div>
                <div>Category</div>
                <div>Type</div>
                <div style={{ textAlign: "right" }}>Amount</div>
              </div>

              <div style={{ maxHeight: 560, overflowY: "auto" }}>
                {filtered.map((t) => (
                  <TxRow key={t.id} t={t} role={role} dark={D} onEdit={() => { setEditing(t); setShowAdd(true); }} onDelete={() => deleteTx(t.id)} />
                ))}
                {filtered.length === 0 && (
                  <div style={{ padding: "48px 20px", textAlign: "center", fontSize: 14, color: D ? "#71717a" : "#9ca3af" }}>No transactions match your filters.</div>
                )}
              </div>
            </div>
          )}

          {activeView === "insights" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16 }}>
                <InsightCard number="01" label="Highest Spending" value={highestCategory?.category || "—"} sub={highestCategory ? fmt.format(highestCategory.amount) : ""} dark={D} />
                <InsightCard number="02" label="Avg Monthly Spend" value={monthlySeries.length ? fmt.format(monthlySeries.reduce((s, m) => s + m.expense, 0) / monthlySeries.length) : "—"} sub={monthlySeries.length ? `${fmt.format(Math.round(monthlySeries.reduce((s, m) => s + m.expense, 0) / monthlySeries.length / 30))} / day` : ""} dark={D} />
                <InsightCard number="03" label="Total Transactions" value={String(txs.length)} sub={`${txs.filter(t => t.type === "income").length} income · ${txs.filter(t => t.type === "expense").length} expense`} dark={D} />
                <InsightCard number="04" label="MoM Expenses" value={lastTwo.length === 2 ? `${mom >= 0 ? "+" : ""}${mom.toFixed(1)}%` : "—"} sub={lastTwo.length === 2 ? (mom > 0 ? "Spending increased" : "Spending decreased") : "Need more data"} tone={lastTwo.length === 2 ? (mom > 0 ? "bad" : "good") : undefined} dark={D} />
              </div>

              <Card dark={D}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: D ? "#f4f4f5" : "#18181b" }}>Category Breakdown</div>
                  <div style={{ fontSize: 12, color: D ? "#71717a" : "#9ca3af" }}>Relative spend by category</div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {byCategory.map((c, i) => {
                    const max = byCategory[0]?.amount || 1;
                    const pct = Math.round((c.amount / max) * 100);
                    return (
                      <InsightBarRow key={c.category} category={c.category} amount={c.amount} pct={pct} color={palette[i % palette.length]} dark={D} />
                    );
                  })}
                  {byCategory.length === 0 && <div style={{ fontSize: 13, color: D ? "#71717a" : "#9ca3af" }}>No expense data yet.</div>}
                </div>
              </Card>

              <Card dark={D}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: D ? "#f4f4f5" : "#18181b" }}>Monthly Comparison</div>
                    <div style={{ fontSize: 12, marginTop: 2, color: D ? "#71717a" : "#9ca3af" }}>Income vs Expenses</div>
                  </div>
                  <div style={{ display: "flex", gap: 12, fontSize: 12, color: D ? "#a1a1aa" : "#6b7280" }}>
                    <LegendDot color="#6366f1" label="Balance" />
                    <LegendDot color="#06b6d4" label="Income" />
                    <LegendDot color="#f43f5e" label="Expense" />
                  </div>
                </div>
                <TrendChart data={monthlySeries} dark={D} />
              </Card>

              <Card dark={D}>
                <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: D ? "#f4f4f5" : "#18181b" }}>Key Observations</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <InsightRow label="Highest spending category" value={highestCategory ? `${highestCategory.category} · ${fmt.format(highestCategory.amount)}` : "—"} dark={D} />
                  <InsightRow label="MoM expense change" value={lastTwo.length === 2 ? `${mom >= 0 ? "+" : ""}${mom.toFixed(1)}%` : "—"} tone={mom > 0 ? "bad" : "good"} dark={D} />
                  <InsightRow label="Avg. transaction value" value={txs.length ? fmt.format(txs.reduce((s, t) => s + t.amount, 0) / txs.length) : "—"} dark={D} />
                  <InsightRow label="Top merchant" value={(() => {
                    const m = new Map<string, number>();
                    txs.forEach((t) => t.merchant && m.set(t.merchant, (m.get(t.merchant) || 0) + 1));
                    const top = Array.from(m.entries()).sort((a, b) => b[1] - a[1])[0];
                    return top ? `${top[0]} · ${top[1]} tx` : "—";
                  })()} dark={D} />
                </div>
              </Card>
            </div>
          )}
        </main>

        <footer style={{ borderTop: `1px solid ${D ? "#27272a" : "#e5e7eb"}`, padding: "16px 24px", fontSize: 12, color: D ? "#52525b" : "#a1a1aa", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>© {new Date().getFullYear()} zorvyn · Demo data only</div>
          <div style={{ display: "flex", gap: 12 }}>
            <span>v2.0</span>
            <span>React + Tailwind CSS</span>
          </div>
        </footer>
      </div>

      {showAdd && (
        <Modal onClose={() => { setShowAdd(false); setEditing(null); }} dark={D} title={editing?.id ? "Edit transaction" : "New transaction"}>
          <TxForm
            initial={editing || undefined}
            onCancel={() => { setShowAdd(false); setEditing(null); }}
            onSubmit={(data) => {
              if (editing?.id) updateTx({ ...editing, ...data });
              else addTx(data);
              setShowAdd(false);
              setEditing(null);
            }}
            dark={D}
          />
        </Modal>
      )}

      {toast && (
        <div style={{ position: "fixed", bottom: 24, left: "50%", transform: "translateX(-50%)", zIndex: 50 }}>
          <div style={{ borderRadius: 12, border: `1px solid ${D ? "#3f3f46" : "#e5e7eb"}`, padding: "8px 16px", fontSize: 13, backdropFilter: "blur(16px)", background: D ? "rgba(24,24,27,0.92)" : "rgba(255,255,255,0.92)", color: D ? "#f4f4f5" : "#18181b", boxShadow: "0 8px 24px rgba(0,0,0,0.15)" }}>
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}

function Card({ children, dark }: { children: React.ReactNode; dark: boolean }) {
  return (
    <div style={{ borderRadius: 16, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, background: dark ? "rgba(24,24,27,0.6)" : "#ffffff", padding: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
      {children}
    </div>
  );
}

function SummaryCard({ title, value, subtitle, dark, icon }: { title: string; value: string; subtitle?: string; dark: boolean; icon?: "balance" | "income" | "expense" }) {
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 16, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, background: dark ? "rgba(24,24,27,0.6)" : "#ffffff", padding: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
      <div style={{ position: "absolute", right: -32, top: -32, width: 112, height: 112, borderRadius: "50%", background: "linear-gradient(135deg,rgba(99,102,241,0.15),rgba(6,182,212,0.08))", filter: "blur(20px)", pointerEvents: "none" }} />
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: 1.2, color: dark ? "#71717a" : "#9ca3af" }}>{title}</div>
          <div style={{ marginTop: 6, fontSize: 22, fontWeight: 700, letterSpacing: -0.5, color: dark ? "#f4f4f5" : "#18181b" }}>{value}</div>
          {subtitle && <div style={{ marginTop: 4, fontSize: 12, color: dark ? "#71717a" : "#9ca3af" }}>{subtitle}</div>}
        </div>
        <div style={{ width: 40, height: 40, flexShrink: 0, borderRadius: 12, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, background: dark ? "rgba(9,9,11,0.6)" : "#f9fafb", display: "flex", alignItems: "center", justifyContent: "center" }}>
          {icon === "income" && <svg width="17" height="17" viewBox="0 0 24 24" fill="none" style={{ color: "#10b981" }}><path d="M12 5v14m0 0l-4-4m4 4l4-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>}
          {icon === "expense" && <svg width="17" height="17" viewBox="0 0 24 24" fill="none" style={{ color: "#f43f5e" }}><path d="M12 19V5m0 0l-4 4m4-4l4 4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /></svg>}
          {icon === "balance" && <svg width="17" height="17" viewBox="0 0 24 24" fill="none" style={{ color: "#818cf8" }}><path d="M3 12h18M3 8h12M3 16h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>}
        </div>
      </div>

    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
      <span style={{ width: 8, height: 8, borderRadius: "50%", background: color, flexShrink: 0 }} />
      {label}
    </span>
  );
}

function CategoryRow({ category, amount, color, total, dark }: { category: string; amount: number; color: string; total: number; dark: boolean }) {
  const [hovered, setHovered] = useState(false);
  const pct = total > 0 ? Math.round((amount / total) * 100) : 0;
  return (
    <div
      style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 13, padding: "4px 6px", borderRadius: 8, cursor: "default", background: hovered ? (dark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.03)") : "transparent", transition: "background 0.15s" }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      {hovered && (
        <div style={{ position: "absolute", bottom: "calc(100% + 6px)", left: "50%", transform: "translateX(-50%)", background: "#1e1e2e", color: "#fff", borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 500, whiteSpace: "nowrap", zIndex: 20, boxShadow: "0 4px 16px rgba(0,0,0,0.3)", pointerEvents: "none" }}>
          {category}: {fmt.format(amount)} ({pct}% of total)
          <div style={{ position: "absolute", left: "50%", top: "100%", transform: "translateX(-50%)", width: 0, height: 0, borderLeft: "5px solid transparent", borderRight: "5px solid transparent", borderTop: "5px solid #1e1e2e" }} />
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: color, flexShrink: 0 }} />
        <span style={{ color: dark ? "#d4d4d8" : "#52525b" }}>{category}</span>
      </div>
      <div style={{ fontWeight: 600, color: dark ? "#f4f4f5" : "#18181b" }}>{fmt.format(amount)}</div>
    </div>
  );
}

function InsightBarRow({ category, amount, pct, color, dark }: { category: string; amount: number; pct: number; color: string; dark: boolean }) {
  const [hovered, setHovered] = useState(false);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, position: "relative" }} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div style={{ width: 112, flexShrink: 0, fontSize: 13, color: dark ? "#d4d4d8" : "#52525b" }}>{category}</div>
      <div style={{ position: "relative", flex: 1, height: 8, borderRadius: 999, overflow: "hidden", background: dark ? "#27272a" : "#e5e7eb" }}>
        <div style={{ height: "100%", borderRadius: 999, width: `${pct}%`, background: color, transition: "width 0.5s" }} />
        {hovered && (
          <div style={{ position: "absolute", bottom: "calc(100% + 6px)", left: "50%", transform: "translateX(-50%)", background: "#1e1e2e", color: "#fff", borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 500, whiteSpace: "nowrap", zIndex: 20, boxShadow: "0 4px 16px rgba(0,0,0,0.3)", pointerEvents: "none" }}>
            {category}: {fmt.format(amount)} ({pct}%)
            <div style={{ position: "absolute", left: "50%", top: "100%", transform: "translateX(-50%)", width: 0, height: 0, borderLeft: "5px solid transparent", borderRight: "5px solid transparent", borderTop: "5px solid #1e1e2e" }} />
          </div>
        )}
      </div>
      <div style={{ width: 96, flexShrink: 0, textAlign: "right", fontSize: 13, fontWeight: 600, color: dark ? "#e4e4e7" : "#18181b" }}>{fmt.format(amount)}</div>
    </div>
  );
}

function TrendChart({ data, dark }: { data: { month: string; income: number; expense: number; balance: number }[]; dark: boolean }) {
  const w = 900;
  const h = 240;
  const pad = 36;
  if (data.length === 0) {
    return <div style={{ height: 240, display: "grid", placeItems: "center", fontSize: 13, color: dark ? "#71717a" : "#9ca3af" }}>No data available</div>;
  }
  const xs = data.map((_, i) => i);
  const maxY = Math.max(...data.map((d) => Math.max(d.balance, d.income)), 1);
  const minY = Math.min(...data.map((d) => Math.min(d.balance, 0)), 0);
  const x = (i: number) => pad + (i * (w - pad * 2)) / Math.max(1, xs.length - 1);
  const y = (v: number) => h - pad - ((v - minY) * (h - pad * 2)) / Math.max(1, maxY - minY);
  const line = (vals: number[]) => vals.map((v, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(v)}`).join(" ");
  const area = `M ${x(0)} ${y(data[0].balance)} ${data.map((d, i) => `L ${x(i)} ${y(d.balance)}`).join(" ")} L ${x(xs.length - 1)} ${h - pad} L ${x(0)} ${h - pad} Z`;

  return (
    <div style={{ position: "relative", width: "100%", overflow: "hidden", borderRadius: 12 }}>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ height: 240, width: "100%" }}>
        <defs>
          <linearGradient id="balG" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#6366f1" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <line key={t} x1={pad} x2={w - pad} y1={pad + t * (h - pad * 2)} y2={pad + t * (h - pad * 2)} stroke={dark ? "#27272a" : "#f3f4f6"} strokeWidth="1" />
        ))}
        <path d={area} fill="url(#balG)" />
        <path d={line(data.map((d) => d.balance))} fill="none" stroke="#6366f1" strokeWidth="2.5" strokeLinejoin="round" />
        <path d={line(data.map((d) => d.income))} fill="none" stroke="#06b6d4" strokeWidth="2" strokeDasharray="5 4" strokeLinejoin="round" />
        <path d={line(data.map((d) => d.expense))} fill="none" stroke="#f43f5e" strokeWidth="2" strokeDasharray="2 5" strokeLinejoin="round" />
        {data.map((d, i) => (
          <circle key={d.month} cx={x(i)} cy={y(d.balance)} r="3.5" fill="#6366f1" />
        ))}
      </svg>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, display: "flex", justifyContent: "space-between", padding: "0 36px", fontSize: 11, opacity: 0.6, color: dark ? "#a1a1aa" : "#6b7280" }}>
        {data.map((d) => (
          <span key={d.month}>{d.month}</span>
        ))}
      </div>
    </div>
  );
}

function DonutChart({ data, dark }: { data: { category: string; amount: number }[]; dark: boolean }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = data.reduce((s, d) => s + d.amount, 0) || 1;
  let acc = 0;
  const r = 54;
  const C = 2 * Math.PI * r;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      <svg width="136" height="136" viewBox="0 0 136 136" style={{ flexShrink: 0, marginLeft: -4 }}>
        <circle cx="68" cy="68" r={r} stroke={dark ? "#18181b" : "#e5e7eb"} strokeWidth="16" fill="none" />
        {data.map((d, i) => {
          const frac = d.amount / total;
          const dash = frac * C;
          const isHov = hovered === i;
          const el = (
            <circle
              key={d.category}
              cx="68"
              cy="68"
              r={r}
              fill="none"
              stroke={palette[i % palette.length]}
              strokeWidth={isHov ? 20 : 16}
              strokeDasharray={`${dash} ${C - dash}`}
              strokeDashoffset={-acc}
              strokeLinecap="round"
              transform="rotate(-90 68 68)"
              style={{ cursor: "pointer", transition: "stroke-width 0.15s" }}
              onMouseEnter={() => setHovered(i)}
              onMouseLeave={() => setHovered(null)}
            />
          );
          acc += dash;
          return el;
        })}
        <text x="68" y="64" textAnchor="middle" dominantBaseline="middle" style={{ fill: dark ? "white" : "#18181b", fontSize: 13, fontWeight: 600 }}>
          {hovered !== null ? `${Math.round((data[hovered]?.amount / total) * 100)}%` : `${Math.round((data[0]?.amount || 0) / total * 100) || 0}%`}
        </text>
        <text x="68" y="78" textAnchor="middle" dominantBaseline="middle" style={{ fill: dark ? "#71717a" : "#a1a1aa", fontSize: 9 }}>
          {hovered !== null ? data[hovered]?.category : data[0]?.category || ""}
        </text>
      </svg>
      <div style={{ minWidth: 0 }}>
        {hovered !== null ? (
          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: palette[hovered % palette.length] }}>{data[hovered]?.category}</div>
            <div style={{ marginTop: 4, fontSize: 14, fontWeight: 700, color: dark ? "#f4f4f5" : "#18181b" }}>{fmt.format(data[hovered]?.amount)}</div>
            <div style={{ marginTop: 2, fontSize: 12, color: dark ? "#71717a" : "#9ca3af" }}>{Math.round((data[hovered]?.amount / total) * 100)}% of total</div>
          </div>
        ) : (
          <div>
            <div style={{ fontSize: 12, fontWeight: 500, color: dark ? "#a1a1aa" : "#6b7280" }}>Top share</div>
            <div style={{ marginTop: 2, fontSize: 13, fontWeight: 600, color: dark ? "#f4f4f5" : "#18181b" }}>{data[0]?.category || "—"}</div>
            <div style={{ marginTop: 4, fontSize: 11, color: dark ? "#71717a" : "#9ca3af" }}>Hover to explore</div>
          </div>
        )}
      </div>
    </div>
  );
}

function TxRow({ t, role, dark, onEdit, onDelete }: { t: Transaction; role: Role; dark: boolean; onEdit: () => void; onDelete: () => void }) {
  const [hov, setHov] = useState(false);
  return (
    <div
      style={{ display: "grid", gridTemplateColumns: "80px 1fr 140px 80px 100px", gap: 8, padding: "12px 20px", borderBottom: `1px solid ${dark ? "#1c1c1e" : "#f9fafb"}`, alignItems: "center", background: hov ? (dark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.015)") : "transparent", transition: "background 0.12s" }}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
    >
      <div style={{ fontSize: 12, color: dark ? "#71717a" : "#9ca3af" }}>{formatDate(t.date)}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
        <span style={{ width: 28, height: 28, flexShrink: 0, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, background: t.type === "income" ? "rgba(16,185,129,0.15)" : "rgba(244,63,94,0.15)", color: t.type === "income" ? "#10b981" : "#f43f5e" }}>
          {t.type === "income" ? "↑" : "↓"}
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: dark ? "#e4e4e7" : "#18181b" }}>{t.description}</div>
          <div style={{ fontSize: 11, color: dark ? "#71717a" : "#9ca3af", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.merchant || "—"}</div>
        </div>
      </div>
      <div>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, borderRadius: 8, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, padding: "2px 8px", fontSize: 11, background: dark ? "rgba(9,9,11,0.6)" : "#f9fafb", color: dark ? "#a1a1aa" : "#6b7280" }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: stringToColor(t.category), flexShrink: 0 }} />
          {t.category}
        </span>
      </div>
      <div>
        <span style={{ display: "inline-flex", borderRadius: 8, padding: "2px 8px", fontSize: 11, fontWeight: 500, background: t.type === "income" ? "rgba(16,185,129,0.12)" : "rgba(244,63,94,0.12)", color: t.type === "income" ? "#10b981" : "#f43f5e" }}>
          {t.type}
        </span>
      </div>
      <div style={{ textAlign: "right", display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: t.type === "income" ? "#10b981" : "#f43f5e" }}>
          {t.type === "income" ? "+" : "−"}{fmt.format(t.amount)}
        </span>
        {role === "admin" && hov && (
          <div style={{ display: "flex", gap: 4 }}>
            <button onClick={onEdit} style={{ borderRadius: 6, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, padding: "2px 8px", fontSize: 11, cursor: "pointer", background: dark ? "#27272a" : "#f9fafb", color: dark ? "#a1a1aa" : "#6b7280" }}>Edit</button>
            <button onClick={onDelete} style={{ borderRadius: 6, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, padding: "2px 8px", fontSize: 11, cursor: "pointer", background: "rgba(244,63,94,0.1)", color: "#f43f5e", borderColor: "rgba(244,63,94,0.2)" }}>Del</button>
          </div>
        )}
      </div>
    </div>
  );
}

function InsightCard({ number, label, value, sub, tone, dark }: { number: string; label: string; value: string; sub?: string; tone?: "good" | "bad"; dark: boolean }) {
  return (
    <div style={{ position: "relative", overflow: "hidden", borderRadius: 16, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, background: dark ? "rgba(24,24,27,0.6)" : "#ffffff", padding: 20, boxShadow: "0 1px 4px rgba(0,0,0,0.06)" }}>
      <div style={{ position: "absolute", right: 16, top: 12, fontSize: 48, fontWeight: 900, opacity: 0.06, color: dark ? "#ffffff" : "#18181b", userSelect: "none", lineHeight: 1 }}>{number}</div>
      <div style={{ fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: 1.5, color: dark ? "#71717a" : "#9ca3af" }}>{label}</div>
      <div style={{ marginTop: 8, fontSize: 22, fontWeight: 700, letterSpacing: -0.3, color: tone === "good" ? "#10b981" : tone === "bad" ? "#f43f5e" : dark ? "#f4f4f5" : "#18181b" }}>{value}</div>
      {sub && <div style={{ marginTop: 4, fontSize: 12, color: dark ? "#71717a" : "#9ca3af" }}>{sub}</div>}
    </div>
  );
}

function InsightRow({ label, value, tone, dark }: { label: string; value: string; tone?: "good" | "bad"; dark: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0", borderBottom: `1px solid ${dark ? "#27272a" : "#f3f4f6"}` }}>
      <div style={{ fontSize: 13, color: dark ? "#a1a1aa" : "#6b7280" }}>{label}</div>
      <div style={{ fontSize: 13, fontWeight: 600, color: tone === "good" ? "#10b981" : tone === "bad" ? "#f43f5e" : dark ? "#f4f4f5" : "#18181b" }}>{value}</div>
    </div>
  );
}

function ExpenseCategoryRow({ category, amount, pct, color, dark }: { category: string; amount: number; pct: number; color: string; dark: boolean }) {
  const [hov, setHov] = useState(false);
  return (
    <div
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{ position: "relative", borderRadius: 12, padding: "12px 14px", border: `1px solid ${hov ? color + "55" : dark ? "#27272a" : "#f3f4f6"}`, background: hov ? (dark ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.02)") : dark ? "rgba(9,9,11,0.4)" : "#f9fafb", transition: "all 0.15s", cursor: "default" }}
    >
      {hov && (
        <div style={{ position: "absolute", top: -38, left: "50%", transform: "translateX(-50%)", background: "#1e1e2e", color: "#fff", borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 500, whiteSpace: "nowrap", zIndex: 20, boxShadow: "0 4px 16px rgba(0,0,0,0.3)", pointerEvents: "none" }}>
          {category}: {fmt.format(amount)} · {pct.toFixed(1)}% of total
          <div style={{ position: "absolute", left: "50%", top: "100%", transform: "translateX(-50%)", width: 0, height: 0, borderLeft: "5px solid transparent", borderRight: "5px solid transparent", borderTop: "5px solid #1e1e2e" }} />
        </div>
      )}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 10, height: 10, borderRadius: "50%", background: color, flexShrink: 0 }} />
          <div style={{ fontSize: 13, fontWeight: 500, color: dark ? "#e4e4e7" : "#374151" }}>{category}</div>
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, color: dark ? "#f4f4f5" : "#18181b" }}>{fmt.format(amount)}</div>
      </div>
      <div style={{ height: 6, borderRadius: 999, overflow: "hidden", background: dark ? "#27272a" : "#e5e7eb" }}>
        <div style={{ height: "100%", borderRadius: 999, width: `${pct}%`, background: color, transition: "width 0.6s ease" }} />
      </div>
      <div style={{ marginTop: 6, fontSize: 11, color: dark ? "#71717a" : "#9ca3af" }}>{pct.toFixed(1)}% of total expenses</div>
    </div>
  );
}

function ActionButton({ label, onClick, dark }: { label: string; onClick: () => void; dark: boolean }) {
  const [hov, setHov] = useState(false);
  return (
    <button
      onClick={onClick}
      onMouseEnter={() => setHov(true)}
      onMouseLeave={() => setHov(false)}
      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderRadius: 12, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, padding: "10px 12px", fontSize: 13, cursor: "pointer", background: hov ? (dark ? "#27272a" : "#f9fafb") : (dark ? "rgba(9,9,11,0.6)" : "#ffffff"), color: dark ? "#d4d4d8" : "#374151", transition: "all 0.12s" }}
    >
      <span>{label}</span>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ opacity: 0.5 }}><path d="M9 6l6 6-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
    </button>
  );
}

function FilterSelect({ value, onChange, dark, children }: { value: string; onChange: (v: string) => void; dark: boolean; children: React.ReactNode }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      style={{ borderRadius: 10, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, padding: "6px 10px", fontSize: 12, outline: "none", cursor: "pointer", background: dark ? "rgba(9,9,11,0.6)" : "#f9fafb", color: dark ? "#a1a1aa" : "#374151" }}
    >
      {children}
    </select>
  );
}

function Modal({ children, onClose, title, dark }: { children: React.ReactNode; onClose: () => void; title: string; dark: boolean }) {
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 50, display: "grid", placeItems: "center", padding: 16 }}>
      <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(6px)" }} onClick={onClose} />
      <div style={{ position: "relative", maxHeight: "90vh", width: "100%", maxWidth: 512, overflowY: "auto", borderRadius: 20, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, background: dark ? "#09090b" : "#ffffff", boxShadow: "0 24px 48px rgba(0,0,0,0.3)" }}>
        <div style={{ position: "sticky", top: 0, zIndex: 10, display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, padding: "14px 20px", background: dark ? "#09090b" : "#ffffff" }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: dark ? "#f4f4f5" : "#18181b" }}>{title}</div>
          <button onClick={onClose} style={{ width: 28, height: 28, borderRadius: 8, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, background: "transparent", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, color: dark ? "#a1a1aa" : "#6b7280" }} aria-label="Close">✕</button>
        </div>
        <div style={{ padding: 20 }}>{children}</div>
      </div>
    </div>
  );
}

function TxForm({ initial, onSubmit, onCancel, dark }: { initial?: Partial<Transaction>; onSubmit: (t: Omit<Transaction, "id">) => void; onCancel: () => void; dark: boolean }) {
  const [date, setDate] = useState(initial?.date || new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState(initial?.description || "");
  const [category, setCategory] = useState(initial?.category || "Food & Dining");
  const [type, setType] = useState<TxType>(initial?.type || "expense");
  const [amount, setAmount] = useState<string>(initial?.amount ? String(initial.amount) : "");
  const [merchant, setMerchant] = useState(initial?.merchant || "");

  const valid = description.trim().length > 1 && Number(amount) > 0 && !!date;

  const inputStyle = { width: "100%", borderRadius: 12, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, padding: "8px 12px", fontSize: 13, outline: "none", background: dark ? "rgba(24,24,27,0.6)" : "#ffffff", color: dark ? "#e4e4e7" : "#18181b", boxSizing: "border-box" as const };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        onSubmit({ date, description: description.trim(), category, type, amount: parseFloat(amount), merchant: merchant.trim() || undefined });
      }}
      style={{ display: "flex", flexDirection: "column", gap: 12 }}
    >
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div>
          <div style={{ fontSize: 12, marginBottom: 4, color: dark ? "#71717a" : "#9ca3af" }}>Date</div>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={inputStyle} />
        </div>
        <div>
          <div style={{ fontSize: 12, marginBottom: 4, color: dark ? "#71717a" : "#9ca3af" }}>Type</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="button" onClick={() => setType("expense")} style={{ borderRadius: 10, border: `1px solid ${type === "expense" ? "rgba(244,63,94,0.4)" : dark ? "#27272a" : "#e5e7eb"}`, padding: "8px", fontSize: 12, cursor: "pointer", background: type === "expense" ? "rgba(244,63,94,0.1)" : "transparent", color: type === "expense" ? "#f43f5e" : dark ? "#a1a1aa" : "#6b7280" }}>Expense</button>
            <button type="button" onClick={() => setType("income")} style={{ borderRadius: 10, border: `1px solid ${type === "income" ? "rgba(16,185,129,0.4)" : dark ? "#27272a" : "#e5e7eb"}`, padding: "8px", fontSize: 12, cursor: "pointer", background: type === "income" ? "rgba(16,185,129,0.1)" : "transparent", color: type === "income" ? "#10b981" : dark ? "#a1a1aa" : "#6b7280" }}>Income</button>
          </div>
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <div style={{ fontSize: 12, marginBottom: 4, color: dark ? "#71717a" : "#9ca3af" }}>Description</div>
          <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g., Groceries at BigBasket" style={inputStyle} />
        </div>
        <div>
          <div style={{ fontSize: 12, marginBottom: 4, color: dark ? "#71717a" : "#9ca3af" }}>Category</div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} style={inputStyle}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <div style={{ fontSize: 12, marginBottom: 4, color: dark ? "#71717a" : "#9ca3af" }}>Amount (₹)</div>
          <input type="number" min="0" step="1" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} style={inputStyle} />
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <div style={{ fontSize: 12, marginBottom: 4, color: dark ? "#71717a" : "#9ca3af" }}>Merchant (optional)</div>
          <input value={merchant} onChange={(e) => setMerchant(e.target.value)} placeholder="e.g., Amazon, Swiggy" style={inputStyle} />
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8, paddingTop: 8 }}>
        <button type="button" onClick={onCancel} style={{ borderRadius: 12, border: `1px solid ${dark ? "#27272a" : "#e5e7eb"}`, padding: "8px 16px", fontSize: 13, cursor: "pointer", background: "transparent", color: dark ? "#a1a1aa" : "#6b7280" }}>Cancel</button>
        <button disabled={!valid} style={{ borderRadius: 12, padding: "8px 16px", fontSize: 13, fontWeight: 600, color: "#fff", border: "none", cursor: valid ? "pointer" : "not-allowed", background: valid ? "linear-gradient(90deg,#6366f1,#06b6d4)" : "rgba(99,102,241,0.3)", boxShadow: valid ? "0 4px 12px rgba(99,102,241,0.3)" : "none" }}>Save</button>
      </div>
    </form>
  );
}
