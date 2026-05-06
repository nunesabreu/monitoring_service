import { useState } from "react";
import { LineChart, Line, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { useProducts } from "./hooks/useProducts";
import type { Product } from "./lib/api";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const brl = (v: string | number | null) =>
  v != null
    ? Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
    : "—";

const relTime = (iso: string | null) => {
  if (!iso) return "Nunca";
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "Agora";
  if (m < 60) return `${m}min atrás`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h atrás`;
  return `${Math.floor(h / 24)}d atrás`;
};

const domain = (url: string) => {
  try { return new URL(url).hostname.replace("www.", ""); }
  catch { return url; }
};

const siteIcon = (s: string) =>
  s === "amazon" ? "🛒" : s === "mercadolivre" ? "🟡" : "🌐";

// ─── Sparkline ────────────────────────────────────────────────────────────────

function Sparkline({ history, color }: { history: Product["priceHistory"]; color: string }) {
  if (history.length < 2)
    return <div style={{ height: 52, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: "var(--muted)" }}>sem histórico</div>;

  const data = [...history]
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    .map((h) => ({ v: Number(h.price) }));

  const vals = data.map((d) => d.v);
  const min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.15 || 10;

  return (
    <ResponsiveContainer width="100%" height={52}>
      <LineChart data={data} margin={{ top: 4, bottom: 4, left: 0, right: 0 }}>
        <Line type="monotone" dataKey="v" stroke={color} strokeWidth={1.5} dot={false} isAnimationActive={false} />
        <YAxis domain={[min - pad, max + pad]} hide />
        <Tooltip
          formatter={(v: number) => [brl(v), "Preço"]}
          contentStyle={{ background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 11, color: "var(--text)" }}
          labelFormatter={() => ""}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

// ─── Add Modal ────────────────────────────────────────────────────────────────

function AddModal({ onAdd, onClose }: { onAdd: (url: string, price: number) => Promise<void>; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [target, setTarget] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    const t = parseFloat(target.replace(",", "."));
    if (!url.startsWith("http")) { setErr("URL inválida — inclua https://"); return; }
    if (isNaN(t) || t <= 0) { setErr("Preço alvo inválido"); return; }
    setLoading(true);
    try {
      await onAdd(url, t);
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={S.backdrop} onClick={onClose}>
      <div style={S.modal} onClick={(e) => e.stopPropagation()}>
        <div style={S.modalHead}>
          <span style={{ fontWeight: 700, fontSize: 16 }}>Monitorar novo produto</span>
          <button style={S.btnClose} onClick={onClose}>✕</button>
        </div>
        <div style={S.modalBody}>
          <label style={S.label}>URL do produto</label>
          <input style={S.input} type="url" placeholder="https://amazon.com.br/dp/..." value={url} onChange={(e) => setUrl(e.target.value)} />
          <label style={S.label}>Preço alvo (R$)</label>
          <input style={S.input} type="text" inputMode="decimal" placeholder="1299,90" value={target} onChange={(e) => setTarget(e.target.value)} />
          {err && <p style={{ fontSize: 12, color: "var(--danger)", marginTop: 4 }}>{err}</p>}
        </div>
        <div style={S.modalFoot}>
          <button style={S.btnGhost} onClick={onClose}>Cancelar</button>
          <button style={S.btnPrimary} onClick={submit} disabled={loading}>
            {loading ? "Aguarde..." : "Começar a monitorar"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Product Card ─────────────────────────────────────────────────────────────

function Card({ p, onDelete, onReactivate }: { p: Product; onDelete: (id: string) => void; onReactivate: (id: string) => void }) {
  const last = p.lastPrice != null ? Number(p.lastPrice) : null;
  const target = Number(p.targetPrice);
  const reached = last !== null && last <= target;
  const delta = last !== null ? ((last - target) / target) * 100 : null;
  const isAlert = p.status === "needs_attention";
  const chartColor = isAlert ? "#e24b4a" : reached ? "#1D9E75" : "#7c6af7";

  const cardBorder = isAlert ? "var(--danger)" : reached ? "var(--green)" : "var(--border)";

  return (
    <div style={{ ...S.card, borderColor: cardBorder }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
          <span style={{ fontSize: 15 }}>{siteIcon(p.siteType)}</span>
          <a href={p.url} target="_blank" rel="noreferrer" style={S.domain}>{domain(p.url)}</a>
          <span style={{ ...S.badge, background: isAlert ? "#e24b4a20" : "#7c6af720", color: isAlert ? "var(--danger)" : "var(--accent)" }}>
            {isAlert ? "⚡ Atenção" : "ativo"}
          </span>
          {reached && <span style={{ ...S.badge, background: "#1D9E7520", color: "var(--green)" }}>🎯 Alvo!</span>}
        </div>
        <button style={S.btnX} onClick={() => onDelete(p.id)}>✕</button>
      </div>

      {/* Circuit Breaker Alert */}
      {isAlert && (
        <div style={S.cbBox}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 12, color: "var(--danger)", marginBottom: 4 }}>Circuit Breaker ativado</div>
            <p style={{ fontSize: 11, color: "var(--muted)", lineHeight: 1.5, marginBottom: 8 }}>
              Scraper falhou {p.consecutiveFailures}× consecutivas. O layout do site pode ter mudado.
            </p>
            <button style={S.btnDanger} onClick={() => onReactivate(p.id)}>Reativar monitoramento</button>
          </div>
        </div>
      )}

      {/* Prices */}
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div>
          <div style={S.priceLabel}>Preço atual</div>
          <div style={{ ...S.priceVal, color: reached ? "var(--green)" : "var(--text)" }}>{brl(p.lastPrice)}</div>
        </div>
        <span style={{ color: "var(--muted)", fontSize: 14 }}>→</span>
        <div>
          <div style={S.priceLabel}>Alvo</div>
          <div style={{ ...S.priceVal, color: "var(--accent)" }}>{brl(p.targetPrice)}</div>
        </div>
        {delta !== null && (
          <div>
            <div style={S.priceLabel}>Diff</div>
            <div style={{ fontSize: 12, fontWeight: 600, fontFamily: "monospace", color: delta > 0 ? "var(--danger)" : "var(--green)" }}>
              {delta > 0 ? "+" : ""}{delta.toFixed(1)}%
            </div>
          </div>
        )}
      </div>

      {/* Chart */}
      <Sparkline history={p.priceHistory} color={chartColor} />

      {/* Footer */}
      <div style={{ display: "flex", gap: 10, paddingTop: 8, borderTop: "1px solid var(--border)", flexWrap: "wrap" }}>
        <span style={S.meta}>🕐 {relTime(p.lastCheck)}</span>
        <span style={S.meta}>⏱ {p.checkIntervalMinutes < 60 ? `${p.checkIntervalMinutes}min` : `${p.checkIntervalMinutes / 60}h`}</span>
        <span style={{ ...S.meta, marginLeft: "auto", background: "var(--surface2)", padding: "1px 7px", borderRadius: 20 }}>{p.siteType}</span>
      </div>
    </div>
  );
}

// ─── App ──────────────────────────────────────────────────────────────────────

export default function App() {
  const { products, loading, error, add, remove, reactivate } = useProducts();
  const [showModal, setShowModal] = useState(false);
  const [filter, setFilter] = useState<"all" | "active" | "needs_attention">("all");

  const alertCount = products.filter((p) => p.status === "needs_attention").length;
  const reachedCount = products.filter((p) => p.lastPrice != null && Number(p.lastPrice) <= Number(p.targetPrice)).length;

  const filtered = products.filter((p) =>
    filter === "all" ? true : filter === "needs_attention" ? p.status === "needs_attention" : p.status === "active"
  );

  return (
    <>
      <style>{CSS}</style>
      <div style={S.app}>
        {/* Sidebar */}
        <aside style={S.sidebar}>
          <div style={S.logo}><span style={{ color: "var(--accent)", fontSize: 20 }}>◈</span><span style={{ fontWeight: 700, fontSize: 15 }}>PriceWatch</span></div>
          <nav style={{ display: "flex", flexDirection: "column", padding: "12px 10px", gap: 2 }}>
            {(["all", "active", "needs_attention"] as const).map((f) => (
              <button key={f} style={{ ...S.navBtn, ...(filter === f ? S.navActive : {}) }} onClick={() => setFilter(f)}>
                <span>{f === "all" ? "Todos" : f === "active" ? "Ativos" : "⚡ Atenção"}</span>
                <span style={{ ...S.navCt, ...(f === "needs_attention" && alertCount > 0 ? { background: "var(--danger)", color: "#fff" } : {}) }}>
                  {f === "all" ? products.length : f === "active" ? products.filter((p) => p.status === "active").length : alertCount}
                </span>
              </button>
            ))}
          </nav>
          <div style={{ marginTop: "auto", padding: "14px 16px", borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 8 }}>
            {[["" + products.length, "monitorados"], ["" + reachedCount, "alvos atingidos", "var(--green)"], ["" + alertCount, "com falha", "var(--danger)"]].map(([v, l, c]) => (
              <div key={l} style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <span style={{ fontFamily: "monospace", fontSize: 18, fontWeight: 600, color: c ?? "var(--text)" }}>{v}</span>
                <span style={{ fontSize: 10, color: "var(--muted)" }}>{l}</span>
              </div>
            ))}
          </div>
          <div style={S.planBox}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--accent)", flexShrink: 0 }} />
            <div><div style={{ fontSize: 11, fontWeight: 600, color: "var(--accent)" }}>Plano Pro</div><div style={{ fontSize: 10, color: "var(--muted)" }}>Check a cada 15min</div></div>
          </div>
        </aside>

        {/* Main */}
        <main style={S.main}>
          <div style={S.topbar}>
            <div>
              <h1 style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.02em" }}>Dashboard</h1>
              <p style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>{filtered.length} produto{filtered.length !== 1 ? "s" : ""}</p>
            </div>
            <button style={S.btnPrimary} onClick={() => setShowModal(true)}>+ Monitorar produto</button>
          </div>

          {alertCount > 0 && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", background: "#e24b4a0d", border: "1px solid #e24b4a40", borderRadius: 8, padding: "10px 14px", marginBottom: 14, fontSize: 12, color: "var(--danger)" }}>
              <span>⚡</span>
              <span>{alertCount} produto{alertCount !== 1 ? "s" : ""} precisa{alertCount === 1 ? "" : "m"} de atenção — Circuit Breaker ativado.</span>
            </div>
          )}

          {loading ? (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 60, color: "var(--muted)", fontSize: 13 }}>Carregando...</div>
          ) : error ? (
            <div style={{ padding: 20, color: "var(--danger)", fontSize: 13 }}>Erro ao carregar: {error}</div>
          ) : filtered.length === 0 ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, padding: "80px 20px", textAlign: "center" }}>
              <span style={{ fontSize: 44, color: "var(--muted)" }}>◈</span>
              <h3 style={{ fontSize: 17, fontWeight: 700 }}>Nenhum produto aqui</h3>
              <p style={{ fontSize: 13, color: "var(--muted)" }}>Adicione uma URL para começar a monitorar preços.</p>
              <button style={S.btnPrimary} onClick={() => setShowModal(true)}>+ Adicionar produto</button>
            </div>
          ) : (
            <div style={S.grid}>
              {filtered.map((p) => <Card key={p.id} p={p} onDelete={remove} onReactivate={reactivate} />)}
            </div>
          )}
        </main>
      </div>

      {showModal && <AddModal onAdd={add} onClose={() => setShowModal(false)} />}
    </>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Syne:wght@600;700;800&display=swap');
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  :root {
    --bg: #0b0c10; --surface: #111318; --surface2: #1a1c24; --border: #242630;
    --accent: #7c6af7; --green: #1D9E75; --danger: #e24b4a; --warning: #f5a623;
    --text: #e8eaf0; --muted: #7a7f94;
  }
  html, body, #root { height: 100%; }
  body { background: var(--bg); color: var(--text); font-family: 'Syne', sans-serif; font-size: 14px; -webkit-font-smoothing: antialiased; }
  a { color: inherit; }
  button { font-family: inherit; cursor: pointer; }
  @media (max-width: 680px) {
    .sidebar { display: none !important; }
    .main-inner { padding: 0 14px 32px !important; }
    .grid { grid-template-columns: 1fr !important; }
  }
`;

const S: Record<string, React.CSSProperties> = {
  app: { display: "flex", minHeight: "100vh" },
  sidebar: { width: 210, flexShrink: 0, background: "var(--surface)", borderRight: "1px solid var(--border)", display: "flex", flexDirection: "column", position: "sticky", top: 0, height: "100vh", overflowY: "auto" },
  logo: { display: "flex", alignItems: "center", gap: 9, padding: "24px 18px 18px", borderBottom: "1px solid var(--border)" },
  navBtn: { display: "flex", alignItems: "center", justifyContent: "space-between", background: "none", border: "none", color: "var(--muted)", fontSize: 12, fontWeight: 500, padding: "7px 9px", borderRadius: 6, width: "100%", textAlign: "left" },
  navActive: { background: "#7c6af715", color: "var(--accent)" },
  navCt: { fontFamily: "monospace", fontSize: 10, background: "var(--surface2)", color: "var(--muted)", padding: "1px 6px", borderRadius: 20 },
  planBox: { margin: "8px 10px 16px", background: "#7c6af710", border: "1px solid #7c6af730", borderRadius: 8, padding: "10px 12px", display: "flex", alignItems: "center", gap: 9 },
  main: { flex: 1, display: "flex", flexDirection: "column", minWidth: 0, padding: "0 28px 40px" },
  topbar: { display: "flex", alignItems: "flex-end", justifyContent: "space-between", padding: "28px 0 20px", gap: 12, flexWrap: "wrap" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(330px, 1fr))", gap: 14 },
  card: { background: "var(--surface)", border: "1px solid", borderRadius: 10, padding: 18, display: "flex", flexDirection: "column", gap: 12 },
  cbBox: { background: "#e24b4a0d", border: "1px solid #e24b4a30", borderRadius: 8, padding: "10px 12px" },
  domain: { fontFamily: "monospace", fontSize: 11, color: "var(--muted)", textDecoration: "none", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  badge: { fontSize: 10, fontWeight: 600, padding: "2px 8px", borderRadius: 20, fontFamily: "monospace" },
  priceLabel: { fontSize: 9, color: "var(--muted)", fontWeight: 600, marginBottom: 2 },
  priceVal: { fontFamily: "monospace", fontSize: 15, fontWeight: 600 },
  meta: { fontFamily: "monospace", fontSize: 10, color: "var(--muted)" },
  btnPrimary: { background: "var(--accent)", color: "#fff", border: "none", fontSize: 12, fontWeight: 600, padding: "9px 16px", borderRadius: 7 },
  btnGhost: { background: "none", border: "1px solid var(--border)", color: "var(--muted)", fontSize: 12, fontWeight: 500, padding: "9px 16px", borderRadius: 7 },
  btnDanger: { background: "var(--danger)", color: "#fff", border: "none", fontSize: 11, fontWeight: 600, padding: "5px 12px", borderRadius: 6 },
  btnX: { background: "none", border: "none", color: "var(--muted)", fontSize: 12, padding: "2px 5px", borderRadius: 4 },
  backdrop: { position: "fixed", inset: 0, background: "rgba(0,0,0,.7)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 100, padding: 16 },
  modal: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 13, width: "100%", maxWidth: 420 },
  modalHead: { display: "flex", alignItems: "center", justifyContent: "space-between", padding: "22px 22px 14px", borderBottom: "1px solid var(--border)" },
  modalBody: { display: "flex", flexDirection: "column", gap: 8, padding: "18px 22px" },
  modalFoot: { display: "flex", justifyContent: "flex-end", gap: 10, padding: "14px 22px 22px", borderTop: "1px solid var(--border)" },
  label: { fontSize: 11, color: "var(--muted)", fontWeight: 600 },
  input: { background: "var(--surface2)", border: "1px solid var(--border)", borderRadius: 7, color: "var(--text)", fontFamily: "monospace", fontSize: 13, padding: "9px 13px", outline: "none" },
  btnClose: { background: "none", border: "none", color: "var(--muted)", fontSize: 15, padding: "3px 7px", borderRadius: 4 },
};
