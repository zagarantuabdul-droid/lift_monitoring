# SEMS — Smart Elevator Management System

Dashboard frontend untuk sistem manajemen lift cerdas berbasis ESP32 dengan komunikasi WebSocket.

---

## Struktur Project

```
Project/
│
├── index.html              # Halaman utama dashboard
│
├── css/
│   └── style.css           # Seluruh styling (dipindahkan dari <style> di index.html)
│
├── js/
│   └── script.js           # Seluruh logika JavaScript (dipindahkan dari <script> di index.html)
│
├── images/
│   └── (kosong — tidak ada gambar lokal; semua aset visual menggunakan CSS/SVG inline)
│
├── assets/
│   ├── icons/              # (kosong — ikon menggunakan karakter Unicode/CSS)
│   ├── fonts/              # (kosong — font dimuat via Google Fonts CDN)
│   └── videos/             # (kosong — tidak ada file video lokal)
│
└── README.md               # Dokumentasi ini
```

---

## Dependensi Eksternal (CDN)

| Library | Versi | Kegunaan |
|---|---|---|
| [Chart.js](https://www.chartjs.org/) | 4.4.0 | Grafik & visualisasi data |
| [Google Fonts — Orbitron](https://fonts.google.com/specimen/Orbitron) | latest | Font display utama |
| [Google Fonts — Rajdhani](https://fonts.google.com/specimen/Rajdhani) | latest | Font body |
| [Google Fonts — JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono) | latest | Font monospace / data |

Semua library dimuat langsung dari CDN di dalam `index.html`. Tidak ada dependensi npm atau build tool.

---

## Cara Menjalankan

### Metode 1 — Buka langsung di browser
Karena website ini adalah file statis murni, cukup buka file `index.html` di browser:

```
Klik dua kali pada file index.html
```

> **Catatan:** Beberapa fitur WebSocket (koneksi ke perangkat ESP32 nyata) memerlukan server yang berjalan di jaringan yang sama.

### Metode 2 — Jalankan via Live Server (VS Code)
1. Install ekstensi **Live Server** di VS Code.
2. Buka folder `Project/` di VS Code.
3. Klik kanan `index.html` → **Open with Live Server**.
4. Browser akan terbuka otomatis di `http://127.0.0.1:5500`.

### Metode 3 — Jalankan via Python HTTP Server
```bash
cd Project/
python3 -m http.server 8080
```
Kemudian buka browser dan akses: `http://localhost:8080`

---

## Fitur Dashboard

- **Monitoring real-time** status lift (lantai aktif, arah gerak, status pintu)
- **Riwayat perjalanan** lift dengan log waktu
- **Grafik performa** menggunakan Chart.js
- **Kontrol manual** lift dari browser
- **Notifikasi toast** untuk event sistem
- **Responsive design** (mobile & desktop)
- **Tema dark** dengan palet warna biru-cyan sci-fi (SEMS Core theme)
- **WebSocket client** untuk komunikasi dengan ESP32

---

## Catatan Pengembang

- Seluruh tampilan, fungsi, animasi, dan fitur **identik 100%** dengan file `index.html` asli.
- Hanya struktur folder yang dirapikan: CSS, JS, dan HTML dipisahkan ke file masing-masing.
- Tidak ada perubahan pada nama class, id, urutan elemen, maupun logika JavaScript.
