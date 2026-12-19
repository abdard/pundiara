import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Plus,
  ShieldCheck,
  Wallet,
  X,
  AlertCircle,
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
} from "./lib/wallet-client";

type ModalMode = "TOPUP" | "WITHDRAW" | "TRANSFER" | "POCKET" | null;

function formatIdr(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

function LogoPundiara() {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 64 64"
        fill="none"
        className="h-9 w-9 shrink-0"
        aria-hidden="true"
      >
        <rect width="64" height="64" rx="14" fill="#0F172A" />
        <path
          d="M18 46V18H31.5C37.4 18 41 21.4 41 26.8C41 32.2 37.4 35.6 31.5 35.6H24.2V46H18ZM24.2 30.4H30.8C33.4 30.4 34.9 29 34.9 26.8C34.9 24.6 33.4 23.2 30.8 23.2H24.2V30.4Z"
          fill="#FFFFFF"
        />
        <circle cx="46" cy="43" r="6" fill="#14B8A6" />
      </svg>
      <div>
        <span className="block text-base font-bold tracking-tight text-slate-900 leading-none">
          PUNDIARA
        </span>
        <span className="block text-[11px] text-slate-500 mt-0.5">
          Dompet &amp; Kantong Tabungan
        </span>
      </div>
    </div>
  );
}

export default function App() {
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [ledger, setLedger] = useState<LedgerTx[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<ModalMode>(null);

  const [amountInput, setAmountInput] = useState("250000");
  const [noteInput, setNoteInput] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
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

  function openModal(mode: ModalMode) {
    setError(null);
    setNoteInput("");
    if (mode === "TRANSFER" && summary && summary.pockets.length >= 2) {
      setFromId(summary.pockets[0].id);
      setToId(summary.pockets[1].id);
    }
    setModal(mode);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const idempotencyKey = crypto.randomUUID();

    try {
      if (modal === "POCKET") {
        await createPocket(pocketName, Number(pocketTarget));
        setPocketName("");
      } else if (modal === "TOPUP") {
        await submitTopUp(Number(amountInput), noteInput, idempotencyKey);
      } else if (modal === "WITHDRAW") {
        await submitWithdraw(Number(amountInput), noteInput, idempotencyKey);
      } else if (modal === "TRANSFER") {
        await submitTransfer(fromId, toId, Number(amountInput), noteInput, idempotencyKey);
      }
      setModal(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transaksi gagal");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <LogoPundiara />
          <div className="flex items-center gap-2.5">
            {summary?.integrity.balanced && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
                <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                Ledger Seimbang
              </span>
            )}
            <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 sm:inline-block">
              {isLiveApiMode ? "AWS Hono API" : "Local Ledger"}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-7 sm:px-6 space-y-8">
        {/* Total Balance & Quick Actions */}
        <section className="rounded-2xl bg-slate-900 p-6 text-white sm:p-7">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <p className="text-sm text-slate-300">Total Saldo Keseluruhan</p>
              <p className="mt-1.5 text-3xl font-bold tracking-tight tabular-idr sm:text-4xl">
                {loading || !summary ? "Memuat..." : formatIdr(summary.totalBalance)}
              </p>
              {summary && (
                <div className="mt-3 flex flex-wrap gap-5 text-xs text-slate-300 tabular-idr">
                  <span>Dompet Utama: {formatIdr(summary.mainBalance)}</span>
                  <span>Kantong Tabungan: {formatIdr(summary.savingsBalance)}</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => openModal("TOPUP")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-teal-400"
              >
                <ArrowDownLeft className="h-4 w-4" />
                Top-Up
              </button>
              <button
                type="button"
                onClick={() => openModal("TRANSFER")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100"
              >
                <ArrowLeftRight className="h-4 w-4" />
                Pindah Kantong
              </button>
              <button
                type="button"
                onClick={() => openModal("WITHDRAW")}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
              >
                <ArrowUpRight className="h-4 w-4" />
                Tarik
              </button>
            </div>
          </div>
        </section>

        {/* Pockets Grid */}
        <section>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Kantong Keuangan</h2>
              <p className="text-xs text-slate-500">
                Pisahkan saldo harian dan target tabungan tanpa tercampur.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openModal("POCKET")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
            >
              <Plus className="h-4 w-4" />
              Buat Kantong
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {summary?.pockets.map((pocket) => (
              <div
                key={pocket.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                      <Wallet className="h-3.5 w-3.5 text-teal-600" />
                      {pocket.kind === "MAIN" ? "Dompet Utama" : "Kantong Tabungan"}
                    </span>
                    {pocket.progressPercent !== null && (
                      <span className="text-xs font-semibold text-teal-700 tabular-idr">
                        {pocket.progressPercent}%
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-base font-bold text-slate-900">{pocket.name}</h3>
                  <p className="mt-2 text-xl font-bold text-slate-900 tabular-idr">
                    {formatIdr(pocket.balance)}
                  </p>
                </div>

                {pocket.targetAmount > 0 && (
                  <div className="mt-4">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-teal-600 transition-all"
                        style={{ width: `${pocket.progressPercent ?? 0}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500 tabular-idr">
                      Target {formatIdr(pocket.targetAmount)}
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Double-Entry Ledger History */}
        <section>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Riwayat Buku Besar (Ledger)</h2>
              <p className="text-xs text-slate-500">
                Setiap mutasi tercatat permanen dengan pasangan Debit dan Kredit yang seimbang.
              </p>
            </div>
            {summary && (
              <span className="text-xs text-slate-500 tabular-idr">
                {summary.integrity.transactionCount} transaksi · Total Debit = Kredit (
                {formatIdr(summary.integrity.totalDebits)})
              </span>
            )}
          </div>

          <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-white">
            <div className="divide-y divide-slate-100">
              {ledger.map((tx) => (
                <div
                  key={tx.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                          tx.type === "TOPUP"
                            ? "bg-teal-50 text-teal-800"
                            : tx.type === "WITHDRAW"
                            ? "bg-amber-50 text-amber-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {tx.type}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">{tx.note}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {tx.fromAccountName} → {tx.toAccountName}
                    </p>
                  </div>
                  <div className="text-right tabular-idr">
                    <p
                      className={`text-sm font-bold ${
                        tx.type === "TOPUP"
                          ? "text-teal-700"
                          : tx.type === "WITHDRAW"
                          ? "text-slate-900"
                          : "text-slate-800"
                      }`}
                    >
                      {tx.type === "TOPUP" ? "+" : tx.type === "WITHDRAW" ? "-" : ""}
                      {formatIdr(tx.amount)}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {new Date(tx.createdAt).toLocaleTimeString("id-ID", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Action Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <h3 className="text-base font-bold text-slate-900">
                {modal === "TOPUP" && "Top-Up Dompet Utama"}
                {modal === "WITHDRAW" && "Tarik Saldo"}
                {modal === "TRANSFER" && "Pindah Dana Antar Kantong"}
                {modal === "POCKET" && "Buat Kantong Tabungan"}
              </h3>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              {modal === "POCKET" ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Nama kantong
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={pocketName}
                      onChange={(e) => setPocketName(e.target.value)}
                      placeholder="Contoh: Dana Liburan"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Target tabungan (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={50000}
                      required
                      value={pocketTarget}
                      onChange={(e) => setPocketTarget(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-idr focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </>
              ) : (
                <>
                  {modal === "TRANSFER" && summary && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">Dari</label>
                        <select
                          value={fromId}
                          onChange={(e) => setFromId(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-teal-600 focus:outline-none"
                        >
                          {summary.pockets.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700">Ke</label>
                        <select
                          value={toId}
                          onChange={(e) => setToId(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs focus:border-teal-600 focus:outline-none"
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
                    <label className="block text-xs font-semibold text-slate-700">
                      Nominal (Rp — bilangan bulat)
                    </label>
                    <input
                      type="number"
                      min={1000}
                      step={1000}
                      required
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-idr focus:border-teal-600 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Catatan <span className="font-normal text-slate-400">(opsional)</span>
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Contoh: Sisihkan bonus proyek"
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {submitting ? "Memproses..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
