#!/usr/bin/env python3
"""Pre-render narration lines with local Ollama Phonon (Captain Silas Blackwater).

Output: voice/<key>.wav at 24 kHz mono 16-bit. Ollama streams WAV with
RIFF/data sizes set to 0xFFFFFFFF; patch them to real sizes so every
browser's decodeAudioData accepts the files.
"""
import json, struct, subprocess, sys, urllib.request, pathlib

VOICE = "Captain Silas Blackwater"
LINES = {
    "intro": "Ashford Manor. The rain has not stopped for three days. And Victor Ashford is not going to stop it either.",
    "evidence": "The exhibits are on the table. The dead do not lie. But their houses do.",
    "discussion": "Six voices in a locked house. Every word is a performance.",
    "accusation": "The naming. Choose carefully. The wrong face walks free.",
    "verdict": "The room holds its breath. The rain finally speaks.",
    "mistrial": "Mistrial. The room could not agree. The murderer walks.",
}

out_dir = (pathlib.Path.cwd() / "voice") if (pathlib.Path.cwd() / "game.js").exists() \
    else pathlib.Path("/Users/judephillips/grayhaven/voice")
out_dir.mkdir(parents=True, exist_ok=True)

for key, text in LINES.items():
    req = urllib.request.Request(
        "http://localhost:11434/v1/audio/speech",
        data=json.dumps({"model": "phonon", "input": text, "voice": VOICE,
                         "response_format": "wav"}).encode(),
        headers={"Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=120) as r:
        data = r.read()
    assert data[:4] == b"RIFF", f"{key}: not a WAV ({data[:40]!r})"
    # Patch RIFF chunk size (bytes 4-7) and data chunk size (bytes 40-43)
    data = bytearray(data)
    struct.pack_into("<I", data, 4, len(data) - 8)
    struct.pack_into("<I", data, 40, len(data) - 44)
    p = out_dir / f"{key}.wav"
    p.write_bytes(bytes(data))
    print(f"{key}: {p.stat().st_size} bytes")
print("done")
