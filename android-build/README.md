# Cosmic Nix Android

Android build of the Cosmic Nix app (Flask backend + Vite frontend) for **Termux**.

## Architecture

The app is a self-contained web app:

- **Frontend**: React/Vite build served from `static/vite/`
- **Backend**: Flask server (`server.py`) that serves the frontend and all `/api/*` routes

## Install & Run (Termux)

1. Open **Termux** on your Android tablet
2. Install Python + Flask:
   ```
   pkg install python
   pip install flask numpy
   ```
3. Push this folder to the tablet (via `adb push` or open in a file manager)
4. Run the launcher:
   ```
   cd CosmicNix-Android
   bash run.sh
   ```
5. Open the app in a browser:
   ```
   http://127.0.0.1:8080
   ```

## How it works

- The launcher (`run.sh`) starts the Flask server internally.
- The Flask server discovers the frontend in `static/vite/` and serves it at `/`.
- All `/api/*` routes are served by the Flask backend.
- If the internal server fails to start, you can start the server manually:
  ```
  python3 server.py
  ```
  then open `http://127.0.0.1:8080` in your browser.

## File layout

```
CosmicNix-Android/
├── server.py            Flask backend entry point
├── config.py            Configuration
├── requirements.txt     Python dependencies
├── run.sh               Launch script
├── static/
│   ├── vite/            Frontend build (index.html, main.js, main.css...)
│   ├── vendor/          Vendor assets
│   └── index.html
└── README.md            This file
```

## Notes

- The `engine_cpp` native addon is **optional** — the server falls back to CPU-only processing if it is missing.
- The server runs on `127.0.0.1` (localhost) by default, so it is only reachable from the tablet itself.
