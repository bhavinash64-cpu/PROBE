# Deploying Probe on Vercel + Google Cloud Run

Probe separates lightweight dashboard/API requests (`apps/web` on Vercel) from isolated Playwright Chromium workers (`apps/worker` on Google Cloud Run).

## 1. Deploy Isolated Playwright Worker to Google Cloud Run

```bash
# Enable APIs & create Artifact Registry repo (one-time)
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
gcloud artifacts repositories create probe-containers --repository-format=docker --location=us-central1

# Generate a strong shared Bearer secret
openssl rand -hex 32

# Build & deploy isolated worker via Cloud Build
gcloud builds submit --config infrastructure/gcp/cloudbuild.worker.yaml .

# Store secret env vars on Cloud Run service
gcloud run services update probe-worker --region=us-central1 \
  --set-env-vars="PROBE_WORKER_SECRET=<SECRET>,NVIDIA_API_KEY=<KEY>,OPENROUTER_API_KEY=<KEY>"
```

Verify worker health:
```bash
curl https://<your-cloud-run-url>/health
```

## 2. Deploy Probe Web & API to Vercel

In Vercel project settings (`apps/web` as root directory, using `apps/web/vercel.json`):
- `DATABASE_URL` (Neon pooled URL)
- `PROBE_WORKER_URL` (`https://<your-cloud-run-url>`)
- `PROBE_WORKER_SECRET` (matching secret)
- `NVIDIA_API_KEY` and/or `OPENROUTER_API_KEY`

## 3. Single-Host Self-Hosting (Docker Compose)

```bash
docker compose -f infrastructure/docker/docker-compose.yml up --build
```
