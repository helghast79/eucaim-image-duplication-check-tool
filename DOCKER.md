# 🏥 Image Duplication Check Tool

A fast, robust CLI tool for detecting duplicate DICOM files (including images, PDFs, SRs, RT Structure Sets, and waveforms) in one or more folders.  
Supports large datasets, LMDB-based indexing, and multiple operation modes for flexible workflows.

---

## Purpose

In medical research, DICOM images are frequently anonymized — sometimes multiple times. This can strip or alter metadata, making it unreliable for duplicate detection. Over the years, datasets often accumulate redundant images. Image Duplicate Check Tool solves this by focusing solely on the image content or the essential data for certain SOP classes (like encapsulated PDFs, structured reports, RT structure sets, and ultrasound waveforms), allowing researchers to detect real duplicates regardless of metadata.

---

## concept

The core concept behind Image Duplicate Check Tool is that true duplicates in medical imaging datasets can only be reliably identified by analyzing the image content itself, not the metadata. This premise is grounded in the practical challenges of medical research, where DICOM images are often subjected to repeated anonymization over the years, leading to loss or alteration of identifying metadata. Relying on tags like SOPInstanceUID, PatientID, or StudyInstanceUID becomes ineffective in such scenarios.

This tool addresses this by computing hashes directly from the image’s PixelData for typical images, and from essential semantic tags for special SOP classes (e.g., EncapsulatedDocument for PDFs, ROI contour data for RT Structure Sets). This ensures that duplicate detection is based on actual medical content, not administrative or institution-specific metadata. This content-centric approach has been validated against manually curated datasets containing known duplicates and anonymized copies.

In all cases, Image Duplicate Check Tool successfully identified duplicates that were invisible to traditional DICOM comparison tools. The conceptual model aligns with real-world data management needs in longitudinal studies, multi-center trials, and retrospective data reuse — where consistency and integrity of image content matter more than metadata fidelity.

---

## 🚀 Features

- **Scans folders recursively** for DICOM files (by header, not just extension)
- **Supports multiple DICOM modalities**: images, encapsulated PDFs, SRs, RT Structure Sets, waveforms
- **Flexible operation modes**:  
  - `scan`: Index files into a database  
  - `process`: Analyze existing database for duplicates  
  - `full`: Scan and process in one step (default)
- **Efficient storage** using LMDB for large datasets
- **Progress bars** and optional memory usage logging
- **Exports**: duplicate groups (JSON), unique hashes (TXT), error logs (TXT)


# Image Duplication Check Tool — Docker Version

CLI-only Docker image for detecting duplicate DICOM files by image content.  
Interactive mode is not available in Docker.

Requires [Docker](https://docs.docker.com/get-docker/).
More info [Github](https://github.com/helghast79/eucaim-image-duplication-check-tool)

---

## Build

```sh
docker build -t eucaim-image-duplication-check-tool:1.0.0 .
```

Rebuilding with the same `-t` tag replaces the previous local image.

---

## Example

Mount your DICOM folder to `/data` and write results to the current directory (`/work`):

```sh
docker run --rm \
  -v "/absolute/path/to/dicoms:/data:ro" \
  -v "$(pwd):/work" \
  eucaim-image-duplication-check-tool:1.0.0 \
  /data -d -f /work/duplicates.json
```

- Host mount paths with spaces must be quoted (do not use `\ ` inside quotes).
- Container paths in `-v` must be absolute (`:/data`, not `:data`).

### Multiple input folders

```sh
docker run --rm \
  -v "/path/to/folder1:/data1:ro" \
  -v "/path/to/folder2:/data2:ro" \
  -v "$(pwd):/work" \
  eucaim-image-duplication-check-tool:1.0.0 \
  /data1 /data2 -d -f /work/duplicates.json
```

---

## Options

| Option | Description |
|--------|-------------|
| `-f <outputfile>` | Save duplicate groups to a JSON file (full/process mode) |
| `-m <mode>` | Mode: `full` (default), `scan`, or `process` |
| `-d` | Deep mode: scan all files, not only `.dcm` / `.dicom` |
| `-db <dbPath>` | LMDB database path (default: `/work/dicom_db`) |
| `-cl` | Clean/clear the database before scanning |
| `-ex <exportfile>` | Export unique hashes to a text file (full/process mode) |
| `-mem <interval>` | Log memory usage every N seconds (5–300) |
| `-h`, `--help` | Show help |

---

## Outputs

Written under the folder mounted at `/work` (usually your current directory):

- `duplicates.json` — duplicate groups (if `-f` is used)
- `hashes.txt` — unique hashes (if `-ex` is used)
- `dicom_db/` — LMDB index
- `scan-errors.log` — scan errors (if any)
- `memoryLog.csv` — memory log (if `-mem` is used)

The tool only reads your DICOM files; it does not modify or delete them.
