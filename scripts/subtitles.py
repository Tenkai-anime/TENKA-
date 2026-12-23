"""Kendi bilgisayarında çalışır: video/ses (Japonca, Korece, İngilizce) -> Türkçe SRT ve VTT.

Kurulum:  pip install faster-whisper transformers sentencepiece torch sacremoses
Kullanım: python subtitles.py bolum1.mp4 bolum2.mp4   (dosyalar sırayla, kuyruk olarak işlenir)
Konuşma önce İngilizceye, sonra Türkçeye çevrilir; çeviriyi yayınlamadan önce gözden geçirin.
"""
import sys
from pathlib import Path


def stamp(t: float, sep: str) -> str:
    ms = round(t * 1000)
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02}{sep}{ms:03}"


def write(path: Path, cues) -> None:
    srt = "".join(f"{i}\n{stamp(a, ',')} --> {stamp(b, ',')}\n{t}\n\n" for i, (a, b, t) in enumerate(cues, 1))
    vtt = "WEBVTT\n\n" + "".join(f"{stamp(a, '.')} --> {stamp(b, '.')}\n{t}\n\n" for a, b, t in cues)
    path.with_suffix(".tr.srt").write_text(srt, encoding="utf-8")
    path.with_suffix(".tr.vtt").write_text(vtt, encoding="utf-8")


def main(files):
    from faster_whisper import WhisperModel
    from transformers import pipeline

    speech = WhisperModel("small", compute_type="int8")
    translate = pipeline("translation", model="Helsinki-NLP/opus-mt-tc-big-en-tr")
    failed = []
    for name in files:
        try:
            segments, info = speech.transcribe(name, task="translate", vad_filter=True)
            parts = [(s.start, s.end, s.text.strip()) for s in segments if s.text.strip()]
            turkish = translate([t for _, _, t in parts], batch_size=8) if parts else []
            write(Path(name), [(a, b, r["translation_text"]) for (a, b, _), r in zip(parts, turkish)])
            print(f"Tamam: {name} ({info.language}, {len(parts)} satır)")
        except Exception as error:
            failed.append(name)
            print(f"HATA: {name}: {error}")
    if failed:
        sys.exit("Başarısız: " + ", ".join(failed))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1:])
