# tools/

## render_demo_video.py

Proceduralny generator demo-wideo (synthwave: słońce, neonowa siatka, gwiazdy,
teksty na beat 90 BPM). Wymaga: numpy, Pillow (systemowy python3), ffmpeg w PATH.

    python3 tools/render_demo_video.py /tmp/demo.mp4 38   # ścieżka + CRF

Pętla 32 s jest seamless (animacje mają okres dzielący 32 s). Po wyrenderowaniu
podmień `backend/data/storage/demo_background.mp4`, zacommituj i wypchnij —
Render zbuduje nowy obraz z wideo wbudowanym w image.
