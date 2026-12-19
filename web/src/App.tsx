import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Plus,
  Eye,
  EyeOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  X,
  AlertCircle,
  Sparkles,
} from "lucide-react";
import {
  fetchWalletState,
  createPocket,
  submitTopUp,
  submitWithdraw,
  submitTransfer,
  isLiveApiMode,
  type WalletSummary,
  type LedgerTx,
  type Pocket,
} from "./lib/wallet-client";

type ModalMode = "TOPUP" | "WITHDRAW" | "TRANSFER" | "POCKET" | null;
type LedgerFilter = "ALL" | "TOPUP" | "TRANSFER" | "WITHDRAW";

const QUICK_AMOUNTS = [50_000, 100_000, 250_000, 500_000, 1_000_000];

function formatIdr(amount: number, masked = false): string {
  if (masked) return "Rp •••••••";
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

function LogoPundiara() {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        fill="none"
        className="h-8 w-8 shrink-0"
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="14" fill="#111816" />
        <path
          d="M18 46V18H31.5C37.4 18 41 21.4 41 26.8C41 32.2 37.4 35.6 31.5 35.6H24.2V46H18ZM24.2 30.4H30.8C33.4 30.4 34.9 29 34.9 26.8C34.9 24.6 33.4 23.2 30.8 23.2H24.2V30.4Z"
          fill="#FFFFFF"
        />
        <circle cx="46" cy="43" r="6" fill="#14B8A6" />
      </svg>
      <span className="text-base font-bold tracking-tight text-[#111816]">PUNDIARA</span>
    </div>
  );
}

export default function App() {
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [ledger, setLedger] = useState<LedgerTx[]>([]);
  const [loading, setLoading] = useState(true);
  const [hideBalance, setHideBalance] = useState(false);
  const [filter, setFilter] = useState<LedgerFilter>("ALL");
  const [expandedTxId, setExpandedTxId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [modal, setModal] = useState<ModalMode>(null);
  const [amountInput, setAmountInput] = useState("250000");
  const [noteInput, setNoteInput] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [autoSplitEnabled, setAutoSplitEnabled] = useState(false);
  const [autoSplitPercent, setAutoSplitPercent] = useState(20);
  const [autoSplitPocketId, setAutoSplitPocketId] = useState("");

  const [pocketName, setPocketName] = useState("");
  const [pocketTarget, setPocketTarget] = useState("3000000");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const state = await fetchWalletState();
      setSummary(state.summary);
      setLedger(state.ledger);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const savingsPockets = useMemo(
    () => summary?.pockets.filter((p) => p.kind === "SAVINGS") ?? [],
    [summary]
  );

  const filteredLedger = useMemo(() => {
    if (filter === "ALL") return ledger;
    return ledger.filter((tx) => tx.type === filter);
  }, [ledger, filter]);

  function openModal(mode: ModalMode, targetPocket?: Pocket) {
    setError(null);
    setNoteInput("");
    setAutoSplitEnabled(false);

    if (mode === "TOPUP" && savingsPockets.length > 0) {
      setAutoSplitPocketId(savingsPockets[0].id);
    }

    if (mode === "TRANSFER" && summary && summary.pockets.length >= 2) {
      const main = summary.pockets.find((p) => p.kind === "MAIN") ?? summary.pockets[0];
      setFromId(main.id);
      if (targetPocket && targetPocket.id !== main.id) {
        setToId(targetPocket.id);
      } else {
        const other = summary.pockets.find((p) => p.id !== main.id);
        setToId(other?.id ?? main.id);
      }
    }
    setModal(mode);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const idempotencyKey = crypto.randomUUID();
    const amount = Number(amountInput);

    try {
      if (modal === "POCKET") {
        await createPocket(pocketName, Number(pocketTarget));
        setPocketName("");
        setToast(`Kantong "${pocketName.trim()}" dibuat.`);
      } else if (modal === "TOPUP") {
        await submitTopUp(amount, noteInput || "Top-up saldo", idempotencyKey);

        // Optional smart auto-split into chosen savings pocket
        if (autoSplitEnabled && autoSplitPocketId && summary) {
          const splitAmount = Math.floor((amount * autoSplitPercent) / 100);
          const main = summary.pockets.find((p) => p.kind === "MAIN");
          if (main && splitAmount >= 1000) {
            await submitTransfer(
              main.id,
              autoSplitPocketId,
              splitAmount,
              `Auto-split ${autoSplitPercent}% dari top-up`,
              `${idempotencyKey}-split`
            );
          }
        }
        setToast(`Top-up ${formatIdr(amount)} berhasil dicatat.`);
      } else if (modal === "WITHDRAW") {
        await submitWithdraw(amount, noteInput || "Tarik saldo", idempotencyKey);
        setToast(`Penarikan ${formatIdr(amount)} selesai.`);
      } else if (modal === "TRANSFER") {
        await submitTransfer(fromId, toId, amount, noteInput || "Pindah antar kantong", idempotencyKey);
        setToast(`Dana ${formatIdr(amount)} berhasil dipindahkan.`);
      }
      setModal(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transaksi gagal diproses");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f7f8f7] text-[#111816]">
      {/* Minimalist Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[#e6e8e6] bg-[#f7f8f7]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <LogoPundiara />

          <div className="flex items-center gap-3 text-xs">
            {summary?.integrity.balanced && (
              <span className="inline-flex items-center gap-1.5 text-[#0f766e] font-medium">
                <span className="h-2 w-2 rounded-full bg-[#0f766e]" />
                Buku besar seimbang
              </span>
            )}
            <span className="hidden h-3.5 w-px bg-[#d6dbd8] sm:inline-block" />
            <span className="hidden text-[#5c6662] sm:inline-block">
              {isLiveApiMode ? "AWS Lambda · Hono" : "Local Double-Entry"}
            </span>
          </div>
        </div>
      </header>

      {/* Subtle Toast Feedback */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-[#0f766e]/20 bg-[#111816] px-4 py-3 text-xs font-medium text-white shadow-lg">
          <CheckCircle2 className="h-4 w-4 text-teal-400" />
          <span>{toast}</span>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Left Column (7 cols): Balance & Savings Pockets */}
          <div className="space-y-8 lg:col-span-7">
            {/* Clean Balance Sheet */}
            <section className="rounded-2xl border border-[#e6e8e6] bg-white p-6 sm:p-7">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-[#5c6662]">Total saldo aktif</p>
                <button
                  type="button"
                  onClick={() => setHideBalance((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-[#5c6662] hover:bg-[#f2f4f3] hover:text-[#111816]"
                  aria-label={hideBalance ? "Tampilkan saldo" : "Sembunyikan saldo"}
                >
                  {hideBalance ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  {hideBalance ? "Tampilkan" : "Sembunyikan"}
                </button>
              </div>

              <p className="mt-2 text-3xl font-bold tracking-tight text-[#111816] tabular-idr sm:text-4xl">
                {loading || !summary ? "Memuat..." : formatIdr(summary.totalBalance, hideBalance)}
              </p>

              {summary && (
                <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[#eef0ee] pt-4 text-xs text-[#5c6662] tabular-idr">
                  <span>
                    Dompet Utama{" "}
                    <strong className="font-semibold text-[#111816]">
                      {formatIdr(summary.mainBalance, hideBalance)}
                    </strong>
                  </span>
                  <span>
                    Total Kantong Tabungan{" "}
                    <strong className="font-semibold text-[#0f766e]">
                      {formatIdr(summary.savingsBalance, hideBalance)}
                    </strong>
                  </span>
                </div>
              )}

              {/* Primary Actions */}
              <div className="mt-6 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => openModal("TOPUP")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f766e] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115e59]"
                >
                  <ArrowDownLeft className="h-4 w-4" />
                  Top-Up
                </button>
                <button
                  type="button"
                  onClick={() => openModal("TRANSFER")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#d6dbd8] bg-white px-4 py-2.5 text-sm font-semibold text-[#111816] transition-colors hover:bg-[#f2f4f3]"
                >
                  <ArrowLeftRight className="h-4 w-4" />
                  Pindah Kantong
                </button>
                <button
                  type="button"
                  onClick={() => openModal("WITHDRAW")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#e6e8e6] bg-[#f7f8f7] px-4 py-2.5 text-sm font-medium text-[#3f4945] transition-colors hover:bg-[#ecefed]"
                >
                  <ArrowUpRight className="h-4 w-4" />
                  Tarik
                </button>
              </div>
            </section>

            {/* Pockets Section */}
            <section>
              <div className="flex items-end justify-between">
                <div>
                  <h2 className="text-base font-bold text-[#111816]">Kantong Tabungan</h2>
                  <p className="mt-0.5 text-xs text-[#5c6662]">
                    Klik kantong mana saja untuk langsung mengisi saldo dari Dompet Utama.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openModal("POCKET")}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#d6dbd8] bg-white px-3 py-1.5 text-xs font-semibold text-[#111816] hover:bg-[#f2f4f3]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Kantong Baru
                </button>
              </div>

              <div className="mt-4 divide-y divide-[#e6e8e6] overflow-hidden rounded-2xl border border-[#e6e8e6] bg-white">
                {summary?.pockets.map((pocket) => {
                  const isSavings = pocket.kind === "SAVINGS";
                  return (
                    <div
                      key={pocket.id}
                      onClick={() => isSavings && openModal("TRANSFER", pocket)}
                      className={`flex flex-col gap-3 p-5 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                        isSavings ? "cursor-pointer hover:bg-[#f9fbfa]" : ""
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h3 className="font-semibold text-[#111816]">{pocket.name}</h3>
                          <span className="text-[11px] text-[#5c6662]">
                            {isSavings ? "Tabungan" : "Utama"}
                          </span>
                        </div>

                        {pocket.targetAmount > 0 && (
                          <div className="mt-2.5 max-w-xs">
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#edf0ee]">
                              <div
                                className="h-full rounded-full bg-[#0f766e] transition-all"
                                style={{ width: `${pocket.progressPercent ?? 0}%` }}
                              />
                            </div>
                            <p className="mt-1 text-[11px] text-[#5c6662] tabular-idr">
                              {pocket.progressPercent}% dari target {formatIdr(pocket.targetAmount, hideBalance)}
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <span className="text-base font-bold text-[#111816] tabular-idr">
                          {formatIdr(pocket.balance, hideBalance)}
                        </span>
                        {isSavings && (
                          <span className="rounded-md bg-[#edf7f6] px-2.5 py-1 text-[11px] font-semibold text-[#0f766e]">
                            Isi
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right Column (5 cols): Interactive Double-Entry Ledger */}
          <aside className="lg:col-span-5">
            <div className="rounded-2xl border border-[#e6e8e6] bg-white">
              <div className="border-b border-[#eef0ee] px-5 py-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#111816]">Mutasi &amp; Buku Besar</h2>
                  <span className="text-xs text-[#5c6662] tabular-idr">
                    {filteredLedger.length} entri
                  </span>
                </div>

                {/* Compact Filter Pills */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {(
                    [
                      ["ALL", "Semua"],
                      ["TOPUP", "Top-Up"],
                      ["TRANSFER", "Pindah"],
                      ["WITHDRAW", "Tarik"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFilter(key)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        filter === key
                          ? "bg-[#111816] text-white"
                          : "bg-[#f2f4f3] text-[#5c6662] hover:text-[#111816]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-[#eef0ee] max-h-[540px] overflow-y-auto">
                {filteredLedger.length === 0 ? (
                  <p className="p-6 text-center text-xs text-[#5c6662]">
                    Belum ada transaksi pada kategori ini.
                  </p>
                ) : (
                  filteredLedger.map((tx) => {
                    const isOpen = expandedTxId === tx.id;
                    return (
                      <div key={tx.id} className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => setExpandedTxId(isOpen ? null : tx.id)}
                          className="flex w-full items-start justify-between gap-3 text-left"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#111816]">
                              {tx.note}
                            </p>
                            <p className="mt-0.5 text-xs text-[#5c6662]">
                              {tx.fromAccountName} → {tx.toAccountName}
                            </p>
                          </div>

                          <div className="shrink-0 text-right tabular-idr">
                            <p
                              className={`text-sm font-bold ${
                                tx.type === "TOPUP"
                                  ? "text-[#0f766e]"
                                  : tx.type === "WITHDRAW"
                                  ? "text-[#b45309]"
                                  : "text-[#111816]"
                              }`}
                            >
                              {tx.type === "TOPUP" ? "+" : tx.type === "WITHDRAW" ? "-" : ""}
                              {formatIdr(tx.amount, hideBalance)}
                            </p>
                            <span className="inline-flex items-center gap-0.5 text-[11px] text-[#838e89]">
                              {new Date(tx.createdAt).toLocaleTimeString("id-ID", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                              {isOpen ? (
                                <ChevronUp className="h-3 w-3" />
                              ) : (
                                <ChevronDown className="h-3 w-3" />
                              )}
                            </span>
                          </div>
                        </button>

                        {/* Expandable Double-Entry Audit Proof */}
                        {isOpen && (
                          <div className="mt-3 rounded-lg border border-[#e6e8e6] bg-[#f7f8f7] p-3 text-[11px] text-[#3f4945] space-y-1 tabular-idr">
                            <div className="flex justify-between">
                              <span className="font-semibold text-[#5c6662]">DEBIT</span>
                              <span>
                                {tx.fromAccountName} ({formatIdr(tx.amount, hideBalance)})
                              </span>
                            </div>
                            <div className="flex justify-between">
                              <span className="font-semibold text-[#0f766e]">CREDIT</span>
                              <span>
                                {tx.toAccountName} ({formatIdr(tx.amount, hideBalance)})
                              </span>
                            </div>
                            <div className="flex justify-between border-t border-[#e6e8e6] pt-1.5 text-[10px] text-[#78837e]">
                              <span>ID Transaksi</span>
                              <span className="font-mono">{tx.id}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* Focused Action Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#111816]/45 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#e6e8e6] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#eef0ee] px-6 py-4">
              <h3 className="text-base font-bold text-[#111816]">
                {modal === "TOPUP" && "Top-Up Dompet Utama"}
                {modal === "WITHDRAW" && "Tarik Saldo"}
                {modal === "TRANSFER" && "Pindah Dana Antar Kantong"}
                {modal === "POCKET" && "Buat Kantong Tabungan"}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-lg p-1 text-[#5c6662] hover:bg-[#f2f4f3]"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              {modal === "POCKET" ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-[#3f4945]">
                      Nama kantong
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={pocketName}
                      onChange={(e) => setPocketName(e.target.value)}
                      placeholder="Contoh: Dana Pendidikan"
                      className="mt-1.5 w-full rounded-xl border border-[#d6dbd8] px-3.5 py-2.5 text-sm focus:border-[#0f766e] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#3f4945]">
                      Target tabungan (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={50000}
                      required
                      value={pocketTarget}
                      onChange={(e) => setPocketTarget(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#d6dbd8] px-3.5 py-2.5 text-sm tabular-idr focus:border-[#0f766e] focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <>
                  {modal === "TRANSFER" && summary && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#3f4945]">Dari</label>
                        <select
                          value={fromId}
                          onChange={(e) => setFromId(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-[#d6dbd8] bg-white px-3 py-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
                        >
                          {summary.pockets.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#3f4945]">Ke</label>
                        <select
                          value={toId}
                          onChange={(e) => setToId(e.target.value)}
                          className="mt-1.5 w-full rounded-xl border border-[#d6dbd8] bg-white px-3 py-2.5 text-xs focus:border-[#0f766e] focus:outline-none"
                        >
                          {summary.pockets.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#3f4945]">
                      Nominal (Rp)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      step={1000}
                      required
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-[#d6dbd8] px-3.5 py-2.5 text-base font-semibold tabular-idr focus:border-[#0f766e] focus:outline-none"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {QUICK_AMOUNTS.map((val) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setAmountInput(String(val))}
                          className="rounded-lg border border-[#e6e8e6] bg-[#f7f8f7] px-2.5 py-1 text-[11px] font-medium text-[#3f4945] hover:border-[#0f766e] hover:text-[#0f766e] tabular-idr"
                        >
                          {val >= 1_000_000 ? `${val / 1_000_000} jt` : `${val / 1_000} rb`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Smart Auto-Split on Top-Up */}
                  {modal === "TOPUP" && savingsPockets.length > 0 && (
                    <div className="rounded-xl border border-[#e6e8e6] bg-[#f7f8f7] p-3.5">
                      <label className="flex cursor-pointer items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111816]">
                          <Sparkles className="h-3.5 w-3.5 text-[#0f766e]" />
                          Sisihkan otomatis ke tabungan
                        </span>
                        <input
                          type="checkbox"
                          checked={autoSplitEnabled}
                          onChange={(e) => setAutoSplitEnabled(e.target.checked)}
                          className="h-4 w-4 accent-[#0f766e]"
                        />
                      </label>

                      {autoSplitEnabled && (
                        <div className="mt-3 grid grid-cols-2 gap-2.5">
                          <select
                            value={autoSplitPercent}
                            onChange={(e) => setAutoSplitPercent(Number(e.target.value))}
                            className="rounded-lg border border-[#d6dbd8] bg-white px-2.5 py-1.5 text-xs tabular-idr"
                          >
                            <option value={10}>10% otomatis</option>
                            <option value={20}>20% otomatis</option>
                            <option value={30}>30% otomatis</option>
                          </select>
                          <select
                            value={autoSplitPocketId}
                            onChange={(e) => setAutoSplitPocketId(e.target.value)}
                            className="rounded-lg border border-[#d6dbd8] bg-white px-2.5 py-1.5 text-xs"
                          >
                            {savingsPockets.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#3f4945]">
                      Catatan <span className="font-normal text-[#838e89]">(opsional)</span>
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Contoh: Gaji proyek freelance"
                      className="mt-1.5 w-full rounded-xl border border-[#d6dbd8] px-3.5 py-2 text-sm focus:border-[#0f766e] focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 border-t border-[#eef0ee] pt-4">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-xl border border-[#d6dbd8] px-4 py-2 text-xs font-semibold text-[#3f4945] hover:bg-[#f2f4f3]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#0f766e] px-4 py-2 text-xs font-semibold text-white hover:bg-[#115e59] disabled:opacity-60"
                >
                  {submitting ? "Memproses..." : "Konfirmasi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
