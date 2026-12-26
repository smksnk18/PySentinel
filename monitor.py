"""PySentinel core system and folder monitoring functions (standard library only)."""
import os
import shutil
from datetime import datetime


def disk_usage(path):
    """Return total, used and free disk space in GB."""
    total, used, free = shutil.disk_usage(path)
    factor = 1024 ** 3
    return total / factor, used / factor, free / factor


def human_size(num_bytes):
    """Convert bytes to a readable KB, MB, or GB string."""
    size = float(num_bytes)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if size < 1024 or unit == "TB":
            return f"{size:.1f} {unit}"
        size /= 1024


def folder_size(path):
    """Return the total size in bytes of readable files under path."""
    total = 0
    for root, dirs, files in os.walk(path, onerror=lambda _error: None):
        dirs[:] = [d for d in dirs if not os.path.islink(os.path.join(root, d))]
        for name in files:
            file_path = os.path.join(root, name)
            try:
                if not os.path.islink(file_path):
                    total += os.path.getsize(file_path)
            except OSError:
                continue
    return total


def largest_files(path, n=5):
    """Return up to n largest files as (size_in_bytes, filepath) tuples."""
    found = []
    for root, dirs, files in os.walk(path, onerror=lambda _error: None):
        dirs[:] = [d for d in dirs if not os.path.islink(os.path.join(root, d))]
        for name in files:
            file_path = os.path.join(root, name)
            try:
                if not os.path.islink(file_path):
                    found.append((os.path.getsize(file_path), file_path))
            except OSError:
                continue
    return sorted(found, reverse=True)[:n]


def write_log(timestamp, free_percent, scanned_folder_size):
    """Append exactly one summary line to health_log.txt."""
    log_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "health_log.txt")
    with open(log_path, "a", encoding="utf-8") as log_file:
        log_file.write(
            f"{timestamp} | Free disk: {free_percent:.1f}% | "
            f"Folder size: {human_size(scanned_folder_size)}\n"
        )


def main():
    print("=" * 54)
    print("                 PySentinel Health Report")
    print("=" * 54)

    folder = input("Enter a folder to scan (press Enter for current folder): ").strip()
    if not folder:
        folder = os.getcwd()
    folder = os.path.abspath(os.path.expanduser(folder))

    if not os.path.isdir(folder):
        print(f"\nSorry, that folder does not exist or is not accessible:\n{folder}")
        return

    try:
        total, used, free = disk_usage(folder)
    except OSError as error:
        print(f"\nCould not read disk information: {error}")
        return

    size = folder_size(folder)
    biggest = largest_files(folder, 5)
    timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    free_percent = (free / total * 100) if total else 0

    print(f"\nTimestamp:       {timestamp}")
    print(f"Scanned folder:  {folder}")
    print(f"Total disk:      {total:.2f} GB")
    print(f"Used disk:       {used:.2f} GB")
    print(f"Free disk:       {free:.2f} GB ({free_percent:.1f}%)")
    print(f"Folder size:     {human_size(size)}")
    print("\nTop 5 largest files:")
    if biggest:
        for index, (file_bytes, file_path) in enumerate(biggest, start=1):
            print(f"{index}. {human_size(file_bytes):>10}  {file_path}")
    else:
        print("No readable files found.")

    write_log(timestamp, free_percent, size)
    print("\nSummary appended to health_log.txt")


if __name__ == "__main__":
    main()
