# PySentinel — System Health Monitor

PySentinel is a Python system-health project with:
- A command-line report that checks disk usage, folder size, and the five largest files.
- A local browser dashboard based on the supplied Google Stitch HTML.
- Timestamped append-only summaries in `health_log.txt`.

## Requirements

- Python 3.9 or newer
- No third-party Python packages

The dashboard uses Tailwind CSS and Google Fonts from CDNs, so its styling needs an internet connection. The Python monitoring backend uses only the standard library.

## 1. Run the internship task (command line)

Open a terminal in this folder and run:

```bash
python monitor.py
```

Enter a folder path, or press Enter to scan the current folder. Each successful run appends one line to `health_log.txt`.

## 2. Run the visual dashboard

Run:

```bash
python app.py
```

Open this address in your browser:

```text
http://127.0.0.1:8765
```

The dashboard reads real local disk and folder information. Keep the terminal window open while using it. Press `Ctrl+C` to stop the server.

To choose a different starting folder:

```bash
python app.py "C:\Users\YourUser\Downloads"
```

Replace the example path with a folder that exists on your computer.

## Project structure

```text
PySentinel/
├── app.py
├── monitor.py
├── health_log.txt
├── history.json          # created after the first dashboard scan
├── README.md
└── ui/
    ├── dashboard.html
    └── live.js
```

## Notes

- Folder scanning can take time for large directories.
- Some protected files may be skipped when Windows denies access.
- The dashboard only binds to `127.0.0.1` (your own computer).
- Do not expose this local monitoring server to a public network.
- The dashboard contains extra analytics beyond the internship's required core functions.

## 📸 Screenshots

### Main Dashboard
![PySentinel Dashboard](screenshots/dashboard.png)

### Dashboard Overview
![Dashboard Details](screenshots/dashboard2.png)

### Health Logs
![Health Logs](screenshots/health_logs.png)

### Log File
![Log File](screenshots/Log_file.png)

### Settings
![Settings](screenshots/settings.png)