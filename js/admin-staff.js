(() => {
  'use strict';
  const state = document.getElementById('staff-auth-state');
  const feedback = document.getElementById('staff-feedback');
  const roleLabels = {
    admin: 'Quản trị viên',
    member: 'Khách hàng',
    product_content_staff: 'Nhân viên sản phẩm và nội dung',
    order_support_staff: 'Nhân viên hỗ trợ đơn hàng',
  };
  const statusLabels = { active: 'Đang hoạt động', pending: 'Chờ hoàn tất lời mời', locked: 'Đã khóa' };
  async function request(path, options = {}) {
    const response = await window.GocDeskApi.request(path, options);
    const payload = await window.GocDeskApi.json(response);
    if (!response.ok) throw new Error(payload.message || `Yêu cầu thất bại (${response.status}).`);
    return payload.data;
  }
  function say(message, error = false) { feedback.textContent = message; feedback.className = error ? 'staff-error' : 'staff-success'; }
  async function loadStaff() {
    try {
      const { staff } = await request('admin/staff'); const root = document.getElementById('staff-rows'); root.replaceChildren();
      for (const person of staff || []) {
        const tr = document.createElement('tr');
        const cell = (value) => { const td = document.createElement('td'); td.textContent = value || ''; tr.append(td); return td; };
        cell(person.fullName); cell(person.email);
        const roleCell = cell(''); const role = document.createElement('select');
        for (const value of ['member', 'product_content_staff', 'order_support_staff']) { const option = document.createElement('option'); option.value=value; option.textContent=roleLabels[value]; option.selected=person.role===value; role.append(option); }
        roleCell.replaceChildren(role);
        const statusCell = cell('');
        const statusBadge = document.createElement('span'); statusBadge.className = `staff-status staff-status-${person.accountStatus}`;
        statusBadge.textContent = statusLabels[person.accountStatus] || 'Chưa xác định'; statusCell.append(statusBadge);
        const actions = cell('');
        const saveRole = document.createElement('button'); saveRole.type='button'; saveRole.textContent='Lưu quyền'; saveRole.addEventListener('click', async()=>{ try { await request(`admin/users/${encodeURIComponent(person.id)}/role`,{method:'PATCH',body:JSON.stringify({role:role.value})}); say('Đã cập nhật quyền.'); await loadStaff(); } catch(e){say(e.message,true);} }); actions.append(saveRole);
        const statusButton = document.createElement('button'); statusButton.type='button'; statusButton.textContent=person.accountStatus==='locked'?'Mở khóa':'Khóa'; statusButton.addEventListener('click',async()=>{try{await request(`admin/users/${encodeURIComponent(person.id)}/status`,{method:'PATCH',body:JSON.stringify({accountStatus:person.accountStatus==='locked'?'active':'locked'})});say('Đã cập nhật trạng thái.');await loadStaff();}catch(e){say(e.message,true);}}); actions.append(statusButton);
        if (person.accountStatus === 'pending') { const resend=document.createElement('button');resend.type='button';resend.textContent='Gửi lại lời mời';resend.addEventListener('click',async()=>{try{await request(`admin/staff/${encodeURIComponent(person.id)}/invitation/resend`,{method:'POST'});say('Đã gửi lại lời mời nếu tài khoản đủ điều kiện.');}catch(e){say(e.message,true);}});actions.append(resend); }
        root.append(tr);
      }
    } catch (error) { say(error.message,true); }
  }
  document.getElementById('staff-create').addEventListener('submit',async(event)=>{event.preventDefault();const form=event.currentTarget;try{await request('admin/staff',{method:'POST',body:JSON.stringify({fullName:form.elements.fullName.value.trim(),email:form.elements.email.value.trim(),role:form.elements.role.value})});say('Đã tạo tài khoản và gửi lời mời.');form.reset();await loadStaff();}catch(error){say(error.message,true);}});
  window.GDAdminAuth.ready.then((user) => {
    if (!user) return;
    state.textContent = `Đang đăng nhập: ${user.fullName}`;
    return loadStaff();
  });
})();
