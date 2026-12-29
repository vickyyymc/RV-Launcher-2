'use strict';
// Konfigurasi bawaan RV Launcher.
//
// DEFAULT_MS_CLIENT_ID: Azure "Application (client) ID" milik Anda untuk login Microsoft.
// Isi SEKALI di sini (contoh: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'), lalu bangun ulang rilis. Setelah itu
// pengguna tidak perlu mengisi apa pun: tombol "Masuk Microsoft" langsung bekerja.
// ID ini BUKAN rahasia (aplikasi publik tanpa client secret), jadi aman ada di repo publik.
// Syarat agar login benar-benar berhasil:
//   1. App registration: "Personal Microsoft accounts only", Allow public client flows = Yes.
//   2. Aplikasi sudah disetujui Mojang lewat formulir https://aka.ms/AppRegistration
//      (tanpa ini, langkah terakhir login ditolak dengan error 403).
// Jangan memakai App ID milik launcher lain.
const DEFAULT_MS_CLIENT_ID = '';

module.exports = { DEFAULT_MS_CLIENT_ID };
