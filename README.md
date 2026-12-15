# Pexip Ops Console (Infinity v42)

Hệ thống **Vận hành Phòng họp Hội nghị Truyền hình Tập trung** dành cho hạ tầng **Pexip Infinity v42**, hoạt động trực tiếp trên trình duyệt **Chrome / Firefox**.  
Dự án hợp nhất trọn bộ giao diện điều phối trực quan thời gian thực (`src/`), máy chủ ứng dụng & lập lịch (`server/`), và máy chủ ghi hình tách 2 luồng độc lập (`recorder/`).

## Mục lục

1. [Tổng quan & Kiến trúc Hệ thống](#1-tổng-quan--kiến-trúc-hệ-thống)
2. [Danh sách Tính năng Chi tiết](#2-danh-sách-tính-năng-chi-tiết)
3. [Yêu cầu Hạ tầng, Bảng Cổng & Firewall](#3-yêu-cầu-hạ-tầng-bảng-cổng--firewall)
4. [Hướng dẫn Cài đặt & Cấu hình (`.env`)](#4-hướng-dẫn-cài-đặt--cấu-hình-env)
5. [Các Chế độ Chạy & Bảng Lệnh Nhanh](#5-các-chế-độ-chạy--bảng-lệnh-nhanh)
6. [Hướng dẫn Vận hành Hằng ngày & Phím tắt](#6-hướng-dẫn-vận-hành-hằng-ngày--phím-tắt)
7. [Nơi Lưu trữ Dữ liệu](#7-nơi-lưu-trữ-dữ-liệu)
8. [Xử lý Sự cố Thường gặp (Lỗi → Nguyên nhân → Cách sửa)](#8-xử-lý-sự-cố-thường-gặp-lỗi--nguyên-nhân--cách-sửa)

---

## 1. Tổng quan & Kiến trúc Hệ thống

```text
pexip-rest-web/
├── src/            # Frontend React 19 + TypeScript 6 + Vite 8 (pages/, features/, hooks/, context/, services/, utils/)
├── server/src/     # Backend Node.js (>=20.6) — tích hợp Vite Dev Middleware khi dev & phục vụ dist/ khi production
├── recorder/src/   # Ghi hình Dual-Stream SIP/BFCP/RTP/FFmpeg + AI Transcript/Summary nội bộ (0 runtime deps)
├── shared/         # Hợp đồng TypeScript (cluster.ts, recording.ts, constants.ts) + helper Node (shared/node/)
├── tests/          # Bộ kiểm thử đơn vị (node:test qua tsx) cho auth, proxy, scheduler, recorder, SIP/RTP, VMR
├── scripts/        # Script chạy đồng thời Backend Web + Recorder (start-all.mjs)
└── .env.example    # Mẫu cấu hình thống nhất ở thư mục gốc
```

### Nguyên tắc luồng dữ liệu

| Luồng | Thành phần phụ trách | Cơ chế hoạt động |
|---|---|---|
| **Điều khiển phòng trực tiếp** *(Realtime < 100ms)* | `src/` → `server/` → Pexip MCU | Mỗi Tab phòng mở **Client REST API v2 + SSE (`/events`)** (`Meeting_Operator`) đi qua **Unified Streaming Proxy** (`/api/pexip-proxy/:node/*`). Tự kiểm tra quyền đăng nhập, kiểm tra node hợp lệ và ghi **Audit Log**. |
| **Đồng bộ `Meeting_Operator` ↔ `Ops Control`** | `server/` → Pexip MCU | Backend giữ 1 phiên điều khiển nền nhẹ (`Ops Control`, không media) để đồng bộ chỉ báo `REC` và lệnh điều khiển cụm. Khi tab `Meeting_Operator` cuối cùng ngắt kết nối (ngắt thủ công, đóng tab, kết thúc phòng hoặc đăng xuất), Backend tự thu hồi `Ops Control` theo. |
| **Điều phối cấp cụm & Tác vụ nền** | `server/` ↔ Pexip Management Node | `server/` giữ thông tin xác thực Management Node (OAuth2 ES256 hoặc Basic Auth — **không lộ xuống trình duyệt**), đẩy trạng thái cụm qua WebSocket `/ws`, nhận **Event Sink** (`/api/pexip/events`), điều phối ghi hình và chạy **Auto-Scheduler**. |
| **Ghi hình Dual-Stream** | Pexip MCU → `recorder/` | Pexip Conferencing Node gọi SIP (`streaming: "yes"`, không chiếm ô layout) tới `recorder/`, tách đồng thời **Hình chính + Tiếng (`seg-NNN-main.mp4`)** và **Slide trình chiếu qua BFCP (`seg-NNN-slides.mp4`)**. |

---

## 2. Danh sách Tính năng Chi tiết

### A. Điều hành Phòng họp Trực quan & Đa luồng (Giao diện Cockpit 3 cột)

- **Multi-Room Tabs & Cột trái Phòng họp Cụm**:
  - Tự động tải danh sách phòng họp toàn cụm (`Đang họp` / `Tất cả`), bấm 1-click để mở Tab điều hành độc lập (tự lấy Conferencing Node & Host PIN từ Backend).
  - Mỗi Tab phòng hiển thị trạng thái kết nối, layout, số điểm cầu và **badge số người đang giơ tay phát biểu** (viền hổ phách nổi bật khi tab ở nền) giúp Operator phát hiện yêu cầu phát biểu ở các phòng khác ngay lập tức.
  - Góc dưới cột trái hiển thị khối **Hạ tầng Cụm** theo thời gian thực: tổng số điểm cầu đang họp trên sức chứa (`X/Y điểm`), số người & `%` tải media trên từng node (`MCU` / `Proxy`), và đồng hồ `License`.
  - Tự động kết nối lại SSE **2 tầng** (thử lại nhanh + tự cấp lại token khi rớt mạng hoặc chuyển tab).
- **Sơ đồ Vị trí SVG Tỷ lệ Thực**:
  - Tự động **đồng bộ 1-shot vị trí thật từ Pexip MCU** ngay khi vào phòng rồi tự ngắt WebRTC ngay lập tức (**không chiếm slot**), có màn hình **Loading Gate** chờ đồng bộ xong mới hiển thị sơ đồ.
  - 3 chế độ hiển thị: **Gọn**, **Lớn**, và **Toàn màn hình** (nhấn `Esc` để thu nhỏ).
  - Hỗ trợ đầy đủ layout cố định (`1:0`, `1:7`, `2:21`, `1:21`, `1:33`, `2x2`, `3x3`, `4x4`, `5x5`...), custom layout của Pexip và `ac` (Adaptive Composition).
  - **Kéo thả ghim vị trí (`dynamic_pinning_config`)**, tự động **Co cụm (Auto-Reflow)** khi chuyển sang layout ít ô hơn, kèm nút **`{ } JSON Pin`** để kiểm tra nhanh payload cấu hình ghim gửi lên MCU.
  - Hỗ trợ **Multi-Main Slot (1..N ô chính)** và **Hàng đợi Spotlight (`Q1`, `Q2`...)** khi các ô chính đã đầy.
- **Thanh Lệnh Phòng (`Room Command Strip`)**: Gọn 1 dòng gồm trạng thái kết nối (click mở Connection Inspector), chọn Layout nhanh + menu `Khác`, và các nút 1-click: **Mời (`Ctrl+I`)**, **Khóa/Mở phòng**, **Tắt/Mở tiếng khách**, **Ghi hình `REC`**, **Kết thúc cuộc họp**, bật/tắt cột phải.
- **Cột phải Giám sát Trực tiếp & Danh bạ**: Màn hình **Live Monitor (WebRTC `recvonly`)** đặt cố định cạnh Sơ đồ SVG (vừa xem video phòng + slide vừa kéo thả ghim MCU), chuyển tab mượt sang **Danh bạ & Mẫu cuộc họp**.

### B. Bộ Công cụ Vận hành Cuộc họp

- **Mời gọi Đầu cuối (`Ctrl+I`)**: 3 chế độ — *Theo Alias / URI* (`auto`/`sip`/`h323`/`mssip`/`rtmp`), *Gọi thẳng IP*, và *Chọn nhiều từ Đầu cuối đã đăng ký (`registration_alias`)*. Hỗ trợ gửi chuỗi **DTMF** sau khi kết nối và tự lưu vào nhóm **Khách mời**.
- **Quản lý Điểm cầu & Thao tác Nhóm**:
  - Tìm kiếm nhanh (`Ctrl+F`) và **5 bộ lọc**: `Tất cả`, `Kết nối`, `Đã ngắt`, `Tắt tiếng`, `Kém`.
  - **Event Sink & Gọi lại 1-click (`F5`)**: Giữ lại dòng các điểm cầu vừa ngắt / gọi lỗi kèm lý do ngắt (thời gian lưu tùy chỉnh `0–1440` phút) để bấm gọi lại ngay.
  - Thao tác đơn lẻ hoặc chọn nhiều: Tắt/bật **Tiếng**, Tắt/bật **Hình**, Đổi vai trò **Host / Guest**, Cho phép/chặn nhận Presentation, Duyệt phòng chờ (Admit), Ngắt kết nối.
  - **Điều chuyển Nhóm (Batch Transfer)**: Chuyển cùng lúc nhiều điểm cầu sang phòng họp khác.
- **Tương tác & Hiển thị trên Layout**:
  - **Hàng đợi Giơ tay (Raised Hands)**: Thanh thông báo nổi trong phòng + **badge đếm người giơ tay ngay trên từng Tab phòng**, kèm nút 1-click **"Cho phát biểu"** (`unmute` + `spotlighton` + `clearbuzz`) và hạ tay tất cả.
  - **Banner thông báo**: Gửi chữ nhiều dòng (`\n`) hiển thị trực tiếp lên layout họp + bộ mẫu tin nhanh.
  - **Đồng hồ trên Layout**: Đếm ngược (`remaining`), thời gian đã trôi qua (`elapsed`), hoặc giờ thực (`time`).
  - **Quản lý Chia sẻ (Presentation)**: Xem ai đang chia sẻ, cắt chia sẻ hiện tại, cho phép/chặn Guest chia sẻ.
- **Giám sát Chất lượng (QoS Realtime) & Cảnh báo Cụm**:
  - Đọc `media_stream` phía server: hiển thị Bitrate Tx/Rx, Packet Loss %, Jitter, Codec, Độ phân giải trên từng điểm cầu & thẻ Slot.
  - Thanh chân trang hiển thị trạng thái WebSocket, **Nhật ký Cảnh báo Cụm** (click nhảy thẳng tới phòng có sự cố) và công cụ **Kiểm tra mạng TCP 443**.
- **Dev Studio**: Tab riêng ngay trong khu làm việc giữa — thử nghiệm toàn bộ Pexip REST API v42 và xem luồng sự kiện SSE thô.

### C. Ghi hình Dual-Stream & Transcript Nội bộ (`recorder/`)

- **Ghi hình tách 2 file độc lập** qua SIP + TCP/BFCP + RTP + FFmpeg (không cần MediaMTX/SRS):
  - `seg-001-main.mp4`: Video phòng họp + Âm thanh (H.264 + AAC).
  - `seg-001-slides.mp4`: Nội dung trình chiếu tách riêng (H.264, chỉ tạo khi có chia sẻ màn hình).
- **An toàn & Tự phục hồi**:
  - Ghi theo định dạng `.ts` trong lúc họp (mất điện không hỏng file), remux sang `.mp4` (`+faststart`) khi dừng.
  - Tự bật biểu tượng **`REC`** trên layout họp mà không làm thay đổi layout đang dùng.
  - **Auto-Redial** tối đa `RECORDER_MAX_REDIALS` lần nếu rớt kết nối, tự nối thành các đoạn (`seg-001`, `seg-002`...).
  - Bảo vệ dung lượng đĩa (`MIN_FREE_PERCENT=10%`) và hỗ trợ **Wowza RTMP** làm phương án dự phòng.
- **Thư viện Bản ghi & Trình phát Đồng bộ**: Phát đồng bộ 2 video `main.mp4` + `slides.mp4` theo mốc thời gian thực tế (`slidesStartedAt - mainStartedAt`), hỗ trợ 3 bố cục xem (**Song song 50/50**, **Ưu tiên Slide 30/70**, **Chỉ hình chính**), sửa tiêu đề/mô tả, xóa và tải riêng từng file MP4.
- **Transcript tiếng Việt & Tóm tắt cuộc họp nội bộ** *(chi tiết xem [`recorder/TRANSCRIPT.md`](recorder/TRANSCRIPT.md))*:
  - Chuyển giọng nói thành văn bản sau khi chốt bản ghi bằng **whisper.cpp** (`seg-001-main.srt`, `transcript.txt`, `transcript.json`).
  - Hỗ trợ **Transcript trực tiếp** ngay khi đang họp qua `whisper-server` và **đưa phụ đề lên banner Pexip**.
  - Tóm tắt bằng mô hình ngôn ngữ nội bộ (**Ollama**, ví dụ `qwen2.5:7b`) thành `summary.md`.
  - Mặc định `ALLOW_EXTERNAL_AI=false` chặn mọi kết nối AI ra ngoài mạng nội bộ.
  - Hỗ trợ tìm kiếm theo **Tiêu đề**, **Nội dung** hoặc **Tất cả** (có dấu hoặc không dấu) và tua tới đúng mốc câu thoại.

### D. Phân quyền RBAC, Cổng Portal & Quản trị Doanh nghiệp

- **Phân quyền 4 Vai trò** (mật khẩu băm `scrypt`, cookie `HttpOnly` tự đặt `SameSite=None; Secure` trên HTTPS hoặc `SameSite=Lax` trên HTTP nội bộ, kiểm tra `Origin` chống CSRF trên các yêu cầu ghi dữ liệu & WebSocket):

| Vai trò | Ops Console & Ghi hình | Xem / Tải Bản ghi | Sửa / Xóa Bản ghi | Audit Log & CDR | Quản trị Users / VMR / Branding |
|---|:---:|:---:|:---:|:---:|:---:|
| **Quản trị hệ thống (`admin`)** | ✓ | ✓ | Sửa & Xóa | ✓ | ✓ |
| **Vận hành (`operator`)** | ✓ | ✓ | Chỉ Sửa | — | — |
| **Kiểm toán (`auditor`)** | Portal | ✓ | — | ✓ | — |
| **Người dùng (`user`)** | Portal | ✓ | — | — | — |

- **Cổng Portal riêng**: Tài khoản `user` và `auditor` đăng nhập vào thẳng giao diện tra cứu Bản ghi / Audit / CDR, không mở WebSocket vận hành.
- **Lịch họp Tự động (Auto-Scheduler)**: Đăng ký và chỉnh sửa lịch họp (tiêu đề, nội dung họp, lặp lại, chọn nhanh từ **Mẫu cuộc họp**, tùy chọn tự tạo VMR, tự bật Ghi hình, tự kết thúc đúng giờ) — chạy nền trên `server/` ngay cả khi đóng trình duyệt.
- **Quản trị Phòng họp (VMR CRUD)**: Tạo, sửa, xóa VMR trực tiếp trên Pexip Management Node (Aliases, Host/Guest PIN, Layout mặc định, `ivr_theme`) — tự động gán **IVR Theme mặc định từ Branding** khi tạo VMR mới.
- **Danh bạ & Mẫu cuộc họp Dùng chung**: Tự đồng bộ nhóm **Thiết bị Pexip** kèm trạng thái online/offline + quản trị nhóm/đầu cuối và **tạo/chỉnh sửa/chạy Mẫu cuộc họp** tập trung trên server.
- **Nhật ký Kiểm toán (Audit Log) & Lịch sử CDR**: Ghi vết mọi đăng nhập và lệnh điều hành (xoay vòng file 50 MB), tra cứu lịch sử cuộc họp từ Pexip History API, hỗ trợ **Xuất CSV**.
- **Nhận diện Khách hàng (Branding)**: Tùy biến Logo (PNG/JPEG/WEBP/SVG được kiểm tra định dạng an toàn), Tên phần mềm, Tên đơn vị, Màu nhấn chủ đạo và Pexip IVR Theme mặc định.

---

## 3. Yêu cầu Hạ tầng, Bảng Cổng & Firewall

- **Phần mềm bắt buộc**: **Node.js `>= 20.6`** (khuyến nghị **Node 22 LTS**).
- **Phần mềm bổ sung (khi dùng Ghi hình `REC`)**: **`ffmpeg`** và **`ffprobe`** *(trên Windows, `recorder/` hỗ trợ tự dò trong `PATH`, WinGet, `C:\ffmpeg\bin`, Chocolatey và Scoop)*.

| Thành phần | Cổng mặc định | Giao thức | Chiều Firewall & Mục đích |
|---|---|---|---|
| **Backend + Web (`server/`)** | **`3000`** *(hoặc `4000` khi tách riêng, theo `PORT`)* | **TCP** (HTTP + WS) | **Inbound** từ LAN & Pexip: mở giao diện web `http://<IP>:<PORT>`, nhận Event Sink `/api/pexip/events` & Recorder Webhook `/api/recorder/events`. Trong chế độ `npm run dev`, Vite chạy hợp nhất bên trong server này. |
| **Vite Thuần (Tùy chọn)** | **`5173`** | **TCP** (HTTP) | Chỉ dùng khi chạy riêng `npx vite --port 5173` không qua `server/`. Khi chạy qua `server.ts`, các endpoint dev proxy cũ (`/pexip-proxy/*`, `/pexip-health`) bị tắt hoàn toàn. |
| **Recorder HTTP API** | **`8090`** (`HTTP_PORT`) | **TCP** (HTTP) | API nội bộ cho `server/` gọi bằng Bearer Token *(chỉ mở giữa máy `server/` và `recorder/`, không mở trên trình duyệt)* |
| **Recorder SIP** | **`5060`** (`SIP_PORT`) | **UDP + TCP** | **Inbound** từ các Conferencing Nodes để Pexip gọi SIP vào ghi hình |
| **Recorder RTP/RTCP** | **`40000–40999`** | **UDP** | **Inbound** từ các Conferencing Nodes để nhận Video chính + Audio + Slide |
| **Pexip Nodes (Mgmt & MCU)** | **`443`** | **TCP** (HTTPS) | **Outbound** từ `server/` tới Management Node & Conferencing Nodes |

> [!IMPORTANT]
> - **Trên Pexip VMR**: Đặt **Media encryption = `Best effort`** (mặc định của Pexip) để SIP Recorder nhận được luồng RTP + BFCP.
> - **Trên Windows Firewall**: Kiểm tra *Windows Defender Firewall → Inbound Rules* đảm bảo **không có rule Block** chặn `node.exe` hoặc `ffmpeg.exe` (trên Windows, rule Block luôn ưu tiên cao hơn rule Allow).

---

## 4. Hướng dẫn Cài đặt & Cấu hình (`.env`)

### Chuẩn bị khi mang dự án sang máy khác

| Cách chuyển mã nguồn | Cần làm gì |
|---|---|
| **Dùng Git (`git clone`)** *(Khuyến nghị)* | `.gitignore` đã tự chặn toàn bộ mật khẩu, bản build và dữ liệu máy cũ (`.env`, `server/.env`, `recorder/.env`, `*.pem`, `*.key`, `node_modules/`, `dist/`, `server/data/`, `recorder/data/`) và giữ lại `.env.example`. |
| **Copy thủ công (ZIP / USB)** | **KHÔNG copy** các thư mục/file sau sang máy mới: `node_modules/`, `server/node_modules/`, `recorder/node_modules/`, `dist/`, `server/dist/`, `recorder/dist/`, `server/data/`, `recorder/data/`, `.env`, `server/.env`, `recorder/.env`. *(Chỉ copy `server/data/` hoặc `recorder/data/` nếu bạn chủ đích di chuyển dữ liệu/video cũ).* |

---

### Bước 1: Kiểm tra Node.js

Cài đặt **Node.js `>= 20.6`** (khuyến nghị bản **22 LTS**) rồi mở Terminal kiểm tra:

```powershell
node -v
npm -v
```

### Bước 2: Cài đặt thư viện (Dependencies)

Mở Terminal tại thư mục gốc `pexip-rest-web/` và chạy:

```powershell
npm install
npm --prefix server install
npm --prefix recorder install
```

### Bước 3: Cài đặt FFmpeg & FFprobe *(bỏ qua bước này nếu không dùng Ghi hình `REC`)*

**Trên Windows (PowerShell):**
```powershell
winget install --id Gyan.FFmpeg -e

# Nạp lại PATH ngay trong cửa sổ hiện tại (hoặc đóng mở lại PowerShell)
$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")

ffmpeg -version && ffprobe -version
```

**Trên Linux (Ubuntu / Debian):**
```bash
sudo apt update && sudo apt install -y ffmpeg
ffmpeg -version && ffprobe -version
```

### Bước 4: Tạo & cấu hình file `.env`

Hiện dự án sử dụng **1 file `.env` thống nhất ở thư mục gốc** (tạo từ `.env.example`). Cả `server/` và `recorder/` đều tự nạp `.env` gốc khi khởi chạy; nếu triển khai tách 2 máy chủ, bạn có thể đặt thêm `server/.env` hoặc `recorder/.env` riêng (ưu tiên đọc file riêng trước `.env` gốc).

```powershell
# Windows PowerShell
Copy-Item .env.example .env

# Linux / macOS
cp .env.example .env
```

> [!WARNING]
> **Quy tắc cú pháp `.env`**:
> 1. **Không viết trùng tên biến** ở 2 dòng trong cùng 1 file (dòng sau sẽ ghi đè dòng trước).
> 2. **Không viết `# comment` chung dòng** phía sau giá trị; chỉ đặt `#` ở đầu dòng riêng.

#### Sinh `RECORDER_API_TOKEN` *(chỉ cần nếu dùng Ghi hình `REC`)*

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
*(Linux/macOS cũng có thể dùng `openssl rand -hex 32`.)*

#### Các nhóm biến quan trọng trong `.env`

| Biến | Giá trị mẫu / Khuyến nghị | Tác dụng & Lưu ý |
|---|---|---|
| `HOST` / `PORT` | `0.0.0.0` / `3000` *(hoặc `4000`)* | Địa chỉ & cổng Backend + Web (`3000` khi chạy dev hợp nhất; đổi `4000` nếu triển khai tách riêng) |
| `DATA_DIR` / `WEB_DIR` | `./server/data` / `./dist` | Thư mục dữ liệu Backend và thư mục build Frontend |
| `TRUST_PROXY` / `ALLOWED_ORIGINS` | `false` / *(trống hoặc domain HTTPS)* | Bật `TRUST_PROXY=true` khi đứng sau Nginx/Reverse Proxy; điền `ALLOWED_ORIGINS` khi dùng domain riêng |
| `AUTH_DISABLED` / `ADMIN_INITIAL_PASSWORD` | `false` / *(nên đổi)* | `false` = bật đăng nhập 4 vai trò; `ADMIN_INITIAL_PASSWORD` dùng cho tài khoản `admin` khởi tạo lần đầu |
| `COOKIE_SECURE` / `SESSION_IDLE_HOURS` | `false` *(HTTP)* / `true` *(HTTPS)* / `8` | Đặt `true` khi chạy HTTPS; thời gian tự hết phiên nhàn rỗi (giờ) |
| `PEXIP_HOST` / `PEXIP_SCHEME` | `198.51.100.11` / `https` | **Bắt buộc** — IP hoặc FQDN của Pexip Management Node |
| `PEXIP_AUTH_MODE` | `basic` *(lab)* hoặc `oauth2` *(prod)* | Nếu `basic`: điền `PEXIP_USERNAME` & `PEXIP_PASSWORD`. Nếu `oauth2`: điền `PEXIP_OAUTH2_CLIENT_ID` & `PEXIP_OAUTH2_PRIVATE_KEY` |
| `PEXIP_VERIFY_TLS` / `PEXIP_CA_FILE` | `false` *(lab)* / `true` *(prod)* | Production nên bật `true` và trỏ `PEXIP_CA_FILE` tới chứng chỉ gốc nội bộ |
| `PEXIP_NODE_TLS_MAX` / `PEXIP_NODE_HTTP_CLIENT` | `TLSv1.2` / `auto` | Giữ mặc định để tự xử lý lỗi TLS renegotiation của Pexip v42 trên Windows (tự chuyển qua `curl.exe` khi cần) |
| `PEXIP_FALLBACK_NODES` | `198.51.100.13,198.51.100.12` | Danh sách IP Conferencing Node dự phòng cách nhau dấu phẩy |
| `EVENT_SINK_AUTO_SYNC` | `false` *(hoặc `true`)* | Event Sink trên Pexip trỏ về `http://<IP-Backend>:<PORT>/api/pexip/events` |
| `RECORDER_URL` / `RECORDER_PORT` | `auto` *(hoặc `auto-lan`)* / `8090` | `auto` trỏ `127.0.0.1:8090`; `auto-lan` tự nhận IP LAN; hoặc điền `http://<IP>:8090` nếu Recorder ở máy riêng |
| `RECORDER_API_TOKEN` | `<chuỗi 64 hex>` | Token Bearer xác thực giữa Backend và Recorder (để trống nếu chưa dùng ghi hình) |
| `RECORDER_PUBLIC_IP` | `auto` | Tự chọn IPv4 LAN thật (bỏ qua card ảo WSL/Docker/Hyper-V), hoặc điền cứng IP LAN mà Pexip gọi SIP tới được |
| `SIP_PORT` / `RTP_PORT_MIN`..`MAX` | `5060` / `40000`..`40999` | Cổng SIP và dải UDP RTP/RTCP nhận media từ Pexip |
| `BACKEND_PORT` / `BACKEND_EVENTS_URL` | Khớp `PORT` / `auto` | Khớp với `PORT` của Backend (`3000` hoặc `4000`); nếu tách máy điền `http://<IP-Backend>:<PORT>/api/recorder/events` |
| `RECORDER_DATA_DIR` | *(trống → `./recorder/data`)* | Thư mục lưu bản ghi MP4/SRT/Summary (Linux production khuyến nghị `/srv/pexip-recordings`) |
| `ALLOW_EXTERNAL_AI` | `false` | `false` = chỉ cho phép Whisper/Ollama nội bộ, chặn gửi âm thanh/transcript ra ngoài |
| `VITE_*` | *(tùy chọn)* | Chỉ giữ cấu hình gợi ý không nhạy cảm (Node/Alias mặc định ở UI); **không đưa mật khẩu vào `VITE_*`** |

#### Mở Firewall trên máy mới *(chạy với quyền Administrator / root nếu cần truy cập từ LAN hoặc dùng Ghi hình)*

**Windows PowerShell (Run as Administrator, thay `3000` bằng `4000` nếu cấu hình `PORT=4000`):**
```powershell
New-NetFirewallRule -DisplayName "Pexip Ops Web (3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
New-NetFirewallRule -DisplayName "Pexip Recorder SIP (5060)" -Direction Inbound -Protocol UDP -LocalPort 5060 -Action Allow
New-NetFirewallRule -DisplayName "Pexip Recorder SIP TCP (5060)" -Direction Inbound -Protocol TCP -LocalPort 5060 -Action Allow
New-NetFirewallRule -DisplayName "Pexip Recorder RTP (40000-40999)" -Direction Inbound -Protocol UDP -LocalPort 40000-40999 -Action Allow
```

**Linux (`ufw`):**
```bash
sudo ufw allow 3000/tcp
sudo ufw allow 5060/udp && sudo ufw allow 5060/tcp
sudo ufw allow 40000:40999/udp
```

---

### Bước 5: Build, Khởi chạy & Kiểm tra

1. **Build toàn bộ dự án**:
   ```powershell
   npm run build:all
   ```
   *(Biên dịch Frontend `dist/`, Backend `server/dist/` và Recorder `recorder/dist/`.)*

2. **Khởi chạy Production gộp 1 lệnh (Backend + Recorder)**:
   ```powershell
   npm run start:all
   ```
   *(Hoặc dùng `npm run dev` khi đang phát triển để chạy Backend + Vite hợp nhất trên cùng một cổng.)*

3. **Kiểm tra kết nối 6 bước** *(mở Terminal thứ 2 trong lúc server đang chạy)*:
   ```powershell
   npm run check:server
   ```
   Cả **6/6 mục báo `[OK]`** (1. Management Node, 2. Auth, 3. Trạng thái cuộc họp, 4. Conferencing Nodes, 5. Cấu hình VMR, 6. Recorder Token) là hệ thống sẵn sàng.

4. **Truy cập giao diện Web**:
   - Mở Chrome / Firefox tại **`http://localhost:3000`** *(hoặc theo `PORT` đã cấu hình trong `.env`)*.
   - Đăng nhập bằng tài khoản **`admin`** và mật khẩu `ADMIN_INITIAL_PASSWORD` trong `.env`.

---

## 5. Các Chế độ Chạy & Bảng Lệnh Nhanh

### Các chế độ khởi chạy

| Chế độ | Khi nào dùng | Các lệnh cần chạy | Địa chỉ mở trình duyệt |
|---|---|---|---|
| **Dev hợp nhất** *(Khuyến nghị khi sửa code)* | Chạy Backend + Vite HMR hợp nhất trên cùng 1 cổng (không cần bật cổng `:5173` riêng) | `npm run dev` | **`http://localhost:3000`** *(theo `PORT`)* |
| **Production gộp 1 lệnh** *(Khuyến nghị vận hành)* | Chạy đồng thời **Recorder + Backend Web** trong 1 terminal | `npm run build:all`<br>`npm run start:all` | **`http://localhost:3000`** *(hoặc `<PORT>` trong `.env`)* |
| **Production chỉ Backend + Web** | Không cần ghi hình SIP cục bộ | `npm run build`<br>`npm start` | **`http://localhost:3000`** *(hoặc `<PORT>` trong `.env`)* |
| **Tách 2 máy chủ (Linux Prod)** | Máy Backend và máy Recorder đặt ở 2 server khác nhau | Máy Backend: `npm run start:server`<br>Máy Recorder: `npm run start:recorder` | **`https://<domain>`** *(qua reverse proxy + `COOKIE_SECURE=true` + `TRUST_PROXY=true`)* |
| **Frontend Độc lập (Standalone)** | Test nhanh UI khi không có Backend | `npx vite --port 5173` | **`http://localhost:5173`** |

*(Trên Linux production cho máy Recorder, có sẵn file mẫu dịch vụ systemd tại `recorder/deploy/pexip-recorder.service`.)*

### Bảng toàn bộ lệnh tiện ích

| Lệnh | Tác dụng |
|---|---|
| `npm run dev` | Chạy **Dev hợp nhất** (`tsx server/src/server.ts`: Backend API + Vite middleware trên cùng `PORT`) |
| `npm run start:all` | **Gộp 1 lệnh Production:** Khởi chạy đồng thời **Recorder (`:8090`/SIP) + Backend & Web** — nhấn `Ctrl+C` dừng gọn cả 2 |
| `npm start` | Chạy Production Backend + Web (`node server/dist/server/src/server.js`) |
| `npm run start:server` | Chạy Production Backend trong thư mục `server/` |
| `npm run start:recorder` | Chỉ chạy riêng dịch vụ Ghi hình Dual-Stream (HTTP `:8090` / SIP `:5060`) |
| `npm run dev:server` | Build nhanh `server/` rồi chạy Backend Production |
| `npm run build` | Build Frontend (`dist/`) + Backend (`server/dist/`) |
| `npm run build:server` | Chỉ build Backend (`server/dist/`) |
| `npm run build:recorder` | Chỉ build Recorder (`recorder/dist/`) |
| `npm run build:all` | Build toàn bộ Frontend + Backend + Recorder |
| `npm run check:server` | Kiểm tra 6 bước kết nối Pexip Management Node + Recorder |
| `npm run lint` | Kiểm tra ESLint toàn bộ dự án |
| `npm test` | Chạy toàn bộ 24 kiểm thử đơn vị (`tests/*.test.ts`) |

---

## 6. Hướng dẫn Vận hành Hằng ngày & Phím tắt

### Quy trình chuẩn cho Operator

1. **Đăng nhập**: Dùng tài khoản `admin` hoặc `operator` tại trang đăng nhập.
2. **Mở phòng họp**:
   - Cột trái **Phòng họp Cụm** tự động tải danh sách VMR toàn cụm (`Đang họp` / `Tất cả`) → click vào phòng cần điều hành để mở Tab (hệ thống tự lấy Conferencing Node & Host PIN từ Backend).
   - Bấm **`+`** trên thanh Tab để mở song song nhiều phòng họp.
3. **Chờ đồng bộ MCU (~1 giây)**:
   - Ngay khi vào phòng, hệ thống tự chạy 1-shot WebRTC probe để lấy đúng 100% vị trí thật trên Pexip MCU rồi tự ngắt WebRTC ngay (không chiếm slot).
   - Sơ đồ SVG tỷ lệ thực sẽ hiển thị ở khung giữa.
4. **Điều phối cuộc họp**:
   - **Đổi layout / Ghim vị trí**: Bấm chọn layout nhanh (`1:7`, `2:21`, `2x2`...) hoặc menu `Khác` trên Thanh lệnh phòng, sau đó kéo thả điểm cầu trực tiếp trên Sơ đồ SVG (có 3 cỡ **Gọn / Lớn / Toàn màn hình**). Nút **`{ } JSON Pin`** dùng để xem nhanh chuỗi cấu hình `pinning_config` đang gửi lên MCU.
   - **Vừa xem hình vừa kéo thả**: Bấm **Bật Giám sát** ở cột phải để xem Video Live Monitor ngay cạnh Sơ đồ SVG.
   - **Mời điểm cầu**: Bấm `Ctrl+I` (hoặc nút **Mời**) hay chuyển sang tab **Danh bạ & Mẫu** ở cột phải để gọi 1-click.
   - **Xử lý Giơ tay**: Khi có người giơ tay, badge hổ phách sẽ hiện ngay trên Tab phòng và thanh vàng nổi lên đầu phòng → bấm **Cho phát biểu**.
   - **Ghi hình Dual-Stream**: Bấm **`REC`** trên Thanh lệnh phòng → trạng thái chuyển **`Dừng REC`** (kèm `+Slide` khi đang chia sẻ màn hình) là đang ghi tách 2 file. Bấm lại để dừng & chốt file MP4.
   - **Ngắt phiên / Đăng xuất**: Khi ngắt kết nối hoặc bấm Đăng xuất, hệ thống tự giải phóng toàn bộ token `Meeting_Operator` đang mở và thu hồi phiên `Ops Control` trên phòng họp tương ứng.
5. **Xem lại & Quản trị**:
   - Bấm **Bản ghi** trên Header để xem/phát đồng bộ 2 luồng `main.mp4` + `slides.mp4`, xem transcript/tóm tắt hoặc tải về.
   - Bấm **Quản trị ▾** để truy cập: *Lịch họp tự động*, *Phòng họp VMR*, *Danh bạ*, *Mẫu cuộc họp*, *Audit Log*, *Lịch sử CDR*, *Người dùng & Phân quyền*, *Nhận diện thương hiệu*.

### Bảng Phím tắt

| Phím tắt | Chức năng |
|---|---|
| `Ctrl + I` | Mở hộp thoại **Mời điểm cầu** (IP / Alias / Đầu cuối đã đăng ký) |
| `Ctrl + F` | Chuyển tới tab Điểm cầu và đưa con trỏ vào ô **Tìm kiếm** |
| `F5` | Gọi lại toàn bộ điểm cầu đang ở trạng thái **Đã ngắt / Gọi lỗi** |
| `Esc` | Đóng hộp thoại / modal hoặc thoát chế độ Sân khấu Toàn màn hình |

---

## 7. Nơi Lưu trữ Dữ liệu

| Dịch vụ | Đường dẫn mặc định | Các file bên trong |
|---|---|---|
| **Backend** | `server/data/` *(hoặc `DATA_DIR` trong `.env`)* | • `store.json`: Danh bạ, nhóm, khách mời, mẫu cuộc họp, lịch họp tự động, cài đặt lưu vết, cấu hình Branding.<br>• `users.json`: Tài khoản người dùng (mật khẩu băm `scrypt`) & phân quyền 4 vai trò.<br>• `sessions.json`: Phiên đăng nhập đang hoạt động (tự khôi phục khi khởi động lại server).<br>• `audit.log` (+ `audit.log.1`): Nhật ký kiểm toán NDJSON tự xoay vòng khi đạt 50 MB.<br>• `branding/logo.*`: File ảnh logo khách hàng đã tải lên. |
| **Recorder** | `recorder/data/recordings/<sessionId>/` *(hoặc `<RECORDER_DATA_DIR>/recordings/...`)* | • `meta.json`: Thông tin bản ghi, danh sách đoạn và mốc đồng bộ `mainStartedAt` / `slidesStartedAt`.<br>• `seg-001-main.mp4`: Video chính + âm thanh.<br>• `seg-001-slides.mp4`: Video trình chiếu tách riêng (khi có chia sẻ màn hình).<br>• `seg-001-main.srt`: Phụ đề lời nói (SRT, UTF-8).<br>• `transcript.txt` / `transcript.json`: Toàn văn có mốc giờ.<br>• `summary.md`: Bản tóm tắt cuộc họp. |

---

## 8. Xử lý Sự cố Thường gặp (Lỗi → Nguyên nhân → Cách sửa)

### 1. Lỗi `socket hang up` / `ECONNRESET` khi gọi Conferencing Node trên Windows
- **Biểu hiện**: Mở phòng họp hoặc gọi lệnh điều khiển trên Windows bị ngắt kết nối TLS đột ngột.
- **Nguyên nhân**: Pexip Infinity v42 yêu cầu TLS renegotiation mà Node.js OpenSSL trên Windows mặc định từ chối ở TLS 1.3.
- **Cách sửa**: Đảm bảo trong `.env` giữ đúng `PEXIP_NODE_TLS_MAX=TLSv1.2` và `PEXIP_NODE_HTTP_CLIENT=auto` (hoặc `curl`) để Backend tự chuyển qua `curl.exe` (Windows Schannel).

### 2. Bấm `REC` báo lỗi `502` / `ECONNREFUSED 127.0.0.1:8090`
- **Biểu hiện**: Giao diện báo không kết nối được máy chủ Recording (HTTP 502).
- **Nguyên nhân**: Dịch vụ `recorder/` chưa chạy hoặc chưa cấu hình `RECORDER_API_TOKEN` trong `.env`.
- **Cách sửa**: Kiểm tra `RECORDER_API_TOKEN` trong `.env`, chạy `npm run build:all` rồi khởi chạy bằng `npm run start:all` (để bật đồng thời cả `recorder` và `server`), hoặc chạy thêm `npm run start:recorder` ở terminal riêng khi đang dùng `npm run dev`.

### 3. Ghi hình kết nối SIP được nhưng file rỗng (`segments: []`) hoặc không có hình
- **Biểu hiện**: Cuộc gọi `Ghi hình` vào phòng rồi ngắt, hoặc chốt bản ghi không có video.
- **Nguyên nhân**:
  1. `RECORDER_PUBLIC_IP` bị chọn nhầm card ảo (VirtualBox / WSL / Docker) hoặc vẫn để IP của máy cũ.
  2. Firewall chặn dải cổng **UDP `40000–40999`** (trên Windows hay có rule **Block** tự động cho `node.exe`).
  3. Pexip VMR đang bật mã hóa Media bắt buộc (`Required`) thay vì `Best effort`.
- **Cách sửa**: Xem log `[recorder] Public IP: ...` lúc khởi động xem có đúng IP LAN cùng mạng với Pexip không (nếu lệch thì điền cứng IP LAN vào `RECORDER_PUBLIC_IP`), mở Firewall UDP `40000–40999` + xóa rule Block `node.exe`, và kiểm tra VMR đặt **Media encryption = `Best effort`**.

### 4. Lỗi `EADDRINUSE` khi khởi chạy (`:3000`, `:4000`, `:8090`, `:5060`)
- **Biểu hiện**: Terminal báo `Error: listen EADDRINUSE: address already in use` rồi thoát ngay.
- **Nguyên nhân**: Có tiến trình cũ chưa tắt vẫn đang chiếm cổng.
- **Cách sửa (Windows PowerShell)**:
  ```powershell
  # Tìm PID đang chiếm cổng TCP (3000 / 4000 / 8090) hoặc UDP (5060)
  Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue | Select-Object OwningProcess
  Get-NetUDPEndpoint -LocalPort 5060 -ErrorAction SilentlyContinue | Select-Object OwningProcess

  # Dừng tiến trình đó (hoặc đổi PORT / SIP_PORT trong .env)
  Stop-Process -Id <PID> -Force
  ```

### 5. Bước 6 của `npm run check:server` báo `Sai token`
- **Biểu hiện**: Các bước 1–5 `[OK]`, bước 6 báo không khớp `RECORDER_API_TOKEN`.
- **Nguyên nhân**: Dùng `.env` tách riêng (`server/.env` khác `recorder/.env`), vừa sửa `.env` nhưng chưa khởi động lại tiến trình cũ, hoặc trong `.env` bị trùng 2 dòng `RECORDER_API_TOKEN=`.
- **Cách sửa**: Đảm bảo chỉ có 1 dòng `RECORDER_API_TOKEN=...` thống nhất (khuyến nghị dùng chung `.env` ở thư mục gốc), sau đó dừng hẳn và khởi chạy lại cả `server` lẫn `recorder`.

### 6. Trình duyệt báo không truy cập được `http://0.0.0.0:8090/`
- **Biểu hiện**: Mở link từ log `recorder` bị trình duyệt báo không kết nối được / Unauthorized.
- **Nguyên nhân**: `0.0.0.0` là địa chỉ bind của server và `:8090` chỉ là HTTP API nội bộ dùng Bearer Token.
- **Cách sửa**: Luôn mở giao diện web tại **`http://localhost:3000`** *(hoặc theo `PORT` trong `.env`)*.

### 7. Lỗi chứng chỉ TLS tự ký (`SELF_SIGNED_CERT_IN_CHAIN` / `ERR_TLS_CERT_ALTNAME_INVALID`)
- **Biểu hiện**: `check:server` hoặc log Backend báo lỗi xác thực chứng chỉ SSL khi gọi `PEXIP_HOST`.
- **Nguyên nhân**: Kết nối Pexip bằng IP hoặc Pexip dùng chứng chỉ tự ký/CA nội bộ.
- **Cách sửa**: Đặt `PEXIP_VERIFY_TLS=false` trong `.env` (môi trường lab), hoặc đặt `PEXIP_VERIFY_TLS=true` và trỏ `PEXIP_CA_FILE=./ca.crt` tới chứng chỉ gốc nội bộ (môi trường production).

### 8. Không tìm thấy `ffmpeg` / `ffprobe` khi chạy `recorder`
- **Biểu hiện**: Recorder báo lỗi không tìm thấy lệnh `ffmpeg` hoặc `ffprobe`.
- **Nguyên nhân**: Chưa cài FFmpeg hoặc mới cài xong nhưng chưa mở lại Terminal để nhận biến môi trường `PATH`.
- **Cách sửa**: Đóng và mở lại Terminal rồi kiểm tra `ffmpeg -version`, hoặc điền đường dẫn tuyệt đối vào `FFMPEG_PATH` và `FFPROBE_PATH` trong `.env`.
