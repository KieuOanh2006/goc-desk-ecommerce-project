# QUY ĐỊNH LÀM VIỆC VÀ PHỐI HỢP PHÁT TRIỂN DỰ ÁN GÓC DESK

Tất cả thành viên cần đọc và thực hiện đúng các quy định dưới đây trong quá trình phát triển dự án.

## 1. Quy định làm việc trên GitHub Branch

- Mỗi thành viên làm việc trên branch được trưởng nhóm phân công.
- Không chỉnh sửa và commit trực tiếp lên `main`.
- Không tự ý tạo branch mới hoặc chuyển sang branch của thành viên khác khi chưa thống nhất.
- Không tự ý chỉnh sửa code thuộc phạm vi của thành viên khác.
- Thường xuyên cập nhật code mới nhất để hạn chế xung đột.
- Khi hoàn thành công việc, cần Commit, Push và tạo Pull Request để trưởng nhóm kiểm tra.

## 2. Các bước làm việc của thành viên

**Bước 1. Cập nhật danh sách branch**

Mở dự án bằng VS Code, chọn Terminal → New Terminal và nhập:

```bash
git fetch origin
```

**Bước 2. Chuyển sang branch được phân công**

Ví dụ, thành viên được giao làm chức năng giỏ hàng:

```bash
git checkout feature/cart
```

Nếu branch chưa có trên máy:

```bash
git checkout -b feature/cart origin/feature/cart
```

**Bước 3. Cập nhật code mới nhất của branch**

```bash
git pull origin feature/cart
```

**Bước 4. Tiến hành code và kiểm tra**

- Chỉnh sửa đúng chức năng được giao.
- Chạy thử ứng dụng trên môi trường Local.
- Kiểm tra các chức năng liên quan để đảm bảo không phát sinh lỗi.
- Trao đổi với trưởng nhóm nếu cần thay đổi cấu trúc hoặc chức năng chung.

**Bước 5. Commit và Push code**

Thành viên có thể thực hiện trực tiếp bằng giao diện Source Control trong VS Code:

1. Mở Source Control.
2. Kiểm tra các file đã thay đổi.
3. Chọn Stage Changes.
4. Nhập nội dung Commit.
5. Nhấn Commit.
6. Chọn Push hoặc Sync Changes để đưa code lên GitHub.

Quy ước đặt tên Commit:

- `feat:` Thêm chức năng mới.
- `fix:` Sửa lỗi.
- `style:` Chỉnh sửa giao diện.
- `docs:` Cập nhật tài liệu.
- `refactor:` Tái cấu trúc code.

Ví dụ: `feat: add shopping cart`

## 3. Tạo Pull Request và nộp code

Sau khi Push code lên GitHub, thành viên cần tạo Pull Request (PR) để trưởng nhóm kiểm tra.

Các bước thực hiện:

1. Truy cập repository của dự án trên GitHub.
2. Chọn Pull requests → New pull request.
3. Chọn đúng branch gửi code và branch nhận code.
4. Kiểm tra các file đã thay đổi.
5. Nhập tiêu đề và mô tả công việc đã thực hiện.
6. Nhấn Create pull request.

**Ví dụ:** Gửi code từ `feature/cart` vào `main`:

- **Base:** `main` (branch nhận code).
- **Compare:** `feature/cart` (branch chứa code đã thực hiện).

**Lưu ý:**

- Frontend gửi Pull Request về `main`.
- Backend gửi Pull Request về `feature/backend`.
- Chỉ trưởng nhóm hoặc người được phân công mới thực hiện Merge sau khi kiểm tra và đồng ý.
- Nếu cần sửa lỗi, thành viên tiếp tục chỉnh sửa trên branch cũ, sau đó Commit và Push lại. Pull Request sẽ tự động cập nhật.

## 4. Quy định sử dụng AI

Các thành viên có thể sử dụng ChatGPT, Codex, Gemini, GitHub Copilot hoặc các công cụ AI khác để hỗ trợ dự án.

Tuy nhiên, cần tuân thủ:

- Chỉ sử dụng AI trong phạm vi công việc được giao.
- Không sao chép code từ AI khi chưa đọc và hiểu.
- Phải tự kiểm tra, chạy thử và chịu trách nhiệm với phần code sử dụng.
- Không tự ý thay đổi cấu trúc hoặc chức năng chung của dự án.
- Không cung cấp mật khẩu, API Key hoặc thông tin bảo mật cho AI.

**Khai báo sử dụng AI:**

Nếu có sử dụng AI, mỗi thành viên phải tự cập nhật phần khai báo của mình vào file `docs/AI_USAGE_LOG.md` trước khi gửi Pull Request.

Nội dung cần ghi:

- Họ và tên.
- Công việc được phân công.
- Branch thực hiện.
- Công cụ AI đã sử dụng.
- Nội dung AI hỗ trợ.
- Kết quả đã áp dụng.
- Cách kiểm tra và xác nhận kết quả.

Nếu không sử dụng AI, ghi rõ không sử dụng.

**Lưu ý:** Chỉ bổ sung nội dung của bản thân vào cuối file, không xóa hoặc sửa phần khai báo của thành viên khác.

## 5. Kiểm tra trước khi nộp phần việc

Mỗi thành viên cần đảm bảo:

- [ ] Đã làm đúng branch được phân công.
- [ ] Đã cập nhật code mới nhất.
- [ ] Đã hoàn thành chức năng được giao.
- [ ] Đã chạy thử và kiểm tra trên Local.
- [ ] Đã Commit và Push code lên GitHub.
- [ ] Đã cập nhật `AI_USAGE_LOG.md` nếu có sử dụng AI.
- [ ] Đã tạo Pull Request đúng branch nhận code.
- [ ] Đã kiểm tra các file thay đổi và mô tả công việc.

## 6. Quy trình làm việc chung

**Nhận nhiệm vụ → Chuyển sang branch được phân công → Cập nhật code → Code và chạy thử Local → Commit → Push → Khai báo AI (nếu có) → Tạo Pull Request → Trưởng nhóm kiểm tra và Merge.**

**Lưu ý chung:** Mỗi thành viên chịu trách nhiệm với phần việc của mình, đảm bảo code hoạt động và tuân thủ quy định chung của nhóm.
