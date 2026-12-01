[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string] $Source,

    [Parameter(Mandatory)]
    [string] $BackupDirectory
)

$ErrorActionPreference = 'Stop'
$sourceFile = Get-Item -LiteralPath $Source
if ($sourceFile.PSIsContainer) { throw 'Source must be a SQLite file.' }

if (-not (Test-Path -LiteralPath $BackupDirectory -PathType Container)) {
    throw 'Create the private backup directory before running this task.'
}
$destination = (Get-Item -LiteralPath $BackupDirectory).FullName
$timestamp = [DateTime]::UtcNow.ToString('yyyyMMddTHHmmssfffZ')
$suffix = [Guid]::NewGuid().ToString('N').Substring(0, 8)
$snapshot = Join-Path $destination "nashary-$timestamp-$suffix.sqlite"
$backupScript = Join-Path $PSScriptRoot 'database-backup.js'

$previousMode = $env:NODE_ENV
$previousDbPath = $env:DB_PATH
try {
    # The backup CLI ignores hosted database settings in test mode.
    $env:NODE_ENV = 'test'
    $env:DB_PATH = $sourceFile.FullName
    node $backupScript backup --output $snapshot
    if ($LASTEXITCODE -ne 0) { throw 'Backup creation failed.' }
    node $backupScript verify --file $snapshot
    if ($LASTEXITCODE -ne 0) { throw 'Backup verification failed.' }
} finally {
    $env:NODE_ENV = $previousMode
    $env:DB_PATH = $previousDbPath
}
