# RV Launcher 2

Launcher Minecraft Java untuk **Windows**, versi PC dari keluarga RadeonLauncher. Tema gelap merah-oranye dengan sidebar kiri, daftar instance, bilah status, dan popup unduhan bergambar. Warna aksen sama dengan RadeonLauncher Android (kuning, oranye, merah).
berbeda dengan Rv launcher 1, yang memiliki tema anime walaupun sama-sama memiliki mesin rust 

> Proyek independen. Tidak berafiliasi dengan Mojang Studios maupun Microsoft. Minecraft adalah merek dagang Mojang AB / Microsoft Corporation. Game diunduh langsung dari server resmi Mojang.

## Fitur

- Instance terpisah per versi: Vanilla, Fabric, Forge, NeoForge.
- Java resmi Mojang diunduh otomatis (tidak perlu memasang Java sendiri).
- Pencarian dan pemasangan mod dari Modrinth, termasuk dependensi wajib. Aktif/nonaktif, hapus, cek pembaruan.
- Kelola Resource Packs dan Shader Packs per instance. Browser versi Minecraft.
- Popup unduhan dengan kecepatan, sisa waktu, jeda/lanjut, dan batal.
- Akun offline dan akun Microsoft (device code).
- Mode ringan untuk PC lemah: efek kaca dan animasi bisa dimatikan. Otomatis mati di PC dengan RAM 4 GB atau CPU 4 inti ke bawah.
- Delapan warna aksen. Latar dan gambar popup unduhan bisa diganti dengan gambar Anda sendiri (Pengaturan > Tampilan). Latar bawaan adalah karya orisinal.

Mesin Rust: tersedia lewat Horizon (loader "Horizon (Rust)", Minecraft 26.3, wajib akun Microsoft pemilik game). Starling sendiri hanya untuk Android, jadi hanya tersedia di versi Android.

## Memakai

Unduh `RVLauncher-<versi>-Setup.exe` atau `-Portable.exe` dari halaman Releases. File belum ditandatangani digital, jadi SmartScreen bisa memberi peringatan.

Data tersimpan di `%APPDATA%\RVLauncher`.

### Login Microsoft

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
- Semua unduhan diperiksa SHA-1. Jalur berkas dari luar dicek agar tidak keluar dari folder instance.
- Tautan eksternal hanya https.

## Lisensi

Belum ditentukan oleh pemilik repo. Tambahkan berkas LICENSE sebelum membagikan kode.
