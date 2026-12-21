# 🚀 Panduan Deploy ke Google Cloud Platform (GCP)

Bot ini mendukung **2 cara deploy di GCP**:
1. **Compute Engine (`e2-micro`)** — **Paling direkomendasikan** karena masuk tier **Always Free**, cocok untuk bot Telegram (polling mode), dan file `data/users.json` (simpanan Team ID user) langsung persisten di disk VM.
2. **Cloud Run (Serverless)** — Otomatis scale-to-zero pakai `Dockerfile` + **Webhook mode**, tidak perlu urus VM/Linux.

---

## Opsi 1: GCP Compute Engine (`e2-micro` Always Free) — Recommended

### 1. Buat VM di GCP Console (atau via `gcloud`)
Agar masuk **Always Free Tier**, pilih:
- **Region**: `us-west1`, `us-central1`, atau `us-east1`
- **Machine type**: `e2-micro`
- **Boot disk**: Standard persistent disk (`30 GB`), OS: **Ubuntu 24.04 LTS**

Atau lewat CLI `gcloud`:
```bash
gcloud compute instances create fpl-predictor-bot \
  --zone=us-central1-a \
  --machine-type=e2-micro \
  --image-family=ubuntu-2404-lts-amd64 \
  --image-project=ubuntu-os-cloud \
  --boot-disk-size=30GB \
  --boot-disk-type=pd-standard
```

### 2. SSH ke VM & Install Node.js 22 + PM2
```bash
gcloud compute ssh fpl-predictor-bot --zone=us-central1-a
```
Di dalam VM:
```bash
# Install Node.js 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git

# Install PM2 agar bot jalan 24/7 dan auto-restart jika crash/reboot
sudo npm install -g pm2
```

### 3. Clone Repo & Konfigurasi `.env`
```bash
git clone https://github.com/filzav/fpl-predictor-bot.git
cd fpl-predictor-bot
npm ci --omit=dev

cp .env.example .env
nano .env
# Isi TELEGRAM_BOT_TOKEN=<token_dari_BotFather> lalu simpan (Ctrl+O, Enter, Ctrl+X)
```

### 4. Jalankan 24/7 dengan PM2
```bash
pm2 start src/index.js --name fpl-bot
pm2 save
pm2 startup
# Jalankan command sudo yang muncul dari output `pm2 startup`
```

### 5. Cek Log & Update Bot
```bash
pm2 logs fpl-bot        # Lihat log live
pm2 status              # Cek status bot

# Jika ada update baru dari GitHub:
git pull && npm ci --omit=dev && pm2 restart fpl-bot
```

---

## Opsi 2: GCP Cloud Run (Serverless + Webhook Mode)

Cocok kalau kamu nggak mau maintain VM. *(Catatan: filesystem Cloud Run bersifat ephemeral, jadi kalau container restart, user perlu ketik `/setteam` lagi — kecuali nanti `userStore.js` disambungkan ke Firestore).*

### 1. Deploy Pertama Kali untuk Dapat URL Cloud Run
Jalankan dari folder project (pastikan sudah `gcloud auth login` dan `gcloud config set project <PROJECT_ID>`):
```bash
gcloud run deploy fpl-predictor-bot \
  --source . \
  --region asia-southeast2 \
  --allow-unauthenticated \
  --min-instances=0 \
  --max-instances=1 \
  --set-env-vars="TELEGRAM_BOT_TOKEN=ISI_TOKEN_BOT_KAMU,WEBHOOK_SECRET=rahasia_bebas_123"
```

### 2. Pasang `WEBHOOK_URL` dari URL Hasil Deploy
Salin **Service URL** yang muncul (misal `https://fpl-predictor-bot-xxxx-et.a.run.app`), lalu update env var:
```bash
gcloud run services update fpl-predictor-bot \
  --region asia-southeast2 \
  --update-env-vars="WEBHOOK_URL=https://fpl-predictor-bot-xxxx-et.a.run.app"
```

### 3. Trigger Registrasi Webhook
Buka URL service-nya sekali di browser (`https://fpl-predictor-bot-xxxx-et.a.run.app`) atau via `curl`, lalu cek log di Cloud Run untuk memastikan muncul:
`✅ Telegram webhook registered: https://.../webhook`
