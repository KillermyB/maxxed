# Installe Maxxed sous Windows, ou le met à jour. Dans PowerShell :
#   irm https://raw.githubusercontent.com/KillermyB/maxxed/main/install.ps1 | iex
# Rien ne demande les droits d'administrateur : l'app va dans ton dossier personnel.
# Pour l'essayer sans GitHub : MAXXED_BASE (adresse des versions), MAXXED_DEST (dossier de l'app), MAXXED_OUVRIR=non.
# En anglais : MAXXED_LANGUE=en. Chaque phrase est écrite dans les deux langues, côte à côte ; l'app lit leurs premiers mots.
# Depuis un dossier déjà décompressé, sans rien télécharger : MAXXED_DOSSIER (c'est ce que fait « Maxxed.exe --installer », pour winget), et MAXXED_OUVRIR=rouvrir n'ouvre l'app que si elle l'était.
# Le bouton « Installer » de l'app lance ce même fichier, avec MAXXED_APP=oui ; MAXXED_FORCER=oui remet la version déjà en place.
# Désinstaller : Paramètres, Applications, Maxxed. Les données restent dans %LOCALAPPDATA%\Maxxed.
param([switch]$Retirer)

function Installer-Maxxed([bool]$Retirer) {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  $depot = 'KillermyB/maxxed'
  $base = if ($env:MAXXED_BASE) { $env:MAXXED_BASE } else { "https://github.com/$depot/releases" }
  $dest = if ($env:MAXXED_DEST) { $env:MAXXED_DEST } else { Join-Path $env:LOCALAPPDATA 'Programs\Maxxed' }
  $exe = Join-Path $dest 'Maxxed.exe'
  $menu = Join-Path ([Environment]::GetFolderPath('Programs', 'Create')) 'Maxxed.lnk' # sans Create, un dossier absent rend une adresse vide
  $fiche = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Maxxed'
  $fermee = $false
  $tmp = $null
  $utf8 = New-Object Text.UTF8Encoding $false

  function Choisir($francais, $anglais) { if ($env:MAXXED_LANGUE -eq 'en') { $anglais } else { $francais } }
  function Dire($francais, $anglais) { $texte = Choisir $francais $anglais; Write-Host $texte; if ($env:MAXXED_JOURNAL) { [IO.File]::AppendAllText($env:MAXXED_JOURNAL, "$texte`n", $utf8) } }
  function Stop($francais, $anglais) { throw (Choisir "Maxxed : $francais" "Maxxed: $anglais") }
  function Version($chemin) { if (Test-Path -LiteralPath $chemin) { ([Version](Get-Item -LiteralPath $chemin).VersionInfo.FileVersion).ToString(3) } }
  # Les programmes ouverts depuis CE dossier, et eux seuls.
  function Ouverts { @(Get-Process -Name Maxxed, node -ErrorAction SilentlyContinue | Where-Object { try { $_.Path -and $_.Path.StartsWith("$dest\", 'OrdinalIgnoreCase') } catch { $false } }) }
  function Ouvrir { if ($env:MAXXED_OUVRIR -ne 'non' -and ($env:MAXXED_OUVRIR -ne 'rouvrir' -or $fermee)) { Start-Process -FilePath $exe -WorkingDirectory $env:USERPROFILE } }
  function Quitter {
    if (-not (Ouverts)) { return $false }
    Dire 'Maxxed est ouvert : je lui demande de quitter.' "Maxxed is open: asking it to quit."
    try { $signal = [Threading.EventWaitHandle]::OpenExisting('Local\Maxxed-quitter'); [void]$signal.Set(); $signal.Dispose() } catch { }
    for ($i = 0; $i -lt 60; $i++) { if (-not (Ouverts)) { return $true }; Start-Sleep -Milliseconds 250 }
    Stop "l'app ne se ferme pas. Quitte-la depuis son icône près de l'horloge, puis réessaie. Rien n'a changé." "the app won't close. Quit it from its icon near the clock, then try again. Nothing changed."
  }
  # Un antivirus ou l'Explorateur tient parfois un dossier une seconde de trop.
  function Deplacer($de, $vers) {
    for ($i = 0; ; $i++) { try { [IO.Directory]::Move($de, $vers); return } catch { if ($i -ge 40) { throw }; Start-Sleep -Milliseconds 250 } }
  }
  function Effacer($quoi) { for ($i = 0; $i -lt 20 -and (Test-Path -LiteralPath $quoi); $i++) { try { Remove-Item -LiteralPath $quoi -Recurse -Force } catch { Start-Sleep -Milliseconds 250 } } }
  # 112 et 39 : les deux codes de Windows pour un disque plein.
  function Plein($e) { for ($e = $e.Exception; $e; $e = $e.InnerException) { if (($e.HResult -band 0xffff) -in 112, 39 -and $e -is [IO.IOException]) { return $true } }; $false }
  function Arreter($e, $francais, $anglais) { if (Plein $e) { Stop "il n'y a plus assez de place sur le disque. Libère 500 Mo, puis réessaie. Rien n'a changé." "the disk is full. Free up 500 MB, then try again. Nothing changed." }; Stop $francais $anglais }
  function Charger($url, $vers, $total) {
    $demande = [Net.HttpWebRequest]::Create($url); $demande.UserAgent = 'maxxed-install'; $demande.Timeout = 20000; $demande.ReadWriteTimeout = 30000
    $reponse = $demande.GetResponse()
    try {
      if (-not $env:MAXXED_BASE -and $reponse.ResponseUri.Scheme -ne 'https') { Stop 'adresse de téléchargement refusée.' "download address refused." }
      $taille = $reponse.ContentLength; $lu = 0; $dernier = -1; $tampon = New-Object byte[] 262144
      $entree = $reponse.GetResponseStream(); $sortie = [IO.File]::Create($vers)
      try {
        while (($n = $entree.Read($tampon, 0, $tampon.Length)) -gt 0) {
          $sortie.Write($tampon, 0, $n); $lu += $n
          $part = if ($taille -gt 0) { [int][Math]::Floor(100 * $lu / $taille) } else { 0 }
          if ($part -ne $dernier) { $dernier = $part; if ($env:MAXXED_JOURNAL) { [IO.File]::AppendAllText($env:MAXXED_JOURNAL, "$part %`n", $utf8) } else { Write-Host -NoNewline "`r$part %  " } }
        }
      } finally { $sortie.Dispose(); $entree.Dispose() }
      if ($taille -gt 0 -and $lu -ne $taille) { throw 'coupure' }
      if (-not $env:MAXXED_JOURNAL) { Write-Host '' }
    } finally { $reponse.Dispose() }
  }

  try {
    if ($Retirer) {
      [void](Quitter)
      # Mise de côté d'un bloc : si un autre programme tient l'app, tout reste en place et la ligne « Désinstaller » marche encore.
      [Environment]::CurrentDirectory = $env:SystemRoot # lancé depuis le dossier de l'app, le script le tiendrait lui-même
      if (Test-Path -LiteralPath $dest) {
        $tmp = Join-Path (Split-Path $dest) ('.Maxxed.' + [Guid]::NewGuid().ToString('N').Substring(0, 6))
        try { Deplacer $dest $tmp } catch { $tmp = $null; Stop "un autre programme tient un fichier de l'app. Ferme-le, puis désinstalle de nouveau. Rien n'a changé." "another program is holding one of the app's files. Close it, then uninstall again. Nothing changed." }
      }
      Remove-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' -Name Maxxed -ErrorAction SilentlyContinue
      if (Test-Path -LiteralPath $menu) { Remove-Item -LiteralPath $menu }
      Remove-Item $fiche -Recurse -ErrorAction SilentlyContinue
      if ($tmp) { Effacer $tmp }
      Dire "Maxxed est désinstallé. Tes données restent dans $env:LOCALAPPDATA\Maxxed : supprime ce dossier pour tout effacer." "Maxxed is uninstalled. Your data stays in $env:LOCALAPPDATA\Maxxed. Delete that folder to erase everything."
      return 0
    }

    if ([Environment]::OSVersion.Platform -ne 'Win32NT') { Stop "ce script est fait pour Windows. Sur Mac, utilise install.sh." "this script is made for Windows. On a Mac, use install.sh." }
    $win = [Environment]::OSVersion.Version
    if ($win.Build -lt 17763) { Stop 'il faut Windows 10 (1809) ou plus récent.' "Windows 10 (1809) or later is needed." }
    # Un PC à puce ARM fait tourner l'app par l'émulation x64, présente depuis Windows 11.
    $puce = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Environment').PROCESSOR_ARCHITECTURE
    if ($puce -eq 'x86' -or ($puce -eq 'ARM64' -and $win.Build -lt 22000)) { Stop "pas d'app pour cette puce ($puce) sous cette version de Windows." "no app for this chip ($puce) on this version of Windows." }
    if ([int](Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\NET Framework Setup\NDP\v4\Full' -ErrorAction SilentlyContinue).Release -lt 528040) { Stop 'il manque .NET Framework 4.8. Mets Windows à jour, puis réessaie.' ".NET Framework 4.8 is missing. Update Windows, then try again." }
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

    $parent = Split-Path $dest
    if (-not (Test-Path -LiteralPath $parent)) { [void](New-Item -ItemType Directory -Force -Path $parent) } # New-Item refuse la racine d'un disque, comme D:\
    # Restes d'une installation coupée net.
    foreach ($reste in @(Get-ChildItem -LiteralPath $parent -Directory -Filter '.Maxxed.*' -Force -ErrorAction SilentlyContinue)) {
      $vieille = Join-Path $reste.FullName 'ancienne'
      if (-not (Test-Path -LiteralPath $exe) -and (Test-Path -LiteralPath $vieille)) { Deplacer $vieille $dest }
      if ($reste.LastWriteTime -lt (Get-Date).AddHours(-1)) { Effacer $reste.FullName }
    }

    $tmp = Join-Path $parent ('.Maxxed.' + [Guid]::NewGuid().ToString('N').Substring(0, 6))
    try { [void](New-Item -ItemType Directory -Path $tmp); (Get-Item -LiteralPath $tmp -Force).Attributes = 'Directory, Hidden' } catch { $tmp = $null; Stop "impossible d'écrire dans $parent." "can't write to $parent." }
    $ancienne = Version $exe
    $neuve = Join-Path $tmp 'Maxxed'
    if ($env:MAXXED_DOSSIER) {
      $source = $env:MAXXED_DOSSIER.TrimEnd('\')
      if ($source -eq $dest.TrimEnd('\')) { Dire "Maxxed est déjà à sa place." "Maxxed is already in place."; Effacer $tmp; return 0 }
      $version = Version (Join-Path $source 'Maxxed.exe')
      try { Copy-Item -LiteralPath $source -Destination $neuve -Recurse -Force } catch { Arreter $_ "copie impossible depuis $source. Rien n'a changé." "can't copy from $source. Nothing changed." }
    } else {
      $sommes = Join-Path $tmp 'SHA256SUMS'
      try { Charger "$base/latest/download/SHA256SUMS" $sommes } catch { Stop 'impossible de lire la dernière version. Vérifie ta connexion, puis réessaie.' "can't read the latest version. Check your connection, then try again." }
      $ligne = [regex]::Match([IO.File]::ReadAllText($sommes), '(?m)^([0-9a-f]{64})  (Maxxed-(\d+\.\d+\.\d+)-win-x64\.zip)\r?$')
      if (-not $ligne.Success) { Stop "pas d'app pour Windows dans la dernière version." "no app for Windows in the latest version." }
      $somme = $ligne.Groups[1].Value; $zip = $ligne.Groups[2].Value; $version = $ligne.Groups[3].Value
      if ($env:MAXXED_FORCER -ne 'oui' -and $ancienne -eq $version) { Dire "Maxxed $version est déjà à jour." "Maxxed $version is already up to date."; Effacer $tmp; Ouvrir; return 0 }
      # Le bouton de l'app n'est là que pour avancer : il ne remet jamais une version plus ancienne.
      if ($env:MAXXED_APP -and $ancienne -and [Version]$ancienne -gt [Version]$version) { Stop "la version proposée ($version) est plus ancienne que la tienne ($ancienne). Rien n'a changé." "the offered version ($version) is older than yours ($ancienne). Nothing changed." }
      Dire "Téléchargement de Maxxed $version" "Downloading Maxxed $version"
      $archive = Join-Path $tmp $zip
      try { Charger "$base/download/v$version/$zip" $archive } catch { Arreter $_ "téléchargement interrompu. Rien n'a changé, réessaie." "download interrupted. Nothing changed, try again." }
      # Par .NET : lancé depuis PowerShell 7, Windows PowerShell hérite de ses modules et ne trouve plus Get-FileHash.
      $flux = [IO.File]::OpenRead($archive); try { $lue = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($flux)).Replace('-', '') } finally { $flux.Dispose() }
      if ($lue -ne $somme) { Stop "fichier refusé, sa somme SHA-256 est différente. Rien n'a changé, réessaie." "file rejected, its SHA-256 checksum doesn't match. Nothing changed, try again." }
      Add-Type -AssemblyName System.IO.Compression.FileSystem
      try { [IO.Compression.ZipFile]::ExtractToDirectory($archive, $tmp) } catch { Arreter $_ "archive abîmée. Rien n'a changé." "damaged archive. Nothing changed." }
    }
    if ((Version (Join-Path $neuve 'Maxxed.exe')) -ne $version -or -not (Test-Path -LiteralPath (Join-Path $neuve 'node.exe'))) { Stop "archive abîmée. Rien n'a changé." "damaged archive. Nothing changed." }

    $fermee = Quitter
    if (Test-Path -LiteralPath $dest) {
      try { Deplacer $dest (Join-Path $tmp 'ancienne') } catch { Stop "Windows refuse de remplacer l'app. Ferme les fenêtres ouvertes sur son dossier, puis réessaie." "Windows won't let the app be replaced. Close any window open on its folder, then try again." }
    }
    try { Deplacer $neuve $dest } catch { Stop "impossible d'installer l'app dans $dest." "can't install the app in $dest." }

    # Menu Démarrer, et la ligne de désinstallation dans Paramètres, Applications.
    $propos = Choisir 'Tes tokens Claude et ChatGPT, au tarif API' 'Your Claude and ChatGPT tokens, at API rates'
    if ("$exe$menu$env:USERPROFILE" -notmatch '[^\x00-\x7f]') {
      $lien = (New-Object -ComObject WScript.Shell).CreateShortcut($menu)
      $lien.TargetPath = $exe; $lien.WorkingDirectory = $env:USERPROFILE; $lien.Description = $propos; $lien.Save()
    } else {
      # WScript.Shell perd les lettres absentes de la langue du PC (Łukasz, 李) : l'Explorateur, lui, les garde. Sans raccourci, l'app marche quand même.
      try {
        [IO.File]::WriteAllBytes($menu, (New-Object byte[] 0))
        $lien = (New-Object -ComObject Shell.Application).Namespace((Split-Path $menu)).ParseName('Maxxed.lnk').GetLink
        $lien.Path = $exe; $lien.WorkingDirectory = $env:USERPROFILE; $lien.Description = $propos; $lien.Save($menu)
      } catch { Remove-Item -LiteralPath $menu -ErrorAction SilentlyContinue; Dire "Le raccourci du menu Démarrer n'a pas pu être créé. L'app est dans $dest." "The Start menu shortcut couldn't be created. The app is in $dest." }
    }
    $retrait = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $dest 'install.ps1')`" -Retirer"
    [void](New-Item $fiche -Force)
    $valeurs = @{ DisplayName = 'Maxxed'; DisplayVersion = $version; DisplayIcon = $exe; Publisher = 'Maxxed'; InstallLocation = $dest; UninstallString = $retrait; URLInfoAbout = "https://github.com/$depot" }
    foreach ($nom in $valeurs.Keys) { Set-ItemProperty $fiche -Name $nom -Value $valeurs[$nom] }
    foreach ($nom in 'NoModify', 'NoRepair') { Set-ItemProperty $fiche -Name $nom -Value 1 -Type DWord }
    Set-ItemProperty $fiche -Name EstimatedSize -Value ([int]((Get-ChildItem -LiteralPath $dest -Recurse -File | Measure-Object Length -Sum).Sum / 1KB)) -Type DWord

    if (-not $ancienne -or $ancienne -eq $version) { Dire "Maxxed $version est installé dans $dest." "Maxxed $version is installed in $dest." } else { Dire "Maxxed est passé de $ancienne à $version." "Maxxed went from $ancienne to $version." }
    if (-not $env:MAXXED_APP) { Dire "Il est dans le menu Démarrer. Son icône attend près de l'horloge : si elle est cachée derrière la flèche, glisse-la à côté." "It's in the Start menu. Its icon waits near the clock: if it's hidden behind the arrow, drag it out." }
    Ouvrir
    Effacer $tmp
    return 0
  } catch {
    $dit = $_.Exception.Message
    if ($dit -notmatch '^Maxxed ?: ') { $dit = Choisir "Maxxed : l'installation s'est arrêtée. $dit" "Maxxed: the installation stopped. $dit" }
    if ($env:MAXXED_JOURNAL) { [IO.File]::AppendAllText($env:MAXXED_JOURNAL, "$dit`n", $utf8) }
    Write-Host $dit -ForegroundColor Red
    # Quoi qu'il arrive pendant l'échange, l'ancienne app revient à sa place, et à l'écran si elle a été fermée pour rien.
    if ($tmp) {
      $vieille = Join-Path $tmp 'ancienne'
      if ((Test-Path -LiteralPath $vieille) -and -not (Test-Path -LiteralPath $exe)) { try { Deplacer $vieille $dest } catch { Write-Host (Choisir "Maxxed : l'ancienne app est gardée dans $vieille" "Maxxed: the previous app is kept in $vieille"); return 1 } }
      Effacer $tmp
    }
    if ($fermee -and (Test-Path -LiteralPath $exe)) { Ouvrir }
    return 1
  }
}

# Dernières lignes : un script reçu à moitié ne fait rien. Collé dans une fenêtre, il ne la ferme pas.
$code = Installer-Maxxed ([bool]$Retirer)
if ($env:MAXXED_APP -or $PSCommandPath) { exit $code }
