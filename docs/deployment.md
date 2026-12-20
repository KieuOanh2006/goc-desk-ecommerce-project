# Railway demo release

Tài liệu này hướng dẫn tạo **môi trường Railway demo mới** cho Góc Desk từ
nhánh `feature/local-demo-ready` để kiểm thử ngay, không đợi merge vào `main`.
Giữ nguyên project Railway hiện tại; sau này có thể chuyển service mới sang
`main` khi nhóm quyết định dùng bản đã merge.

Bản release dùng một service Node.js và một service MySQL 8.0.46, phục vụ FE
và API cùng origin. Schema được áp dụng bằng migration trong pre-deploy. Danh
mục và cấu hình được export có chọn lọc từ local `goc_desk_demo`; dữ liệu tài
khoản, đơn hàng và lịch sử riêng của khách không được chuyển sang demo.

## Railway services

Tạo project Railway mới để giữ nguyên project cũ. Trong cùng region, tạo:

1. MySQL service với image `mysql:8.0.46` và volume tại `/var/lib/mysql`.
2. Web service từ repository Góc Desk, branch `feature/local-demo-ready`, root
   directory là repo root.

Web service dùng các giá trị sau:

| Setting | Value |
|---|---|
| Builder | Dockerfile |
| Dockerfile path | `Dockerfile.railway` |
| Pre-deploy command | `node scripts/migrate-database.js` |
| Pre-deploy timeout | 300 seconds |
| Healthcheck | `/api/health` |
| Persistent volume mount | `/data` |
| Replicas | 1 |

Build context phải là repo root vì frontend HTML, CSS, JavaScript và thư mục
ảnh nằm ngoài `backend`. Docker image không chứa `.env`, local uploads, hoặc
gói export dữ liệu. Entry point tạo `/data/uploads` và `/data/setup-shares`
sau khi volume được mount; uploads mới được lưu bền vững tại đó.

Thiết lập Web variables:

```dotenv
NODE_ENV=production
RAILWAY_DOCKERFILE_PATH=Dockerfile.railway
PUBLIC_REGISTRATION_ENABLED=false
EMAIL_PROVIDER=disabled
UPLOAD_DIR=/data/uploads
SETUP_SHARE_UPLOAD_DIR=/data/setup-shares
DB_CONNECTION_LIMIT=5
```

Thêm Railway reference variables từ MySQL service cho `DB_HOST`, `DB_PORT`,
`DB_NAME`, `DB_USER`, và `DB_PASSWORD`. Sau khi tạo public domain, đặt
`CLIENT_ORIGIN=https://<domain-cua-web>`.

## Export dữ liệu demo từ local

Exporter chỉ đưa các bảng cấu hình được allowlist vào gói dữ liệu: danh mục,
thương hiệu, sản phẩm, biến thể, ảnh, bài viết/nội dung, cước giao hàng,
voucher, quy tắc tích điểm, phần thưởng, mẫu phòng, tài sản nội thất, mô hình
3D và setup cộng đồng đã publish. Bài setup được gán lại cho tài khoản Member A
demo; tên tác giả được thay bằng nhãn demo. Export không lấy `users`, sessions,
địa chỉ, giỏ hàng, đơn hàng, thanh toán, chat CSKH, review, giao dịch điểm hoặc
setup riêng chưa chia sẻ.

Từ terminal VS Code, đi vào `backend`, xác nhận `.env` đang dùng MySQL local và
`DB_NAME=goc_desk_demo`. Chọn một thư mục ngoài repository để lưu artifact:

```powershell
New-Item -ItemType Directory -Force ..\..\backups\railway-demo-release
node scripts/export-release-data.js --output "D:\Documents\PTUDTMĐT\ĐỒ ÁN CUỐI KỲ\backups\railway-demo-release\release-data.json"
```

Exporter tạo hai thành phần ngoài repo:

- `release-data.json`: snapshot dữ liệu cấu hình, có checksum và kiểm tra schema.
- `release-data.json.assets`: ảnh upload được tham chiếu và preview WebP của
  setup công khai. Manifest ghi SHA-256 cho từng ảnh upload để importer xác minh
  đủ file trước khi ghi dữ liệu.

Không copy artifact hay `.assets` vào Git, Docker context, email hoặc chat.
Gói export là snapshot tĩnh; nếu sửa dữ liệu local trước khi triển khai thì
export lại bằng tên file mới.

## Nạp dữ liệu và ảnh vào môi trường mới

Migration phải chạy thành công trước. Không dùng `prepare-local-demo.js` hoặc
`bootstrap-test-accounts.js` trên Railway.

Đăng nhập Railway CLI bằng tài khoản chủ project. Giữ tunnel MySQL mở trong
terminal thứ nhất:

```powershell
railway connect MySQL --environment production --tunnel-only --port 33306
```

Trong terminal thứ hai, tạo file `backend/.env.railway-import` cục bộ. File
này phải chứa `DB_HOST=127.0.0.1`, `DB_PORT=33306`, thông tin kết nối MySQL
Railway, `DB_NAME` đúng tên database Railway, và
`CONFIRM_RELEASE_DATABASE` bằng chính `DB_NAME`. Thêm năm mật khẩu tạm dùng
một lần:

```dotenv
RELEASE_ADMIN_PASSWORD=<mat-khau-rieng-20-128-ky-tu>
RELEASE_CONTENT_PASSWORD=<mat-khau-rieng-20-128-ky-tu>
RELEASE_SUPPORT_PASSWORD=<mat-khau-rieng-20-128-ky-tu>
RELEASE_MEMBER_A_PASSWORD=<mat-khau-rieng-20-128-ky-tu>
RELEASE_MEMBER_B_PASSWORD=<mat-khau-rieng-20-128-ky-tu>
```

Năm mật khẩu phải khác nhau, có chữ hoa, chữ thường, số, ký tự đặc biệt. File
`.env.railway-import` đã nằm trong nhóm `.env.*` bị Git ignore. Không gửi file
này cho thành viên khác; xoá sau khi bootstrap xong.

Từ `backend` terminal thứ hai, chạy cả hai dry-run khi database chưa có tài khoản
release. Chỉ khi cả hai cùng đạt mới chạy các lệnh `--apply`:

```powershell
$env:RELEASE_ENV_FILE = (Resolve-Path .env.railway-import).Path
node scripts/bootstrap-release-accounts.js
node scripts/import-release-data.js --input "D:\Documents\PTUDTMĐT\ĐỒ ÁN CUỐI KỲ\backups\railway-demo-release\release-data.json" --assets "D:\Documents\PTUDTMĐT\ĐỒ ÁN CUỐI KỲ\backups\railway-demo-release\release-data.json.assets"
node scripts/bootstrap-release-accounts.js --apply
node scripts/import-release-data.js --input "D:\Documents\PTUDTMĐT\ĐỒ ÁN CUỐI KỲ\backups\railway-demo-release\release-data.json" --assets "D:\Documents\PTUDTMĐT\ĐỒ ÁN CUỐI KỲ\backups\railway-demo-release\release-data.json.assets" --apply
Remove-Item Env:RELEASE_ENV_FILE
Remove-Item .env.railway-import
```

Database đích phải là database Railway mới và đã chạy migration. Dry-run của
bootstrap và importer sẽ từ chối nếu đã có người dùng hoặc dữ liệu nghiệp vụ,
sai checksum migration, thiếu Member A, sai khóa ngoại, khác cấu hình mặc định,
hoặc thiếu ảnh / sai checksum ảnh sản phẩm hay setup. Hai công cụ không xóa và
không ghi đè dữ liệu nghiệp vụ đã có.

Upload the staged media folders to the Web service volume. Use the Railway
volume name from the new project; the destination paths are relative to the
volume mounted at `/data`:

```powershell
railway volume files --volume <ten-volume-web> upload "D:\Documents\PTUDTMĐT\ĐỒ ÁN CUỐI KỲ\backups\railway-demo-release\release-data.json.assets\uploads" /uploads
railway volume files --volume <ten-volume-web> upload "D:\Documents\PTUDTMĐT\ĐỒ ÁN CUỐI KỲ\backups\railway-demo-release\release-data.json.assets\setup-shares" /setup-shares
```

Only run an upload command when that local assets folder exists. The current
local snapshot has no product files under `/uploads`, so there is no product
upload command to run for this snapshot. Check the volume with
`railway volume files --volume <ten-volume-web> list /` and verify the Web
environment uses `/data/uploads` and `/data/setup-shares`. The filenames under
`/setup-shares` must match the `communityShares[].image_file` entries in the
artifact. After deployment, open every setup preview URL from the public feed
and confirm each request returns HTTP 200; check `/uploads/<filename>` the same
way for any future product upload files.

The release accounts created are:

| Role | Email |
|---|---|
| Admin | `admin@example.com` |
| Nhân viên nội dung | `content.staff@example.com` |
| Nhân viên hỗ trợ đơn hàng | `order.staff@example.com` |
| Member A | `studio.member.a@example.com` |
| Member B | `studio.member.b@example.com` |

Use the unique passwords from the private release file and hand them to the
owner through a private channel. Remove the five `RELEASE_*_PASSWORD` variables
from the local import file once the accounts are created. These accounts are
already verified for demo use; public registration stays disabled until the
email flow passes its deployed smoke test.

## Email and payment

Railway Free, Trial, and Hobby plans block outbound SMTP. Use the existing
`gmail_api` provider over HTTPS, not the local Gmail SMTP settings. Keep
registration disabled until the project owner provides a valid Gmail API
client ID, secret, refresh token and sender address in Railway Variables, then
test a real verification email. Do not use a Gmail OAuth refresh token from an
External app in Testing for ongoing sending; Google may expire it after seven
days. The customer does not grant Gmail permissions.

Required Gmail variables are `EMAIL_PROVIDER=gmail_api`, `GMAIL_CLIENT_ID`,
`GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_SENDER_EMAIL`, `MAIL_FROM`,
`EMAIL_VERIFICATION_URL`, and `CLIENT_ORIGIN`. `MAIL_FROM` must match
`GMAIL_SENDER_EMAIL`; verification URL and origin must use the Railway HTTPS
domain. Never commit or paste these values into chat.

COD works without a payment gateway. VNPAY Sandbox needs the team's approved
Merchant Code and Hash Secret, plus public HTTPS return and IPN URLs for the
new Railway domain. Set `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_RETURN_URL`
and `VNPAY_IPN_URL` only after the owner confirms the merchant credentials and
callback registration. Do not reuse a callback endpoint that another sandbox
environment needs at the same time. A real-bank payment is outside this demo.

## Release acceptance

After data, accounts, email and optional VNPAY configuration are ready:

- `/api/health` and `/api/health/db` return healthy responses.
- Product list, category filters, product detail, images and variants match the
  selected local snapshot.
- Admin, content staff, order-support staff and both members can sign in with
  the intended access boundaries.
- Public setup feed, preview image, read-only 3D scene, rating and admin hide /
  restore work.
- COD checkout stores the order; VNPAY Sandbox is tested only with approved
  sandbox credentials and the new HTTPS callbacks.
- Registration email arrives, its link verifies the account and login works.
- Uploaded product and setup images remain available after a restart.
- Test a restart, record the deployed commit SHA, set usage alerts, and arrange
  database and volume backups before sharing the demo URL.

## Recovery

Keep the previous Railway project untouched. If migration or release import
fails, stop the rollout; do not rerun import into a populated database, delete
tables, or change an applied migration checksum. Diagnose against an isolated
new database. Keep local export files until the release is accepted, then
remove them using the team's backup-retention decision. If the web app needs
rollback, use a commit whose schema is compatible with the applied migrations.

References: [Railway MySQL](https://docs.railway.com/databases/mysql),
[Railway volumes](https://docs.railway.com/volumes),
[Railway volume file CLI](https://docs.railway.com/cli/volume),
[Railway database tunnel](https://docs.railway.com/cli/connect),
[pre-deploy command](https://docs.railway.com/deployments/pre-deploy-command),
[outbound networking and SMTP](https://docs.railway.com/networking/outbound-networking),
[Gmail API sending](https://developers.google.com/workspace/gmail/api/guides/sending),
[Google refresh token expiration](https://developers.google.com/identity/protocols/oauth2#expiration).
