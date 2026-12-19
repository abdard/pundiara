# PUNDIARA

PUNDIARA is a lightweight e-wallet and savings pockets application built with a React 19 + Vite frontend and a Hono TypeScript backend ready for AWS Lambda.

## Why double-entry and integer IDR

Simple wallet demos often store a floating-point balance and subtract from it directly. That approach introduces rounding bugs and leaves no audit trail when a request is retried on a slow network.

PUNDIARA handles balances differently:

1. All amounts are stored and validated as safe integers in Indonesian Rupiah (IDR). Floating-point numbers are rejected with HTTP 400.
2. Every top-up, withdrawal, and transfer between pockets writes an immutable transaction with two balanced legs (one DEBIT and one CREDIT). Pocket balances are computed from the ledger, and `/api/v1/summary` reports whether total debits equal total credits.
3. Mutating endpoints accept an `Idempotency-Key` header. Sending the same request twice replays the original transaction instead of deducting funds a second time.

## Project structure

- `api/`: Hono TypeScript backend (~14 KB router), double-entry ledger engine (`src/ledger/engine.ts`), AWS Lambda handler (`src/lambda.ts`), AWS SAM template (`template.yaml`), and Vitest test suite (`src/app.test.ts`).
- `web/`: React 19 + Vite + Tailwind CSS v4 frontend. Connects to `VITE_API_URL` when set, or falls back to an in-browser double-entry ledger for static demos.
- `docs/`: Product requirements and technical design spec.

## Running locally

Backend API:

```bash
cd api
pnpm install
pnpm test
pnpm dev
```

Frontend web app:

```bash
cd web
pnpm install
VITE_API_URL=http://localhost:4100 pnpm dev
```

## Deploying to AWS Lambda (SAM)

1. Build the API bundle:
   ```bash
   cd api
   pnpm build
   ```
2. Deploy using AWS SAM CLI (`template.yaml` targets `nodejs22.x` on `arm64` with HTTP API Gateway):
   ```bash
   sam build
   sam deploy --guided
   ```
3. Point `VITE_API_URL` in `web/` to the output `PundiaraApiUrl`, run `pnpm build` in `web/`, and host `web/dist/` on AWS S3 + CloudFront or Vercel.
