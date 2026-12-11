(() => {
  const params = new URLSearchParams(window.location.search);
  const confirmationToken = params.get('confirm');
  const unsubscribeToken = params.get('unsubscribe');
  const form = document.getElementById('newsletter-action-form');
  const button = document.getElementById('newsletter-action');
  const title = document.getElementById('newsletter-title');
  const description = document.getElementById('newsletter-description');
  const status = document.getElementById('newsletter-action-status');
  const action = confirmationToken ? 'confirm' : unsubscribeToken ? 'unsubscribe' : '';
  const token = confirmationToken || unsubscribeToken;

  if (action) {
    title.textContent = action === 'confirm' ? 'Xác nhận đăng ký nhận tin' : 'Hủy đăng ký nhận tin';
    description.textContent = action === 'confirm'
      ? 'Bấm nút bên dưới để xác nhận nhận email cập nhật từ Góc Desk.'
      : 'Bấm nút bên dưới để ngừng nhận email cập nhật từ Góc Desk.';
    button.textContent = action === 'confirm' ? 'Xác nhận đăng ký' : 'Hủy đăng ký';
    form.hidden = false;
  } else {
    title.textContent = 'Liên kết không hợp lệ';
    description.textContent = 'Email không có liên kết xác nhận hoặc hủy đăng ký hợp lệ.';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!action || !token || !window.GocDeskApi) return;
    button.disabled = true;
    status.textContent = 'Đang cập nhật lựa chọn của bạn…';
    status.classList.remove('is-error');
    try {
      const response = await window.GocDeskApi.request(`newsletter/${action}`, {
        method: 'POST', body: JSON.stringify({ token }),
      });
      const payload = await window.GocDeskApi.json(response);
      if (!response.ok) throw new Error(payload.message || 'Chưa thể cập nhật lựa chọn.');
      const changed = action === 'confirm' ? payload.data?.confirmed : payload.data?.unsubscribed;
      status.textContent = changed
        ? action === 'confirm' ? 'Đăng ký nhận tin đã được xác nhận.' : 'Bạn đã hủy đăng ký nhận tin.'
        : 'Liên kết đã hết hạn hoặc đã được sử dụng. Không có thay đổi nào được thực hiện.';
    } catch (error) {
      status.textContent = error.message || 'Không thể kết nối Backend. Hãy thử lại sau.';
      status.classList.add('is-error');
    } finally { button.disabled = false; }
  });
})();
