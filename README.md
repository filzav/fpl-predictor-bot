# ⚽ FPL Predictor & Strategist Telegram Bot

Bot Telegram berbasis **Official FPL API** untuk memprediksi poin pemain tiap Gameweek (`xP`), menganalisis skuad kamu di tengah musim, merekomendasikan transfer (jual/beli), mencari formasi optimal, hingga memberi saran kapan waktu terbaik memakai Power-Up / Chips (`Wildcard`, `Free Hit`, `Bench Boost`, `Triple Captain`).

Gratis 100% — tanpa API key AI berbayar!

## ✨ Fitur Utama

- **Prediksi Pemain Mingguan (`/gw`, `/top [GKP|DEF|MID|FWD]`)**: Skor `xP` (Expected Points) berdasarkan form, xG/xA per 90, clean sheet probability, tingkat kesulitan lawan (FDR), Home/Away, menit main (nailedness), status cedera, serta deteksi otomatis **Double GW (DGW)** & **Blank GW (BGW)**.
- **Analisis Detail Pemain (`/player <nama>`)**: Proyeksi GW ini + 3 GW ke depan, jadwal 5 GW mendatang, xGI/90, ICT, dan verdict (Buy / Hold / Captain / Sell).
- **Compare 2 Pemain (`/compare <A> vs <B>`)**: Perbandingan head-to-head `xP`, `xP 3GW`, form, `xGI/90`, value, jadwal 3 GW, dan kesimpulan siapa yang lebih unggul.
- **Captain & Differentials (`/captain`, `/diff`)**: Pilihan kapten paling aman, kapten differential, dan pemain ownership < 10%.
- **Analisis Skuad Pribadi (`/setteam <ID>`, `/myteam`)**: Cek status cedera/Blank GW di skuad kamu, proyeksi total poin, dan ringkasan strategi.
- **Skuad Sebelum Deadline (`/draft <15 pemain>`, `/cleardraft`, atau opsional `FPL_COOKIE`)**: Analisis skuad Wildcard/transfer baru sebelum deadline GW lewat! Mendukung pencarian nama tanpa aksen (`Odegaard`, `Gross`, `Muharemovic`, dll).
- **Optimasi Formasi (`/formation`)**: Menghitung semua formasi legal FPL (`3-4-3` sampai `5-4-1`), menentukan Starting XI terbaik, urutan bench, dan siapa yang perlu dimasukkan/dicadangkan dibanding GW lalu.
- **Rekomendasi Transfer / Rombak (`/transfer [FT]`)**: Mengidentifikasi pemain bermasalah dan mencari pengganti terbaik sesuai budget + aturan maksimal 3 pemain per klub, lengkap dengan opsi 1 transfer vs 2 transfer (termasuk hitung-hitungan hit `-4`).
- **Strategi Power-Up / Chips (`/chips` atau `/powerup`)**: Mengecek chip yang masih tersedia di akunmu dan memberi rekomendasi kapan waktu optimal memakai **Wildcard**, **Free Hit**, **Bench Boost**, atau **Triple Captain**.

## 🚀 Cara Setup & Menjalankan

### 1. Buat Bot di Telegram (1 Menit)
1. Buka Telegram, cari **@BotFather**.
2. Kirim `/newbot`, beri nama bot dan username (harus berakhiran `bot`, misal `fpl_prediksi_gue_bot`).
3. Salin **HTTP API Token** yang diberikan oleh @BotFather.

### 2. Konfigurasi `.env`
Salin `.env.example` menjadi `.env`:
```powershell
Copy-Item .env.example .env
```
Lalu buka `.env` dan isi token bot kamu:
```env
TELEGRAM_BOT_TOKEN=123456789:ABCDefGhIJKlmNoPQRsTUVwxyZ
```

### 3. Install & Jalankan Bot
```powershell
npm install
npm start
```

### 4. Uji Coba Langsung di Terminal (Opsional, Tanpa Token Telegram)
Kamu bisa langsung tes prediksi live dari FPL API di terminal:
```powershell
npm run preview
```
Atau langsung uji analisis dengan FPL Team ID kamu:
```powershell
npm run preview -- 123456
```

### 5. Jalankan Unit Test
```powershell
npm test
```

## 🔍 Cara Mencari FPL Team ID
1. Login ke [fantasy.premierleague.com](https://fantasy.premierleague.com).
2. Klik tab **Points**.
3. Lihat URL di browser: `https://fantasy.premierleague.com/entry/123456/event/15` → angka **`123456`** adalah Team ID kamu.
4. Kirim `/setteam 123456` ke bot Telegram kamu.
