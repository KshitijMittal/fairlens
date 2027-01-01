---
title: FairLens API
emoji: ⚖️
colorFrom: indigo
colorTo: blue
sdk: gradio
sdk_version: 6.31.0
python_version: 3.12
app_file: app.py
pinned: false
---

The FairLens analysis API. It runs uploads and the three bundled samples through the
real engine and serves the result over HTTPS, storing analyses in Neon Postgres. The
web app is deployed separately.

The SDK must stay on Gradio 6.x. Gradio 5 requires `pandas<3`, and the engine pins
`pandas==3.1.0`.
