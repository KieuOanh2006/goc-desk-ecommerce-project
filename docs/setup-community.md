# Màu tường và cộng đồng setup

Chạy `npm.cmd run db:migrate` và `npm.cmd start` trong `backend`, sau đó mở `http://127.0.0.1:3000`. Không cần reset database. Live Server cổng 5500 gọi backend cổng 3000; nếu dùng backend ở cổng khác, cấu hình `GOCDESK_API_BASE_URL` trước `api-client.js`.

## Sử dụng

1. Trong Thiết kế 3D, chọn phòng rồi đổi màu tường. Mỗi phòng giữ màu riêng; dữ liệu v2 cũ nhận màu mặc định `#e9e2d9`.
2. Đăng nhập Member, nhập tên và lưu bộ setup. Sau khi chỉnh tiếp, bấm cập nhật bộ đã chọn trước khi chia sẻ.
3. Chọn Chia sẻ khung cảnh này, kiểm tra ảnh, nhập tiêu đề/mô tả và đồng ý quy định. Chỉ phòng đang chọn được công khai.
4. Home hiển thị các bài công khai. Trang bài có ảnh, nút mở 3D chỉ xem và chấm 1–5 sao. Member được sửa điểm của mình, không tự chấm bài mình.
5. Chủ bài gỡ bài từ danh sách của mình. Admin dùng `admin-setups.html` để ẩn kèm lý do hoặc khôi phục bài Admin đã ẩn; nhân viên không được kiểm duyệt.

Bản công khai là snapshot độc lập; chỉnh/xóa bộ riêng không thay đổi bài đã đăng. Người xem chỉ xoay/zoom, không sửa bản gốc hay ghi vào workspace riêng.

## API và lưu trữ

- `GET /api/studio/setups/:id/share-source?sceneId=...`: nguồn snapshot của bộ riêng thuộc Member.
- `POST /api/setup-shares`: multipart gồm nguồn, fingerprint, tiêu đề, mô tả, đồng ý quy định và ảnh. Máy chủ kiểm tra lại nguồn trước khi đăng.
- `GET /api/setup-shares`, `/:publicId`, `/:publicId/scene`, `/:publicId/preview`: danh sách, chi tiết, snapshot và ảnh công khai.
- `PUT /api/setup-shares/:publicId/rating`: lưu/cập nhật số sao của Member.
- `GET /api/users/me/setup-shares`, `POST /api/users/me/setup-shares/:id/withdraw`: quản lý bài của chủ sở hữu.
- `GET /api/admin/setup-shares`, `PATCH /api/admin/setup-shares/:id/moderation`: kiểm duyệt bởi Admin.

Ảnh WebP nằm trong `backend/data/setup-shares/`, được bỏ qua bởi Git và chỉ đọc qua API kiểm tra trạng thái bài. Sao lưu cả MySQL và thư mục ảnh này. Có thể đổi nơi lưu bằng biến backend `SETUP_SHARE_UPLOAD_DIR`; không đặt trong thư mục static. Bài bị ẩn/gỡ trả 404 cho chi tiết, cảnh và ảnh công khai. Ảnh đầu vào tối đa 2 MB, được giải mã và mã hóa lại.
