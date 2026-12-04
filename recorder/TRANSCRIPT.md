# Transcript tiếng Việt & tóm tắt cuộc họp (xử lý trên máy recorder)

Sau khi một bản ghi chốt xong, recorder tự làm tuần tự (từng bản ghi một):

1. Tách tiếng từ `seg-NNN-main.mp4` (ffmpeg, mono 16 kHz) → nhận dạng bằng **whisper.cpp** (tiếng Việt).
2. Lọc câu "ảo giác" hay gặp của Whisper ở đoạn im lặng ("đăng ký kênh", "subscribe"…), gộp câu lặp.
3. Ghi cạnh file hình:
   - `seg-001-main.srt`: phụ đề SRT chuẩn (UTF-8, CRLF), mở được bằng VLC / PotPlayer / Premiere / YouTube.
   - `transcript.txt`: toàn văn có mốc `[HH:MM:SS]`; `transcript.json` dùng cho giao diện và tìm kiếm.
4. Tóm tắt bằng mô hình ngôn ngữ chạy **nội bộ** (Ollama) → `summary.md`.

Không có gì được gửi ra Internet: `ALLOW_EXTERNAL_AI=false` (mặc định) chặn mọi địa chỉ AI không thuộc localhost / mạng LAN.

## Cài tự động (khuyến nghị)

whisper.cpp và các model **không nằm trong mã nguồn** (phần mềm bên thứ ba, model ~1,6 GB). Trên máy recorder (cần Internet một lần):

```
recorder\scripts\setup-transcript.cmd            (bấm đúp)
```

Script sẽ:
- tải whisper.cpp bản mới nhất từ GitHub (tự dùng bản CUDA nếu có GPU NVIDIA) vào `recorder\tools\whisper\`;
- tải `ggml-large-v3-turbo.bin` và model VAD;
- cài Ollama (qua winget) và `ollama pull qwen2.5:7b`;
- ghi các biến vào `recorder\.env`.

Tùy chọn: `setup-transcript.cmd -CpuOnly` (ép bản CPU), `-Model ggml-medium.bin`, `-SummaryModel qwen2.5:14b`, `-SkipOllama`.

> **Lưu ý khi chạy trên Windows / PowerShell 5.1:**
> - Nếu script dừng ở bước `==> Thử whisper-cli` với lỗi `NativeCommandError`: chạy thử `.\recorder\tools\whisper\whisper-cli.exe --help`.
>   - Nếu vẫn in ra hướng dẫn bình thường: `whisper-cli` và model đã xong, chỉ cần làm tiếp bước cài Ollama và kiểm tra `recorder\.env` bên dưới.
>   - Nếu báo thiếu DLL CUDA (`cublas64_*.dll`…) do máy không có GPU NVIDIA: xóa `*.exe`, `*.dll` trong `recorder\tools\whisper\` (giữ lại thư mục `models\`) rồi chạy lại `recorder\scripts\setup-transcript.cmd -CpuOnly`.
> - Sau khi cài Ollama qua `winget`, cửa sổ PowerShell hiện tại chưa nhận `PATH` mới: mở PowerShell mới để chạy `ollama pull qwen2.5:7b`, hoặc chạy `& "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe" pull qwen2.5:7b`. Nếu cửa sổ **Run Ollama** bật lên, có thể đóng lại (Ollama vẫn chạy nền ở khay hệ thống).
> - Nếu script dừng sớm trước khi ghi `recorder\.env`, kiểm tra/thêm các dòng sau vào `recorder\.env`:
>   `TRANSCRIBE_ENGINE=auto`, `TRANSCRIBE_AUTO=true`, `TRANSCRIBE_LANGUAGE=vi`, `WHISPER_VAD_MODEL=recorder\tools\whisper\models\ggml-silero-v5.1.2.bin`, `SUMMARY_PROVIDER=ollama`, `SUMMARY_MODEL=qwen2.5:7b`.

Máy recorder không có Internet: chạy script trên một máy khác có mạng, rồi chép cả thư mục `recorder\tools\whisper\` sang, và cài Ollama offline (chép thư mục `%USERPROFILE%\.ollama\models`).

## 1. Cài tay whisper.cpp (Windows)

1. Tải bản build sẵn ở https://github.com/ggml-org/whisper.cpp/releases
   - Có GPU NVIDIA: gói `whisper-cublas-…-bin-x64.zip` (nhanh hơn CPU nhiều lần).
   - Không có GPU: gói `whisper-bin-x64.zip`.
2. Giải nén vào `recorder\tools\whisper\` (hoặc `C:\whisper\`) sao cho có `whisper-cli.exe` trong thư mục đó (hoặc `Release\`).
3. Tải model vào `recorder\tools\whisper\models\`:
   - `ggml-large-v3-turbo.bin` (~1,6 GB) — khuyến nghị cho tiếng Việt, cân bằng tốc độ / độ chính xác:
     https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin
   - Máy yếu: `ggml-medium.bin` (kém chính xác hơn với tiếng Việt).
4. (Khuyến nghị) Model VAD để bỏ khoảng lặng, giảm câu bịa: `ggml-silero-v5.1.2.bin` từ
   https://huggingface.co/ggml-org/whisper-vad — đặt vào `models\` rồi điền `WHISPER_VAD_MODEL` trong `recorder/.env`.

Kiểm tra nhanh:

```powershell
cd recorder\tools\whisper
.\whisper-cli.exe -m models\ggml-large-v3-turbo.bin -l vi -f ..\..\data\test.wav -osrt
```

Với `TRANSCRIBE_ENGINE=auto` (mặc định) recorder tự nhận ra whisper-cli và model trong `recorder\tools\whisper\` hoặc `C:\whisper\`; để ở chỗ khác thì điền `WHISPER_CPP_PATH` / `WHISPER_MODEL`.

## 2. Cài Ollama (tóm tắt)

1. Cài từ https://ollama.com/download (chạy nền như dịch vụ, nghe `127.0.0.1:11434`).
2. Tải model viết tiếng Việt tốt:
   ```powershell
   ollama pull qwen2.5:7b      # ~5 GB, cần ~8 GB RAM/VRAM
   # máy mạnh hơn: ollama pull qwen2.5:14b  (điền SUMMARY_MODEL=qwen2.5:14b)
   ```
3. `recorder/.env`: `SUMMARY_PROVIDER=ollama`, `SUMMARY_MODEL=qwen2.5:7b`.

Ollama đặt trên máy khác trong LAN cũng được: `SUMMARY_API_URL=http://10.9.30.50:11434/v1`.

## 3. Khởi động lại recorder

Dòng log khi chạy cho biết cấu hình đã nhận:

```
[recorder] Transcript: whisper.cpp · tự động: bật · ngôn ngữ: vi | Tóm tắt: qwen2.5:7b (127.0.0.1:11434)
```

Các bản ghi cũ: mở bản ghi trên giao diện → **Tạo transcript**.

## Mẹo nâng chất lượng

- `TRANSCRIBE_PROMPT`: thêm tên đơn vị, tên người, thuật ngữ hay dùng (vd: `Biên bản họp giao ban Ban Kỹ thuật. Pexip, VMR, Đà Nẵng, anh Minh.`).
- Thời gian xử lý (ước lượng, tùy máy): large-v3-turbo trên GPU NVIDIA tầm trung nhanh hơn thời lượng cuộc họp hàng chục lần; trên CPU 8 lõi có thể xấp xỉ hoặc chậm hơn thời lượng cuộc họp. Máy chỉ có CPU nên dùng `-t` (`WHISPER_THREADS`) = số lõi thật.
- Việc chạy nhận dạng dùng nhiều CPU/GPU: nếu recorder đang ghi nhiều phòng cùng lúc trên máy yếu, đặt `TRANSCRIBE_AUTO=false` và bấm tạo transcript ngoài giờ họp.

## Xử lý sự cố

| Hiện tượng | Cách sửa |
|---|---|
| Cột Transcript ghi "—", log `Transcript: tắt` | Chưa tìm thấy model — kiểm tra đường dẫn `models\ggml-large-v3-turbo.bin` hoặc đặt `WHISPER_MODEL`. |
| Lỗi `whisper-cli lỗi (mã -1)` | Sai `WHISPER_CPP_PATH` hoặc thiếu DLL (bản cublas cần driver NVIDIA mới). |
| Lỗi tóm tắt `ECONNREFUSED 127.0.0.1:11434` | Ollama chưa chạy — mở Ollama hoặc `ollama serve`. |
| Lỗi tóm tắt `model not found` | Chưa `ollama pull` đúng tên trong `SUMMARY_MODEL`. |
| `… trỏ ra ngoài mạng nội bộ — bị chặn` | Đúng thiết kế. Chỉ đặt `ALLOW_EXTERNAL_AI=true` khi đơn vị cho phép gửi dữ liệu ra ngoài. |
| Có câu lạ ở đoạn im lặng | Bật `WHISPER_VAD_MODEL`. |
