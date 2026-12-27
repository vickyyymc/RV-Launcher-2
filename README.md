<p align="center">
  <img src="build/icon.png" alt="Logo RV Launcher" width="140">
</p>

<h1 align="center">RV Launcher 2</h1>
<p align="center"><b>Play Minecraft, Your Way</b><br>Launcher Minecraft Java untuk Windows, versi PC dari keluarga RadeonLauncher</p>

<p align="center">
  <a href="../../releases"><b>⬇️ Unduh di halaman Releases</b></a>
</p>

---

> [!IMPORTANT]
> **Proyek independen.** RV Launcher **tidak resmi** dan tidak berafiliasi dengan Mojang Studios maupun Microsoft. Minecraft adalah merek dagang Mojang AB / Microsoft Corporation. Anda tetap perlu memiliki Minecraft Java Edition untuk bermain online.

> [!WARNING]
> ### Windows mungkin menampilkan peringatan saat membuka aplikasi
> File `.exe` RV Launcher **belum ditandatangani secara digital** (sertifikat berbayar), jadi Windows SmartScreen bisa menampilkan **"Windows protected your PC"**, dan beberapa antivirus bisa menandainya secara keliru. Ini normal untuk proyek baru.
>
> **Cara membukanya:** klik **More info** lalu **Run anyway**.
>
> **Unduh hanya dari halaman [Releases](../../releases) repo ini.** Jangan percaya file dengan nama sama dari situs lain.

> [!TIP]
> ### Periksa keaslian file (disarankan)
> Setiap rilis mencantumkan **SHA‑256**. Setelah mengunduh, buka PowerShell dan jalankan:
> ```powershell
> Get-FileHash .\RVLauncher-1.0.0-Setup.exe -Algorithm SHA256
> ```
> Ganti nama file sesuai yang Anda unduh. Bandingkan hasilnya dengan SHA‑256 di catatan rilis. Kalau **tidak sama, jangan dibuka**.

> [!NOTE]
> ### Mesin Rust (Horizon)
> Instance bertipe **Horizon (Rust)** memakai mesin [Horizon](https://github.com/horizon-rust/horizon) (LGPL‑3.0+) yang diunduh otomatis saat Anda menekan Mainkan. Mesin ini **masih eksperimental** dan butuh **akun Microsoft yang memiliki Minecraft Java** (mode offline tidak didukung). Tidak mendukung mod Fabric/Forge.

Berbeda dengan RV Launcher 1 yang bertema anime, RV Launcher 2 memakai tema gelap merah-oranye yang sama dengan RadeonLauncher.

## Syarat sistem

- Windows 10 atau 11, 64-bit
- Koneksi internet (game, Java, dan aset diunduh otomatis)
- RAM 4 GB atau lebih disarankan, dan ruang kosong beberapa GB

## Cara pasang

1. Buka halaman [Releases](../../releases).
2. Unduh `RVLauncher-<versi>-Setup.exe` (pemasang) atau `-Portable.exe` (tanpa pemasangan).
3. Buka file itu. Kalau muncul peringatan, lihat kotak peringatan di atas.
4. Buat instance, pilih versi, lalu tekan **Mainkan**.

Data tersimpan di `%APPDATA%\RVLauncher`.

## Fitur

- Instance terpisah per versi: Vanilla, Fabric, Forge, NeoForge, dan **Horizon (Rust)**.
- Java resmi Mojang diunduh otomatis (tidak perlu memasang Java sendiri).
- Pencarian dan pemasangan mod dari Modrinth, termasuk dependensi wajib. Aktif/nonaktif, hapus, cek pembaruan.
- Kelola Resource Packs dan Shader Packs per instance. Untuk instance Horizon ada tab **Jelajah Horizon** yang mencari di katalog resmi Horizon.
- Popup unduhan dengan kecepatan, sisa waktu, jeda/lanjut, dan batal.
- Akun offline dan akun Microsoft (device code).
- Mode ringan untuk PC lemah: efek kaca dan animasi bisa dimatikan. Otomatis mati di PC dengan RAM 4 GB atau CPU 4 inti ke bawah.
- Delapan warna aksen. Latar dan gambar popup unduhan bisa diganti dengan gambar Anda sendiri (Pengaturan > Tampilan). Latar bawaan adalah karya orisinal.

### Mesin Rust (Horizon)

Pilih loader **Horizon (Rust)** saat membuat instance, lalu tekan **Mainkan**. Dalam satu klik, RV Launcher mengunduh build Horizon (diperiksa SHA‑256 dan tanda tangan Ed25519 resminya), Minecraft versi yang dibutuhkan Horizon, Java, dan server jar, lalu menyiapkan datanya secara otomatis. Pertama kali butuh beberapa menit. Versi Minecraft mengikuti Horizon (saat ini 26.4.1). Starling hanya untuk Android, jadi tidak dipakai di sini.

## Login Microsoft

Butuh Azure App ID milik Anda sendiri:

1. Buka portal.azure.com > Microsoft Entra ID > App registrations > New registration.
2. Jenis akun: *Personal Microsoft accounts only*. Redirect URI dikosongkan.
3. Tab Authentication > aktifkan *Allow public client flows*.
4. Salin *Application (client) ID* ke RV Launcher: Pengaturan > Umum > Azure App ID.

Aplikasi baru perlu didaftarkan ke Minecraft API agar login berjalan. Lihat https://aka.ms/AppRegInfo.

## Membangun sendiri

```
npm ci
npm test        # uji mesin (tanpa internet)
npm start       # jalankan
npm run dist    # bangun .exe (di Windows)
```

Build otomatis: workflow `Build RV Launcher` di GitHub Actions membangun .exe dan menerbitkannya ke Releases.

## Keamanan

- Jendela antarmuka terisolasi (contextIsolation, sandbox, tanpa nodeIntegration) dengan Content-Security-Policy ketat.
- Token Microsoft disimpan terenkripsi lewat DPAPI Windows (Electron safeStorage).
- Unduhan Minecraft diperiksa SHA‑1, dan build Horizon diperiksa SHA‑256 serta tanda tangan. Jalur berkas dari luar dicek agar tidak keluar dari folder instance.
- Tautan eksternal hanya https.

## Lisensi

[GPL‑3.0](LICENSE). Horizon (LGPL‑3.0+) tidak disertakan di dalam kode, hanya diunduh saat dipakai.
