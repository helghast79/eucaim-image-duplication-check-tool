# 🏥 Image Duplication Check Tool - Release Notes

## Version 1.0.0

### 📦 Download the Right Executable

Choose the executable that matches your operating system:

- **macOS**: `eucaim-image-duplication-check-tool-macos`
- **Linux**: `eucaim-image-duplication-check-tool-linux`
- **Windows**: `eucaim-image-duplication-check-tool-win.exe`

### 🐳 Docker (any OS with Docker)

Build from source:

```bash
docker build -t eucaim-image-duplication-check-tool:1.0.0 .
```

Run (mount your DICOM folder to `/data` and an output folder to `/work`):

```bash
mkdir -p output

docker run --rm \
  -v "/absolute/path/to/dicoms:/data:ro" \
  -v "$(pwd)/output:/work" \
  eucaim-image-duplication-check-tool:1.0.0 \
  /data -d -f /work/duplicates.json
```

Interactive mode needs a TTY:

```bash
docker run --rm -it \
  -v "/absolute/path/to/dicoms:/data" \
  -v "$(pwd)/output:/work" \
  eucaim-image-duplication-check-tool:1.0.0
```

Or use Compose: `docker compose run --rm find-duplicates /data -d -f /work/duplicates.json`

### 🚀 Quick Start

#### 1. Make the Executable Runable (Linux/macOS)

On Linux or macOS, you may need to make the file executable first:

```bash
chmod +x eucaim-image-duplication-check-tool-linux    # For Linux
chmod +x eucaim-image-duplication-check-tool-macos    # For macOS
```

#### 2. Run the Tool

**Interactive Mode** (Recommended for first-time users):
```bash
./eucaim-image-duplication-check-tool-macos
# or
./eucaim-image-duplication-check-tool-linux
# or
eucaim-image-duplication-check-tool-win.exe
```

The tool will guide you through selecting folders, operation modes, and options via an interactive menu.

**Command-Line Mode** (For automation and scripts):

Scan a single folder:
```bash
./eucaim-image-duplication-check-tool-macos /path/to/your/dicom/folder
```

Scan multiple folders:
```bash
./eucaim-image-duplication-check-tool-macos /folder1 /folder2 /folder3
```

Save results to a file:
```bash
./eucaim-image-duplication-check-tool-macos /path/to/folder -f duplicates.json
```

### 📋 Common Use Cases

#### Find duplicates in a folder:
```bash
./eucaim-image-duplication-check-tool-macos /path/to/dicom/folder -f results.json
```

#### Scan all files (not just .dcm/.dicom extensions):
```bash
./eucaim-image-duplication-check-tool-macos /path/to/folder -d -f results.json
```

#### Two-step process (for large datasets):
```bash
# Step 1: Index files
./eucaim-image-duplication-check-tool-macos /path/to/folder -m scan -d

# Step 2: Find duplicates
./eucaim-image-duplication-check-tool-macos -m process -f duplicates.json
```

#### Export unique hashes:
```bash
./eucaim-image-duplication-check-tool-macos /path/to/folder -m scan -d
./eucaim-image-duplication-check-tool-macos -m process -ex hashes.txt
```

### ⚙️ Available Options

| Option | Description |
|--------|-------------|
| `-f <outputfile>` | Save duplicate groups to a JSON file |
| `-m <mode>` | Operation mode: `full` (default), `scan`, or `process` |
| `-d` | Deep mode: scan all files, not just .dcm/.dicom |
| `-db <dbPath>` | Custom database path (default: `./dicom_db`) |
| `-cl` | Clean/clear existing database before scanning |
| `-ex <exportfile>` | Export unique hashes to a text file |
| `-mem <interval>` | Log memory usage every N seconds (5-300) |
| `-h, --help` | Show help message |

### 📂 Output Files

The tool creates the following files in the current directory:

- **`duplicates.json`**: List of duplicate groups (arrays of file paths)
- **`hashes.txt`**: List of unique hashes (if exported)
- **`scan-errors.log`**: Errors encountered during scanning
- **`dicom_db/`**: LMDB database directory (stores indexed file information)
- **`memoryLog.csv`**: Memory usage over time (if enabled)

### 🔒 Important Notes

- **No file modifications**: This tool **does not modify, change, or delete** your DICOM files. It only reads them and creates output files.
- **Database location**: By default, the tool creates a `dicom_db` folder in the same directory as the executable. Use `-db` to specify a different location.
- **Permissions**: Ensure you have read permissions for the folders you want to scan.
- **Cross-platform**: Each executable is OS-specific. Use the macOS version on macOS, Linux version on Linux, and Windows version on Windows. For a single image that runs anywhere Docker is available, use the Docker build instead.

### 🎯 What This Tool Does

Image Duplication Check Tool detects duplicate DICOM files by analyzing **image content** (PixelData) rather than metadata. This is especially useful for:

- Medical research datasets that have been anonymized multiple times
- Identifying true duplicates when metadata has been altered or stripped
- Supporting multiple DICOM modalities: images, PDFs, SRs, RT Structure Sets, and waveforms

The tool uses SHA-256 hashing to identify files with identical content, making it highly reliable for duplicate detection.

### ❓ Troubleshooting

**Q: The executable won't run on Linux/macOS**  
A: Make sure it's executable: `chmod +x eucaim-image-duplication-check-tool-linux`

**Q: Some files are being skipped**  
A: Use `-d` flag to scan all files, not just those with .dcm/.dicom extensions. Check `scan-errors.log` for details.

**Q: I want to start fresh**  
A: Use the `-cl` flag to clean the database, or specify a new database path with `-db <path>`

**Q: The tool is using too much memory**  
A: For large datasets, use separate `scan` and `process` modes. Monitor memory with `-mem <interval>`.

### 📖 More Information

For detailed documentation, examples, and advanced usage, see the [README.md](https://github.com/your-org/eucaim-image-duplication-check-tool/blob/main/README.md) file.

---

**Need help?** Open an issue on GitHub or check the troubleshooting section in the README.
