# Hướng dẫn cài đặt và chạy Góc Desk trên máy cá nhân

Tài liệu dành cho thành viên nhóm muốn tải mã nguồn và chạy bản QA local trên Windows. Mỗi người tự cấu hình MySQL và file .env trên máy mình. Mật khẩu .env và tài khoản QA không được commit lên GitHub.

## 1. Cài công cụ cần thiết

- **Git for Windows** để tải và cập nhật mã nguồn.
- **Node.js 26.13.1** theo phiên bản dự án (npm đi kèm Node.js).
- **MySQL Server 8.0.46**. Có thể cài thêm **MySQL Workbench** để kết nối và xem dữ liệu bằng giao diện.
- **Visual Studio Code** để mở dự án.

Sau khi cài, mở PowerShell mới và kiểm tra:

~~~~powershell
git --version
node --version
npm --version
~~~~

Node cần hiện **v26.13.1**. Trong MySQL Workbench, mở kết nối local (thường là localhost:3306) và bấm **Test Connection**. Nếu không kết nối được, mở Windows **Services**, khởi động dịch vụ MySQL (thường tên MySQL80), rồi thử lại.

## 2. Tải mã nguồn đúng branch

Nếu chưa có repo trên máy:

~~~~powershell
git clone https://github.com/KieuOanh2006/goc-desk-ecommerce-project.git
cd goc-desk-ecommerce-project
git fetch origin
git switch --track origin/feature/frontend-backend-railway
~~~~

Nếu đã tải repo rồi, chạy trong thư mục dự án:

~~~~powershell
git fetch origin
git switch feature/frontend-backend-railway
git pull
~~~~

Kiểm tra branch hiện tại:

~~~~powershell
git branch --show-current
~~~~

Kết quả cần là **feature/frontend-backend-railway**.

## 3. Cấu hình kết nối MySQL

Mở terminal ở thư mục gốc của repo, rồi tạo file cấu hình riêng:

~~~~powershell
Copy-Item backend/.env.example backend/.env
~~~~

Mở **backend/.env** trong VS Code và điền tối thiểu các dòng sau theo thông tin MySQL trên máy bạn:

~~~~dotenv
NODE_ENV=development
DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=goc_desk
DB_USER=root
DB_PASSWORD=MAT_KHAU_MYSQL_CUA_BAN
~~~~

Thay MAT_KHAU_MYSQL_CUA_BAN bằng mật khẩu MySQL local của chính bạn. Giữ nguyên các biến khác trong file mẫu nếu chưa cần email hoặc VNPAY. Không gửi file .env cho nhóm và không commit file này.

> Script QA sẽ tạo database riêng tên goc_desk_qa; không cần tạo database bằng tay. Tài khoản MySQL cần được phép tạo database và các bảng. Nếu bạn dùng tên khác ở DB_NAME, database QA sẽ có tên <DB_NAME>_qa.

## 4. Cài thư viện Node.js

~~~~powershell
cd backend
npm.cmd ci
~~~~

Đợi đến khi lệnh hoàn tất. Nếu báo lỗi npm không nhận diện được, dùng npm.cmd như trên hoặc đóng rồi mở lại PowerShell sau khi cài Node.js.

## 5. Tạo dữ liệu QA và tài khoản demo

Đảm bảo dịch vụ MySQL đang chạy và file .env có mật khẩu đúng. Tại thư mục backend, chạy:

~~~~powershell
npm.cmd run db:prepare-demo-qa
~~~~

Lệnh này tạo database QA tách biệt, chạy migration và thêm dữ liệu mẫu, bao gồm sản phẩm, tài khoản demo, voucher, Loyalty và dữ liệu Studio. Nó không ghi vào database nguồn. Mật khẩu QA được tạo tự động và lưu riêng trong:

~~~~text
backend/.local-qa-credentials.json
~~~~

Mở file đó trên máy bạn để lấy email và mật khẩu. File bị Git bỏ qua, nên mỗi máy có thể có mật khẩu QA riêng. Không dùng tài khoản QA cho production.

## 6. Khởi động website ở chế độ QA

Trong cùng cửa sổ PowerShell, tại thư mục backend, thiết lập môi trường và chạy server:

~~~~powershell
$env:NODE_ENV = 'development'
$env:DB_NAME = 'goc_desk_qa'
$env:PORT = '3001'
$env:CLIENT_ORIGIN = 'http://127.0.0.1:3001'
$env:EMAIL_PROVIDER = 'disabled'
$env:VNPAY_TMN_CODE = ''
$env:VNPAY_HASH_SECRET = ''
npm.cmd run dev
~~~~

Nếu đặt tên database nguồn khác goc_desk ở bước 3, thay goc_desk_qa bằng đúng tên <DB_NAME>_qa.

Để terminal này mở trong lúc dùng web. Truy cập:

- Website: <http://127.0.0.1:3001>
- Kiểm tra backend: <http://127.0.0.1:3001/api/health>
- Kiểm tra kết nối MySQL: <http://127.0.0.1:3001/api/health/db>

Đăng nhập bằng một trong các email trong file .local-qa-credentials.json và mật khẩu chung ghi trong file đó. Có ba vai trò: member, admin và order support. Khi muốn dừng server, về terminal đang chạy và nhấn **Ctrl+C**. Lần sau mở máy, khởi động MySQL và chạy lại bước này.

## 7. Kiểm tra dự án (không bắt buộc)

Mở một PowerShell khác, vào thư mục backend:

~~~~powershell
cd duong-dan-toi-repo\backend
$env:NODE_ENV = 'development'
$env:DB_NAME = 'goc_desk_qa'
npm.cmd test
node scripts/check-local-acceptance.js
~~~~

npm.cmd test chạy bộ test backend. check-local-acceptance.js kiểm tra migration, API, trang web và một số luồng ghi dữ liệu QA trong transaction rồi rollback. Các lệnh cần MySQL local hoạt động và DB_NAME trỏ tới database QA đã tạo.

## 8. Một số lỗi thường gặp

| Lỗi | Cách xử lý |
|---|---|
| ECONNREFUSED hoặc không kết nối được MySQL | Khởi động dịch vụ MySQL80 trong Windows Services; xác nhận host 127.0.0.1, port 3306. |
| Access denied for user | Kiểm tra DB_USER và DB_PASSWORD trong backend/.env. |
| Unknown database khi chạy web | Chạy npm.cmd run db:prepare-demo-qa; đặt DB_NAME lúc chạy web thành tên QA (goc_desk_qa). |
| Website không mở được | Kiểm tra terminal server còn chạy và mở đúng http://127.0.0.1:3001. |
| Cổng 3001 đang được dùng | Dừng server cũ bằng Ctrl+C; hoặc chọn cổng khác và đổi đồng thời PORT với CLIENT_ORIGIN. |
| Không thấy email xác thực | Trong chế độ QA, gửi email bị tắt và tài khoản demo đã xác minh sẵn. |

## Lưu ý về Git và dữ liệu

- Làm việc trên branch feature/frontend-backend-railway hoặc branch chức năng được nhóm giao; không tự đẩy thẳng lên main.
- .env, node_modules, bản build QA và .local-qa-credentials.json là file local; không commit chúng.
- Không chạy lệnh chuẩn bị QA khi DB_NAME đã được đổi sang tên có hậu tố _qa; script cần DB_NAME nguồn (ví dụ goc_desk) để tự tạo database QA.
- Mỗi máy có database và mật khẩu QA riêng. Dữ liệu đơn hàng, chat và review phát sinh khi thử nghiệm không tự đồng bộ giữa các máy.
- Đây là hướng dẫn chạy thử local. Railway/production cần cấu hình riêng và chưa được triển khai trong các bước này.

