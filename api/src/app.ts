import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { ledger, LedgerError, type DoubleEntryLedger } from "./ledger/engine";

const createPocketSchema = z.object({
  name: z.string().trim().min(2, "Nama kantong minimal 2 karakter").max(60),
  targetAmount: z.number().int("Target harus bilangan bulat").min(0).max(1_000_000_000),
});

const amountNoteSchema = z.object({
  amount: z.number().int("Nominal harus bilangan bulat Rupiah").positive("Nominal harus > 0").max(1_000_000_000),
  note: z.string().trim().max(160).optional().default(""),
});

const transferSchema = z.object({
  fromAccountId: z.string().min(1),
  toAccountId: z.string().min(1),
  amount: z.number().int("Nominal harus bilangan bulat Rupiah").positive("Nominal harus > 0").max(1_000_000_000),
  note: z.string().trim().max(160).optional().default(""),
});

export function createApp(store: DoubleEntryLedger = ledger) {
  const app = new Hono();

  app.use("*", cors());

  app.onError((err, c) => {
    if (err instanceof LedgerError) {
      return c.json({ error: err.message }, err.status as 400 | 404 | 422);
    }
    console.error("PUNDIARA API error:", err);
    return c.json({ error: "Terjadi kesalahan pada server" }, 500);
  });

  app.get("/health", (c) =>
    c.json({
      status: "ok",
      service: "pundiara-api",
      runtime: "hono-aws-lambda-ready",
      integrity: store.verifyIntegrity(),
    })
  );

  app.get("/api/v1/summary", (c) => {
    return c.json({ data: store.getSummary() });
  });

  app.get("/api/v1/pockets", (c) => {
    return c.json({ data: store.listPockets() });
  });

  app.post("/api/v1/pockets", async (c) => {
    const body = await c.req.json();
    const parsed = createPocketSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "Input tidak valid" }, 400);
    }
    const pocket = store.createPocket(parsed.data.name, parsed.data.targetAmount);
    return c.json({ data: { ...pocket, balance: 0, progressPercent: parsed.data.targetAmount > 0 ? 0 : null } }, 201);
  });

  app.post("/api/v1/topup", async (c) => {
    const body = await c.req.json();
    const parsed = amountNoteSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "Input tidak valid" }, 400);
    }
    const key = c.req.header("Idempotency-Key");
    const result = store.topUp(parsed.data.amount, parsed.data.note || "Top-up saldo", key);
    return c.json({ data: result.transaction, idempotentReplay: result.idempotentReplay }, result.idempotentReplay ? 200 : 201);
  });

  app.post("/api/v1/withdraw", async (c) => {
    const body = await c.req.json();
    const parsed = amountNoteSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "Input tidak valid" }, 400);
    }
    const key = c.req.header("Idempotency-Key");
    const result = store.withdraw(parsed.data.amount, parsed.data.note || "Tarik saldo", key);
    return c.json({ data: result.transaction, idempotentReplay: result.idempotentReplay }, result.idempotentReplay ? 200 : 201);
  });

  app.post("/api/v1/transfer", async (c) => {
    const body = await c.req.json();
    const parsed = transferSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "Input tidak valid" }, 400);
    }
    const key = c.req.header("Idempotency-Key");
    const result = store.transfer(
      parsed.data.fromAccountId,
      parsed.data.toAccountId,
      parsed.data.amount,
      parsed.data.note || "Pindah antar kantong",
      key
    );
    return c.json({ data: result.transaction, idempotentReplay: result.idempotentReplay }, result.idempotentReplay ? 200 : 201);
  });

  app.get("/api/v1/ledger", (c) => {
    return c.json({
      data: store.listTransactions(50),
      integrity: store.verifyIntegrity(),
    });
  });

  return app;
}

export const app = createApp();
