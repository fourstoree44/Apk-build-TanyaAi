// Harus diimpor paling awal, sebelum modul lain membaca process.env.
// .env dibaca lebih dulu dan menang; secrets.env cuma mengisi yang belum ada.
for (const f of ['.env', 'secrets.env']) {
  try { process.loadEnvFile(f); } catch { /* file tidak ada: pakai variabel dari panel */ }
}
