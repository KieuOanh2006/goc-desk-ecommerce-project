# Hướng dẫn cài đặt và chạy Góc Desk trên máy cá nhân

Tài liệu này dành cho thành viên chạy toàn bộ website trên Windows bằng PowerShell. Mọi người dùng cùng mã nguồn nhưng chạy MySQL và dữ liệu riêng trên máy mình. Không cần Railway để thuyết trình.

## 1. Cài công cụ

Cài đúng phiên bản nhóm thống nhất:

- Node.js 26.13.1: tải bộ cài Windows x64 từ [trang phát hành chính thức](https://nodejs.org/en/blog/release/v26.13.1).
- MySQL Server 8.0.46 và MySQL Workbench: dùng [MySQL Installer 8.0.46](https://dev.mysql.com/downloads/installer/). Chọn Developer Default hoặc Custom có cả Server và Workbench. Cấu hình server cổng TCP 3306, cài thành Windows Service tên MySQL80, bật tự khởi động và tự đặt mật khẩu root. Ghi mật khẩu ở nơi riêng để điền vào backend/.env.
- Git: [Git for Windows](https://git-scm.com/download/win).
- Visual Studio Code: [trang tải](https://code.visualstudio.com/).
- Google Chrome: [trang tải](https://www.google.com/chrome/).
- Postman (tùy chọn): dùng kiểm tra API riêng nếu cần; không bắt buộc để chạy website.

Sau khi cài xong, đóng và mở lại PowerShell rồi kiểm tra:

~~~powershell
node --version
npm.cmd --version
git --version
Get-Service MySQL80
Test-NetConnection 127.0.0.1 -Port 3306
~~~

Kết quả mong đợi là Node v26.13.1, dịch vụ MySQL80 có trạng thái Running và phép thử cổng 3306 thành công. Nếu MySQL80 chưa chạy, mở Services từ Start Menu, tìm MySQL80 rồi chọn Start.

Mở MySQL Workbench, tạo kết nối Hostname 127.0.0.1, Port 3306, Username root. Nhập mật khẩu root vừa tạo và bấm Test Connection. Không cần tự tạo bảng hay chạy file schema bằng tay.

## 2. Lấy mã nguồn mới nhất

Mở PowerShell tại thư mục muốn đặt dự án. Lấy nhánh main sau khi nhóm đã merge bản local:

~~~powershell
git clone --branch main --single-branch https://github.com/KieuOanh2006/goc-desk-ecommerce-project.git
cd goc-desk-ecommerce-project
git status -sb
git log -1 --oneline
~~~

Nếu đã có thư mục repository, trước hết kiểm tra git status -sb. Chỉ cập nhật khi không có thay đổi cá nhân chưa lưu:

~~~powershell
git fetch origin
git switch main
git pull --ff-only origin main
~~~

Nếu Git báo còn thay đổi chưa commit, lưu công việc đó trước khi cập nhật để không làm mất bài của mình. Các thành viên nên dùng cùng commit trên main khi kiểm tra hoặc thuyết trình.

## 3. Cài thư viện và tạo cấu hình local

Từ thư mục gốc repository, chạy:

~~~powershell
cd backend
npm.cmd ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
~~~

Lệnh Copy-Item chỉ tạo backend/.env nếu chưa có, tránh ghi đè cấu hình cá nhân. Từng thành viên tự điền backend/.env trên máy mình. Không gửi file này, không chụp màn hình có mật khẩu và không commit nó lên GitHub. File backend/.env.example là mẫu an toàn được chia sẻ trong repository; Git bỏ qua file .env thật.

Điền các giá trị sau trong backend/.env:

| Biến | Giá trị cho máy local |
|---|---|
| NODE_ENV | development |
| PORT | 3000 |
| HOST | 127.0.0.1, chỉ nhận kết nối trên máy này |
| CLIENT_ORIGIN | http://127.0.0.1:3000 |
| DB_HOST / DB_PORT | 127.0.0.1 / 3306 |
| DB_NAME | goc_desk_demo |
| DB_USER | root (đơn giản nhất), hoặc tài khoản MySQL local có quyền tạo database, bảng, chỉ mục và ghi dữ liệu demo |
| DB_PASSWORD | Mật khẩu MySQL của thành viên trên máy đó |
| BOOTSTRAP_ADMIN_PASSWORD | Mật khẩu demo Admin đã thống nhất; chỉ điền trong .env riêng |
| BOOTSTRAP_CONTENT_STAFF_PASSWORD | Mật khẩu demo nhân viên nội dung đã thống nhất |
| BOOTSTRAP_ORDER_STAFF_PASSWORD | Mật khẩu demo nhân viên hỗ trợ đã thống nhất |
| EMAIL_PROVIDER | smtp |
| SMTP_HOST / SMTP_PORT / SMTP_SECURE | smtp.gmail.com / 587 / false |
| SMTP_USER | Gmail gửi thư mà thành viên được phép sử dụng |
| SMTP_PASSWORD | Google App Password riêng; không dùng mật khẩu Gmail thường |
| MAIL_FROM | Dạng Góc Desk <địa-chỉ-gmail-của-người-gửi> |
| EMAIL_TEST_TO | Hộp thư nhận thử; để trống sẽ gửi về SMTP_USER |
| EMAIL_VERIFICATION_URL | http://127.0.0.1:3000/account.html |
| PUBLIC_REGISTRATION_ENABLED | true |
| VNPAY_TMN_CODE / VNPAY_HASH_SECRET | Để trống nếu chỉ demo COD; xem mục 7 nếu dùng Sandbox |
| VNPAY_RETURN_URL / VNPAY_IPN_URL | Giữ URL mẫu local nếu chưa cấu hình tunnel; thay bằng URL HTTPS tunnel khi dùng VNPAY |

Ba biến BOOTSTRAP_* chỉ dùng tạo tài khoản nhân viên khi database demo chưa có các tài khoản đó. Nếu tài khoản đã tồn tại với đúng vai trò, script không đổi mật khẩu. Nếu một phần tài khoản đã có hoặc role không đúng, đừng xóa database hay sửa bảng bằng tay; báo nhóm để thống nhất xử lý.

## 4. Tạo database và dữ liệu demo

Với database mới, điền DB_PASSWORD và ba mật khẩu BOOTSTRAP_* trong backend/.env để tạo tài khoản nhân viên. Nếu database đã có đủ ba tài khoản active với đúng role thì không cần tạo lại mật khẩu. Trong PowerShell ở thư mục backend, chạy:

~~~powershell
npm.cmd run db:prepare-demo -- --confirm-database=goc_desk_demo
~~~

Script chỉ chấp nhận NODE_ENV=development, DB_NAME=goc_desk_demo, máy chủ MySQL ở localhost và cờ xác nhận đúng tên database. Nó tạo database nếu chưa có, chạy migrations rồi thêm dữ liệu demo: 8 sản phẩm, 6 danh mục, ảnh, thương hiệu, nhóm nhu cầu, tồn kho ban đầu cho biến thể mới, cấu hình phí giao hàng/Loyalty, phòng mẫu và 8 mô hình Studio 3D.

Script không xóa đơn hàng/tài khoản khách, không ghi đè thông tin nhân viên đang có, không đặt lại tồn kho đã chỉnh. Vì vậy database mỗi máy có thể khác sau khi đã dùng thử. Nếu lần đầu dừng vì thiếu mật khẩu bootstrap, điền các biến còn thiếu rồi chạy lại; không xóa database để thử lại. Không dùng script với database có dữ liệu cần giữ. Không import database/schema.sql bằng tay.

Sau 15 migrations hiện có, schema gồm 50 bảng nghiệp vụ và bảng kỹ thuật schema_migrations. Trong Workbench, bấm Refresh rồi mở schema goc_desk_demo > Tables để xem. Không tính schema_migrations là bảng nghiệp vụ khi vẽ ERD.

Có thể xem schema goc_desk_demo trong MySQL Workbench. Giữ database này cho các lần chạy tiếp theo.

## 5. Cấu hình Gmail SMTP để xác minh email

Muốn đăng ký tài khoản khách và nhận link xác minh, mỗi thành viên cần cấu hình SMTP:

1. Dùng một Gmail được phép gửi thư.
2. Bật xác minh hai bước cho tài khoản Google.
3. Tạo App Password theo [hướng dẫn Google](https://support.google.com/accounts/answer/185833). Google yêu cầu xác minh hai bước; App Password gồm 16 ký tự.
4. Điền SMTP_USER bằng địa chỉ Gmail và SMTP_PASSWORD bằng App Password vào backend/.env. MAIL_FROM dùng cùng địa chỉ, ví dụ Góc Desk <ten-gmail@gmail.com>. Có thể bỏ dấu cách trong App Password; ứng dụng cũng tự loại khoảng trắng.
5. Lưu .env rồi từ thư mục backend chạy:

~~~powershell
npm.cmd run email:test -- --to=dia-chi-nhan-thu@example.com
~~~

Thay địa chỉ ví dụ bằng hộp thư thành viên kiểm soát. Kiểm tra Inbox và Spam để xác nhận thư có tiêu đề bắt đầu bằng [Góc Desk]. Sau đó đăng ký tài khoản khách bằng email nhận được thư và bấm link xác minh. Tài khoản được lưu trong MySQL local của máy đó.

Không gửi mật khẩu Gmail, App Password hoặc ảnh chụp chúng vào chat nhóm. Nếu chưa cấu hình SMTP, tài khoản nhân viên demo có sẵn vẫn đăng nhập được, nhưng không thể kiểm tra gửi thư/xác minh khách mới.

## 6. Chạy website trên máy

Đảm bảo MySQL80 đang chạy. Trong thư mục backend, khởi động:

~~~powershell
npm.cmd start
~~~

Lệnh này dựng HTML/CSS/JavaScript vào backend/dist/public rồi chạy API và frontend trên cùng server. Không cần mở Vite/Live Server và không mở file HTML trực tiếp bằng file://. Giữ PowerShell đang chạy khi dùng website; dừng server bằng Ctrl+C.

Mở Chrome tại:

- Website: http://127.0.0.1:3000
- Health ứng dụng: http://127.0.0.1:3000/api/health
- Health database: http://127.0.0.1:3000/api/health/db

Health database phải trả HTTP 200. HOST=127.0.0.1 giới hạn server ở máy đang chạy. Nếu cần mở trên điện thoại cùng mạng Wi-Fi, phải chủ động đổi HOST sang 0.0.0.0, cho phép cổng trong Windows Firewall và thêm origin theo địa chỉ LAN vào CLIENT_ORIGIN; chỉ làm trong mạng demo tin cậy. Ảnh sản phẩm mẫu được lấy từ source đã clone. Ảnh upload riêng được lưu tại backend/data/uploads; file upload và database không đồng bộ qua GitHub.

## 7. VNPAY Sandbox (tùy chọn)

COD dùng được mà không cần merchant. Muốn thử VNPAY Sandbox, cần Merchant Code và Hash Secret do VNPAY cấp cho môi trường test, cùng HTTPS công khai để VNPAY gọi được IPN trên máy local.

### Tạo HTTPS tunnel

Cài cloudflared theo [hướng dẫn Cloudflare](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/). Có thể cài bằng Windows Package Manager:

~~~powershell
winget install --id Cloudflare.cloudflared --exact
~~~

Mở PowerShell mới, kiểm tra cloudflared --version. Trước hết chạy website theo mục 6. Mở PowerShell thứ hai và chạy tunnel:

~~~powershell
cloudflared tunnel --url http://127.0.0.1:3000
~~~

Giữ cả hai cửa sổ PowerShell mở. Terminal tunnel sẽ in URL HTTPS kết thúc bằng trycloudflare.com. Ai có URL này đều truy cập được website local trong lúc tunnel chạy; chỉ bật khi demo và dừng bằng Ctrl+C sau đó.

### Cấu hình merchant và callback

Dùng trang VNPAY Sandbox chính thức: https://sandbox.vnpayment.vn/devreg/. Nếu đã có merchant, cập nhật URL website/IPN trong cấu hình merchant thay vì đăng ký lại. Website dùng hostname tunnel; IPN URL là:

~~~text
https://TEN-TUNNEL.trycloudflare.com/api/payments/vnpay/ipn
~~~

Trong backend/.env, điền Merchant Code vào VNPAY_TMN_CODE, Hash Secret vào VNPAY_HASH_SECRET và đặt callback bằng đúng hostname tunnel hiện tại:

~~~dotenv
VNPAY_TMN_CODE=
VNPAY_HASH_SECRET=
VNPAY_RETURN_URL=https://TEN-TUNNEL.trycloudflare.com/api/payments/vnpay/return
VNPAY_IPN_URL=https://TEN-TUNNEL.trycloudflare.com/api/payments/vnpay/ipn
~~~

Thay TEN-TUNNEL bằng hostname được cấp; đừng giữ nguyên chữ ví dụ. Chỉ lưu secret trong .env cá nhân, không commit hoặc gửi qua chat. Khởi động lại backend sau khi lưu. Có thể mở http://127.0.0.1:3000/api/payments/methods để xem cấu hình được báo khả dụng. Trạng thái khả dụng chỉ kiểm tra định dạng; giao dịch Sandbox mới xác nhận thông tin merchant.

Đặt đơn từ tài khoản khách, chọn VNPAY và chỉ dùng thông tin thẻ test được VNPAY công bố tại [tài liệu Sandbox](https://sandbox.vnpayment.vn/apis/docs/gioi-thieu/). Thông tin test NCB hiện công bố gồm số thẻ 9704198526191432198, tên NGUYEN VAN A, ngày 07/15, OTP 123456. Tài liệu có thêm thẻ test cho các tình huống thất bại.

Không quét mã bằng ứng dụng ngân hàng thật và không xác nhận chuyển tiền thật. Chỉ dùng thẻ test Sandbox. Sau giao dịch, kiểm tra trạng thái đơn trên website/MySQL.

Quick Tunnel có thể cấp hostname khác sau khi khởi động lại. Cập nhật VNPAY_RETURN_URL, VNPAY_IPN_URL và IPN trong merchant, rồi khởi động lại backend. Nếu IPN merchant đang trỏ về máy một thành viên thì máy khác không nhận callback đó cùng lúc; demo lần lượt hoặc thỏa thuận merchant/tunnel riêng. Chưa có merchant/tunnel thì tiếp tục demo bằng COD.

## 8. Tài khoản và luồng demo

Tài khoản nhân viên demo có các email/role:

| Email | Vai trò |
|---|---|
| admin@example.com | Admin |
| content.staff@example.com | Nhân viên nội dung |
| order.staff@example.com | Nhân viên hỗ trợ đơn hàng |

Dùng mật khẩu nhóm đã thống nhất và chia sẻ riêng. Mật khẩu tạo ra phụ thuộc các biến BOOTSTRAP_* trên database mới.

Luồng demo gợi ý:

1. Khách xem danh sách, lọc theo danh mục, mở chi tiết và kiểm tra ảnh/biến thể.
2. Khách đăng ký, nhận email và xác minh.
3. Khách thêm sản phẩm vào giỏ, tạo đơn COD. Nhân viên hỗ trợ xử lý đơn; Admin theo dõi và quản lý theo quyền.
4. Sau khi đơn giao thành công, khách có thể gửi đánh giá; Admin/nhân viên nội dung duyệt theo quyền.
5. Khách mở Chat với nhân viên; nhân viên hỗ trợ tiếp nhận và phản hồi.
6. Tra cứu Serial/IMEI mà nhân viên đã gán vào đơn đã giao để xem bảo hành.
7. Dùng Admin/nhân viên nội dung quản lý nội dung và newsletter theo quyền.
8. Mở Thiết kế 3D, bố trí sản phẩm rồi lưu thiết kế khi đã đăng nhập.
9. Nếu đã cấu hình VNPAY Sandbox, thử thêm thanh toán như mục 7.

Quyền được kiểm tra ở backend. Nếu gặp lỗi 401/403, đăng xuất rồi đăng nhập lại bằng đúng tài khoản; không sửa role trong database.

## 9. Cập nhật source và giữ dữ liệu

Khi nhóm đã merge code mới vào main:

~~~powershell
git status -sb
git fetch origin
git switch main
git pull --ff-only origin main
cd backend
npm.cmd ci
npm.cmd run db:migrate
npm.cmd start
~~~

Chạy db:prepare-demo một lần khi tạo database local mới. Cập nhật code về sau chỉ chạy db:migrate để áp dụng migration mới. Không xóa database hoặc chạy script reset nếu chưa sao lưu và chưa thống nhất với nhóm.

Mỗi thành viên có database goc_desk_demo riêng. Tài khoản khách, đơn hàng, chat, đánh giá, email và lịch sử demo không xuất hiện trên máy thành viên khác sau khi pull code.

Có thể sao lưu database trong MySQL Workbench: Server > Data Export, chọn schema goc_desk_demo và xuất SQL dump. Bản dump có thể chứa dữ liệu cá nhân, nên không gửi lên GitHub hoặc chat nhóm.

## 10. Xử lý lỗi thường gặp

- Health DB trả 503: kiểm tra Services có MySQL80 Running không; kiểm tra DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD trong backend/.env.
- Không kết nối được cổng 3306: xác nhận server đã cài/chạy; Workbench dùng 127.0.0.1 và port 3306.
- npm không chạy trong PowerShell: dùng npm.cmd; nếu vừa cài Node thì mở terminal mới.
- Cài thư viện lỗi: kiểm tra đang ở backend rồi chạy npm.cmd ci; không xóa package-lock.json.
- Đăng nhập báo không được phép: mở đúng http://127.0.0.1:3000 để khớp CLIENT_ORIGIN; không dùng localhost hoặc Live Server.
- Gmail không gửi: kiểm tra SMTP_USER, App Password 16 ký tự, xác minh hai bước và MAIL_FROM trùng địa chỉ SMTP_USER; chạy lại npm.cmd run email:test.
- Ảnh không hiện: chạy npm.cmd start từ backend, kiểm tra source có thư mục images và không mở trang bằng file://.
- VNPAY chưa khả dụng: cần Merchant Code đúng 8 ký tự, Hash Secret hợp lệ, URL callback HTTPS và tunnel đang chạy; kiểm tra IPN merchant đúng hostname hiện tại.
- VNPAY báo sai chữ ký: xác nhận Merchant Code/Hash Secret cùng merchant Sandbox, không có khoảng trắng thừa; lưu .env rồi khởi động lại backend.
- Tài khoản nhân viên không đăng nhập: xác nhận server dùng DB goc_desk_demo và tài khoản đã được tạo. Tài khoản tồn tại từ trước không tự đổi mật khẩu theo BOOTSTRAP_*.

## Liên kết chính thức

- [Node.js 26.13.1](https://nodejs.org/en/blog/release/v26.13.1)
- [MySQL Installer 8.0.46](https://dev.mysql.com/downloads/installer/)
- [Tài liệu cài MySQL trên Windows](https://dev.mysql.com/doc/refman/8.0/en/windows-installation.html)
- [Google App Password](https://support.google.com/accounts/answer/185833)
- [Cloudflare Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)
- [VNPAY Sandbox](https://sandbox.vnpayment.vn/apis/docs/gioi-thieu/)
