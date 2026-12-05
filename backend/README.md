# BACKEND – DEVELOPMENT GUIDELINES

## 1. Công nghệ và công cụ sử dụng

| Công cụ | Mục đích |
|---|---|
| Node.js 26.13.1 | Môi trường chạy Backend |
| Express.js | Xây dựng máy chủ và REST API |
| MySQL Server 8.0.46 | Quản lý cơ sở dữ liệu |
| mysql2 | Kết nối và truy vấn MySQL |
| npm | Cài đặt và quản lý thư viện |
| Visual Studio Code | Viết và chỉnh sửa mã nguồn |
| MySQL Workbench | Quản lý và kiểm tra database |
| Postman | Kiểm thử API |
| Git & GitHub | Quản lý mã nguồn, branch và Pull Request |

**Kiến trúc:** MVC kết hợp Service.

**Quy ước code:** JavaScript sử dụng CommonJS (`require`, `module.exports`).

Quy ước API, response, validation, xử lý lỗi và Git dùng chung được ghi tại
[API_CONVENTIONS.md](API_CONVENTIONS.md). Thành viên cần theo tài liệu này khi
xây dựng hoặc tích hợp endpoint mới.

### Chạy Backend trên máy cá nhân

Tạo `backend/.env` từ `backend/.env.example` và điền cấu hình MySQL của máy bạn.
Điền biến email theo nhà cung cấp đang dùng. Mặc định local giữ SMTP. Để demo
Gmail API, tạo project Google Cloud, bật Gmail API và cấu hình OAuth consent
cho External audience (tài khoản Google cá nhân không có Internal audience).
Giữ app ở Testing, thêm mailbox gửi làm test user, tạo OAuth Desktop client rồi
đặt `EMAIL_PROVIDER=gmail_api`,
`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_SENDER_EMAIL` và
`MAIL_FROM=Góc Desk <sender@gmail.com>`. `MAIL_FROM` phải dùng đúng mailbox đã
cấp quyền OAuth. Chạy `npm run gmail:authorize` để mở trang Google cấp quyền
`gmail.send`; helper lưu refresh token vào `backend/.env` mà không in token ra
terminal. Refresh token của app External ở Testing tự hết hạn sau 7 ngày, nên
chỉ dùng cấu hình này cho local demo. Muốn gửi liên tục trên Railway, app phải
được cấu hình cho đúng đối tượng để chạy In production: app External ở Testing
hết hạn token sau 7 ngày; ngoại lệ cho đối tượng giới hạn có thể tránh bước duyệt
đầy đủ nhưng vẫn có cảnh báo app chưa xác minh và giới hạn người cấp quyền.
Google Cloud hiện khóa nút Publish cho tới khi có app name, support email,
homepage và privacy policy trong Branding. Scope `gmail.send` là sensitive;
điều kiện duyệt phụ thuộc phạm vi và cách sử dụng. Railway hostname không được
coi là domain nhóm sở hữu. Giữ đăng ký Railway tắt đến khi xác nhận được đường
OAuth hợp lệ, cấp token mới ngoài Testing và thử gửi thật trên Railway.
`gcloud auth login` chỉ đăng nhập CLI quản lý Google Cloud, không thay thế lần
cấp quyền Gmail. Resend vẫn được giữ nếu cần dùng API key và sender domain đã
xác minh. `CLIENT_ORIGIN` phải khớp địa chỉ Frontend đang chạy. Giữ thông tin
đăng nhập trong `.env` trên máy cá nhân. Xem [OAuth app
states and verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview),
[OAuth verification exceptions](https://support.google.com/cloud/answer/13464323),
[OAuth policy requirements](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance),
[refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration),
[Gmail API send guide](https://developers.google.com/workspace/gmail/api/guides/sending)
và [Gmail API scopes](https://developers.google.com/workspace/gmail/api/auth/scopes).

```dotenv
NODE_ENV=development
PORT=3000
CLIENT_ORIGIN=http://127.0.0.1:5500
UPLOAD_DIR=

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=goc_desk
DB_USER=root
DB_PASSWORD=
DB_CONNECTION_LIMIT=10

SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
EMAIL_PROVIDER=gmail_api
GMAIL_CLIENT_ID=
GMAIL_CLIENT_SECRET=
GMAIL_REFRESH_TOKEN=
GMAIL_SENDER_EMAIL=
MAIL_FROM=
```

Sau khi `gmail:authorize` hoàn tất, kiểm tra gửi thử tới mailbox của sender:

```powershell
npm.cmd run email:test
```

Muốn gửi email test tới địa chỉ khác, chỉ rõ người nhận:
`npm.cmd run email:test -- --to=you@example.com`. Với Resend, bắt buộc chọn
người nhận rõ ràng bằng `--to` hoặc `EMAIL_TEST_TO`.

Để chạy thử qua mạng LAN, đặt `HOST=0.0.0.0` và cập nhật `CLIENT_ORIGIN` theo
địa chỉ Frontend truy cập từ thiết bị thử nghiệm. Sau khi cấu hình, chạy từ
thư mục gốc của dự án.

```powershell
cd backend
npm.cmd ci
npm.cmd run dev
```

Để khởi tạo schema trên một database mới, chạy migration baseline một lần sau
khi đã xác nhận `DB_NAME` trỏ đúng database trống:

```powershell
npm.cmd run db:migrate
```

Migration có version, checksum và khóa MySQL để chặn hai tiến trình chạy cùng
lúc. `001_initial_schema.sql` tạo baseline; `002_commerce_rules_and_ledgers.sql`
thêm snapshot Loyalty/checkout; `003_saved_studio_and_support_chat.sql` thêm
lưu workspace Studio và các bảng chat nhân viên; `004_checkout_quotes_and_idempotency.sql`
thêm quote có hạn và khóa chống lặp checkout; `005_customer_activity_and_support_workflow.sql`
thêm lịch sử tương tác khách và luồng CSKH; `006_support_request_consent_and_assignment.sql`
lưu đồng ý bảo mật, mã yêu cầu và phân công bảo hành; `007_order_confirmation_email_outbox.sql`
lưu hàng đợi email xác nhận đơn sau khi giao dịch tạo đơn đã commit; `008_product_stock_history.sql`
lưu lịch sử điều chỉnh tồn kho; `009_verified_product_reviews.sql` xác minh đánh giá theo dòng hàng đã giao
và thêm ledger thưởng điểm review. Lệnh từ chối database đã có bảng nhưng chưa có lịch sử migration. Baseline
`database/schema.sql` có 40 bảng; schema sau migrations có 46 bảng nghiệp vụ cộng
bảng kỹ thuật `schema_migrations`. Xem [mô hình dữ liệu backend](../docs/backend-data-model.md)
để vẽ ERD/BPMN theo hiện trạng. Không chạy lại `database/schema.sql` trên database đang có dữ liệu. Nếu migration
baseline bị lỗi giữa chừng, dừng triển khai và kiểm tra trạng thái database;
không xóa hoặc khởi tạo lại dữ liệu hiện có để thử lại.

`010_support_message_cursor_index.sql` thêm index phân trang chat; `011_vnpay_sandbox_payments.sql` lưu trạng thái và mã đối soát VNPAY; `012_membership_tier_description.sql` bổ sung mô tả hạng hội viên; `013_optional_shipping_district.sql` cho phép địa chỉ và snapshot đơn hàng không có quận/huyện, vẫn giữ dữ liệu cũ. Các migration có thể chạy tiếp an toàn nếu DDL dừng giữa chừng.

Ảnh admin tải lên được chuẩn hóa WebP; mặc định lưu trong `backend/data/uploads`.
Khi chạy Railway, mount volume tại `/data` và đặt `UPLOAD_DIR=/data/uploads` để
ảnh tồn tại qua lần deploy mới.

### Dữ liệu demo QA tách biệt

Sau khi cấu hình `.env` trỏ tới database local thông thường, có thể tạo database
`<DB_NAME>_qa` và dữ liệu tổng hợp để demo bằng:

```powershell
cd backend
npm.cmd run db:prepare-demo-qa
```

Script chỉ chạy trong `NODE_ENV=development`, không xóa database, không ghi vào
database nguồn và từ chối khi cấu hình nguồn đã có hậu tố `_qa`. Tài khoản demo
ba vai trò và mật khẩu ngẫu nhiên được lưu riêng trong
`backend/.local-qa-credentials.json` (đã loại khỏi Git). Không dùng dữ liệu QA
cho production.

Để mở đúng bản QA sau khi tạo dữ liệu, chạy trong cùng terminal PowerShell tại
`backend` (MySQL phải đang chạy). Các biến dưới đây chỉ áp dụng cho terminal
hiện tại, không sửa `.env` của database nguồn:

```powershell
$env:NODE_ENV = 'development'
$env:DB_NAME = 'goc_desk_qa' # đổi theo <DB_NAME nguồn>_qa nếu dùng tên nguồn khác
$env:PORT = '3001'
$env:CLIENT_ORIGIN = 'http://127.0.0.1:3001'
$env:EMAIL_PROVIDER = 'disabled'
$env:VNPAY_TMN_CODE = ''
$env:VNPAY_HASH_SECRET = ''
npm.cmd run dev
```

Mở `http://127.0.0.1:3001`, dùng email/mật khẩu trong file tài khoản QA của
máy bạn. Để terminal chạy trong lúc test; sau khi tắt máy cần chạy lại server.
Không chạy lại script chuẩn bị QA trong terminal đã đổi `DB_NAME` sang hậu tố
`_qa`. Mở terminal mới nếu cần chuẩn bị dữ liệu lần nữa.
Chế độ QA này không gửi email (tài khoản demo đã được xác minh) và không bật
VNPAY. Muốn thử đăng ký qua email hoặc gateway sandbox cần cấu hình riêng;
không dùng thông tin thanh toán thật. Các đơn/chat/review cũ của máy khác không
được chia sẻ qua Git; script chỉ tạo dữ liệu demo ban đầu.

### Kiểm tra trước nghiệm thu và container cục bộ

Chạy `node scripts/check-local-acceptance.js` từ thư mục `backend` sau khi
build frontend để kiểm tra checksum migration, API public, quyền Guest,
21 trang HTTP và ranh giới file private. Script còn tạo yêu cầu bảo hành
QA trong transaction MySQL rồi rollback, kiểm tra consent và idempotency;
không giữ dòng QA nhưng bộ đếm auto-increment có thể tăng. Không gửi email.
Kiểm tra này chưa thay thế demo checkout, hủy đơn, Loyalty, Studio và chat.

Workflow `.github/workflows/local-acceptance.yml` cài dependency bằng lockfile,
áp dụng migration trên MySQL sạch, chạy test Backend/Frontend, kiểm tra cú pháp
JavaScript, build allowlist và kiểm tra container sau build. Workflow dùng mật
khẩu test tĩnh trong service MySQL cô lập; không dùng biến môi trường hoặc dữ
liệu của máy cá nhân.

Có thể build container kiểm tra từ thư mục gốc bằng
`docker build -f Dockerfile.local -t gocdesk-local-check .`. Container cần các
biến `DB_*` thật để chạy chức năng cần MySQL. `Dockerfile.local` chỉ phục vụ
kiểm tra cục bộ/CI. Railway vẫn dùng Node buildpack với Root Directory
`/backend`, Pre-deploy `npm run db:migrate` và Start `npm start` như luồng đã
chốt.

Lệnh `dev` tạo `backend/dist/public` từ danh sách trang và tài nguyên công
khai trước khi chạy Express. Nodemon theo dõi các trang và thư mục FE được
đóng gói rồi dựng lại artifact khi có thay đổi. Thư mục build này bị Git bỏ
qua; nó có các JavaScript công khai mà trình duyệt cần, nhưng không chứa tài
liệu, file cấu hình hoặc dữ liệu riêng.

### Hosting cho bản demo

Demo trên máy cá nhân hoặc trong cùng mạng LAN có thể dùng Frontend, Backend
và MySQL đang chạy trên máy nhóm. Khi gửi link cho nhóm, triển khai website
qua HTTPS. Trình duyệt tải Frontend và gọi `/api` để Backend đọc hoặc ghi dữ
liệu vào MySQL.

Phương án nhóm đã chọn cho Railway Hobby là một service Web phục vụ Frontend
và `/api` cùng origin, cùng service MySQL riêng trên mạng private. Express
phục vụ artifact tại `backend/dist/public`; artifact được tạo từ danh sách
trang và tài nguyên công khai, không serve toàn bộ repository. Cấu hình
`CLIENT_ORIGIN` theo domain HTTPS và khai báo các biến `DB_*` trong Railway.
Không mở MySQL public nếu không cần thao tác quản trị có kiểm soát.

Railway cần **Root Directory ở gốc repository** vì frontend nằm ngoài backend.
Dùng `Dockerfile.railway`, pre-deploy `node scripts/migrate-database.js` và
giữ start mặc định của image. Build tạo artifact trước runtime; không chạy
`npm start` để build lại trong production image. Xem cấu hình dịch vụ, volume,
chuyển dữ liệu và nghiệm thu tại [hướng dẫn Railway](../docs/deployment.md).

Đợt demo nội bộ dùng `PUBLIC_REGISTRATION_ENABLED=false`: public
`GET /api/auth/config` chỉ trả khả năng đăng ký; đăng ký/gửi lại xác minh bị
chặn trước khi ghi dữ liệu hoặc gửi mail. Đăng nhập nhân viên vẫn hoạt động.
Mặc định không đặt cờ này sẽ giữ hành vi đăng ký hiện tại ở local.

Ứng dụng dùng Node.js 26.13.1 và MySQL Server 8.0.46 theo yêu cầu dự án.
Railway cung cấp phiên bản runtime và image tương ứng cần được xác minh trước
khi phát hành; không đổi pin phiên bản âm thầm.

Railway dùng `EMAIL_PROVIDER=gmail_api` để gửi email xác minh, mời nhân viên,
đặt lại mật khẩu và xác nhận đơn qua Gmail API. Trong Railway Variables, đặt
`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`,
`GMAIL_SENDER_EMAIL`, `MAIL_FROM`, `CLIENT_ORIGIN` và HTTPS
`EMAIL_VERIFICATION_URL`. Không thêm secret vào Git. Tắt đăng ký công khai đến
khi email xác minh chạy xuyên suốt trên Railway. Giữ SMTP và Resend làm provider
được hỗ trợ cho môi trường khác.

Gmail API dùng scope gửi mail giới hạn và OAuth token có thể bị thu hồi; nếu
refresh token không còn hợp lệ, cấp quyền lại bằng `npm run gmail:authorize` rồi
cập nhật Railway Variables. Gmail API không có idempotency key; timeout sau khi
Google đã nhận email có thể khiến outbox gửi lặp ở lần retry. Message-ID ổn định
giúp giảm email trùng trong hộp thư nhưng không bảo đảm gửi đúng một lần.
Tham khảo [Gmail API send](https://developers.google.com/workspace/gmail/api/guides/sending),
[Gmail send scope](https://developers.google.com/workspace/gmail/api/auth/scopes)
và [Railway outbound networking](https://docs.railway.com/networking/outbound-networking).

## 2. Phân công nhiệm vụ

| Thành viên | Vai trò | Phạm vi phụ trách |
|---|---|---|
| **Kiều Oanh** | Backend Lead | Cấu trúc Backend, cấu hình môi trường, kết nối MySQL, quy ước API, xác thực, phân quyền, tài khoản, địa chỉ, khôi phục mật khẩu và Loyalty |
| **Huyền Nhi** | Product & Content Backend | Sản phẩm, danh mục, thương hiệu, tìm kiếm, lọc, biến thể, tồn kho, hình ảnh, bài viết, video, banner, chính sách, FAQ và dữ liệu phòng mẫu/nội thất |
| **Bảo Ngọc** | Order & Customer Service Backend | Giỏ hàng Member, gộp giỏ Guest, checkout, đơn hàng, thanh toán, voucher, đánh giá và yêu cầu hỗ trợ |
| **Huy Hoàng** | Recommendation & 3D Backend | Lịch sử xem, gợi ý sản phẩm, lưu và quản lý thiết kế phòng 3D; phối hợp triển khai góc chat trực tiếp với nhân viên CSKH |

### Nguyên tắc phân công

- Mỗi thành viên chịu trách nhiệm chính đối với các module được giao.
- Không tự ý chỉnh sửa cấu hình chung hoặc module do thành viên khác phụ trách khi chưa trao đổi.
- Các nghiệp vụ có liên quan phải phối hợp với người phụ trách module tương ứng.
- Kiều Oanh quản lý cấu trúc chung, thống nhất quy ước kỹ thuật, review và duyệt Pull Request.

## 3. Quy định về cơ sở dữ liệu

- Sử dụng `database/schema.sql` làm cơ sở thiết kế database chung.
- Không tự ý thêm, xóa hoặc đổi tên bảng, cột, khóa chính và khóa ngoại khi chưa thống nhất.
- Mọi thay đổi schema phải được trao đổi với Kiều Oanh trước khi thực hiện.
- Kiểm tra mối quan hệ giữa các bảng trước khi viết truy vấn.
- Sử dụng truy vấn có tham số khi làm việc với MySQL.
- Các thao tác quan trọng như tạo đơn hàng, thanh toán, sử dụng voucher và cộng/trừ điểm cần đảm bảo tính nhất quán dữ liệu.

### Auth Core

Auth API dùng các bảng `users`, `auth_sessions` và `email_verification_tokens` đã có trong
`database/schema.sql`; không tự chạy lại schema hoặc migration trên database đang có dữ liệu.

Các endpoint hiện có trong module Auth:

| Method | Endpoint | Mục đích |
|---|---|---|
| POST | `/api/auth/register` | Đăng ký Member đang chờ xác minh email |
| POST | `/api/auth/verify-email` | Xác minh token một lần và đăng nhập Member |
| POST | `/api/auth/verify-email/resend` | Gửi lại email xác minh với response chống dò email |
| POST | `/api/auth/login` | Đăng nhập bằng email hoặc số di động Việt Nam; tạo session theo thiết bị |
| POST | `/api/auth/logout` | Thu hồi session hiện tại |
| GET | `/api/auth/me` | Lấy thông tin an toàn của tài khoản hiện tại |
| GET | `/api/auth/sessions` | Liệt kê session đang hoạt động của chính tài khoản |
| DELETE | `/api/auth/sessions/:sessionId` | Thu hồi một session thuộc chính tài khoản |
| POST | `/api/auth/sessions/logout-others` | Thu hồi các session khác |
| POST | `/api/auth/sessions/logout-all` | Thu hồi mọi session |

Session ID ngẫu nhiên nằm trong cookie HttpOnly; Database chỉ lưu SHA-256 hash.
Mọi request có cookie xác thực phải kiểm tra lại role và trạng thái tài khoản từ Database.
`CLIENT_ORIGIN` hỗ trợ danh sách origin phân cách bằng dấu phẩy; yêu cầu thay đổi dữ liệu
Auth phải có Origin/Referer khớp danh sách này để chống CSRF.
Client trình duyệt cần gửi cookie bằng `credentials: 'include'`. Gửi lại xác minh bị giới
hạn tối đa 5 yêu cầu mỗi IP mỗi giờ trong một tiến trình và tối đa 3 token mỗi user mỗi giờ
(có thể gồm token đăng ký mới tạo trong cùng giờ).

Số điện thoại di động Việt Nam được chuẩn hóa và lưu theo E.164 (`+84` và 9 chữ số thuê bao).
Đăng nhập và kiểm tra trùng sử dụng cùng quy tắc chuẩn hóa.

Email xác minh hỗ trợ các provider SMTP, Resend và Gmail API. Gmail API cần
`GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`,
`GMAIL_SENDER_EMAIL` và `MAIL_FROM` khớp mailbox đã cấp quyền. `EMAIL_VERIFICATION_URL`
là tùy chọn; mặc định link dùng `CLIENT_ORIGIN/account.html`. Khi provider chưa
cấu hình hoặc gửi lỗi, API trả lỗi dịch vụ an toàn, không trả token.
Email URL chỉ đưa token một lần; Frontend cần tích hợp gọi `/api/auth/verify-email` sau
khi người dùng mở URL.

Chạy kiểm thử Backend bằng `npm test` trong thư mục `backend`.
Kiểm tra gửi email thử bằng `npm run email:test`; mặc định gửi về mailbox sender
đối với SMTP/Gmail API. Người nhận khác phải được chỉ rõ bằng `--to` hoặc
`EMAIL_TEST_TO`.

Để kiểm tra API với MySQL local thật, đặt `NODE_ENV=development`, `DB_HOST=127.0.0.1` hoặc `localhost` và cung cấp ba biến `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_CONTENT_STAFF_PASSWORD`, `BOOTSTRAP_ORDER_STAFF_PASSWORD` trong môi trường local, rồi chạy `node scripts/test-local-backend.js` từ `backend`. Script tạo ba tài khoản test nếu cả ba chưa tồn tại; nếu đã tồn tại, dùng mật khẩu tương ứng và không sửa tài khoản. Script mở HTTP server trên cổng tạm, gọi API bằng session thật, tạo fixture riêng và dọn fixture sau khi chạy; ba tài khoản test được giữ lại. Báo cáo HTML/JSON được lưu tại `plans/261125-0228-backend-catalog-content-3d/reports/local-backend-live-results.*` tính từ gốc dự án. Không đưa mật khẩu vào script hoặc báo cáo.

### Các quy tắc nghiệp vụ cần tuân thủ

1. Guest lưu giỏ hàng và thiết kế 3D bằng `localStorage`; Member lưu dữ liệu tương ứng trong MySQL.
2. Backend lấy `user_id` từ phiên đăng nhập đã xác thực, không tin tưởng `user_id` do Frontend tự gửi.
3. Khi đăng nhập, gộp giỏ Guest vào Member theo `variant_id`; chỉ xóa giỏ localStorage sau khi lưu thành công.
4. Số lượng sản phẩm trong giỏ giới hạn từ 1 đến 99.
5. Khi tạo đơn, Backend phải xác minh giá, tồn kho, địa chỉ, phí vận chuyển và voucher.
6. Thông tin sản phẩm, SKU, màu sắc và đơn giá tại thời điểm đặt hàng phải được lưu vào snapshot của đơn hàng.
7. Xác minh callback thanh toán trước khi cập nhật trạng thái đơn hàng; tránh xử lý trùng callback.
8. Lịch sử điểm thưởng phải được ghi nhận trong `point_transactions`. Nghiệp vụ cộng/trừ/hoàn điểm cần phối hợp giữa Kiều Oanh và Bảo Ngọc.
9. Hai sản phẩm cùng biến thể trong thiết kế 3D phải được lưu thành hai vật thể riêng biệt, có vị trí và góc xoay độc lập.

## 4. Quy định về cấu trúc và code

- Tuân thủ cấu trúc thư mục Backend đã thống nhất.
- Mỗi chức năng được tổ chức theo module riêng.
- Áp dụng MVC kết hợp Service: Routes, Controller, Service và Model.
- Không viết truy vấn SQL trực tiếp trong Routes hoặc Controller.
- Không xử lý nghiệp vụ phức tạp trực tiếp trong Controller.
- Đặt tên file, biến, hàm và API rõ ràng, thống nhất.
- Kiểm tra và validate dữ liệu đầu vào trước khi xử lý.
- Xử lý lỗi có kiểm soát, không trả thông tin nhạy cảm ra Frontend.
- Không đưa mật khẩu, khóa bí mật hoặc file `.env` lên GitHub.
- Không commit `node_modules/`.
- Khi thêm thư viện mới, phải trao đổi và cập nhật `package.json`, `package-lock.json`.

## 5. Quy định Git và GitHub

### 5.1. Branch sử dụng

| Branch | Mục đích |
|---|---|
| `main` | Phiên bản chính thức, ổn định |
| `feature/backend-auth-core` | Backend tài khoản, xác thực và Loyalty |
| `feature/backend-product-content` | Backend sản phẩm và nội dung |
| `feature/backend-order-cart` | Backend giỏ hàng, đơn hàng và CSKH |
| `feature/backend-recommendation-3d` | Backend Recommendation và thiết kế 3D |

### 5.2. Quy trình làm việc

**Bước 1 – Đồng bộ mã nguồn**

Trước khi bắt đầu công việc, cập nhật `main` từ `origin/main`. Nếu cần tạo
nhánh chức năng mới, tạo nhánh từ `main` đã cập nhật.

**Bước 2 – Code trên branch cá nhân**

Mỗi thành viên phát triển và kiểm thử chức năng trên branch được phân công.

**Bước 3 – Commit và Push**

Sau khi hoàn thành một phần chức năng:

```bash
git add .
git commit -m "feat: mô tả chức năng đã thực hiện"
git push origin ten-branch-cua-ban
```

**Bước 4 – Tạo Pull Request**

Truy cập GitHub → Pull requests → New pull request.

Chọn:

- Base: `main`.
- Compare: branch chức năng của thành viên.

Pull Request cần mô tả chức năng đã làm, file đã thay đổi và kết quả kiểm thử.

**Bước 5 – Review và Merge**

- Kiều Oanh kiểm tra mã nguồn, nghiệp vụ và khả năng tích hợp.
- Nếu có lỗi, thành viên phụ trách phải chỉnh sửa và Push lại trên branch của mình.
- Chỉ Merge khi Pull Request đã được Kiều Oanh duyệt.
- Không tự ý Merge Pull Request của chính mình.

**Quy định bắt buộc.** Mọi thay đổi vào `main` phải qua Pull Request đã được duyệt.

## 6. Tích hợp và kiểm thử

### P2 – Tích hợp Backend với Frontend

Cả 4 thành viên phối hợp:

- Kết nối API với các trang Frontend hiện có.
- Kiểm tra dữ liệu gửi từ Frontend và phản hồi từ Backend.
- Kiểm tra luồng Guest và Member.
- Kiểm tra quyền truy cập theo từng vai trò.
- Đảm bảo các module hoạt động thống nhất.

### P3 – Kiểm thử và bàn giao

- Kiểm thử chức năng theo yêu cầu CN01–CN25.
- Kiểm tra các trường hợp dữ liệu hợp lệ và không hợp lệ.
- Kiểm tra giỏ hàng, voucher, tồn kho, thanh toán và điểm thưởng.
- Kiểm tra callback trùng, thanh toán thất bại và thao tác không đủ quyền.
- Kiểm tra khả năng lưu và khôi phục thiết kế 3D.
- Sửa lỗi và cập nhật tài liệu trước khi bàn giao.

## 7. Các lưu ý cần thống nhất trước khi triển khai

1. `users.role` trong schema hiện dùng `VARCHAR(30)` với các role `member`, `admin`, `product_content_staff` và `order_support_staff`; Backend phải kiểm tra quyền theo role ở máy chủ.
2. `product_views` hiện chỉ lưu lịch sử xem của Member; chưa hỗ trợ lưu lịch sử xem Guest trong MySQL.
3. `setup_furniture` hiện chưa hỗ trợ nhiều bản sao của cùng một món nội thất trong một thiết kế.
4. Chat Member dùng `support_conversations` và `support_messages` (migration 003), giới hạn theo chủ tài khoản. Khách chưa đăng nhập dùng `/api/support/live` với token riêng; hội thoại khách chỉ ở RAM của tiến trình, hết hạn sau 120 giây không có heartbeat và mất khi Backend khởi động lại. Admin/`order_support_staff` trả lời cả hai loại chat. Nội dung là văn bản, không có chatbot hoặc gửi tệp.

On Railway, `RAILWAY_ENVIRONMENT_NAME` defaults Express to one trusted edge proxy hop so IP-based rate limits see the visitor address. Local runs trust no proxy. `TRUST_PROXY_HOPS` can override the hop count after checking the actual deployment path. Guest chat body memory is capped at 8 MiB per backend process; session/message limits still apply.
5. Review chỉ dành cho Member có dòng sản phẩm thuộc đơn đã giao (`delivered`); mỗi tài khoản chỉ có một review cho mỗi sản phẩm. Staff phải nhập lý do khi từ chối để khách có thể gửi lại. Rule `review_bonus` mặc định cộng 5 điểm khi review được duyệt lần đầu; Admin có thể đổi hoặc tắt rule, nhưng review đã tạo giữ nguyên mức điểm snapshot. Ledger dùng `point_transactions.review_id` để chống cộng trùng.
6. Không tự ý tạo thêm bảng hoặc thay đổi nghiệp vụ khi chưa trao đổi với Backend Lead.

---

**Người phụ trách quản lý và duyệt Backend: Kiều Oanh**

## 8. API danh mục

API catalog công khai gồm `/api/categories`, `/api/brands` và `/api/use-cases`. API danh sách hỗ trợ `q`, `page`, `limit` và `sort`; category/brand hidden không xuất hiện trong API catalog công khai. `use_cases` không có cột trạng thái.

Nhân viên nội dung và Admin quản lý catalog qua `/api/admin/categories`, `/api/admin/brands` và `/api/admin/use-cases`. Mọi thao tác ghi cần session hợp lệ và Origin tin cậy. Xem chi tiết response, sort, lỗi xung đột và giới hạn xóa tại [API_CONVENTIONS.md](API_CONVENTIONS.md).

API nội dung gồm `/api/article-categories`, `/api/articles` và `/api/contents`; public chỉ đọc nội dung đã xuất bản. Nhân viên nội dung/Admin có thể tạo nháp, xuất bản hoặc ẩn qua các endpoint `/api/admin` tương ứng. Body được phục vụ dạng văn bản thuần; media dùng URL HTTPS hoặc asset đã có, không có upload API. Xem hợp đồng tại [API_CONVENTIONS.md](API_CONVENTIONS.md).

API dữ liệu Studio 3D gồm `/api/studio/rooms`, `/api/studio/furniture-assets` và `/api/studio/product-models`; public chỉ đọc dữ liệu đang bật và product models đi kèm biến thể đang bán, giá cùng tồn kho từ database. Admin quản lý tại `/api/admin/studio`; ghi bố trí nội thất thay toàn bộ trong một transaction. Kích thước dùng mét, góc dùng radian, và checkout phải xác minh lại variant/giá/tồn kho. Frontend hiện chưa đọc các API này và chưa tải GLB; xem chi tiết contract, quyền và giới hạn trong [API_CONVENTIONS.md](API_CONVENTIONS.md).
API dữ liệu Studio 3D gồm `/api/studio/rooms`, `/api/studio/furniture-assets` và `/api/studio/product-models`; public chỉ đọc dữ liệu đang bật và product models đi kèm biến thể đang bán, giá cùng tồn kho từ database. Admin quản lý tại `/api/admin/studio`; ghi bố trí nội thất thay toàn bộ trong một transaction. Kích thước dùng mét, góc dùng radian, và checkout phải xác minh lại variant/giá/tồn kho. Frontend giữ hình học phòng procedural hiện tại; Member lưu workspace qua `/api/studio/setups`, nhưng màn hình 3D chưa dùng metadata room/furniture/product-model và chưa tải GLB. Xem chi tiết contract, quyền và giới hạn trong [API_CONVENTIONS.md](API_CONVENTIONS.md).

## 9. Luồng giỏ hàng, đơn COD, Studio và hỗ trợ

Member dùng `/api/cart` để đọc/cập nhật giỏ MySQL. Khi đăng nhập, Frontend gửi giỏ Guest qua `/api/cart/merge` và chỉ xóa localStorage sau khi API xác nhận thành công. Checkout yêu cầu Member, nhập địa chỉ chi tiết, phường/xã (tùy chọn) và tỉnh/thành, chọn khu vực giao hàng Admin đã cấu hình, gọi `POST /api/orders/quote` để xác nhận giá hiện tại, voucher, điểm và phí giao hàng; `POST /api/orders` tính lại trong transaction rồi tạo đơn COD, snapshot giá/SKU/màu/địa chỉ, trừ kho/điểm và xóa giỏ. Quận/huyện là trường tùy chọn để tương thích dữ liệu/ứng dụng cũ; giao diện hiện tại không yêu cầu trường này.

Member chỉ đọc/hủy đơn của chính mình qua `/api/orders`. Admin và `order_support_staff` đọc `/api/admin/orders` và chuyển trạng thái theo thứ tự `pending_confirmation → confirmed → preparing → shipped → delivered`; có thể hủy trước khi giao. Hủy trong transaction hoàn kho, điểm và voucher đúng một lần. Giao thành công ghi điểm một lần; các quy tắc lấy từ `loyalty_rules`.

Admin quản lý khu vực giao hàng, voucher và phần thưởng tại `/api/admin/commerce`; không có phí ship hoặc phần thưởng mặc định ngoài các quy tắc Loyalty đã chốt. Member lưu/open bộ setup qua `/api/studio/setups`; Guest tiếp tục dùng localStorage. Chat Member dùng `/api/support/conversations`; guest chat dùng `/api/support/live/sessions` với token trong sessionStorage và dữ liệu RAM TTL 120 giây; Admin và `order_support_staff` quản lý guest chat tại `/api/admin/support/live/sessions`. Mọi tin nhắn chỉ là văn bản thuần và được render bằng `textContent`.

Review yêu cầu Member và đúng `orderItemId` đã giao; xem điều kiện qua `/api/users/me/reviews/:productSlug`, gửi review tại `/api/products/:productSlug/reviews`. `/api/orders` trả review state cho từng dòng hàng để nút trong Tài khoản mở đúng sản phẩm và đơn đã giao. Admin/nhân viên nội dung duyệt tại `/api/admin/reviews`; khi duyệt lần đầu, backend cộng điểm snapshot trong cùng transaction và ghi `review_bonus` vào lịch sử điểm. Admin bật/tắt và đổi số điểm tại `/api/admin/loyalty/rules/review_bonus`.

Chạy kiểm thử tập trung bằng `node --test test/cart-orders-commerce.test.js test/studio-support.test.js` trong thư mục `backend`; chạy toàn bộ suite bằng `npm test`. Test mock không thay cho kiểm tra migration, health DB, transaction và dữ liệu thật trên MySQL 8.0.46.
