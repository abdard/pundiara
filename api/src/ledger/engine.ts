import crypto from "crypto";

export type AccountKind = "EXTERNAL" | "MAIN" | "SAVINGS";
export type TxType = "TOPUP" | "WITHDRAW" | "TRANSFER";

export interface PocketAccount {
  id: string;
  name: string;
  kind: AccountKind;
  targetAmount: number; // integer IDR (0 for MAIN/EXTERNAL)
  createdAt: string;
}

export interface LedgerLeg {
  accountId: string;
  direction: "DEBIT" | "CREDIT";
  amount: number; // positive safe integer IDR
}

export interface LedgerTransaction {
  id: string;
  type: TxType;
  note: string;
  amount: number;
  fromAccountId: string;
  toAccountId: string;
  idempotencyKey?: string;
  entries: [LedgerLeg, LedgerLeg];
  createdAt: string;
}

export interface LedgerResult {
  transaction: LedgerTransaction;
  idempotentReplay: boolean;
}

export class LedgerError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const EXTERNAL_ACCOUNT_ID = "acc_external_funding";
export const MAIN_WALLET_ID = "acc_main_wallet";

export class DoubleEntryLedger {
  private accounts = new Map<string, PocketAccount>();
  private transactions: LedgerTransaction[] = [];
  private idempotencyIndex = new Map<string, LedgerTransaction>();

  constructor(seedDemo = true) {
    this.initBaseAccounts();
    if (seedDemo) {
      this.seedDemoData();
    }
  }

  private initBaseAccounts() {
    const now = new Date().toISOString();
    this.accounts.set(EXTERNAL_ACCOUNT_ID, {
      id: EXTERNAL_ACCOUNT_ID,
      name: "Sumber Dana Eksternal",
      kind: "EXTERNAL",
      targetAmount: 0,
      createdAt: now,
    });
    this.accounts.set(MAIN_WALLET_ID, {
      id: MAIN_WALLET_ID,
      name: "Dompet Utama",
      kind: "MAIN",
      targetAmount: 0,
      createdAt: now,
    });
  }

  private seedDemoData() {
    const emergency = this.createPocket("Dana Darurat", 5_000_000);
    const laptop = this.createPocket("Tabungan Laptop", 12_000_000);

    this.topUp(4_750_000, "Gaji bulanan", "seed-topup-1");
    this.transfer(MAIN_WALLET_ID, emergency.id, 1_500_000, "Alokasi dana darurat", "seed-trf-1");
    this.transfer(MAIN_WALLET_ID, laptop.id, 750_000, "Cicil target laptop kerja", "seed-trf-2");
  }

  reset(seedDemo = false) {
    this.accounts.clear();
    this.transactions = [];
    this.idempotencyIndex.clear();
    this.initBaseAccounts();
    if (seedDemo) {
      this.seedDemoData();
    }
  }

  private assertPositiveInteger(amount: number) {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new LedgerError(400, "Nominal harus bilangan bulat positif (Rupiah)");
    }
  }

  getBalance(accountId: string): number {
    let balance = 0;
    for (const tx of this.transactions) {
      for (const leg of tx.entries) {
        if (leg.accountId === accountId) {
          balance += leg.direction === "CREDIT" ? leg.amount : -leg.amount;
        }
      }
    }
    return balance;
  }

  listPockets() {
    return Array.from(this.accounts.values())
      .filter((acc) => acc.kind !== "EXTERNAL")
      .map((acc) => {
        const balance = this.getBalance(acc.id);
        const progressPercent =
          acc.targetAmount > 0
            ? Math.min(100, Math.round((balance / acc.targetAmount) * 100))
            : null;
        return {
          ...acc,
          balance,
          progressPercent,
        };
      });
  }

  createPocket(name: string, targetAmount: number): PocketAccount {
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      throw new LedgerError(400, "Nama kantong minimal 2 karakter");
    }
    if (!Number.isSafeInteger(targetAmount) || targetAmount < 0) {
      throw new LedgerError(400, "Target tabungan harus bilangan bulat >= 0");
    }

    const account: PocketAccount = {
      id: `pkt_${crypto.randomUUID().slice(0, 8)}`,
      name: trimmed,
      kind: "SAVINGS",
      targetAmount,
      createdAt: new Date().toISOString(),
    };
    this.accounts.set(account.id, account);
    return account;
  }

  private recordTransaction(params: {
    type: TxType;
    fromAccountId: string;
    toAccountId: string;
    amount: number;
    note: string;
    idempotencyKey?: string;
    enforceSufficientBalance: boolean;
  }): LedgerResult {
    const {
      type,
      fromAccountId,
      toAccountId,
      amount,
      note,
      idempotencyKey,
      enforceSufficientBalance,
    } = params;

    if (idempotencyKey) {
      const existing = this.idempotencyIndex.get(idempotencyKey);
      if (existing) {
        return { transaction: existing, idempotentReplay: true };
      }
    }

    this.assertPositiveInteger(amount);

    if (fromAccountId === toAccountId) {
      throw new LedgerError(400, "Akun asal dan tujuan tidak boleh sama");
    }

    if (!this.accounts.has(fromAccountId) || !this.accounts.has(toAccountId)) {
      throw new LedgerError(404, "Kantong atau akun tidak ditemukan");
    }

    if (enforceSufficientBalance) {
      const available = this.getBalance(fromAccountId);
      if (available < amount) {
        throw new LedgerError(
          422,
          `Saldo tidak mencukupi (tersedia Rp ${available.toLocaleString("id-ID")})`
        );
      }
    }

    const tx: LedgerTransaction = {
      id: `tx_${crypto.randomUUID().slice(0, 8)}`,
      type,
      note: note.trim() || type,
      amount,
      fromAccountId,
      toAccountId,
      idempotencyKey,
      entries: [
        { accountId: fromAccountId, direction: "DEBIT", amount },
        { accountId: toAccountId, direction: "CREDIT", amount },
      ],
      createdAt: new Date().toISOString(),
    };

    this.transactions.unshift(tx);
    if (idempotencyKey) {
      this.idempotencyIndex.set(idempotencyKey, tx);
    }

    return { transaction: tx, idempotentReplay: false };
  }

  topUp(amount: number, note = "Top-up saldo", idempotencyKey?: string): LedgerResult {
    return this.recordTransaction({
      type: "TOPUP",
      fromAccountId: EXTERNAL_ACCOUNT_ID,
      toAccountId: MAIN_WALLET_ID,
      amount,
      note,
      idempotencyKey,
      enforceSufficientBalance: false,
    });
  }

  withdraw(amount: number, note = "Tarik saldo", idempotencyKey?: string): LedgerResult {
    return this.recordTransaction({
      type: "WITHDRAW",
      fromAccountId: MAIN_WALLET_ID,
      toAccountId: EXTERNAL_ACCOUNT_ID,
      amount,
      note,
      idempotencyKey,
      enforceSufficientBalance: true,
    });
  }

  transfer(
    fromAccountId: string,
    toAccountId: string,
    amount: number,
    note = "Pindah antar kantong",
    idempotencyKey?: string
  ): LedgerResult {
    return this.recordTransaction({
      type: "TRANSFER",
      fromAccountId,
      toAccountId,
      amount,
      note,
      idempotencyKey,
      enforceSufficientBalance: true,
    });
  }

  listTransactions(limit = 50) {
    return this.transactions.slice(0, limit).map((tx) => ({
      ...tx,
      fromAccountName: this.accounts.get(tx.fromAccountId)?.name ?? tx.fromAccountId,
      toAccountName: this.accounts.get(tx.toAccountId)?.name ?? tx.toAccountId,
    }));
  }

  verifyIntegrity() {
    let totalDebits = 0;
    let totalCredits = 0;
    for (const tx of this.transactions) {
      for (const leg of tx.entries) {
        if (leg.direction === "DEBIT") totalDebits += leg.amount;
        else totalCredits += leg.amount;
      }
    }
    return {
      balanced: totalDebits === totalCredits,
      totalDebits,
      totalCredits,
      transactionCount: this.transactions.length,
    };
  }

  getSummary() {
    const pockets = this.listPockets();
    const totalBalance = pockets.reduce((sum, p) => sum + p.balance, 0);
    const mainBalance = this.getBalance(MAIN_WALLET_ID);
    const savingsBalance = totalBalance - mainBalance;

    return {
      totalBalance,
      mainBalance,
      savingsBalance,
      pockets,
      integrity: this.verifyIntegrity(),
    };
  }
}

export const ledger = new DoubleEntryLedger(true);
