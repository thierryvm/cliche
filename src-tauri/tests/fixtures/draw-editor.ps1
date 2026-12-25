# Draws editor windows with the fonts and the smoothing of Windows: ten tabs, one of
# them named after a key, above a large and nearly empty page. Every key is made up.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$folder = $env:CLICHE_SCENES
$random = New-Object System.Random 11
function New-Text([int]$length, [string]$letters) {
  -join (1..$length | ForEach-Object { $letters[$random.Next($letters.Length)] })
}
$upper = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
$any = $upper + 'abcdefghijklmnopqrstuvwxyz'
$cut = [string][char]0x2026
$format = New-Object System.Drawing.StringFormat ([System.Drawing.StringFormat]::GenericTypographic)
$format.FormatFlags = $format.FormatFlags -bor [System.Drawing.StringFormatFlags]::MeasureTrailingSpaces

function Get-Color([string]$html) { [System.Drawing.ColorTranslator]::FromHtml($html) }

# Height of the letters, shade of the tabs, shade of their titles, title.
$scenes = @(
  @(12, '#5E666E', '#D8DEE9', ('github_pat_11' + (New-Text 5 $upper) + $cut)),
  @(12, '#4F565E', '#C0C5CE', ('github_pat_11' + (New-Text 9 $upper) + '0' + (New-Text 3 $any) + $cut)),
  @(12, '#6B727A', '#E6E6E6', ('github_pat_11' + (New-Text 3 $upper) + $cut)),
  @(15, '#5E666E', '#D8DEE9', ('github_pat_11' + (New-Text 5 $upper) + $cut)),
  @(12, '#5E666E', '#D8DEE9', ('ghp_' + (New-Text 12 $any) + $cut)),
  @(13, '#565D66', '#CDD3DE', ('github_pat_11' + (New-Text 9 $upper) + '0' + (New-Text 12 $any))),
  @(12, '#4F565E', '#D8DEE9', ('github_pat_11' + (New-Text 9 $upper) + $cut)),
  @(12, '#5A6169', '#B8BEC8', ('github_pat_11' + (New-Text 7 $upper) + $cut)),
  @(12, '#777E86', '#FFFFFF', ('github_pat_11' + (New-Text 6 $upper) + $cut)),
  @(12, '#565D66', '#CDD3DE', ('sk-proj-' + (New-Text 9 $any) + $cut)),
  @(16, '#4F565E', '#D8DEE9', ('github_pat_11' + (New-Text 8 $upper) + $cut)),
  @(12, '#5E666E', '#D8DEE9', ('"github_pat_11' + (New-Text 9 $upper) + '0' + $cut))
)

$number = 0
foreach ($scene in $scenes) {
  $size, $shade, $ink, $key = $scene
  $image = New-Object System.Drawing.Bitmap 2540, 1385
  $draw = [System.Drawing.Graphics]::FromImage($image)
  $draw.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
  $draw.Clear((Get-Color '#303841'))
  $small = New-Object System.Drawing.Font 'Segoe UI', $size, ([System.Drawing.GraphicsUnit]::Pixel)
  $code = New-Object System.Drawing.Font 'Consolas', ($size + 3), ([System.Drawing.GraphicsUnit]::Pixel)
  $dark = New-Object System.Drawing.SolidBrush (Get-Color '#1A1A1A')
  $title = New-Object System.Drawing.SolidBrush (Get-Color $ink)
  $light = New-Object System.Drawing.SolidBrush (Get-Color '#D8DEE9')
  $secrets = New-Object System.Collections.ArrayList

  $draw.FillRectangle((New-Object System.Drawing.SolidBrush (Get-Color '#F3F3F3')), 0, 0, 2540, 52)
  $draw.DrawString('F:\essai\fausses-cles.txt - Sublime Text (UNREGISTERED)', $small, $dark, 34, 7, $format)
  $x = 10
  foreach ($menu in 'File', 'Edit', 'Selection', 'Find', 'View', 'Goto', 'Tools', 'Project', 'Preferences', 'Help') {
    $draw.DrawString($menu, $small, $dark, $x, 31, $format)
    $x += $draw.MeasureString($menu, $small, 1000, $format).Width + 16
  }

  $draw.FillRectangle((New-Object System.Drawing.SolidBrush (Get-Color $shade)), 0, 52, 2540, 36)
  $tabs = 'courses.txt', $key, 'README.md', 'package.json', 'notes de version.md', 'index.html', 'main.rs', 'style.css', 'fausses-cles.txt', 'untitled'
  for ($i = 0; $i -lt 10; $i++) {
    $x = 20 + $i * 250
    if ($i -eq 8) {
      $draw.FillRectangle((New-Object System.Drawing.SolidBrush (Get-Color '#303841')), ($x - 12), 52, 250, 36)
    }
    $draw.DrawString($tabs[$i], $small, $title, $x, 61, $format)
    if ($i -eq 1) {
      $wide = $draw.MeasureString($key, $small, 1000, $format).Width
      [void]$secrets.Add(@('tab', @($x, 63, [int]($x + $wide - $size), (61 + $size))))
    }
  }

  $lines = 'Cette phrase normale doit rester lisible.', '', 'Liste des choses a faire cette semaine', 'Mot de passe : '
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $y = 104 + $i * ($size + 10)
    $draw.DrawString([string]($i + 1), $code, $title, 20, $y, $format)
    $draw.DrawString($lines[$i], $code, $light, 60, $y, $format)
    if ($i -eq 3) {
      $from = 60 + $draw.MeasureString($lines[$i], $code, 1000, $format).Width
      $draw.DrawString('Faux-Soleil2026!', $code, $light, $from, $y, $format)
      $wide = $draw.MeasureString('Faux-Soleil2026!', $code, 1000, $format).Width
      [void]$secrets.Add(@('password', @([int]$from, ($y + 2), [int]($from + $wide), ($y + $size + 2))))
    }
  }

  $draw.Dispose()
  $image.Save((Join-Path $folder "$number.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $image.Dispose()
  $json = ConvertTo-Json -Compress -Depth 5 -InputObject $secrets
  [System.IO.File]::WriteAllText((Join-Path $folder "$number.json"), $json)
  $number++
}
