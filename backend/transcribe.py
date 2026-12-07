#!/usr/bin/env python
"""Transcribe the selected Premiere timeline clip to an SRT file."""
import argparse
import glob
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def srt_timestamp(seconds: float) -> str:
    milliseconds = max(0, int(round(seconds * 1000)))
    hours, remainder = divmod(milliseconds, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    secs, millis = divmod(remainder, 1000)
    return f"{hours:02}:{minutes:02}:{secs:02},{millis:03}"


def find_ffmpeg():
    executable = shutil.which("ffmpeg")
    if executable:
        return executable
    if sys.platform == "win32":
        package_root = Path.home() / "AppData" / "Local" / "Microsoft" / "WinGet" / "Packages"
        matches = glob.glob(str(package_root / "Gyan.FFmpeg*" / "*" / "bin" / "ffmpeg.exe"))
        if matches:
            return matches[0]
    return None


def main():
    parser = argparse.ArgumentParser(description="Transcribe a selected Premiere clip into SRT.")
    parser.add_argument("input", help="Path to the selected clip's source media")
    parser.add_argument("--language", default="Indonesian")
    parser.add_argument("--model", default="large",
                        choices=["tiny", "base", "small", "medium", "large"])
    parser.add_argument("--output", default=None, help="Output .srt path")
    parser.add_argument("--start", type=float, default=0.0,
                        help="Source media In point in seconds")
    parser.add_argument("--end", type=float, default=None,
                        help="Source media Out point in seconds")
    parser.add_argument("--timeline-offset", type=float, default=0.0,
                        help="Selected clip start on the active sequence, in seconds")
    parser.add_argument("--beam-size", type=int, default=5)
    args = parser.parse_args()

    source = Path(args.input).expanduser().resolve()
    if not source.is_file():
        print(f"ERROR: File sumber tidak ditemukan: {source}", file=sys.stderr)
        return 2
    if args.start < 0 or (args.end is not None and args.end <= args.start):
        print("ERROR: In/Out point klip tidak valid.", file=sys.stderr)
        return 2

    try:
        import whisper
    except ImportError:
        print("ERROR: Whisper belum terpasang pada Python virtual environment.", file=sys.stderr)
        return 3

    output = Path(args.output).expanduser().resolve() if args.output else source.with_name(source.stem + "_AutoSubtitle.srt")
    language = None if args.language.lower() == "auto" else args.language
    transcription_input = str(source)
    temporary_dir = None

    # Decode only the selected source range so unused portions of a long source file
    # are not transcribed. FFmpeg must be available in PATH.
    if args.end is not None:
        duration = args.end - args.start
        ffmpeg = find_ffmpeg()
        if not ffmpeg:
            print("ERROR: FFmpeg tidak ditemukan di PATH. Buka Premiere dari terminal yang memiliki FFmpeg di PATH, atau tambahkan FFmpeg ke PATH Windows.", file=sys.stderr)
            return 5
        temporary_dir = tempfile.mkdtemp(prefix="autosubtitle_")
        trimmed_audio = Path(temporary_dir) / "selected_clip.wav"
        command = [
            ffmpeg, "-y", "-ss", str(args.start), "-i", str(source),
            "-t", str(duration), "-vn", "-ac", "1", "-ar", "16000",
            "-c:a", "pcm_s16le", str(trimmed_audio)
        ]
        print("Mengambil bagian audio dari klip terpilih...", flush=True)
        result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        if result.returncode != 0 or not trimmed_audio.exists():
            print("ERROR: FFmpeg gagal mengambil audio klip. " + result.stderr[-1200:], file=sys.stderr)
            shutil.rmtree(temporary_dir, ignore_errors=True)
            return 5
        transcription_input = str(trimmed_audio)

    try:
        print(f"Loading Whisper model: {args.model}", flush=True)
        model = whisper.load_model(args.model)
        print("Transcribing selected clip...", flush=True)
        result = model.transcribe(
            transcription_input,
            language=language,
            task="transcribe",
            verbose=False,
            fp16=False,
            beam_size=args.beam_size,
            temperature=0,
            condition_on_previous_text=True
        )

        segments = result.get("segments", [])
        if not segments:
            print("ERROR: Tidak ada ucapan yang berhasil dikenali.", file=sys.stderr)
            return 4

        output.parent.mkdir(parents=True, exist_ok=True)
        with output.open("w", encoding="utf-8-sig", newline="\n") as handle:
            index = 0
            for segment in segments:
                text = " ".join(segment.get("text", "").strip().split())
                if not text:
                    continue
                index += 1
                # Shift captions to the selected clip's position on the sequence.
                start = float(segment.get("start", 0.0)) + args.timeline_offset
                end = max(float(segment.get("end", start + 0.2)) + args.timeline_offset, start + 0.2)
                handle.write(f"{index}\n{srt_timestamp(start)} --> {srt_timestamp(end)}\n{text}\n\n")

        print(f"SUCCESS: {output}", flush=True)
        return 0
    finally:
        if temporary_dir:
            shutil.rmtree(temporary_dir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
