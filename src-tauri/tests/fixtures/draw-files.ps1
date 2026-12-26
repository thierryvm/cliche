# Draws the window of a program that shows a file with a key in it, with the fonts and
# the smoothing of Windows. Every key is made up.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$folder = $env:CLICHE_SCENES
$random = New-Object System.Random 23
function New-Text([int]$length, [string]$letters) {
  -join (1..$length | ForEach-Object { $letters[$random.Next($letters.Length)] })
}
$upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
$any = $upper + 'abcdefghijklmnopqrstuvwxyz'
$format = New-Object System.Drawing.StringFormat ([System.Drawing.StringFormat]::GenericTypographic)
$format.FormatFlags = $format.FormatFlags -bor [System.Drawing.StringFormatFlags]::MeasureTrailingSpaces
function Get-Color([string]$html) { [System.Drawing.ColorTranslator]::FromHtml($html) }

# Page, letters, font, height of the letters, width and height of the capture.
$looks = @(
  @('#FFFFFF', '#000000', 'Consolas', 15, 1100, 620),
  @('#272727', '#FFFFFF', 'Consolas', 15, 1100, 620),
  @('#1E1E1E', '#CE9178', 'Consolas', 14, 1900, 1000),
  @('#303841', '#99C794', 'Consolas', 13, 2540, 1385),
  @('#0C0C0C', '#CCCCCC', 'Consolas', 16, 1100, 620),
  @('#FFFFFF', '#1F2328', 'Segoe UI', 14, 1400, 700),
  @('#1E1E1E', '#D4D4D4', 'Courier New', 16, 1000, 420),
  @('#FFFFFF', '#000000', 'Consolas', 24, 1800, 900)
)
# Before the key, then the key: the two kinds of GitHub, then what a person makes up.
$lines = @(
  @('', { 'github_pat_11' + (New-Text 20 $upper) + '_' + (New-Text 59 $any) }),
  @('', { 'ghp_' + (New-Text 36 $any) }),
  @('GITHUB_TOKEN=', { 'github_pat_11' + (New-Text 20 $upper) + '_' + (New-Text 59 $any) }),
  @('Token GitHub : ', { 'ghp_' + (New-Text 36 $any) }),
  @('GITHUB_PAT = "', { 'github_pat_' + (New-Text 24 $any) }),
  @('cle github ', { 'github_pat_' + (New-Text 10 'abcdefghijklmnopqrstuvwxyz') }),
  @('', { 'ghp_' + (New-Text 16 'abcdefghijklmnopqrstuvwxyz') })
)

$number = 0
foreach ($look in $looks) {
  $page, $ink, $family, $size, $width, $height = $look
  foreach ($alone in $true, $false) {
    $image = New-Object System.Drawing.Bitmap $width, $height
    $draw = [System.Drawing.Graphics]::FromImage($image)
    $draw.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
    $draw.Clear((Get-Color $page))
    $font = New-Object System.Drawing.Font $family, $size, ([System.Drawing.GraphicsUnit]::Pixel)
    $brush = New-Object System.Drawing.SolidBrush (Get-Color $ink)
    $secrets = New-Object System.Collections.ArrayList
    $y = 14
    $step = $size + 9
    $shown = $lines
    if ($alone) { $shown = @(,$lines[($number / 2) % 4]) }
    foreach ($line in $shown) {
      $before, $make = $line
      $key = & $make
      $x = 16
      if ($before) {
        $draw.DrawString($before, $font, $brush, $x, $y, $format)
        $x += $draw.MeasureString($before, $font, 5000, $format).Width
      }
      $draw.DrawString($key, $font, $brush, $x, $y, $format)
      $wide = [Math]::Min($draw.MeasureString($key, $font, 5000, $format).Width, $width - $x - 2)
      [void]$secrets.Add(@("$before$($key.Substring(0, 13))", @([int]($x + 2), ($y + 2), [int]($x + $wide - 2), ($y + $size))))
      $y += $step
      if (-not $alone) {
        $draw.DrawString('Cette phrase normale doit rester lisible.', $font, $brush, 16, $y, $format)
        $y += $step
      }
    }
    $draw.Dispose()
    $image.Save((Join-Path $folder "$number.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $image.Dispose()
    [System.IO.File]::WriteAllText((Join-Path $folder "$number.json"), (ConvertTo-Json -Compress -Depth 5 -InputObject $secrets))
    $number++
  }
}

# A large editor: tabs with nothing to hide, a key alone on its line, another with a
# note after it.
foreach ($size in 14, 15, 16, 17, 18, 20) {
  $ink = '#D8DEE9'
  $image = New-Object System.Drawing.Bitmap 2540, 1385
  $draw = [System.Drawing.Graphics]::FromImage($image)
  $draw.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
  $draw.Clear((Get-Color '#303841'))
  $draw.FillRectangle((New-Object System.Drawing.SolidBrush (Get-Color '#6B727A')), 0, 52, 2540, 36)
  $brush = New-Object System.Drawing.SolidBrush (Get-Color $ink)
  $names = New-Object System.Collections.ArrayList
  $x = 52
  $row = 61
  foreach ($name in 'KEEPASSXC_MASTER_PASSWORD_FIRST_TIME.txt', 'AgentOS', 'SECRETS_EN_CLAIR_A_DEPLACER.md', 'notes', 'SECRETS EN CLAIR A TRIER.md', 'README', 'SECRETS-EN-CLAIR-2026.md', 'LISEZ_MOI_AVANT_DE_PARTIR.txt') {
    $font = New-Object System.Drawing.Font 'Segoe UI', 12, ([System.Drawing.GraphicsUnit]::Pixel)
    $draw.DrawString($name, $font, $brush, $x, $row, $format)
    $wide = $draw.MeasureString($name, $font, 1000, $format).Width
    [void]$names.Add(@("plain $name", @($x, ($row + 2), [int]($x + $wide), ($row + 12))))
    $x += 306
  }
  $code = New-Object System.Drawing.Font 'Consolas', $size, ([System.Drawing.GraphicsUnit]::Pixel)
  $github = 'github_pat_11' + (New-Text 20 $upper) + '_' + (New-Text 59 $any)
  $linear = 'lin_api_' + (New-Text 40 $any)
  $page = 'Liste des acces', '', $github, '', $linear, '', 'Cette phrase normale doit rester lisible.', '', '', ($linear + ' => acces linear')
  for ($i = 0; $i -lt $page.Count; $i++) {
    $y = 100 + $i * ($size + 8)
    $draw.DrawString([string]($i + 1), $code, $brush, 24, $y, $format)
    $draw.DrawString($page[$i], $code, $brush, 60, $y, $format)
    if ($page[$i] -match '^(github_pat_|lin_api_)\w+') {
      $wide = $draw.MeasureString($Matches[0], $code, 5000, $format).Width
      [void]$names.Add(@("line $($i + 1) at $size", @(62, ($y + 2), [int](58 + $wide), ($y + $size))))
    }
  }
  $draw.Dispose()
  $image.Save((Join-Path $folder "$number.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $image.Dispose()
  [System.IO.File]::WriteAllText((Join-Path $folder "$number.json"), (ConvertTo-Json -Compress -Depth 5 -InputObject $names))
  $number++
}
