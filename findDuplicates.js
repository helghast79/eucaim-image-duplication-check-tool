const fs = require('fs')
const fsPromises = require('fs/promises')
const path = require('path')
const cliProgress = require('cli-progress')
const os = require('os')
const crypto = require('crypto')
const dicomParser = require('dicom-parser')
const prompts = require('@inquirer/prompts')
const { select } = require('inquirer-select-pro')

const isPkg = typeof process.pkg !== 'undefined'
// EUCAIM_BASE_DIR lets Docker (and similar) redirect DB/logs/default outputs to a mounted workdir
const baseDir = process.env.EUCAIM_BASE_DIR
    ? path.resolve(process.env.EUCAIM_BASE_DIR)
    : (isPkg ? path.dirname(process.execPath) : __dirname)
let dbPath = null
const { open } = require('lmdb')

const version = '1.0.0' // Version of the tool, can be used for logging or display
const executedFile = path.basename(__filename)

const validExtensions = ['.dcm', '.dicom']

let db  // LMDB database instance, will be set in validateAndProcessInputs
let mode = 'full' //full, scan, process
let outputFile = null
let folders = []
const errors = []
let deepMode = false
let cleanDb = false
let memoryLogging = false 
let memoryUsageInterval = 30 // seconds
let exportHashFilename = null

const interactiveMode = process.argv.length <= 2
const isDocker = process.env.EUCAIM_DOCKER === '1'

if (interactiveMode && isDocker) {
    console.error(`
Interactive mode is not available in Docker (host folders cannot be drag-and-dropped into the container).

Mount your DICOM folder and pass CLI arguments, for example:

  docker run --rm \\
    -v "/absolute/path/to/dicoms:/data:ro" \\
    -v "$(pwd):/work" \\
    eucaim-image-duplication-check-tool:1.0.0 \\
    /data -d -f /work/duplicates.json

Use -h for the full list of options.
`)
    process.exit(1)
}

// user is using the arg mode
if(!interactiveMode){

    for (let i = 2; i < process.argv.length; i++) {
        const arg = process.argv[i]

        if (arg === '-h' || arg === '--help') {
            console.log(`
    Usage: ${isPkg ? '' : 'node'} ${isPkg ? 'eucaim-image-duplication-check-tool' : executedFile} <folder1> [folder2 ...] [options]

    Options:
    -f <outputfile>   Output file for duplicate groups (JSON, only in full/process mode)
    -m <mode>         Mode: 'full', 'scan', or 'process' (default: full)
    -d                Deep mode: scan all files, not just .dcm or .dicom (only in full/scan mode)
    -db <dbPath>      Path to LMDB database directory (default: ./dicom_db)
    -cl               Clean database if it exists
    -ex <exportfile>  Export list of hashes to a text file (only in full/process mode)
    -mem <interval>   Memory usage logging interval in seconds (default: 30)
    -h, --help        Show this help message

    Examples:
    ${isPkg ? '' : 'node'} ${isPkg ? 'eucaim-image-duplication-check-tool' : executedFile} /data/dicoms -m scan
    ${isPkg ? '' : 'node'} ${isPkg ? 'eucaim-image-duplication-check-tool' : executedFile} /data/dicoms -f duplicates.json
    ${isPkg ? '' : 'node'} ${isPkg ? 'eucaim-image-duplication-check-tool' : executedFile} -m process -db ./dicom_db
            `)
            process.exit(0)
        } else if (arg === '-f' && process.argv[i + 1]) {
            outputFile = process.argv[i + 1]
            i++

        } else if (arg === '-ex' && process.argv[i + 1]) {
            exportHashFilename = process.argv[i + 1]
            i++

        } else if (arg === '-m') { // 'full', 'scan', 'process'
            mode = process.argv[i + 1]
            i++

        } else if (arg === '-d') {
            deepMode = true

        } else if (arg === '-db' && process.argv[i + 1]) { 
            dbPath = path.resolve(process.argv[i + 1])
            i++
        
        } else if (arg === '-mem' && process.argv[i + 1]) {
            memoryLogging = true
            if (isNaN(process.argv[i + 1]) || parseInt(process.argv[i + 1]) <= 0) {
                console.error('Invalid memory usage interval. Must be a positive number.')
                process.exit(1)
            }
            memoryUsageInterval = parseInt(process.argv[i + 1])
            // Set memory usage interval in seconds
            if (memoryUsageInterval < 5) {
                console.warn('Memory usage interval is too short. Setting to 5 seconds.')
                memoryUsageInterval = 5
            } else if (memoryUsageInterval > 300) {
                console.warn('Memory usage interval is too long. Setting to 300 seconds.')
                memoryUsageInterval = 300
            }
            i++
        
        } else if (arg === '-cl') { 
            cleanDb = true

        } else if (!arg.startsWith('-')) {
            folders.push(path.resolve(arg))
        }
    }
}



let startTime = null

let totalFiles = 0
let dicomCount = 0

// START =======================================
;(async () => {
 // Start periodic memory logging
    let memInternal = null

    if( interactiveMode) {
        const config = await interactiveConfig()    
        mode = config.mode
        folders = config.folders
        outputFile = config.outputFile
        exportHashFilename = config.exportHashFilename
        deepMode = config.deepMode
        dbPath = config.dbPath
        cleanDb = config.cleanDb
        memoryLogging = config.memoryLogging
        memoryUsageInterval = config.memoryUsageInterval
    }

    if(!validateAndProcessInputs()){
        return process.exit(1)
    }

    // Start counting time here after the user has selected all options
    startTime = Date.now()

    if (memoryLogging) {
        //clear previous memory log if exists
        const memLogPath = path.join(baseDir, 'memoryLog.csv')
        if (fs.existsSync(memLogPath)) {
            fs.unlinkSync(memLogPath)
        }
        let elapsedTime = 0
        saveMemoryUsage(elapsedTime)
        memInternal = setInterval(() => {
            elapsedTime += memoryUsageInterval
            saveMemoryUsage(elapsedTime)
        }, memoryUsageInterval * 1000)
        console.log(`Memory usage logging started every ${memoryUsageInterval} seconds.`)
    }
    

    try {
        if(mode === 'scan' || mode === 'full') {
            // Remove nested folders to avoid processing subfolders multiple times
            folders = removeNestedFolders(folders)

            console.log('Scanning folders for DICOM files...')
            folders.forEach(f => console.log(' -', f))

            try {
                await scanAndIndexFiles(folders)
            } catch (error) {
                console.log('Error during processing:', error.message)
            }  
        }
        
        if (mode === 'process' || mode === 'full') {
            //export list of hashes as a text file
            if(exportHashFilename){
                await exportHashList(exportHashFilename)
            }

            if(outputFile) {
                await saveResultsToFile(outputFile)
            } else {
                // Group and print duplicates by hash
                await printGroupsByHash()
            }
        }

    } finally {
        // clear the memory usage interval if it was set
        if(memoryLogging && memInternal){
            clearInterval(memInternal) // Stop periodic logging
        }

        db.close() 
        console.log(`Time taken: ${(Date.now() - startTime) / 1000} seconds`)
        console.log(`Summary: Total files scanned: ${totalFiles}, Total valid DICOMs: ${dicomCount}`)
    }
})()








async function interactiveConfig() {
    console.log(`
    ██╗███╗   ███╗ █████╗  ██████╗ ███████╗    ██████╗ ██╗   ██╗██████╗ 
    ██║████╗ ████║██╔══██╗██╔════╝ ██╔════╝    ██╔══██╗██║   ██║██╔══██╗
    ██║██╔████╔██║███████║██║  ███╗█████╗      ██║  ██║██║   ██║██████╔╝
    ██║██║╚██╔╝██║██╔══██║██║   ██║██╔══╝      ██║  ██║██║   ██║██╔═══╝ 
    ██║██║ ╚═╝ ██║██║  ██║╚██████╔╝███████╗    ██████╔╝╚██████╔╝██║    ██╗
    ╚═╝╚═╝     ╚═╝╚═╝  ╚═╝ ╚═════╝ ╚══════╝     ╚════╝  ╚════╝  ╚═╝    ╚═╝

     ██████╗██╗  ██╗███████╗ ██████╗██╗  ██╗   ████████╗ ██████╗  ██████╗ ██╗     
    ██╔════╝██║  ██║██╔════╝██╔════╝██║██╔═╝   ╚══██╔══╝██╔═══██╗██╔═══██╗██║     
    ██║     ███████║█████╗  ██║     ███╔═╝        ██║   ██║   ██║██║   ██║██║     
    ██║     ██╔══██║██╔══╝  ██║     ██╔██╗        ██║   ██║   ██║██║   ██║██║     
    ╚██████╗██║  ██║███████╗╚██████╗██║  ██╗      ██║   ╚██████╔╝╚██████╔╝███████╗
     ╚═════╝╚═╝  ╚═╝╚══════╝ ╚═════╝╚═╝  ╚═╝      ╚═╝    ╚═════╝  ╚═════╝ ╚══════╝
                       -- image duplication check tool --
                                Version: ${version}
    `)
    console.log(`
    
    This tool scans folders for DICOM files, indexes them, and groups duplicates based on their content.
    It can also process existing databases to find and report duplicates.
    or print a list of hashes for each image found in database

    Modes:
        Full    - Scan folders for DICOM files, index them, and process duplicates.
        Scan    - Only scan and index DICOM files in folders (no duplicate grouping/output).
        Process - Use an existing database to group and report duplicates (no scanning).

    `)

    // 1. Ask for mode
    const mode = await prompts.select({
        message: 'Select working mode:',
        choices: [
            { name: 'Full', value: 'full' },
            { name: 'Scan', value: 'scan' },
            { name: 'Process', value: 'process' }
        ]
    })

    // 2. Ask for folders (only for full/scan)
   let folders = []
    if (mode === 'full' || mode === 'scan') {
        while (true) {
            console.log('\nCurrent folders:')
            folders.forEach((f, i) => console.log(`  ${i + 1}. ${f}${i === folders.length - 1 ? '\n' : ''}`))
            
            const folderInput = await prompts.input({
                message: 'Enter folder path or drag and drop folders (leave blank to finish), then press <enter>'
            })

            if (!folderInput.trim()) break
            
            const rawPaths = folderInput.match(/(?:[^\s\\]|\\.)+/g) || []
            for (const raw of rawPaths) {
                // Replace \  with space, trim quotes, and resolve
                const cleaned = path.resolve(
                    raw.replace(/\\ /g, ' ').replace(/^['"]+|['"]+$/g, '').trim()
                )
                if (!fs.existsSync(cleaned) || !fs.statSync(cleaned).isDirectory()) {
                    console.log(`❌ Folder does not exist or is not a directory: ${cleaned}`)
                    continue
                }
                if (!folders.includes(cleaned)) {
                    folders.push(cleaned)
                } else {
                    console.log('⚠️ Folder already added.')
                }
            }

        }
        if (folders.length === 0) {
            console.log('No folders selected. Exiting.')
            process.exit(1)
        }
    }

    const availableOptions = [
        { name: 'Save results to .json file', value: 'saveResults', disabled: mode === 'scan' },
        { name: 'Export image hash list', value: 'exportImageHashList', disabled: mode === 'scan' },
        { name: 'Deep mode (ignore files extensions)', value: 'deepMode', disabled: mode === 'process'},
        { name: 'Clean database if exists', value: 'cleanDb', disabled: mode === 'process'},
        { name: 'Log memory usage', value: 'memoryLogging' },
    ]

    const answer = await select({
        message: 'Choose an option:',
        multiple: true,
        defaultValue: ['deepMode', 'cleanDb'],
        options: availableOptions,
    })


    // 3. Output file (only for full/process)
    let outputFile = null
    if ( (mode === 'full' || mode === 'process') && answer.includes('saveResults')) {
        outputFile = await prompts.input({
            message: 'Please provide a filename to save the results (JSON):',
            default: path.join(baseDir, 'duplicates.json'),
        })
    
        if( !outputFile) {
            outputFile = path.join(baseDir, 'duplicates.json')
        }
        // Ensure it has .json extension
        if (!outputFile.endsWith('.json')) {
            outputFile += '.json'
        }
        // Check if file already exists
        if (fs.existsSync(outputFile)) {
            const overwrite = await prompts.confirm({
                message: `File ${outputFile} already exists. Overwrite?`,
                default: false
            })
            if (!overwrite) {
                outputFile = null
            }
        }
    }

    // 4. Export hash file (only for process/full)
    let exportHashFilename = null
    if( (mode === 'process' || mode === 'full') &&  answer.includes('exportImageHashList') ) {
        exportHashFilename = await prompts.input({
            message: 'Please provide a filename to export the list of hashes:',
            default: path.join(baseDir, 'hashes.txt')
        })
        //default file name if not provided
        if( !exportHashFilename) {
            exportHashFilename = path.join(baseDir, 'hashes.txt')
        }
        // Ensure it has .txt extension
        if (!exportHashFilename.endsWith('.txt')) {
            exportHashFilename += '.txt'
        }
        // Check if file already exists
        if (fs.existsSync(exportHashFilename)) {
            const overwrite = await prompts.confirm({
                message: `File ${exportHashFilename} already exists. Overwrite?`,
                default: false
            })
            if (!overwrite) {
                exportHashFilename = null
            }
        }
    }

    // 6. DB path (all modes)
    let dbPath = await prompts.input({
        message: 'please provide the path to the LMDB database directory:',
        default: path.join(baseDir, 'dicom_db'),
    })
    if( !dbPath) {
        dbPath = path.join(baseDir, 'dicom_db')
    }

    // 7. clear DB
    if(answer.includes('cleanDb')){
        cleanDb = true
    }

    let memoryUsageInterval = 30
    let memoryLogging = false
    if( answer.includes('memoryLogging')) {
        memoryUsageInterval = await prompts.number({
            message: 'Memory logging interval (seconds):',
            default: 30,
            min: 5,
            max: 300,
            step: 1,
            required: true
        })
        memoryLogging = true
    }

    // Return config object
    return {
        mode,
        folders,
        outputFile,
        exportHashFilename,
        deepMode,
        dbPath,
        cleanDb,
        memoryLogging,
        memoryUsageInterval
    }
}








function validateAndProcessInputs() {

    //set default db locations if not provided
    if (!dbPath) {
        dbPath = path.join(baseDir, 'dicom_db')
    }

    // unknown mode
    if (mode !== 'full' && mode !== 'scan' && mode !== 'process') {
        console.error('Invalid mode. Use "full", "scan" or "process".')
        return false
    }
    //cannot continue if no folders are provided in scan mode
    if (mode === 'scan' &&  folders.length === 0) {
        console.error('Usage: node findDuplicatesInFolder.js <folder1> [folder2 ...] [-f <outputfile>] [-d] [-db <dbPath>] [-m <mode>]')
        return false
    }
    // output file is only supported in full or process mode
    if (mode === 'scan' && outputFile) {
        console.warn('Output file is not supported in scan mode.')
        outputFile = null
    }
    // on scan or full mode, remove the database if cleanDb is selected
    if (cleanDb && fs.existsSync(dbPath)) {
        if(mode === 'process'){
            console.warn('Clean database in process mode not alowed.')
        
        }else{
            fs.rmSync(dbPath, { recursive: true, force: true })
            console.log('Removed existing database:', dbPath)
        }
    }

    // create the database or open it
    db = open({
        path: dbPath,
        compression: true
    })

    // on process mode, check if the database exists
    if (mode === 'process' && !fs.existsSync(dbPath)) {
        console.error('Database does not exist. Please run in scan mode first.')
        return false
    }
    // on process mode, folders are not needed
    if (mode === 'process' && folders.length > 0) {
        console.warn('Folders are not needed in process mode. Using existing database.')
        folders = []
    }
    // on process mode, deep is not supported
    if (mode === 'process' && deepMode) {
        console.warn('Deep mode is not supported in process mode.')
        deepMode = false
    }
    return true
}





/**
 * removes nested folders from the list, keeping only the outermost ones
 * e.g. if you have /a/b/c and /a/b, it will keep only /a/b
 * this is useful to avoid processing the same folder multiple times
 * it sorts the folders by length to ensure that shorter paths are checked first
 * and then checks if the current folder is a subfolder of any of the already added folders
 * it returns a new array with the outermost folders only
 * @param {string[]} folders - array of folder paths
 * @returns {string[]} - array of outermost folder paths
 */
function removeNestedFolders(folders) {
    const sorted = folders.map(f => path.resolve(f)).sort((a, b) => a.length - b.length)
    const result = []

    for (const folder of sorted) {
        const isSubfolder = result.some(parent => folder.startsWith(parent + path.sep))
        if (!isSubfolder) {
            result.push(folder)
        }
    }

    return result
}







/**
 * Scan folders recursively, apply filtering rules, and store valid file entries in LMDB
 */
async function scanAndIndexFiles(folders) {
    const bar = new cliProgress.SingleBar({
        format: 'Scanning [{bar}] {value} files',
        barCompleteChar: '█',
        barIncompleteChar: '░',
        hideCursor: true
    })

    for (const folder of folders) {
        for await (const filePath of walk(folder)) {
            totalFiles++

            if (totalFiles === 1) bar.start(500, 1)
            if (totalFiles === 500) bar.setTotal(1000)
            if (totalFiles === 1000) bar.setTotal(5000)
            if (totalFiles === 5000) bar.setTotal(10000)
            if (totalFiles === 10000) bar.setTotal(100000)
            if (totalFiles === 100000) bar.setTotal(1000000)
            if (totalFiles % 1000000 === 0 && totalFiles >= 1000000) bar.setTotal(totalFiles + 1000000)
            
            bar.update(totalFiles)

            try {
                const fileName = path.basename(filePath)

                if (!deepMode) {
                    const ext = path.extname(fileName).toLowerCase()
                    if (
                        fileName.startsWith('.') ||
                        (ext && ext !== '.dcm' && ext !== '.dicom')
                    ) {
                        continue
                    }
                }

                const dicomInfo = await processDicom(filePath)
                if (!dicomInfo) continue

                dicomCount++

                const record = {
                    fileName,
                    ...dicomInfo
                }

                await db.put(filePath, record)

            } catch (err) {
                errors.push({ filePath, message: err.message })
                // if (errors.length < 5) {
                //     console.warn(`Erro ao processar ${filePath}: ${err.message}`)
                // }
            }
        }
    }

    bar.setTotal(totalFiles)
    bar.stop()

    if (errors.length > 0) {
        const errorLogPath = path.join(baseDir, 'scan-errors.log')
        fs.writeFileSync(errorLogPath, errors.map(e => `${e.filePath} :: ${e.message}`).join('\n'))
        console.log(`Erros registados em: ${errorLogPath}`)
    }

    console.log(`Total de ficheiros verificados: ${totalFiles}`)
    console.log(`Total de DICOMs válidos: ${dicomCount}`)
    console.log(`Total de erros: ${errors.length}`)
}









/**
 * Async generator that walks through all files in a directory and its subdirectories
 */
async function* walk(dir) {
    let entries
    try {
        entries = await fsPromises.readdir(dir, { withFileTypes: true })
    } catch (err) {
        errors.push({ filePath: dir, message: err.message })
        return
    }

    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name)

        // Ignora dotfiles/dotfolders
        if (entry.name.startsWith('.')) continue

        try {
            if (entry.isDirectory()) {
                yield* walk(fullPath)
            } else if (entry.isFile()) {
                yield fullPath
            }
        } catch (err) {
            errors.push({ filePath: fullPath, message: err.message })
            continue
        }
    }
}









async function processDicom(filePath) {
    try {
        let stats
        try {
            stats = await fsPromises.stat(filePath)
            if (stats.size > 1_000_000_000) return null
        } catch (err){
            return null // no stats or file too large
        }

        const buffer = await fsPromises.readFile(filePath)
        
        if (!Buffer.isBuffer(buffer) || buffer.length < 128) return null
        
        const dataSet = dicomParser.parseDicom(buffer)

        const get = tag => {
            try {
                return dataSet.string(tag) || null
            } catch (err){
                return null
            }
        }
        if(!dataSet) return null
        // Extrair PixelData como byte array
        let hash = extractRelevantData(dataSet)
        if (!hash) return null

        return {
            hash,
            patientId: get('x00100020'),
            studyInstanceUid: get('x0020000d'),
            seriesInstanceUid: get('x0020000e'),
            sopInstanceUid: get('x00080018'),
            sopClassUid: get('x00080016'),
            modality: get('x00080060')
        }

    } catch (err) {
        // ficheiro não é DICOM ou parsing falhou
        return null
    }
}

/**
 * Group entries by hash and print each group
 */
async function printGroupsByHash() {
    const hashGroups = {}

    for (const { key, value } of db.getRange()) {
        if (!value || !value.hash) continue
        if (!hashGroups[value.hash]) {
            hashGroups[value.hash] = []
        }
        hashGroups[value.hash].push({ filePath: key, ...value })
    }

    let groupCount = 0
    for (const [hash, group] of Object.entries(hashGroups)) {
        if (group.length > 1) {
            groupCount++
            console.log(`\nGroup #${groupCount} (hash: ${hash}, count: ${group.length}):`)
            group.forEach(entry => {
                console.log(`  ${entry.filePath}`)
            })
        }
    }
    if (groupCount === 0) {
        console.log('No duplicate groups found.')
    }
}







/**
 * Save duplicate groups (files with the same hash) to a JSON file
 * @param {string} outputFile - Path to the output JSON file
 */
async function saveResultsToFile(outputFile) {
    const hashGroups = {}
    for (const { key, value } of db.getRange()) {
        if (!value || !value.hash) continue
        if (!hashGroups[value.hash]) {
            hashGroups[value.hash] = []
        }
        hashGroups[value.hash].push({ filePath: key, ...value })
    }
    // Only keep groups with more than one file (duplicates)
    const duplicates = Object.values(hashGroups)
        .filter(group => group.length > 1)
        .map(group => group.map(entry => entry.filePath))
    const output = {
        duplicateGroups: duplicates,
        totalGroups: duplicates.length,
        totalFiles: duplicates.reduce((sum, group) => sum + group.length, 0)
    }
    // This will overwrite (replace) the file if it already exists
    await fsPromises.writeFile(outputFile, JSON.stringify(output, null, 2), 'utf8')
    console.log(`Saved ${duplicates.length} duplicate groups to ${outputFile}`)
}




// save the list of hashes found to a text file
async function exportHashList(filepath) {
    const hashSet = new Set()
    for (const { value } of db.getRange()) {
        if (value && value.hash) {
            hashSet.add(value.hash)
        }
    }
    const hashes = Array.from(hashSet)
    // This will overwrite (replace) the file if it already exists
    await fsPromises.writeFile(filepath, hashes.join('\n'), 'utf8')
    console.log(`Exported ${hashes.length} unique hashes to ${filepath}`)
}






function extractRelevantData(dataSet) {
    const sopClassUID = dataSet.string('x00080016') || ''
    const modality = dataSet.string('x00080060') || ''
    
    // Handle image-based modalities
    if (!isSpecialSOPClass(sopClassUID)) {
        const pixelDataElement = dataSet.elements.x7fe00010
        if (!pixelDataElement || pixelDataElement.length === 0) return null

        const pixelData = new Uint8Array(
            dataSet.byteArray.buffer,
            pixelDataElement.dataOffset,
            pixelDataElement.length
        )
        return hashBuffer(pixelData)
    }

    // Handle special cases
    return handleSpecialSOPClass(dataSet, sopClassUID)
}


function isSpecialSOPClass(sopClassUID) {
    return [
        '1.2.840.10008.5.1.4.1.1.104.1', // PDF
        '1.2.840.10008.5.1.4.1.1.88.',   // SR (prefix match)
        '1.2.840.10008.5.1.4.1.1.481.3', // RT Structure Set
        '1.2.840.10008.5.1.4.1.1.9.1.',  // Waveform
        //'1.2.840.10008.5.1.4.1.1.66.4'   // Segmentation (has pixelData so it's normal)
    ].some(prefix => sopClassUID.startsWith(prefix))
}


function handleSpecialSOPClass(dataSet, sopClassUID) {
    //encapsulated pdf
    if (sopClassUID === '1.2.840.10008.5.1.4.1.1.104.1') {
        const docElement = dataSet.elements.x00420011
        if (!docElement || docElement.length === 0) return null
        const buffer = new Uint8Array(
            dataSet.byteArray.buffer,
            docElement.dataOffset,
            docElement.length
        )

        return hashBuffer(buffer)
    }

    //SR 
    if(sopClassUID.startsWith('1.2.840.10008.5.1.4.1.1.88.') ){
        const contentElement = dataSet.elements.x0040a730
        if (!contentElement || contentElement.length === 0) return null
    
        const buffer = new Uint8Array(
            dataSet.byteArray.buffer,
            contentElement.dataOffset,
            contentElement.length
        )
       
        return hashBuffer(buffer)
    }
    
    // RT Structure 
    if (sopClassUID === '1.2.840.10008.5.1.4.1.1.481.3') {
        const targets = [
            'x30060020', // StructureSetROISequence
            'x30060039', // ROIContourSequence
            'x30060080'  // RTROIObservationsSequence
        ]
    
        const buffers = []
    
        for (const tag of targets) {
            const element = dataSet.elements[tag]
            if (element && element.length > 0) {
                const buffer = new Uint8Array(
                    dataSet.byteArray.buffer,
                    element.dataOffset,
                    element.length
                )
                buffers.push(...buffer)
            }
        }
    
        if (buffers.length === 0) return null
    
        return hashBuffer(new Uint8Array(buffers))
    }

    //Waveform
    if(sopClassUID.startsWith('1.2.840.10008.5.1.4.1.1.9.1.') ){
        const waveformElement = dataSet.elements.x54000100
        if (!waveformElement || waveformElement.length === 0) return null

        const buffer = new Uint8Array(
            dataSet.byteArray.buffer,
            waveformElement.dataOffset,
            waveformElement.length
        )

        return hashBuffer(buffer)
    }

    // Add other handlers like SR, Waveforms, etc. as needed
    return null
}


function hashBuffer(buffer) {
    return crypto.createHash('sha256').update(buffer).digest('hex')
}


function saveMemoryUsage(elapsedTime) {
    const mem = process.memoryUsage()
    const logPath = path.join(baseDir, 'memoryLog.csv')
    // Convert bytes to MB (rounded to 2 decimals)
    const rssMB = (mem.rss / (1024 * 1024)).toFixed(2)
    const heapMB = (mem.heapUsed / (1024 * 1024)).toFixed(2)
    const line = `${elapsedTime},${rssMB},${heapMB}\n`
    if (!fs.existsSync(logPath)) {
        fs.writeFileSync(logPath, 'time,rss_MB,heap_MB\n', 'utf8')
    }
    fs.appendFileSync(logPath, line, 'utf8')
}