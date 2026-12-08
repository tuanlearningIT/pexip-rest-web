# Cài đặt transcript tiếng Việt + tóm tắt cho recorder trên Windows (chạy trên máy recorder, cần Internet một lần).
#   - Tải whisper.cpp bản mới nhất (tự chọn bản CUDA nếu có GPU NVIDIA) vào recorder\tools\whisper
#   - Tải model ggml-large-v3-turbo.bin (~1,6 GB) + model VAD Silero
#   - Kiểm tra / cài Ollama và tải model tóm tắt (mặc định qwen2.5:7b)
#   - Ghi các biến cần thiết vào recorder\.env
# Cách chạy:  bấm đúp setup-transcript.cmd   hoặc   powershell -ExecutionPolicy Bypass -File setup-transcript.ps1
param(
  [string]$Model = 'ggml-large-v3-turbo.bin',
  [string]$SummaryModel = 'qwen2.5:7b',
  [switch]$CpuOnly,
  [switch]$SkipOllama
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$Recorder = Split-Path -Parent $PSScriptRoot
$Tools = Join-Path $Recorder 'tools\whisper'
$Models = Join-Path $Tools 'models'
New-Item -ItemType Directory -Force -Path $Models | Out-Null

function Step($t) { Write-Host "`n==> $t" -ForegroundColor Cyan }
function Download($url, $out) {
  if ((Test-Path $out) -and (Get-Item $out).Length -gt 1MB) { Write-Host "   Đã có: $out"; return }
  Write-Host "   Tải $url"
  $tmp = "$out.part"
  # curl.exe có sẵn trên Windows 10/11: hiện tiến độ, tải tiếp được khi rớt mạng (-C -)
  & curl.exe -L --fail --retry 5 -C - -o $tmp $url
  if ($LASTEXITCODE -ne 0) { throw "Tải thất bại: $url" }
  Move-Item -Force $tmp $out
}

# ---------------------------------------------------------------- whisper.cpp
Step 'whisper.cpp'
$exe = Join-Path $Tools 'whisper-cli.exe'
if (Test-Path $exe) {
  Write-Host "   Đã có $exe"
} else {
  $gpu = $false
  if (-not $CpuOnly) { try { & nvidia-smi -L *> $null; $gpu = ($LASTEXITCODE -eq 0) } catch { $gpu = $false } }
  $rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/ggml-org/whisper.cpp/releases/latest' -Headers @{ 'User-Agent' = 'pexip-recorder-setup' }
  $assets = $rel.assets | Where-Object { $_.name -like '*x64.zip' }
  $asset = $null
  if ($gpu) { $asset = $assets | Where-Object { $_.name -like 'whisper-cublas-12*-bin-x64.zip' } | Select-Object -First 1 }
  if (-not $asset) { $asset = $assets | Where-Object { $_.name -eq 'whisper-bin-x64.zip' } | Select-Object -First 1 }
  if (-not $asset) { throw "Không thấy gói Windows x64 trong bản $($rel.tag_name). Tải tay ở https://github.com/ggml-org/whisper.cpp/releases" }
  Write-Host "   Bản $($rel.tag_name): $($asset.name)$(if ($gpu) { ' (GPU NVIDIA)' } else { ' (CPU)' })"
  $zip = Join-Path $env:TEMP $asset.name
  Download $asset.browser_download_url $zip
  $tmpDir = Join-Path $env:TEMP 'whisper-extract'
  Remove-Item -Recurse -Force $tmpDir -ErrorAction SilentlyContinue
  Expand-Archive -Path $zip -DestinationPath $tmpDir -Force
  $found = Get-ChildItem -Path $tmpDir -Recurse -Filter 'whisper-cli.exe' | Select-Object -First 1
  if (-not $found) { throw 'Gói tải về không có whisper-cli.exe' }
  # Chép whisper-cli.exe cùng các DLL đi kèm ra thẳng recorder\tools\whisper
  Copy-Item -Path (Join-Path $found.DirectoryName '*') -Destination $Tools -Recurse -Force
  Remove-Item -Recurse -Force $tmpDir, $zip -ErrorAction SilentlyContinue
  Write-Host "   Đã cài: $exe"
}

# ---------------------------------------------------------------- models
Step "Model nhận dạng $Model"
$modelPath = Join-Path $Models $Model
Download "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/$Model" $modelPath

Step 'Model VAD (bỏ khoảng lặng)'
$vadPath = Join-Path $Models 'ggml-silero-v5.1.2.bin'
try { Download 'https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin' $vadPath }
catch { Write-Warning "   Không tải được model VAD (bỏ qua, vẫn chạy được): $_"; $vadPath = '' }

if (-not (Test-Path (Join-Path $Tools 'whisper-server.exe'))) {
  Write-Warning '   Gói whisper.cpp không có whisper-server.exe — transcript TRỰC TIẾP sẽ không chạy (transcript sau họp vẫn chạy).'
}

Step 'Thử whisper-cli'
& $exe --help *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Warning '   whisper-cli.exe không chạy được. Bản CUDA cần driver NVIDIA mới; thử lại với:  setup-transcript.cmd -CpuOnly  (xóa recorder\tools\whisper\whisper-cli.exe trước).'
} else { Write-Host '   OK' }

# ---------------------------------------------------------------- Ollama
if (-not $SkipOllama) {
  Step "Ollama + model tóm tắt $SummaryModel"
  $ollama = Get-Command ollama -ErrorAction SilentlyContinue
  if (-not $ollama) {
    $winget = Get-Command winget -ErrorAction SilentlyContinue
    if ($winget) {
      & winget install --id Ollama.Ollama -e --accept-source-agreements --accept-package-agreements
      $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
      $ollama = Get-Command ollama -ErrorAction SilentlyContinue
      if (-not $ollama) { $cand = Join-Path $env:LOCALAPPDATA 'Programs\Ollama\ollama.exe'; if (Test-Path $cand) { $ollama = Get-Item $cand } }
    }
  }
  if (-not $ollama) {
    Write-Warning '   Chưa có Ollama. Cài từ https://ollama.com/download rồi chạy lại script này (hoặc: ollama pull qwen2.5:7b).'
  } else {
    $bin = if ($ollama.Source) { $ollama.Source } else { $ollama.FullName }
    try { Invoke-RestMethod 'http://127.0.0.1:11434/api/version' -TimeoutSec 3 | Out-Null }
    catch { Start-Process -WindowStyle Hidden -FilePath $bin -ArgumentList 'serve'; Start-Sleep 4 }
    & $bin pull $SummaryModel
    if ($LASTEXITCODE -ne 0) { Write-Warning "   ollama pull $SummaryModel lỗi" }
  }
}

# ---------------------------------------------------------------- recorder\.env
Step 'Cập nhật recorder\.env'
$envFile = Join-Path $Recorder '.env'
if (-not (Test-Path $envFile)) { Copy-Item (Join-Path $Recorder '.env.example') $envFile; Write-Host '   Đã tạo .env từ .env.example — nhớ điền RECORDER_API_TOKEN' }
$lines = [System.Collections.Generic.List[string]](Get-Content -Encoding UTF8 $envFile)
function SetVar($name, $value) {
  $i = $lines.FindIndex([Predicate[string]] { param($l) $l -match "^\s*$name=" })
  if ($i -ge 0) { $lines[$i] = "$name=$value" } else { $lines.Add("$name=$value") }
}
SetVar 'TRANSCRIBE_ENGINE' 'whisper-cpp'
SetVar 'TRANSCRIBE_LANGUAGE' 'vi'
SetVar 'WHISPER_CPP_PATH' $exe
SetVar 'WHISPER_MODEL' $modelPath
if ($vadPath) { SetVar 'WHISPER_VAD_MODEL' $vadPath }
if (-not $SkipOllama) { SetVar 'SUMMARY_PROVIDER' 'ollama'; SetVar 'SUMMARY_MODEL' $SummaryModel }
SetVar 'ALLOW_EXTERNAL_AI' 'false'
SetVar 'LIVE_TRANSCRIBE' 'auto'
[IO.File]::WriteAllLines($envFile, $lines, (New-Object Text.UTF8Encoding($false)))
Write-Host "   Đã ghi $envFile"

Step 'Xong. Khởi động lại recorder; log sẽ có dòng:'
Write-Host "   [recorder] Transcript: whisper.cpp · tự động: bật · ngôn ngữ: vi | Tóm tắt: $SummaryModel (127.0.0.1:11434)" -ForegroundColor Green
