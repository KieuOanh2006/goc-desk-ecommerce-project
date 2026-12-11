/* Tra cứu thông tin bảo hành từ sổ Serial/IMEI trong MySQL. */
(() => {
  const form = document.getElementById('warranty-lookup-form');
  const serialInput = document.getElementById('warranty-serial');
  const error = document.getElementById('warranty-serial-error');
  const result = document.getElementById('warranty-lookup-result');
  const message = document.getElementById('warranty-result-message');
  if (!form || !serialInput || !error || !result || !message) return;
  const submitButton = form.querySelector('button[type="submit"]');
  const requestForm = document.getElementById('warranty-request-form');
  const requestStatus = document.getElementById('warranty-request-status');
  const requestReference = document.getElementById('warranty-request-reference');
  const requestSubmit = document.getElementById('warranty-request-submit');

  const journey = document.getElementById('warranty-journey');
  const journeyStatus = document.getElementById('warranty-journey-status');
  let checked = false;
  let movementTimer;
  let currentStep = 1;
  let currentPose = 'stand';
  const poses = ['stand', 'wave', 'sit', 'walk'];
  const setStep = (step, text) => {
    if (!journey || !journeyStatus) return;
    const changed = currentStep !== step;
    if (changed) {
      const alternatives = poses.filter((pose) => pose !== currentPose);
      currentPose = alternatives[Math.floor(Math.random() * alternatives.length)];
      journey.setAttribute('data-pose', currentPose);
    }
    currentStep = step;
    journey.setAttribute('data-step', String(step));
    journeyStatus.textContent = text;
    for (let index = 1; index <= 3; index += 1) {
      const milestone = document.getElementById('warranty-milestone-' + index);
      if (!milestone) continue;
      if (index === step) milestone.setAttribute('aria-current', 'step');
      else milestone.removeAttribute('aria-current');
    }
    const traveler = journey.querySelector('.warranty-traveler');
    if (traveler && changed) {
      traveler.classList.add('is-moving');
      clearTimeout(movementTimer);
      movementTimer = setTimeout(() => traveler.classList.remove('is-moving'), 1050);
    }
  };
  if (journey) {
    result.querySelector('a').addEventListener('click', () => {
      const reference = document.getElementById('warranty-reference');
      if (reference && serialInput.value.trim()) reference.value = serialInput.value.trim();
      if (checked) setStep(3, 'Đã mở hướng dẫn — chuẩn bị thông tin để được hỗ trợ.');
    });
  }
  const clearFeedback = () => {
    error.hidden = true;
    error.textContent = '';
    serialInput.removeAttribute('aria-invalid');
    result.hidden = true;
    message.textContent = '';
  };

  serialInput.addEventListener('input', () => {
    clearFeedback();
    checked = false;
    setStep(1, serialInput.value.trim() ? 'Đang nhập mã — chọn “Kiểm tra” khi bạn sẵn sàng.' : 'Bắt đầu bằng mã Serial / IMEI của bạn.');
  });
  function displayDate(value) {
    if (!value) return '';
    const parsed = new Date(value);
    return Number.isFinite(parsed.valueOf()) ? parsed.toLocaleDateString('vi-VN') : '';
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearFeedback();
    const serial = serialInput.value.trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]{3,63}$/.test(serial)) {
      error.textContent = serial
        ? 'Mã cần có 4–64 ký tự, gồm chữ, số hoặc các dấu - _ . /, không chứa khoảng trắng.'
        : 'Vui lòng nhập mã Serial hoặc IMEI trên sản phẩm.';
      checked = false;
      setStep(1, 'Kiểm tra lại mã để tiếp tục hành trình nhé.');
      error.hidden = false;
      serialInput.setAttribute('aria-invalid', 'true');
      serialInput.focus();
      return;
    }
    serialInput.value = serial;
    if (!window.GocDeskApi) {
      message.textContent = 'Chưa kết nối được dịch vụ tra cứu. Vui lòng thử lại sau.';
      result.hidden = false;
      setStep(2, 'Dịch vụ tra cứu tạm thời chưa sẵn sàng.');
      return;
    }
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.setAttribute('aria-busy', 'true');
    }
    message.textContent = 'Đang đối chiếu mã bảo hành…';
    result.hidden = false;
    try {
      const response = await window.GocDeskApi.request('warranty/lookup', {
        method: 'POST', body: JSON.stringify({ serialNumber: serial }),
      });
      const payload = await window.GocDeskApi.json(response);
      if (!response.ok || payload.success === false) throw new Error(payload.message || 'Chưa thể tra cứu mã này. Vui lòng thử lại.');
      const warranty = payload.data?.warranty;
      if (!warranty) {
        message.textContent = 'Chưa tìm thấy mã này trong hệ thống bảo hành. Hãy kiểm tra lại mã hoặc gửi yêu cầu hỗ trợ bên dưới.';
      } else if (warranty.status === 'not_activated') {
        message.textContent = `${warranty.productName} · ${warranty.colorName || 'Sản phẩm'} đã được ghi nhận, nhưng bảo hành chỉ bắt đầu khi đơn hàng được giao. Nếu bạn đã nhận hàng, vui lòng gửi yêu cầu hỗ trợ.`;
      } else if (warranty.status === 'active') {
        message.textContent = `Bảo hành còn hiệu lực cho ${warranty.productName}${warranty.colorName ? ` · ${warranty.colorName}` : ''} đến ${displayDate(warranty.expiresAt)}.`;
      } else if (warranty.status === 'expired') {
        message.textContent = `Thời hạn bảo hành của ${warranty.productName}${warranty.colorName ? ` · ${warranty.colorName}` : ''} đã kết thúc ngày ${displayDate(warranty.expiresAt)}.`;
      } else {
        message.textContent = 'Chưa thể xác định trạng thái bảo hành. Vui lòng gửi yêu cầu hỗ trợ bên dưới.';
      }
      checked = true;
      setStep(2, 'Đã kiểm tra mã — xem kết quả hoặc mở hướng dẫn hỗ trợ bên dưới.');
    } catch (lookupError) {
      message.textContent = lookupError.message || 'Chưa thể tra cứu lúc này. Vui lòng thử lại sau.';
      setStep(2, 'Tra cứu chưa hoàn tất. Bạn có thể thử lại hoặc gửi yêu cầu hỗ trợ.');
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.removeAttribute('aria-busy');
      }
    }
  });

  if (requestForm && requestStatus && requestReference && requestSubmit && window.GocDeskApi) {
    let lastPayload = '';
    let lastIdempotencyKey = '';
    const makeRequestKey = () => window.crypto?.randomUUID
      ? window.crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
        const random = Math.random() * 16 | 0;
        return (character === 'x' ? random : (random & 3 | 8)).toString(16);
      });

    requestForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      requestStatus.textContent = '';
      requestStatus.classList.remove('is-error', 'is-success');
      requestReference.hidden = true;
      if (!requestForm.reportValidity()) return;

      const fields = new FormData(requestForm);
      const requestBody = {
        contactName: String(fields.get('contactName') || '').trim(),
        contactEmail: String(fields.get('contactEmail') || '').trim(),
        contactPhone: String(fields.get('contactPhone') || '').trim(),
        reference: String(fields.get('reference') || '').trim(),
        message: String(fields.get('message') || '').trim(),
        privacyConsent: document.getElementById('warranty-privacy-consent')?.checked === true,
      };
      const signature = JSON.stringify(requestBody);
      if (signature !== lastPayload || !lastIdempotencyKey) {
        lastPayload = signature;
        lastIdempotencyKey = makeRequestKey();
      }
      requestSubmit.disabled = true;
      requestSubmit.setAttribute('aria-busy', 'true');
      try {
        const response = await window.GocDeskApi.request('support/requests', {
          method: 'POST',
          body: JSON.stringify({ ...requestBody, idempotencyKey: lastIdempotencyKey }),
        });
        const payload = await window.GocDeskApi.json(response);
        if (!response.ok) throw new Error(payload.message || 'Chưa gửi được yêu cầu. Vui lòng thử lại.');
        requestStatus.textContent = payload.data?.request?.replayed
          ? 'Yêu cầu này đã được tiếp nhận trước đó.'
          : 'Yêu cầu hỗ trợ đã được tiếp nhận.';
        requestStatus.classList.add('is-success');
        requestReference.textContent = `Mã yêu cầu: ${payload.data?.request?.referenceCode || 'chưa có mã'}. Hãy lưu mã này để tiện trao đổi với nhân viên.`;
        requestReference.hidden = false;
      } catch (submitError) {
        requestStatus.textContent = submitError.message || 'Không thể gửi yêu cầu lúc này. Vui lòng thử lại.';
        requestStatus.classList.add('is-error');
      } finally {
        requestSubmit.disabled = false;
        requestSubmit.removeAttribute('aria-busy');
      }
    });
  }
})();
