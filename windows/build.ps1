# Fabrique l'app Windows, Node inclus, sur un PC avec le SDK .NET et Node : pwsh windows/build.ps1 [-Version 1.99.0] [-Sortie dist/win]
param([string]$Version, [string]$Sortie = 'dist/win')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)

# La même Node que dans l'app Mac (macos/build.sh). Sommes : https://nodejs.org/dist/v<version>/SHASUMS256.txt
$node = '26.15.1'
$somme = 'd2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e'
if (-not $Version) { $Version = (Get-Content package.json -Raw | ConvertFrom-Json).version }

$cache = New-Item -ItemType Directory -Force dist/cache
$archive = Join-Path $cache "node-v$node-win-x64.zip"
if (-not (Test-Path $archive) -or (Get-FileHash $archive).Hash -ne $somme) { Invoke-WebRequest "https://nodejs.org/dist/v$node/node-v$node-win-x64.zip" -OutFile $archive }
if ((Get-FileHash $archive).Hash -ne $somme) { throw 'Archive de Node refusée : somme SHA-256 différente.' }

if (Test-Path $Sortie) { Remove-Item $Sortie -Recurse -Force }
$app = New-Item -ItemType Directory -Force "$Sortie/Maxxed"
# Les seuls paquets que l'app embarque ou compile avec : leur empreinte est celle que nuget.org publie (packageHash). À reporter ici quand une version change.
$paquets = @{
  'microsoft.web.webview2/1.0.4443.33' = 'iNDOkbiSHNefKVZGSZcs6gMuyCIAd874TL/OIjkQV0Bh40VZDe08eBF/DNA1DAWnvnQqpVyHbj2LGdP4NKpwOQ=='
  'microsoft.netframework.referenceassemblies/1.0.3' = '47gxeykGlqOAoyq92edecd2uaASXab64lQJMNAifQSYq7d9T4wmEMwsSk/AT402FSoMiOuHir+QXGGeV2o3BSA=='
  'microsoft.netframework.referenceassemblies.net48/1.0.3' = 'XWKgyeNadNcTQaIVvQB8BrdCNrEar6fo/de1OdQRZ9HFy0jcBSaM8IV5q64ZampsSnC8AlTsACaGZUuoFw41RA=='
}
$objets = "-p:BaseIntermediateOutputPath=$((Get-Location).Path)/dist/obj/"
dotnet restore windows/Maxxed.csproj $objets --nologo -v quiet
if ($LASTEXITCODE) { throw 'Les paquets de Microsoft ne se téléchargent pas.' }
foreach ($p in $paquets.Keys) {
  $lue = Get-Content (Get-ChildItem "$HOME/.nuget/packages/$p" -Filter *.nupkg.sha512).FullName -Raw
  if ($lue.Trim() -cne $paquets[$p]) { throw "Paquet refusé : l'empreinte de $p est différente." }
}
dotnet build windows/Maxxed.csproj --no-restore -c Release -o "$Sortie/fabrique" "-p:Version=$Version" $objets --nologo -v quiet
if ($LASTEXITCODE) { throw "L'app ne se compile pas." }
Copy-Item "$Sortie/fabrique/Maxxed.exe", "$Sortie/fabrique/Maxxed.exe.config", "$Sortie/fabrique/Microsoft.Web.WebView2.Core.dll", "$Sortie/fabrique/Microsoft.Web.WebView2.WinForms.dll" $app
Copy-Item (Get-ChildItem "$Sortie/fabrique" -Recurse -Filter WebView2Loader.dll | Where-Object FullName -match 'x64' | Select-Object -First 1).FullName $app

tar -xf $archive -C $Sortie "node-v$node-win-x64/node.exe" "node-v$node-win-x64/LICENSE"
if ($LASTEXITCODE) { throw 'Archive de Node illisible.' }
Move-Item "$Sortie/node-v$node-win-x64/node.exe" $app
$licences = New-Item -ItemType Directory "$app/licences"
Move-Item "$Sortie/node-v$node-win-x64/LICENSE" "$licences/Node.txt"
Copy-Item LICENSE "$licences/Maxxed.txt"
Copy-Item LICENCES-TIERCES.md "$licences/Autres.md"
$webview = (Get-ChildItem "$HOME/.nuget/packages/microsoft.web.webview2" -Recurse -Filter LICENSE.txt | Select-Object -First 1).DirectoryName
[IO.File]::WriteAllText("$licences/WebView2.txt", (Get-Content "$webview/LICENSE.txt" -Raw) + "`n`n" + (Get-Content "$webview/NOTICE.txt" -Raw))

$dedans = New-Item -ItemType Directory "$app/app"
Copy-Item src, public, data $dedans -Recurse
$paquet = Get-Content package.json -Raw | ConvertFrom-Json; $paquet.version = $Version
[IO.File]::WriteAllText("$dedans/package.json", ($paquet | ConvertTo-Json -Depth 9))
node windows/textes.mjs $dedans
if ($LASTEXITCODE) { throw 'Des phrases parlent encore du Mac.' }
# Windows PowerShell lit un script sans marque d'encodage dans la langue du PC : les accents seraient abîmés.
[IO.File]::WriteAllText("$app/install.ps1", [IO.File]::ReadAllText("$PWD/install.ps1"), (New-Object Text.UTF8Encoding $true))

# Le service livré démarre et répond avec sa propre Node.
$essai = Join-Path ([IO.Path]::GetTempPath()) "maxxed-fabrique-$PID"
$env:TMT_DATA_DIR = $essai; $env:TMT_NO_SCAN = '1'; $env:TMT_PORT = '0'; $env:TMT_CLE = 'essai'
$p = Start-Process "$app/node.exe" "`"$app/app/src/server.js`"" -PassThru -NoNewWindow -RedirectStandardOutput "$Sortie/moteur.txt"
try {
  $url = $null
  for ($i = 0; $i -lt 60 -and -not $url; $i++) { Start-Sleep -Milliseconds 250; $url = [regex]::Match("$(Get-Content "$Sortie/moteur.txt" -Raw)", 'http://127\.0\.0\.1:\d+').Value }
  if (-not $url -or (Invoke-WebRequest $url -UseBasicParsing).StatusCode -ne 200 -or (Invoke-WebRequest "$url/api/status" -Headers @{ 'Maxxed-Cle' = 'essai' } -UseBasicParsing).StatusCode -ne 200) { throw 'Le moteur livré ne répond pas.' }
} finally { Stop-Process $p -Force; $p.WaitForExit(); Remove-Item Env:TMT_DATA_DIR, Env:TMT_NO_SCAN, Env:TMT_PORT, Env:TMT_CLE; Remove-Item $essai -Recurse -Force -ErrorAction SilentlyContinue }

$zip = "$Sortie/Maxxed-$Version-win-x64.zip"
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory("$app", (Join-Path (Resolve-Path $Sortie) (Split-Path $zip -Leaf)), 'Optimal', $true)
[IO.File]::WriteAllText("$Sortie/SHA256SUMS", "$((Get-FileHash $zip).Hash.ToLower())  $(Split-Path $zip -Leaf)`n")
Get-Content "$Sortie/SHA256SUMS"
