[CmdletBinding()]
param(
    [switch]$SkipOmniRoute,
    [switch]$SkipGraphify,
    [switch]$BuildGraph
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
Push-Location $root
try {
    if (-not $SkipOmniRoute) {
        $node = (& node.exe -p "process.versions.node").Trim()
        if ([version]$node -lt [version]'22.22.2') {
            throw "OmniRoute 3.8.57 requires Node.js >=22.22.2; found $node"
        }
        Write-Host "[OmniRoute] Node.js $node; installing under tools/agent-intelligence/omniroute"
        & npm.cmd install --prefix (Join-Path $PSScriptRoot 'omniroute') --ignore-scripts --include=optional --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'OmniRoute npm install failed' }
        $omni = Join-Path $PSScriptRoot 'omniroute\node_modules\.bin\omniroute.cmd'
        if (-not (Test-Path $omni)) { throw "OmniRoute CLI not found: $omni" }
        & $omni --version
        if ($LASTEXITCODE -ne 0) { throw 'OmniRoute CLI smoke check failed' }
        Write-Host '[OmniRoute] Only installed and version-checked: no server, routing, provider or config change.'
    }
    if (-not $SkipGraphify) {
        $python = (& python.exe -c 'import sys; print(".".join(map(str, sys.version_info[:3])))').Trim()
        $pv = [version]$python
        if ($pv -lt [version]'3.11.5' -or $pv -ge [version]'3.15') {
            throw "Graphify requires Python >=3.11.5 and <3.15; found $python"
        }
        $venv = Join-Path $PSScriptRoot '.venv'
        & python.exe -m venv $venv
        if ($LASTEXITCODE -ne 0) { throw 'Could not create Graphify virtual environment' }
        $venvPython = Join-Path $venv 'Scripts\python.exe'
        & $venvPython -m pip install --disable-pip-version-check -r (Join-Path $PSScriptRoot 'graphify\requirements.txt')
        if ($LASTEXITCODE -ne 0) { throw 'Graphify pip installation failed' }
        $graphify = Join-Path $venv 'Scripts\graphify.exe'
        & $graphify --version
        if ($LASTEXITCODE -ne 0) { throw 'Graphify CLI smoke check failed' }
        if ($BuildGraph) {
            Write-Host '[Graphify] Building local code-only graph; graphify-out/ is ignored by git.'
            & $graphify extract . --code-only
            if ($LASTEXITCODE -ne 0) { throw 'Graphify extraction failed' }
            & $graphify cluster-only . --no-label
            if ($LASTEXITCODE -ne 0) { throw 'Graphify clustering failed' }
            if (-not (Test-Path 'graphify-out\graph.json')) { throw 'Graph JSON was not generated' }
            Write-Host '[Graphify] Generated graphify-out/graph.json, graph.html, GRAPH_REPORT.md'
        } else {
            Write-Host '[Graphify] Installed; use -BuildGraph to build the actual architecture graph.'
        }
    }
    Write-Host '[Agent Intelligence] Done. No CRМ files, global Codex config, hooks or provider routing changed.'
}
finally {
    Pop-Location
}
