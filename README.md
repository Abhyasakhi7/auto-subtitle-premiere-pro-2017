# Auto Subtitle Generator — Premiere Pro CC 2017

Timeline Clip Edition: panel membaca satu klip audio/video yang dipilih pada sequence aktif, lalu memproses rentang In/Out dari media sumber dengan Whisper dan menghasilkan SRT.

## Persyaratan
- Adobe Premiere Pro CC 2017 (PPRO 11.x).
- Python 3.9–3.11 dan virtual environment di `backend\.venv`.
- `openai-whisper`, PyTorch, dan FFmpeg tersedia pada environment yang dipakai.
- Model Whisper diunduh saat pertama kali digunakan.

## Alur penggunaan
1. Pilih tepat satu klip audio/video pada timeline sequence aktif.
2. Buka panel Auto Subtitle Generator.
3. Tekan **Refresh** jika nama klip belum diperbarui.
4. Pilih bahasa dan model (Large menjadi default).
5. Tekan **Create Subtitle**.
6. SRT dibuat di folder media sumber dengan akhiran `_AutoSubtitle.srt`.
7. Import SRT ke Project panel dan tarik ke sequence.

SRT memakai timestamp posisi klip pada sequence. Backend hanya mentranskripsikan rentang source In/Out klip yang dipilih.

## Menyiapkan backend
Dari folder project:

```powershell
cd backend
py -3.10 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Jika environment `.venv` sudah ada dan Whisper/FFmpeg sudah berfungsi, tidak perlu membuat ulang. Panel otomatis mencoba menjalankan `backend\.venv\Scripts\python.exe` terlebih dahulu.

## Memasang panel
Salin folder `AutoSubtitle` ke:

```text
%APPDATA%\Adobe\CEP\extensions\AutoSubtitle
```

Debug Mode untuk Premiere 2017 11.1.2 (CEP 7) dapat diaktifkan melalui PowerShell:

```powershell
reg add "HKCU\Software\Adobe\CSXS.7" /v PlayerDebugMode /t REG_SZ /d 1 /f
```

Restart Premiere dan buka `Window > Extensions > Auto Subtitle Generator`.

## Batasan versi ini
- Pilih satu klip saja dalam satu kali proses.
- Klip harus memiliki ProjectItem media sumber yang online.
- Transkripsi membaca file media sumber, bukan hasil campuran seluruh track atau efek audio sequence. Perubahan speed, reverse, nesting, multicam, dan efek audio Premiere tidak otomatis direproduksi oleh backend.
- SRT dihasilkan otomatis, tetapi masih perlu di-import dan ditarik ke sequence secara manual. Pembuatan caption track otomatis belum diaktifkan.
- Timestamp sequence mengasumsikan klip berjalan pada kecepatan normal (100%).

## Troubleshooting
- Pesan tidak ada klip: klik satu klip di timeline, bukan item di Project panel.
- FFmpeg tidak ditemukan: pastikan `ffmpeg -version` berjalan dan Premiere diluncurkan setelah PATH FFmpeg tersedia.
- Python tidak berjalan: pastikan `backend\.venv\Scripts\python.exe` ada dan Whisper terpasang di dalamnya.
- Media offline atau path kosong: relink media di Premiere.
