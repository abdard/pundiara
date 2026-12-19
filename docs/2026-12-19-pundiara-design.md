# PRD & Design Doc — PUNDIARA (Lightweight E-Wallet & Savings Pockets)

**Project:** `04-specialization`  
**Brand Name:** `PUNDIARA` (verified unique; derived from *Pundi* + *Ara* — directed savings vaults)  
**Owner:** `abdard` (`abidardaffa@gmail.com`)  
**Date:** 2026-12-19  
**Status:** Approved

---

## 1. Problem Statement & Goal

Typical beginner e-wallet projects mutate a single `balance` float column directly (`balance = balance - amount`), which causes floating-point rounding bugs, race-condition double deductions on retries, and no audit trail.

**PUNDIARA** is a lightweight, high-performance e-wallet and savings pockets application built to demonstrate production fintech fundamentals:
- **Integer-only currency arithmetic** (IDR stored as safe integers, zero floating-point drift).
- **Double-entry immutable ledger** (every balance is derived from balanced debit/credit entries; zero silent balance mutations).
- **Idempotency-Key protection** (retrying a Top-Up, Transfer, or Withdraw request with the same `Idempotency-Key` returns the original result without deducting funds twice).
- **AWS Serverless-ready architecture** (ultra-lightweight Hono API with `hono/aws-lambda` handler + AWS SAM `template.yaml`, paired with a fast React + Vite SPA).

## 2. Core Features & Acceptance Criteria

1. **Main Wallet & Savings Pockets:**
   - Default `Dompet Utama` (Main Wallet) + user-created Savings Pockets (e.g., `Dana Darurat`, `Tabungan Laptop`) with target amounts and live progress percentages.
2. **Top-Up & Withdraw (External Funding Account ↔ Main Wallet):**
   - Credits/debits Main Wallet against an internal `EXTERNAL_FUNDING` clearing account so double-entry totals always sum to zero (`sum(debits) === sum(credits)`).
   - Rejects withdrawals exceeding available balance (`422 Unprocessable Entity`).
3. **Instant Pocket Transfer (Atomic):**
   - Transfers integer IDR between any two pockets (Main ↔ Savings Pocket) in one atomic transaction with balanced debit + credit ledger legs.
   - Rejects self-transfer (`400`) and insufficient balance (`422`).
4. **Idempotency-Key Guard:**
   - Mutating endpoints (`POST /api/v1/topup`, `/withdraw`, `/transfer`) accept an `Idempotency-Key` header.
   - Repeated requests with the same key replay the original transaction (`idempotentReplay: true`) without creating duplicate ledger entries.
5. **Immutable Ledger & Integrity Check:**
   - `GET /api/v1/ledger` returns chronological transactions with debit/credit entries and a live ledger integrity check (`balanced: true`).

## 3. Architecture & Directory Structure

```text
04-specialization/
├── docs/2026-12-19-pundiara-design.md
├── api/                    # Ultra-lightweight Hono API + AWS Lambda adapter
│   ├── src/
│   │   ├── ledger/         # Pure double-entry ledger engine + Vitest suite
│   │   ├── app.ts          # Hono routes + Zod validation + Idempotency-Key
│   │   ├── lambda.ts       # AWS Lambda handler (hono/aws-lambda)
│   │   └── server.ts       # Local Node.js dev server
│   └── template.yaml       # AWS SAM deployment template (Lambda + API Gateway)
├── web/                    # Fast React 19 + Vite + Tailwind CSS SPA
│   └── src/
│       ├── components/     # LogoPA, PocketCard, ActionModal, LedgerTable
│       └── App.tsx
└── README.md
```

## 4. Tech Stack

- **Backend:** TypeScript, Hono (`~14 KB`), `hono/aws-lambda`, `@hono/node-server`, Zod, Vitest
- **Frontend:** React 19, Vite 6, TypeScript, Tailwind CSS v4, `lucide-react`
- **Cloud Target:** AWS Lambda + HTTP API Gateway (via `api/template.yaml`) + AWS S3/CloudFront or Vercel for `web/`
