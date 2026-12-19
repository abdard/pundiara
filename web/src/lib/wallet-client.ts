export interface Pocket {
  id: string;
  name: string;
  kind: "MAIN" | "SAVINGS";
  targetAmount: number;
  balance: number;
  progressPercent: number | null;
}

export interface LedgerTx {
  id: string;
  type: "TOPUP" | "WITHDRAW" | "TRANSFER";
  note: string;
  amount: number;
  fromAccountId: string;
  toAccountId: string;
  fromAccountName: string;
  toAccountName: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface WalletSummary {
  totalBalance: number;
  mainBalance: number;
  savingsBalance: number;
  pockets: Pocket[];
  integrity: {
    balanced: boolean;
    totalDebits: number;
    totalCredits: number;
    transactionCount: number;
  };
}

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "");

// Zero-latency in-browser double-entry fallback when deployed purely statically (no VITE_API_URL)
const EXTERNAL_ID = "acc_external_funding";
const MAIN_ID = "acc_main_wallet";

interface LocalLeg {
  accountId: string;
  direction: "DEBIT" | "CREDIT";
  amount: number;
}

interface LocalTx extends LedgerTx {
  entries: [LocalLeg, LocalLeg];
}

class LocalDoubleEntryFallback {
  private pockets: Array<{ id: string; name: string; kind: "MAIN" | "SAVINGS"; targetAmount: number }> = [
    { id: MAIN_ID, name: "Dompet Utama", kind: "MAIN", targetAmount: 0 },
    { id: "pkt_darurat", name: "Dana Darurat", kind: "SAVINGS", targetAmount: 5_000_000 },
    { id: "pkt_laptop", name: "Tabungan Laptop", kind: "SAVINGS", targetAmount: 12_000_000 },
  ];
  private txs: LocalTx[] = [];
  private idempotency = new Map<string, LocalTx>();

  constructor() {
    this.record("TOPUP", EXTERNAL_ID, MAIN_ID, 4_750_000, "Gaji bulanan", "seed-1", false);
    this.record("TRANSFER", MAIN_ID, "pkt_darurat", 1_500_000, "Alokasi dana darurat", "seed-2", true);
    this.record("TRANSFER", MAIN_ID, "pkt_laptop", 750_000, "Cicil target laptop kerja", "seed-3", true);
  }

  private nameOf(id: string): string {
    if (id === EXTERNAL_ID) return "Sumber Dana Eksternal";
    return this.pockets.find((p) => p.id === id)?.name ?? id;
  }

  private balanceOf(id: string): number {
    let sum = 0;
    for (const tx of this.txs) {
      for (const leg of tx.entries) {
        if (leg.accountId === id) {
          sum += leg.direction === "CREDIT" ? leg.amount : -leg.amount;
        }
      }
    }
    return sum;
  }

  private record(
    type: "TOPUP" | "WITHDRAW" | "TRANSFER",
    fromId: string,
    toId: string,
    amount: number,
    note: string,
    key: string,
    checkBalance: boolean
  ) {
    if (this.idempotency.has(key)) return;
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error("Nominal harus bilangan bulat positif (Rupiah)");
    }
    if (fromId === toId) {
      throw new Error("Akun asal dan tujuan tidak boleh sama");
    }
    if (checkBalance && this.balanceOf(fromId) < amount) {
      throw new Error(`Saldo tidak mencukupi (tersedia Rp ${this.balanceOf(fromId).toLocaleString("id-ID")})`);
    }
    const tx: LocalTx = {
      id: `tx_${Math.random().toString(36).slice(2, 10)}`,
      type,
      note: note.trim() || type,
      amount,
      fromAccountId: fromId,
      toAccountId: toId,
      fromAccountName: this.nameOf(fromId),
      toAccountName: this.nameOf(toId),
      idempotencyKey: key,
      entries: [
        { accountId: fromId, direction: "DEBIT", amount },
        { accountId: toId, direction: "CREDIT", amount },
      ],
      createdAt: new Date().toISOString(),
    };
    this.txs.unshift(tx);
    this.idempotency.set(key, tx);
  }

  getSummary(): WalletSummary {
    const pockets: Pocket[] = this.pockets.map((p) => {
      const balance = this.balanceOf(p.id);
      return {
        ...p,
        balance,
        progressPercent:
          p.targetAmount > 0 ? Math.min(100, Math.round((balance / p.targetAmount) * 100)) : null,
      };
    });
    const totalBalance = pockets.reduce((s, p) => s + p.balance, 0);
    const mainBalance = this.balanceOf(MAIN_ID);
    let totalDebits = 0;
    let totalCredits = 0;
    for (const tx of this.txs) {
      for (const leg of tx.entries) {
        if (leg.direction === "DEBIT") totalDebits += leg.amount;
        else totalCredits += leg.amount;
      }
    }
    return {
      totalBalance,
      mainBalance,
      savingsBalance: totalBalance - mainBalance,
      pockets,
      integrity: {
        balanced: totalDebits === totalCredits,
        totalDebits,
        totalCredits,
        transactionCount: this.txs.length,
      },
    };
  }

  getLedger(): LedgerTx[] {
    return this.txs;
  }

  createPocket(name: string, targetAmount: number) {
    if (name.trim().length < 2) throw new Error("Nama kantong minimal 2 karakter");
    this.pockets.push({
      id: `pkt_${Math.random().toString(36).slice(2, 10)}`,
      name: name.trim(),
      kind: "SAVINGS",
      targetAmount,
    });
  }

  topUp(amount: number, note: string, key: string) {
    this.record("TOPUP", EXTERNAL_ID, MAIN_ID, amount, note || "Top-up saldo", key, false);
  }

  withdraw(amount: number, note: string, key: string) {
    this.record("WITHDRAW", MAIN_ID, EXTERNAL_ID, amount, note || "Tarik saldo", key, true);
  }

  transfer(fromId: string, toId: string, amount: number, note: string, key: string) {
    this.record("TRANSFER", fromId, toId, amount, note || "Pindah antar kantong", key, true);
  }
}

const localFallback = new LocalDoubleEntryFallback();

export const isLiveApiMode = Boolean(API_BASE);

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error || "Permintaan gagal");
  }
  return json.data as T;
}

export async function fetchWalletState(): Promise<{ summary: WalletSummary; ledger: LedgerTx[] }> {
  if (!API_BASE) {
    return { summary: localFallback.getSummary(), ledger: localFallback.getLedger() };
  }
  const [summary, ledger] = await Promise.all([
    apiRequest<WalletSummary>("/api/v1/summary"),
    apiRequest<LedgerTx[]>("/api/v1/ledger"),
  ]);
  return { summary, ledger };
}

export async function createPocket(name: string, targetAmount: number) {
  if (!API_BASE) {
    localFallback.createPocket(name, targetAmount);
    return;
  }
  await apiRequest("/api/v1/pockets", {
    method: "POST",
    body: JSON.stringify({ name, targetAmount }),
  });
}

export async function submitTopUp(amount: number, note: string, idempotencyKey: string) {
  if (!API_BASE) {
    localFallback.topUp(amount, note, idempotencyKey);
    return;
  }
  await apiRequest("/api/v1/topup", {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ amount, note }),
  });
}

export async function submitWithdraw(amount: number, note: string, idempotencyKey: string) {
  if (!API_BASE) {
    localFallback.withdraw(amount, note, idempotencyKey);
    return;
  }
  await apiRequest("/api/v1/withdraw", {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ amount, note }),
  });
}

export async function submitTransfer(
  fromAccountId: string,
  toAccountId: string,
  amount: number,
  note: string,
  idempotencyKey: string
) {
  if (!API_BASE) {
    localFallback.transfer(fromAccountId, toAccountId, amount, note, idempotencyKey);
    return;
  }
  await apiRequest("/api/v1/transfer", {
    method: "POST",
    headers: { "Idempotency-Key": idempotencyKey },
    body: JSON.stringify({ fromAccountId, toAccountId, amount, note }),
  });
}
