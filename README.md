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
- **Cross-platform**: Node.js, standalone binaries (via `pkg`), or Docker

---

## 📦 Prerequisites

- [Node.js](https://nodejs.org/) (v16 or newer recommended) **or** [Docker](https://docs.docker.com/get-docker/)
- [npm](https://www.npmjs.com/) (for local Node installs)
- For standalone binaries: [pkg](https://github.com/vercel/pkg)

---

## 🛠️ Installation

1. **Clone this repository:**
    ```sh
    git clone https://github.com/your-org/eucaim-image-duplication-check-tool.git
    cd eucaim-image-duplication-check-tool
    ```

2. **Install dependencies:**
    ```sh
    npm install
    ```

3. *(Optional)* **Install `pkg` for building standalone binaries:**
    ```sh
    npm install -g pkg
    ```

---

## ⚡ Usage

### 1. **Interactive Mode (no arguments)**

If you run the tool without any arguments, it will launch in interactive mode.  
You will be prompted to select the operation mode, add folders, and choose options (output file, export hashes, deep mode, clean database, memory logging, etc.) via a guided menu.

```sh
node findDuplicates.js
```
- Follow the prompts to configure your scan and processing.
- All options are selectable interactively.

### 2. **Argument Mode (CLI options)**

You can also run the tool with command-line arguments to set folders and options directly:

#### Scan a folder and print duplicate groups:
```sh
node findDuplicates.js /path/to/folder
```

#### Multiple folders:
```sh
node findDuplicates.js /folder1 /folder2 /folder3
```

#### Save results to file:
```sh
node findDuplicates.js /path/to/folder -f duplicates.json
```

#### Export unique hashes:
```sh
node findDuplicates.js /path/to/folder -ex hashes.txt
```

#### Deep mode (scan all files, not just .dcm/.dicom):
```sh
node findDuplicates.js /path/to/folder -d
```

#### Memory usage logging:
```sh
node findDuplicates.js /path/to/folder -mem 60
```
*(Logs memory usage every 60 seconds to `memoryLog.csv`)*

#### Database modes:
- **Scan only (index files, no duplicate search):**
    ```sh
    node findDuplicates.js /path/to/folder -m scan
    ```
- **Process only (analyze existing database):**
    ```sh
    node findDuplicates.js -m process -db ./dicom_db
    ```

#### Clean database:
```sh
node findDuplicates.js /path/to/folder -cl
```

---

## 🐳 Docker

Requires [Docker](https://docs.docker.com/get-docker/) (Docker Compose optional).

### Build the image

```sh
docker build -t eucaim-image-duplication-check-tool:1.0.0 .
```

### Volume layout

| Host path | Container path | Purpose |
|-----------|----------------|---------|
| Your DICOM folder | `/data` | Input (mount read-only) |
| Your results folder | `/work` | Outputs: `dicom_db/`, `duplicates.json`, logs |

Default database and logs are written under `/work` via `EUCAIM_BASE_DIR`.

### Command-line mode

```sh
mkdir -p output

docker run --rm \
  -v "/absolute/path/to/dicoms:/data:ro" \
  -v "$(pwd)/output:/work" \
  eucaim-image-duplication-check-tool:1.0.0 \
  /data -d -f /work/duplicates.json
```

Scan then process (large datasets):

```sh
docker run --rm \
  -v "/absolute/path/to/dicoms:/data:ro" \
  -v "$(pwd)/output:/work" \
  eucaim-image-duplication-check-tool:1.0.0 \
  /data -m scan -d -cl

docker run --rm \
  -v "$(pwd)/output:/work" \
  eucaim-image-duplication-check-tool:1.0.0 \
  -m process -f /work/duplicates.json -ex /work/hashes.txt
```

### Interactive mode

Use `-it` so prompts work:

```sh
docker run --rm -it \
  -v "/absolute/path/to/dicoms:/data" \
  -v "$(pwd)/output:/work" \
  eucaim-image-duplication-check-tool:1.0.0
```

When prompted for folders, enter container paths (e.g. `/data`).

### Docker Compose

```sh
# Place DICOMs in ./data (or set INPUT_DIR) and results go to ./output (or OUTPUT_DIR)
mkdir -p data output

INPUT_DIR=./data OUTPUT_DIR=./output \
  docker compose run --rm find-duplicates /data -d -f /work/duplicates.json
```

Interactive:

```sh
docker compose run --rm find-duplicates
```

All CLI options (`-f`, `-m`, `-d`, `-db`, `-cl`, `-ex`, `-mem`, `-h`) work the same as the native binary.

---

## 🛠️ Build Standalone Executables

- **Install `pkg` globally:**
    ```sh
    npm install -g pkg
    ```
- **Download LMDB prebuilds:**
    ```sh
    npm i -g prebuildify-ci
    npm run download-lmdb-prebuilds
    ```
- **Build executables:**
    ```sh
    pkg .
    ```
- **Run the executable:**
    ```sh
    ./dist/eucaim-image-duplication-check-tool-macos /path/to/folder
    # or 
    eucaim-image-duplication-check-tool-linux /path/to/folder
    # or
    eucaim-image-duplication-check-tool-win.exe /path/to/folder
    ```
    > **Note:**  
    > If you experience issues running the executable on Linux or macOS, ensure it is executable by running:
    > ```sh
    > chmod +x ./eucaim-image-duplication-check-tool-linux
    > chmod +x ./eucaim-image-duplication-check-tool-macos
    > ```

| Option                | Description                                                                                   |
|-----------------------|-----------------------------------------------------------------------------------------------|
| `-f <outputfile>`     | Output file for duplicate groups (JSON, only in full/process mode)                            |
| `-m <mode>`           | Mode: `full`, `scan`, or `process` (default: `full`)                                          |
| `-d`                  | Deep mode: scan all files, not just .dcm/.dicom                                               |
| `-db <dbPath>`        | Path to LMDB database directory (default: `./dicom_db`)                                       |
| `-cl`                 | Clean database if it exists (otherwise append to the database)                                |
| `-ex <exportfile>`    | Export list of unique hashes to a text file (process mode only)                               |
| `-mem <interval>`     | Memory usage logging interval in seconds (default: 30, min: 5, max: 300)                     |
| `-h, --help`          | Show help message                                                                             |

---

## 📂 Output Files

- **duplicates.json**: List of duplicate groups (arrays of file paths, one array per hash group)
- **hashes.txt**: List of unique hashes (one per line)
- **scan-errors.log**: Errors encountered during scanning (one error per line)
- **memoryLog.csv**: Memory usage over time (if enabled, csv with [timelapse(s),RSS memory,Heap memory])

---

## 🧩 How It Works

- **DICOM detection**: Files are checked by header, not just extension.
- **Hashing**:  
    - Images: PixelData  
    - Encapsulated PDF: EncapsulatedDocument  
    - SR: ContentSequence  
    - RT Structure Set: StructureSetROISequence, ROIContourSequence, RTROIObservationsSequence  
    - Waveform: WaveformSequence  
- **Duplicates**: Files with the same hash are considered duplicates.

---

## ❓ Troubleshooting & FAQ

- **Q: How do I run this with Docker?**  
A: Build with `docker build -t eucaim-image-duplication-check-tool:1.0.0 .`, then mount your DICOM folder to `/data` and an output folder to `/work`. See the [Docker](#-docker) section above.

- **Q: The tool is slow or uses a lot of memory!**  
  A: Use memory logging (`-mem`) to monitor usage. For huge datasets, use `scan` and `process` modes separately.

- **Q: I get "Database does not exist" in process mode.**  
  A: Run a scan first to create the database.

- **Q: Some files are skipped or errors are logged.**  
  A: Check `scan-errors.log` for details. Only valid DICOM files are processed.

- **Q: Can I use this on non-DICOM files?**  
A: Only DICOM files are supported. Use `-d` to scan all files, but only DICOMs will be processed.

- **Q: I have downloaded the executable for macOS. Will it work on Linux?**  
A: No, use the specific OS executable for your system.

- **Q: Will this tool modify, change, or delete files on my computer?**  
A: No, this tool will not change or delete your files or folders. It will create database files in the tool's folder, a `scan-errors.log` if errors occur, and optionally a JSON file with duplicate results (if the `-f <path/to/file>` argument is used).

- **Q: Does this tool work with waveform DICOM files (e.g., ultrasounds), encapsulated PDFs, or DICOMs from RT and SR modalities?**  
A: Yes, but most anonymization protocols may remove, change, or mask the data used for hashing. In such cases, duplicates may not be detected, and the tool only identifies exact matches, not similar images.

- **Q: Can two different images be falsely flagged as identical?**  
A: Theoretically yes, but it is extremely unlikely. The SHA-256 hashing process produces 256-bit hashes (≈1.16 × 10⁷⁷ possible outputs). The probability of a collision is astronomically low.

- **Q: Can I set two different databases for two different folders?**  
A: Yes. Run the following commands to create separate databases:
```sh
find-duplicates-osVersion <folder1> -m scan -db <path/to/database1>
find-duplicates-osVersion <folder2> -m scan -db <path/to/database2>
```

- **Q: I have a folder with DICOMs but they were ignored by the tool. What’s wrong?**  
A: Likely causes: files have no extension or a non-standard one and `-d` (deep mode) was not used, lack of read permissions, or files are not P10 standard DICOMs.

- **Q: Can I use the data stored in the database file after the scan is done?**  
A: Yes. LMDB databases can be opened with most programming languages. The data is not encrypted and includes PatientID, StudyInstanceUID, SeriesInstanceUID, SOPInstanceUID, SOPClassUID, Modality, hash, and filePath.

- **Q: I ran the tool on a folder with a few files but found more duplicates than expected. Why?**  
A: If the same database path is used for multiple runs (default is the current folder), data is appended. Use `-cl` to clear the database or specify a new path with `-db <path/to/database>`.

- **Q: How can I export the list of hashes of my dataset?**  
A: Run scan mode first, then process with the `-ex` option. For example:
```sh
find-duplicates-osVersion <folder1> -m scan -d -cl
find-duplicates-osVersion -m process -ex
```

---


## 🤝 Contributing

Pull requests and issues are welcome!  
Please open an issue for bugs or feature requests.

---

## 📜 License

This project is licensed under the MIT License.