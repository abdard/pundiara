import { describe, it, expect, beforeEach } from "vitest";
import { createApp } from "./app";
import { DoubleEntryLedger, MAIN_WALLET_ID } from "./ledger/engine";

describe("PUNDIARA Double-Entry Ledger API", () => {
  let store: DoubleEntryLedger;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    store = new DoubleEntryLedger(false);
    app = createApp(store);
  });

  it("keeps double-entry ledger balanced across top-up, transfer, and withdraw", async () => {
    const topup = await app.request("/api/v1/topup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 1_000_000, note: "Setoran awal" }),
    });
    expect(topup.status).toBe(201);

    const pocketRes = await app.request("/api/v1/pockets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Dana Darurat", targetAmount: 2_000_000 }),
    });
    expect(pocketRes.status).toBe(201);
    const pocket = (await pocketRes.json()).data;

    const transfer = await app.request("/api/v1/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fromAccountId: MAIN_WALLET_ID,
        toAccountId: pocket.id,
        amount: 400_000,
        note: "Sisihkan tabungan",
      }),
    });
    expect(transfer.status).toBe(201);

    const withdraw = await app.request("/api/v1/withdraw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 100_000, note: "Tarik tunai" }),
    });
    expect(withdraw.status).toBe(201);

    const summary = (await (await app.request("/api/v1/summary")).json()).data;
    expect(summary.mainBalance).toBe(500_000);
    expect(summary.savingsBalance).toBe(400_000);
    expect(summary.totalBalance).toBe(900_000);
    expect(summary.integrity.balanced).toBe(true);
    expect(summary.integrity.totalDebits).toBe(summary.integrity.totalCredits);
  });

  it("prevents duplicate deductions when Idempotency-Key is replayed", async () => {
    await app.request("/api/v1/topup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": "key-topup-001" },
      body: JSON.stringify({ amount: 500_000, note: "Top-up pertama" }),
    });

    // Retry with identical Idempotency-Key
    const replay = await app.request("/api/v1/topup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": "key-topup-001" },
      body: JSON.stringify({ amount: 500_000, note: "Top-up pertama" }),
    });
    expect(replay.status).toBe(200);
    const replayBody = await replay.json();
    expect(replayBody.idempotentReplay).toBe(true);

    const summary = (await (await app.request("/api/v1/summary")).json()).data;
    expect(summary.mainBalance).toBe(500_000);
    expect(summary.integrity.transactionCount).toBe(1);
  });

  it("rejects overdraft withdrawals, float amounts, and self-transfers", async () => {
    const floatRes = await app.request("/api/v1/topup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 1000.5, note: "Float tidak valid" }),
    });
    expect(floatRes.status).toBe(400);

    const overdraft = await app.request("/api/v1/withdraw", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 50_000, note: "Saldo kosong" }),
    });
    expect(overdraft.status).toBe(422);

    await app.request("/api/v1/topup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ amount: 100_000, note: "Topup" }),
    });

    const selfTransfer = await app.request("/api/v1/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fromAccountId: MAIN_WALLET_ID,
        toAccountId: MAIN_WALLET_ID,
        amount: 50_000,
      }),
    });
    expect(selfTransfer.status).toBe(400);
  });
});
