
/* ==========================================================
   GÓC DESK — ACCOUNT JAVASCRIPT
   MEMBER AUTHENTICATION

   Chức năng:
   1. Chuyển tab đăng nhập / đăng ký / quên mật khẩu.
   2. Hiện và ẩn mật khẩu.
   3. Kiểm tra dữ liệu nhập vào.
   4. Chuyển đổi 6 mục trong Dashboard.
   5. Xem trước giao diện tài khoản.
   6. Hiển thị thông báo cho người dùng.

   ========================================================== */

(function () {
    'use strict';


    // ======================================================
    // 1. LẤY CÁC THÀNH PHẦN HTML
    // ======================================================

    const authLayout = document.getElementById('account-auth');
    const dashboard = document.getElementById('account-dashboard');

    // Dừng script nếu không tìm thấy các thành phần Account.
    if (!authLayout || !dashboard) return;

    // Các nút chuyển tab đăng nhập / đăng ký / quên mật khẩu.
    const authTabs = document.querySelectorAll('[data-auth-tab]');

    // Các khu vực form tương ứng.
    const authPanels = document.querySelectorAll('[data-auth-panel]');

    // Các nút điều hướng trong Dashboard.
    const dashboardTabs = document.querySelectorAll('[data-account-view]');

    // Các khu vực nội dung trong Dashboard.
    const dashboardPanels = document.querySelectorAll('[data-account-panel]');
    let memberAuthenticated = false;
    let sessionCheckInProgress = false;
    let authStateRevision = 0;
    let registrationEnabled = null;
    const registrationUnavailableMessage = 'Đăng ký tài khoản và gửi lại email xác minh tạm thời chưa khả dụng. Tài khoản đã có vẫn có thể đăng nhập.';


    // ======================================================
    // 2. HÀM HIỂN THỊ THÔNG BÁO
    // ======================================================

    function setStatus(element, message, type = '') {

        if (!element) return;

        element.textContent = message;

        element.classList.toggle('is-error', type === 'error');
        element.classList.toggle('is-success', type === 'success');
    }

    function setButtonLoading(button, loading, label) {
        if (!button) return;
        button.disabled = loading;
        button.setAttribute('aria-busy', String(loading));
        const labelElement = button.querySelector('.account-submit-label');
        if (labelElement && label) labelElement.textContent = loading ? 'Đang xử lý…' : label;
    }

    function showGuest(message = '', type = '') {
        memberAuthenticated = false;
        dashboard.hidden = true;
        authLayout.hidden = false;
        const sessionStatus = document.getElementById('session-status');
        setStatus(sessionStatus, message, type);
        if (sessionStatus) sessionStatus.hidden = !message;
        const retryButton = document.getElementById('retry-session-check');
        if (retryButton) retryButton.hidden = !message;
    }

    function getAuthEndpoint(endpoint) {
        return getApiEndpoint(`auth/${endpoint}`);
    }

    function getApiEndpoint(path) {
        return window.GocDeskApi.url(path);
    }

    function applyRegistrationAvailability(enabled) {
        // A rejected write is authoritative even if an older config request finishes later.
        if (registrationEnabled === false && enabled) return;
        registrationEnabled = enabled;
        for (const id of ['register-form', 'resend-verification-form']) {
            const form = document.getElementById(id);
            if (!form) continue;
            form.querySelectorAll('input, button, select, textarea').forEach((control) => {
                control.disabled = !enabled || control.getAttribute('aria-busy') === 'true';
            });
        }
        let notice = document.getElementById('registration-availability-notice');
        if (!notice) {
            const panel = document.querySelector('[data-auth-panel="register"]');
            if (!panel) return;
            notice = document.createElement('p');
            notice.id = 'registration-availability-notice';
            notice.className = 'form-status';
            notice.setAttribute('role', 'status');
            panel.prepend(notice);
        }
        notice.textContent = enabled ? '' : registrationUnavailableMessage;
        notice.hidden = enabled;
    }

    async function loadRegistrationAvailability() {
        try {
            const response = await window.GocDeskApi.request(getAuthEndpoint('config'), { cache: 'no-store' });
            const payload = await readApiPayload(response);
            if (response.ok && typeof payload.data?.registrationEnabled === 'boolean') {
                applyRegistrationAvailability(payload.data.registrationEnabled);
            }
        } catch {
            // Keep the existing flow when config is unavailable; the backend guards every write.
        }
    }

    function parseVietnamPhoneInput(value) {
        const compact = value.trim().replace(/[\s().-]/g, '');
        let nationalNumber;

        if (/^0[0-9]*$/.test(compact)) nationalNumber = compact.slice(1);
        else if (/^\+?84[0-9]*$/.test(compact)) nationalNumber = compact.replace(/^\+?84/, '');
        else if (/^[0-9]*$/.test(compact)) nationalNumber = compact;
        else return { error: 'Số điện thoại chỉ được chứa chữ số và mã +84 hợp lệ.' };

        if (nationalNumber.length < 9) return { error: 'Vui lòng nhập đủ 9 chữ số.' };
        if (nationalNumber.length > 9) return { error: 'Số điện thoại chỉ được gồm 9 chữ số sau mã +84.' };
        if (!/^[35789][0-9]{8}$/.test(nationalNumber)) {
            return { error: 'Định dạng số di động Việt Nam không hợp lệ.' };
        }

        return { nationalNumber, phone: `+84${nationalNumber}` };
    }

    const registerPhoneInput = document.getElementById('register-phone');
    const registerPhoneError = document.getElementById('register-phone-error');

    function validateRegisterPhone(showError = true) {
        if (!registerPhoneInput) return null;
        const parsed = parseVietnamPhoneInput(registerPhoneInput.value);
        const error = parsed.error || '';
        registerPhoneInput.setCustomValidity(error);
        registerPhoneInput.setAttribute('aria-invalid', String(Boolean(error)));
        registerPhoneInput.closest('.register-phone-control')?.classList.toggle('is-invalid', Boolean(error));
        if (registerPhoneError) {
            registerPhoneError.textContent = error;
            registerPhoneError.hidden = !showError || !error;
        }
        return error ? null : parsed;
    }

    if (registerPhoneInput) {
        registerPhoneInput.addEventListener('input', () => {
            const parsed = validateRegisterPhone();
            if (parsed) registerPhoneInput.value = parsed.nationalNumber;
        });
        registerPhoneInput.addEventListener('paste', (event) => {
            const pasted = event.clipboardData?.getData('text') || '';
            const parsed = parseVietnamPhoneInput(pasted);
            event.preventDefault();
            if (!parsed.error) registerPhoneInput.value = parsed.nationalNumber;
            else registerPhoneInput.value = pasted.slice(0, registerPhoneInput.maxLength);
            validateRegisterPhone();
        });
        registerPhoneInput.addEventListener('blur', () => validateRegisterPhone());
    }


    // ======================================================
    // 3. CHUYỂN TAB ĐĂNG NHẬP / ĐĂNG KÝ / QUÊN MẬT KHẨU
    // ======================================================

    function showAuthPanel(name) {

        // Ẩn tất cả form, chỉ hiện form được chọn.
        authPanels.forEach((panel) => {
            panel.hidden = panel.dataset.authPanel !== name;
        });

        // Cập nhật trạng thái các nút tab.
        authTabs.forEach((tab) => {

            const active = tab.dataset.authTab === name;

            tab.classList.toggle('is-active', active);

            if (tab.hasAttribute('role')) {
                tab.setAttribute('aria-selected', String(active));
                tab.setAttribute('tabindex', active ? '0' : '-1');
            }
        });
    }

    function getSpecialLinkPanel() {
        let panel = document.getElementById('auth-special-link-panel');
        if (panel) return panel;
        panel = document.createElement('section');
        panel.id = 'auth-special-link-panel';
        panel.className = 'auth-panel';
        panel.hidden = true;
        const title = document.createElement('h2');
        const form = document.createElement('form'); form.className = 'account-form'; form.noValidate = true;
        const password = document.createElement('input'); password.type = 'password'; password.name = 'password'; password.autocomplete = 'new-password'; password.minLength = 8; password.maxLength = 128; password.required = true; password.placeholder = 'Mật khẩu mới';
        const confirm = document.createElement('input'); confirm.type = 'password'; confirm.name = 'confirm'; confirm.autocomplete = 'new-password'; confirm.required = true; confirm.placeholder = 'Nhập lại mật khẩu';
        const submit = document.createElement('button'); submit.type = 'submit'; submit.className = 'account-submit'; submit.textContent = 'Xác nhận';
        const status = document.createElement('p'); status.className = 'form-status'; status.setAttribute('role', 'status');
        form.append(password, confirm, submit, status); panel.append(title, form);
        authLayout.querySelector('.account-auth-card')?.append(panel);
        panel._fields = { title, form, password, confirm, submit, status };
        return panel;
    }

    async function handleInvitationOrPasswordReset() {
        const pageUrl = new URL(window.location.href);
        const invitation = pageUrl.searchParams.get('invitation');
        const resetToken = pageUrl.searchParams.get('resetPassword');
        if (!invitation && !resetToken) return false;
        const token = invitation || resetToken;
        const panel = getSpecialLinkPanel();
        panel.hidden = false;
        authPanels.forEach((item) => { item.hidden = true; });
        const { title, form, password, confirm, status } = panel._fields;
        title.textContent = invitation ? 'Xác nhận lời mời nhân viên' : 'Đặt lại mật khẩu';
        password.value = ''; confirm.value = '';
        form.onsubmit = async (event) => {
            event.preventDefault();
            if (!form.reportValidity()) return;
            if (password.value !== confirm.value) { setStatus(status, 'Mật khẩu xác nhận chưa khớp.', 'error'); return; }
            const endpoint = invitation ? 'accept-invitation' : 'reset-password';
            setButtonLoading(form.querySelector('button[type="submit"]'), true, 'Xác nhận');
            try {
                const body = invitation ? { token, password: password.value } : { token, newPassword: password.value };
                const response = await window.GocDeskApi.request(getAuthEndpoint(endpoint), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
                const payload = await readApiPayload(response);
                if (!response.ok) throw new Error(payload.message || 'Liên kết không hợp lệ hoặc đã hết hạn.');
                pageUrl.searchParams.delete(invitation ? 'invitation' : 'resetPassword'); window.history.replaceState(null, '', `${pageUrl.pathname}${pageUrl.search}${pageUrl.hash}`);
                form.reset(); panel.hidden = true;
                showAuthPanel('login');
                setStatus(document.getElementById('login-status'), invitation ? 'Đã xác nhận lời mời. Hãy đăng nhập.' : 'Mật khẩu đã được đặt lại. Hãy đăng nhập.', 'success');
                if (invitation) showAuthPanel('login');
            } catch (error) { setStatus(status, error.message || 'Không thể xử lý liên kết.', 'error'); }
            finally { setButtonLoading(form.querySelector('button[type="submit"]'), false, 'Xác nhận'); password.value = ''; confirm.value = ''; }
        };
        return true;
    }

    // ======================================================
    // 4. CHUYỂN CÁC MỤC TRONG DASHBOARD
    // ======================================================

    function showDashboardView(name) {

        // Hiển thị đúng nội dung tương ứng.
        dashboardPanels.forEach((panel) => {
            panel.hidden = panel.dataset.accountPanel !== name;
        });

        // Cập nhật trạng thái nút Sidebar.
        dashboardTabs.forEach((tab) => {

            const active = tab.dataset.accountView === name;

            tab.classList.toggle('is-active', active);

            if (active) {
                tab.setAttribute('aria-current', 'page');
            } else {
                tab.removeAttribute('aria-current');
            }
        });
    }


    // ======================================================
    // 5. GẮN SỰ KIỆN CHO CÁC TAB AUTH
    // ======================================================

    authTabs.forEach((tab) => {

        tab.addEventListener('click', () => {

            const target = tab.dataset.authTab;

            // Xóa thông báo cũ khi người dùng chuyển form.
            const statusId = {
                login: 'login-status',
                register: 'register-status',
                forgot: 'forgot-status',
                admin: 'admin-login-status'
            };

            if (statusId[target]) {
                setStatus(
                    document.getElementById(statusId[target]),
                    ''
                );
            }

            // Chuyển sang form được chọn.
            showAuthPanel(target);
        });
    });


    // ======================================================
    // 6. CHỨC NĂNG HIỆN / ẨN MẬT KHẨU
    // ======================================================

    document.querySelectorAll('[data-toggle-password]').forEach((button) => {

        button.addEventListener('click', () => {

            const input = document.getElementById(
                button.dataset.togglePassword
            );

            if (!input) return;

            // Kiểm tra trạng thái hiện tại.
            const reveal = input.type === 'password';

            // Đổi kiểu input để hiện hoặc ẩn mật khẩu.
            input.type = reveal ? 'text' : 'password';

            // Cập nhật trạng thái nút.
            button.setAttribute('aria-pressed', String(reveal));

            button.setAttribute(
                'aria-label',
                reveal ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'
            );
        });
    });


    // ======================================================
    // 7. XỬ LÝ FORM ĐĂNG NHẬP
    // ======================================================

    document.getElementById('login-form')?.addEventListener(
        'submit',
        async (event) => {

            // Ngăn form tải lại trang.
            event.preventDefault();

            const form = event.currentTarget;

            // Kiểm tra các trường bắt buộc.
            if (!form.reportValidity()) return;

            const status = document.getElementById('login-status');
            const submitButton = form.querySelector('[type="submit"]');
            const identity = form.elements.identity.value.trim();
            const passwordInput = form.elements.password;
            const password = passwordInput.value;
            const rememberMe = document.getElementById('remember-login').checked;
            authStateRevision += 1;
            setButtonLoading(submitButton, true, 'Đăng nhập');
            setStatus(status, 'Đang đăng nhập…');

            try {
                const response = await window.GocDeskApi.request(getAuthEndpoint('login'), {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ identity, password, rememberMe }),
                });
                const payload = await readApiPayload(response);
                if (!response.ok) {
                    const message = payload.message || 'Không thể đăng nhập.';
                    if (response.status === 401) {
                        throw new Error(`${message} Kiểm tra email hoặc số điện thoại, mật khẩu và việc xác minh email; tài khoản bị khóa cũng không thể đăng nhập.`);
                    }
                    if (payload.error?.code === 'UNTRUSTED_ORIGIN') {
                        throw new Error(`${message} Hãy mở website bằng địa chỉ được cấu hình trong backend/.env (CLIENT_ORIGIN), rồi thử lại.`);
                    }
                    throw new Error(message);
                }

                const user = await loadCurrentMember();
                if (!user) throw new Error('Đăng nhập thành công nhưng trình duyệt chưa nhận được phiên. Hãy kiểm tra kết nối và thử lại.');
                const adminHome = window.GDAdminAuth.homeFor(user.role);
                if (adminHome) {
                    window.location.assign(adminHome);
                    return;
                }
                showMemberDashboard(user, `Xin chào ${user.fullName || 'thành viên'}. Bạn đang đăng nhập.`, true);
            } catch (error) {
                setStatus(status, error.message || 'Không thể kết nối máy chủ xác thực. Vui lòng thử lại.', 'error');
            } finally {
                passwordInput.value = '';
                setButtonLoading(submitButton, false, 'Đăng nhập');
            }
        }
    );

    document.getElementById('admin-login-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        if (!form.reportValidity()) return;
        const status = document.getElementById('admin-login-status');
        const button = form.querySelector('[type="submit"]');
        const passwordInput = form.elements.password;
        authStateRevision += 1;
        setButtonLoading(button, true, 'Đăng nhập quản trị');
        setStatus(status, 'Đang xác thực tài khoản quản trị…');
        try {
            const response = await window.GocDeskApi.request(getAuthEndpoint('login'), {
                method: 'POST', credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ identity: form.elements.identity.value.trim(), password: passwordInput.value, rememberMe: false }),
            });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể đăng nhập quản trị.');
            const user = await loadCurrentMember();
            if (!user) throw new Error('Backend chưa xác nhận được phiên đăng nhập.');
            const adminHome = window.GDAdminAuth.homeFor(user.role);
            if (!adminHome) {
                await window.GocDeskApi.request(getAuthEndpoint('logout'), { method: 'POST', credentials: 'include' });
                throw new Error('Tài khoản này không có quyền quản trị.');
            }
            window.location.assign(adminHome);
        } catch (error) {
            setStatus(status, error.message || 'Không thể kết nối Backend Auth.', 'error');
        } finally {
            passwordInput.value = '';
            setButtonLoading(button, false, 'Đăng nhập quản trị');
        }
    });


    // ======================================================
    // 8. XỬ LÝ FORM ĐĂNG KÝ
    // ======================================================

    document.getElementById('register-form')?.addEventListener(
        'submit',
        async (event) => {

            event.preventDefault();

            if (registrationEnabled === false) return;

            const form = event.currentTarget;

            const phone = validateRegisterPhone();
            if (!phone) {
                registerPhoneInput?.reportValidity();
                return;
            }

            // Kiểm tra dữ liệu bắt buộc.
            if (!form.reportValidity()) return;

            // Lấy mật khẩu và xác nhận mật khẩu.
            const password = document.getElementById(
                'register-password'
            ).value;

            const confirmation = document.getElementById(
                'register-confirm'
            ).value;

            // Kiểm tra hai mật khẩu có trùng nhau không.
            if (password !== confirmation) {

                setStatus(
                    document.getElementById('register-status'),
                    'Mật khẩu xác nhận chưa khớp. Vui lòng kiểm tra lại.',
                    'error'
                );

                document.getElementById('register-confirm').focus();

                return;
            }

            const status = document.getElementById('register-status');
            const submitButton = form.querySelector('[type="submit"]');
            setButtonLoading(submitButton, true, 'Tạo tài khoản');
            setStatus(status, 'Đang gửi yêu cầu đăng ký…');

            try {
                const response = await window.GocDeskApi.request(getAuthEndpoint('register'), {
                    method: 'POST',
                    credentials: 'include',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        name: document.getElementById('register-name').value.trim(),
                        email: document.getElementById('register-email').value.trim(),
                        phone: phone.phone,
                        password,
                    }),
                });
                const payload = await window.GocDeskApi.json(response);
                if (payload.error?.code === 'PUBLIC_REGISTRATION_DISABLED') applyRegistrationAvailability(false);
                if (!response.ok) throw new Error(payload.message || 'Chưa thể đăng ký. Vui lòng kiểm tra thông tin và thử lại.');
                setStatus(status, payload.message || 'Đăng ký thành công. Vui lòng kiểm tra email để xác minh tài khoản.', 'success');
                const resendForm = document.getElementById('resend-verification-form');
                const resendEmail = document.getElementById('resend-verification-email');
                if (resendEmail) resendEmail.value = document.getElementById('register-email').value.trim();
                if (resendForm) resendForm.hidden = false;
                form.reset();
                registerPhoneInput.setCustomValidity('');
                registerPhoneInput.removeAttribute('aria-invalid');
                registerPhoneInput.closest('.register-phone-control')?.classList.remove('is-invalid');
                if (registerPhoneError) {
                    registerPhoneError.textContent = '';
                    registerPhoneError.hidden = true;
                }
            } catch (error) {
                setStatus(status, error.message || 'Không thể kết nối dịch vụ đăng ký. Vui lòng thử lại sau.', 'error');
            } finally {
                setButtonLoading(submitButton, false, 'Tạo tài khoản');
                if (registrationEnabled === false) submitButton.disabled = true;
            }
        }
    );

    document.getElementById('resend-verification-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (registrationEnabled === false) return;
        const form = event.currentTarget;
        if (!form.reportValidity()) return;
        const button = form.querySelector('[type="submit"]');
        setButtonLoading(button, true, 'Gửi lại email');
        setStatus(document.getElementById('resend-verification-status'), 'Đang gửi yêu cầu…');
        try {
            const response = await window.GocDeskApi.request(getAuthEndpoint('verify-email/resend'), {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: form.elements.email.value.trim() }),
            });
            const payload = await readApiPayload(response);
            if (payload.error?.code === 'PUBLIC_REGISTRATION_DISABLED') applyRegistrationAvailability(false);
            if (!response.ok) throw new Error(payload.message || 'Chưa thể gửi yêu cầu. Vui lòng thử lại sau.');
            setStatus(document.getElementById('resend-verification-status'), payload.message || 'Nếu tài khoản đủ điều kiện, hướng dẫn xác minh đã được gửi.', 'success');
        } catch (error) {
            setStatus(document.getElementById('resend-verification-status'), error.message || 'Không thể kết nối dịch vụ email.', 'error');
        } finally {
            setButtonLoading(button, false, 'Gửi lại email');
            if (registrationEnabled === false) button.disabled = true;
        }
    });


    // ======================================================
    // 9. XỬ LÝ FORM QUÊN MẬT KHẨU
    // ======================================================

    document.getElementById('forgot-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        if (!form.reportValidity()) return;
        const button = form.querySelector('[type="submit"]');
        setButtonLoading(button, true, 'Gửi yêu cầu khôi phục');
        try {
            const response = await window.GocDeskApi.request(getAuthEndpoint('forgot-password'), {
                method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: form.elements.email.value.trim() }),
            });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Chưa thể gửi yêu cầu.');
            setStatus(document.getElementById('forgot-status'), payload.message || 'Nếu email hợp lệ, hướng dẫn sẽ được gửi.', 'success');
        } catch (error) { setStatus(document.getElementById('forgot-status'), error.message || 'Không thể kết nối máy chủ.', 'error'); }
        finally { setButtonLoading(button, false, 'Gửi yêu cầu khôi phục'); }
    });


    async function readApiPayload(response) {
        return window.GocDeskApi.json(response);
    }

    async function loadCurrentMember() {
        const response = await window.GocDeskApi.request(getAuthEndpoint('me'), { credentials: 'include' });
        const payload = await readApiPayload(response);
        if (response.status === 401) return null;
        if (!response.ok) {
            const error = new Error(payload.message || 'Không thể kiểm tra phiên đăng nhập.');
            error.status = response.status;
            throw error;
        }
        const user = payload.data?.user;
        if (!user) throw new Error('Máy chủ chưa trả về thông tin tài khoản hợp lệ.');
        return user;
    }

    function showMemberDashboard(user, message, scrollIntoView = false, preserveDashboardView = false) {
        if (!user) return;
        memberAuthenticated = true;
        authLayout.hidden = true;
        dashboard.hidden = false;
        if (!preserveDashboardView) showDashboardView('profile');

        const fullName = user.fullName || user.full_name || 'Thành viên Góc Desk';
        const userCard = dashboard.querySelector('.dashboard-user-card');
        if (userCard) {
            const name = userCard.querySelector('strong');
            const state = userCard.querySelector('span:not(.dashboard-avatar)');
            if (name) name.textContent = fullName;
            if (state) state.textContent = user.accountStatus === 'active' ? 'Đã đăng nhập · Đã xác minh' : 'Đã đăng nhập';
        }

        const profileValues = {
            'profile-name': fullName,
            'profile-email': user.email || '',
            'profile-phone': user.phone || '',
        };
        for (const [id, value] of Object.entries(profileValues)) {
            const input = document.getElementById(id);
            if (input) input.value = value;
        }

        const logoutButton = document.getElementById('logout-member');
        if (logoutButton) logoutButton.textContent = 'Đăng xuất';
        const sessionStatus = document.getElementById('session-status');
        if (sessionStatus) sessionStatus.hidden = true;
        const retryButton = document.getElementById('retry-session-check');
        if (retryButton) retryButton.hidden = true;
        setStatus(document.getElementById('profile-status'), message || `Xin chào ${fullName}. Bạn đang đăng nhập.`, 'success');
        initializeMemberTools();
        loadAddresses().catch((error) => setStatus(document.getElementById('address-status'), error.message, 'error'));
        loadLoyalty();
        loadOrders();
        const nextPage = new URL(window.location.href).searchParams.get('next');
        const guestCartMerge = ['review', 'setup-share'].includes(nextPage) ? null : window.GocDeskMemberCart?.mergeGuestCart(user);
        if (nextPage === 'checkout' && guestCartMerge) {
            guestCartMerge.then((result) => {
                if (result?.retainedCount) sessionStorage.setItem('gocdesk:cart-merge-notice', String(result.retainedCount));
                window.location.replace('checkout.html');
            }).catch((error) => {
                setStatus(document.getElementById('profile-status'), error.message || 'Chưa gộp được giỏ hàng.', 'error');
            });
        } else if (nextPage === 'studio' && guestCartMerge) {
            const setupId = new URL(window.location.href).searchParams.get('loadSetupId');
            if (/^[1-9][0-9]{0,19}$/.test(setupId || '')) {
                guestCartMerge.then(() => window.location.replace('setup-3d.html?loadSetupId=' + encodeURIComponent(setupId))).catch((error) => {
                    setStatus(document.getElementById('profile-status'), error.message || 'Chưa gộp được giỏ hàng.', 'error');
                });
            }
        } else if (nextPage === 'setup-share') {
            const publicId = new URL(window.location.href).searchParams.get('share');
            if (/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(publicId || '')) {
                window.location.replace('setup-3d.html?share=' + encodeURIComponent(publicId));
            }
        } else if (nextPage === 'review') {
            const productSlug = new URL(window.location.href).searchParams.get('productSlug');
            const orderItemId = new URL(window.location.href).searchParams.get('orderItemId');
            if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(productSlug || '')) {
                const query = new URLSearchParams({ orderItemId: /^[1-9][0-9]{0,19}$/.test(orderItemId || '') ? orderItemId : '' });
                const goToReview = () => window.location.replace(`product-detail.html?${query.toString()}#${encodeURIComponent(productSlug)}`);
                if (guestCartMerge) guestCartMerge.catch((error) => { setStatus(document.getElementById('profile-status'), error.message || 'Chưa gộp được giỏ hàng.', 'error'); });
                goToReview();
            } else guestCartMerge?.catch(() => {});
        } else {
            guestCartMerge?.catch((error) => {
                setStatus(document.getElementById('profile-status'), error.message || 'Chưa gộp được giỏ hàng.', 'error');
            });
        }
        if (scrollIntoView) dashboard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function initializeMemberTools() {
        const profile = document.querySelector('[data-account-panel="profile"]');
        if (!profile || document.getElementById('member-security-tools')) return;
        const tools = document.createElement('section'); tools.id = 'member-security-tools';
        const heading = document.createElement('h4'); heading.textContent = 'Bảo mật tài khoản'; tools.append(heading);
        const form = document.createElement('form'); form.className = 'dashboard-form'; form.innerHTML = '<label>Mật khẩu hiện tại<input name="currentPassword" type="password" autocomplete="current-password" required></label><label>Mật khẩu mới<input name="newPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label><label>Xác nhận mật khẩu mới<input name="confirmPassword" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></label><button type="submit" class="account-submit account-submit-small">Đổi mật khẩu</button><p class="form-status" role="status" aria-live="polite"></p>';
        form.addEventListener('submit', async (event) => {
            event.preventDefault(); if (!form.reportValidity()) return;
            if (form.elements.newPassword.value !== form.elements.confirmPassword.value) { setStatus(form.querySelector('.form-status'), 'Mật khẩu xác nhận chưa khớp.', 'error'); return; }
            const button = form.querySelector('button');
            try {
                const response = await window.GocDeskApi.request(getAuthEndpoint('password'), { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currentPassword: form.elements.currentPassword.value, newPassword: form.elements.newPassword.value }) });
                const payload = await readApiPayload(response); if (!response.ok) throw new Error(payload.message || 'Không thể cập nhật mật khẩu.');
                form.reset(); showGuest(payload.message || 'Mật khẩu đã đổi. Hãy đăng nhập lại.', 'success'); showAuthPanel('login');
            } catch (error) { setStatus(form.querySelector('.form-status'), error.message, 'error'); }
            finally { form.elements.currentPassword.value = ''; form.elements.newPassword.value = ''; form.elements.confirmPassword.value = ''; if (button) button.disabled = false; }
        });
        tools.append(form);
        const sessionTitle = document.createElement('h4'); sessionTitle.textContent = 'Phiên đăng nhập'; tools.append(sessionTitle);
        const logoutOthers = document.createElement('button'); logoutOthers.type = 'button'; logoutOthers.textContent = 'Đăng xuất thiết bị khác'; tools.append(logoutOthers);
        const list = document.createElement('div'); list.id = 'member-session-list'; tools.append(list);
        logoutOthers.addEventListener('click', async () => {
            try { const response = await window.GocDeskApi.request(getAuthEndpoint('sessions/logout-others'), { method: 'POST', credentials: 'include' }); const payload = await readApiPayload(response); if (!response.ok) throw new Error(payload.message || 'Không thể thu hồi phiên.'); await loadSessions(); }
            catch (error) { setStatus(document.getElementById('profile-status'), error.message, 'error'); }
        });
        profile.append(tools); loadSessions();
    }

    async function loadSessions() {
        const root = document.getElementById('member-session-list'); if (!root) return;
        try {
            const response = await window.GocDeskApi.request(getAuthEndpoint('sessions'), { credentials: 'include' }); const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể tải phiên đăng nhập.');
            root.replaceChildren();
            for (const session of payload.data.sessions || []) {
                const item = document.createElement('p'); item.textContent = `${session.browser} · ${session.operatingSystem}${session.isCurrent ? ' · Thiết bị này' : ''}`;
                if (!session.isCurrent) { const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Thu hồi'; button.addEventListener('click', async () => { try { const result = await window.GocDeskApi.request(getAuthEndpoint(`sessions/${encodeURIComponent(session.sessionId)}`), { method: 'DELETE', credentials: 'include' }); const body = await readApiPayload(result); if (!result.ok) throw new Error(body.message || 'Không thể thu hồi phiên.'); await loadSessions(); } catch (error) { setStatus(document.getElementById('profile-status'), error.message, 'error'); } }); item.append(button); }
                root.append(item);
            }
        } catch (error) { root.textContent = error.message; }
    }

    async function verifyEmailFromLink() {
        const pageUrl = new URL(window.location.href);
        const token = pageUrl.searchParams.get('token');
        if (!token) return false;

        showAuthPanel('login');
        const status = document.getElementById('login-status');
        setStatus(status, 'Đang xác minh email…');
        authStateRevision += 1;

        try {
            const response = await window.GocDeskApi.request(getAuthEndpoint('verify-email'), {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token }),
            });
            if (response.ok || response.status < 500) {
                pageUrl.searchParams.delete('token');
                window.history.replaceState(null, '', `${pageUrl.pathname}${pageUrl.search}${pageUrl.hash}`);
            }

            const payload = await readApiPayload(response);
            if (!response.ok) {
                const error = new Error(payload.message || 'Liên kết xác minh không hợp lệ hoặc đã hết hạn.');
                error.verificationFailed = response.status < 500;
                throw error;
            }

            const user = await loadCurrentMember();
            if (!user) throw new Error('Email đã được xác minh, nhưng chưa thể khôi phục phiên đăng nhập. Hãy đăng nhập lại.');
            showMemberDashboard(user, 'Email đã xác minh. Tài khoản đã kích hoạt và bạn đang đăng nhập.', true);
        } catch (error) {
            if (error.verificationFailed) {
                showAuthPanel('register');
                const resendForm = document.getElementById('resend-verification-form');
                if (resendForm) resendForm.hidden = false;
                setStatus(document.getElementById('register-status'), `${error.message} Nhập email bên dưới để yêu cầu gửi lại hướng dẫn xác minh.`, 'error');
                setStatus(status, '');
            } else {
                setStatus(status, error.message || 'Không thể kết nối máy chủ để xác minh email. Hãy thử lại khi kết nối ổn định.', 'error');
            }
        }
        return true;
    }

    async function initializeMemberSession() {
        if (sessionCheckInProgress) return;
        sessionCheckInProgress = true;
        const revision = authStateRevision;
        if (await handleInvitationOrPasswordReset()) { sessionCheckInProgress = false; return; }
        if (new URL(window.location.href).searchParams.has('token')) {
            try {
                await verifyEmailFromLink();
            } finally {
                sessionCheckInProgress = false;
            }
            return;
        }

        try {
            const user = await loadCurrentMember();
            if (revision !== authStateRevision) return;
            const adminHome = window.GDAdminAuth.homeFor(user?.role);
            if (adminHome) {
                window.location.replace(adminHome);
                return;
            }
            if (user) showMemberDashboard(user, `Xin chào ${user.fullName || 'thành viên'}. Phiên đăng nhập đã được khôi phục.`, false, memberAuthenticated);
            else showGuest();
        } catch (error) {
            if (revision !== authStateRevision) return;
            if (error.status === 401) showGuest();
            else showGuest('Không thể kiểm tra phiên đăng nhập do lỗi kết nối. Hiện chưa xác nhận trạng thái tài khoản; hãy thử lại.', 'error');
        } finally {
            sessionCheckInProgress = false;
        }
    }

    document.getElementById('retry-session-check')?.addEventListener('click', initializeMemberSession);
    window.addEventListener('pageshow', () => {
        if (memberAuthenticated) initializeMemberSession();
    });
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && memberAuthenticated) initializeMemberSession();
    });


    // ======================================================
    // 11. CHUYỂN MỤC SIDEBAR TRONG DASHBOARD
    // ======================================================

    dashboardTabs.forEach((tab) => {

        tab.addEventListener('click', () => {

            const target = tab.dataset.accountView;

            // Hiển thị nội dung tương ứng.
            showDashboardView(target);
            if (target === 'setups') loadSavedSetups();
            if (target === 'support') loadSupportConversations();
            if (target === 'favorites') loadFavorites();
            if (target === 'viewed') loadViewedProducts();
        });
    });


    // ======================================================
    // 12. ĐĂNG XUẤT MEMBER
    // ======================================================

    document.getElementById('logout-member')?.addEventListener(
        'click',
        async () => {

            if (memberAuthenticated) {
                const button = document.getElementById('logout-member');
                authStateRevision += 1;
                if (button) button.disabled = true;
                try {
                    const response = await window.GocDeskApi.request(getAuthEndpoint('logout'), {
                        method: 'POST',
                        credentials: 'include',
                    });
                    const payload = await readApiPayload(response);
                    if (!response.ok) throw new Error(payload.message || 'Không thể đăng xuất. Vui lòng thử lại.');

                    showGuest();
                    showAuthPanel('login');
                    setStatus(document.getElementById('login-status'), payload.message || 'Đăng xuất thành công.', 'success');
                    authLayout.scrollIntoView({ behavior: 'smooth', block: 'start' });
                } catch (error) {
                    setStatus(document.getElementById('profile-status'), error.message || 'Không thể kết nối máy chủ để đăng xuất.', 'error');
                } finally {
                    if (button) button.disabled = false;
                }
                return;
            }

            showGuest();
            showAuthPanel('login');

            // Cuộn về khu vực form.
            authLayout.scrollIntoView({
                behavior: 'smooth',
                block: 'start'
            });
        }
    );


    // ======================================================
    // 13. Hồ sơ, địa chỉ và Loyalty được đọc/ghi qua API có session.
    // ======================================================

    document.getElementById('profile-form')?.addEventListener(
        'submit',
        async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            if (!form.reportValidity()) return;
            const button = form.querySelector('[type="submit"]');
            setButtonLoading(button, true, 'Lưu thay đổi');
            try {
                const response = await window.GocDeskApi.request(getApiEndpoint('users/me'), { method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fullName: form.elements.name.value.trim(), phone: form.elements.phone.value.trim() }) });
                const payload = await readApiPayload(response);
                if (!response.ok) throw new Error(payload.message || 'Không thể cập nhật hồ sơ.');
                showMemberDashboard(payload.data.user, 'Hồ sơ đã được cập nhật.', false, true);
            } catch (error) { setStatus(document.getElementById('profile-status'), error.message || 'Không thể kết nối máy chủ.', 'error'); }
            finally { setButtonLoading(button, false, 'Lưu thay đổi'); }
        }
    );


    // ======================================================
    // 14. ĐỊA CHỈ CHƯA CÓ API LƯU TRỮ
    // ======================================================

    document.getElementById('address-form')?.addEventListener(
        'submit',
        async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            if (!form.reportValidity()) return;
            const addressId = form.dataset.addressId;
            const address = { recipientName: document.getElementById('address-recipient').value.trim(), phone: document.getElementById('address-phone').value.trim(), addressLine: document.getElementById('address-detail').value.trim(), ward: document.getElementById('address-ward').value.trim() || null, province: document.getElementById('address-province').value.trim(), isDefault: document.getElementById('address-default').checked };
            const button = form.querySelector('[type="submit"]');
            setButtonLoading(button, true, addressId ? 'Cập nhật địa chỉ' : 'Lưu địa chỉ');
            try {
                const response = await window.GocDeskApi.request(getApiEndpoint(`users/me/addresses${addressId ? `/${encodeURIComponent(addressId)}` : ''}`), { method: addressId ? 'PATCH' : 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(address) });
                const payload = await readApiPayload(response);
                if (!response.ok) throw new Error(payload.message || 'Không thể lưu địa chỉ.');
                form.reset(); delete form.dataset.addressId;
                document.getElementById('address-cancel-edit').hidden = true;
                setStatus(document.getElementById('address-status'), 'Địa chỉ đã được lưu.', 'success');
                await loadAddresses();
            } catch (error) { setStatus(document.getElementById('address-status'), error.message || 'Không thể kết nối máy chủ.', 'error'); }
            finally { setButtonLoading(button, false, form.dataset.addressId ? 'Cập nhật địa chỉ' : 'Lưu địa chỉ'); }
        }
    );

    async function loadAddresses() {
        const response = await window.GocDeskApi.request(getApiEndpoint('users/me/addresses'), { credentials: 'include' });
        const payload = await readApiPayload(response);
        if (!response.ok) throw new Error(payload.message || 'Không thể tải địa chỉ.');
        const root = document.getElementById('address-list');
        root.replaceChildren();
        for (const item of payload.data?.addresses || []) {
            const card = document.createElement('article');
            const text = document.createElement('p');
            text.textContent = `${item.recipientName} · ${item.phone} · ${item.addressLine}, ${[item.ward, item.province].filter(Boolean).join(', ')}${item.isDefault ? ' · Mặc định' : ''}`;
            const edit = document.createElement('button'); edit.type = 'button'; edit.textContent = 'Sửa';
            edit.addEventListener('click', () => {
                document.getElementById('address-recipient').value = item.recipientName;
                document.getElementById('address-phone').value = item.phone;
                document.getElementById('address-detail').value = item.addressLine;
                document.getElementById('address-ward').value = item.ward || '';
                document.getElementById('address-province').value = item.province;
                document.getElementById('address-default').checked = item.isDefault;
                document.getElementById('address-form').dataset.addressId = item.id;
                document.getElementById('address-cancel-edit').hidden = false;
            });
            const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Xóa';
            remove.addEventListener('click', async () => {
                if (!window.confirm('Xóa địa chỉ này?')) return;
                try { const result = await window.GocDeskApi.request(getApiEndpoint(`users/me/addresses/${encodeURIComponent(item.id)}`), { method: 'DELETE', credentials: 'include' }); const body = await readApiPayload(result); if (!result.ok) throw new Error(body.message || 'Không thể xóa địa chỉ.'); await loadAddresses(); }
                catch (error) { setStatus(document.getElementById('address-status'), error.message, 'error'); }
            });
            card.append(text, edit, remove); root.append(card);
        }
    }

    document.getElementById('address-cancel-edit')?.addEventListener('click', () => {
        const form = document.getElementById('address-form'); form.reset(); delete form.dataset.addressId;
        document.getElementById('address-cancel-edit').hidden = true;
    });

    async function loadLoyalty() {
        try {
            const [overviewResponse, rewardResponse, transactionResponse, redemptionResponse, voucherResponse] = await Promise.all([
                window.GocDeskApi.request(getApiEndpoint('loyalty/me'), { credentials: 'include' }),
                window.GocDeskApi.request(getApiEndpoint('loyalty/rewards'), { credentials: 'include' }),
                window.GocDeskApi.request(getApiEndpoint('loyalty/transactions'), { credentials: 'include' }),
                window.GocDeskApi.request(getApiEndpoint('loyalty/redemptions'), { credentials: 'include' }),
                window.GocDeskApi.request(getApiEndpoint('loyalty/vouchers'), { credentials: 'include' }),
            ]);
            const [overview, rewards, transactions, redemptions, vouchers] = await Promise.all([readApiPayload(overviewResponse), readApiPayload(rewardResponse), readApiPayload(transactionResponse), readApiPayload(redemptionResponse), readApiPayload(voucherResponse)]);
            if (!overviewResponse.ok || !rewardResponse.ok || !transactionResponse.ok || !redemptionResponse.ok || !voucherResponse.ok) throw new Error('Không thể tải thông tin điểm thưởng.');
            const memberOverview = overview.data?.overview;
            if (!memberOverview) throw new Error('Không thể tải thông tin thành viên.');
            document.getElementById('loyalty-balance').textContent = `${memberOverview.pointsBalance} điểm`;
            document.getElementById('loyalty-tier').textContent = memberOverview.tier?.name || 'Chưa có hạng thành viên';
            const voucherRoot = document.getElementById('loyalty-vouchers');
            voucherRoot.replaceChildren();
            const ownedVouchers = vouchers.data?.vouchers || [];
            if (!ownedVouchers.length) voucherRoot.textContent = 'Bạn chưa có voucher khả dụng.';
            for (const voucher of ownedVouchers) {
                const card = document.createElement('article'); card.className = 'loyalty-voucher-card';
                const title = document.createElement('strong'); title.textContent = voucher.name;
                const code = document.createElement('code'); code.textContent = voucher.code;
                const details = document.createElement('p');
                const discount = voucher.discountType === 'percent'
                    ? String(Number(voucher.discountValue)).replace(/\.0+$/, '') + '%'
                    : BigInt(String(voucher.discountValue).split('.')[0]).toLocaleString('vi-VN') + ' ₫';
                details.textContent = `Giảm ${discount} cho đơn từ ${BigInt(String(voucher.minimumOrderAmount).split('.')[0]).toLocaleString('vi-VN')} ₫ · Hạn ${new Date(voucher.expiresAt).toLocaleDateString('vi-VN')}`;
                const copy = document.createElement('button'); copy.type = 'button'; copy.textContent = 'Sao chép mã';
                copy.addEventListener('click', async () => {
                    try { await navigator.clipboard.writeText(voucher.code); setStatus(document.getElementById('profile-status'), 'Đã sao chép mã ' + voucher.code + '.', 'success'); }
                    catch { setStatus(document.getElementById('profile-status'), 'Không sao chép tự động được. Mã voucher: ' + voucher.code, 'error'); }
                });
                const use = document.createElement('a'); use.href = 'cart.html?voucher=' + encodeURIComponent(voucher.code); use.textContent = 'Dùng voucher trong giỏ hàng';
                card.append(title, code, details, copy, use); voucherRoot.append(card);
            }
            const rewardRoot = document.getElementById('loyalty-rewards'); rewardRoot.replaceChildren();
            const rewardsList = rewards.data.rewards || [];
            if (!rewardsList.length) rewardRoot.textContent = 'Hiện chưa có phần thưởng nào.';
            for (const reward of rewardsList) {
                const row = document.createElement('p'); row.textContent = `${reward.name} · ${reward.pointsCost} điểm `;
                const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Đổi';
                button.addEventListener('click', async () => {
                    try {
                        const response = await window.GocDeskApi.request(getApiEndpoint('loyalty/redeem'), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rewardId: reward.id }) });
                        const payload = await readApiPayload(response);
                        if (!response.ok) throw new Error(payload.message || 'Không thể đổi thưởng.');
                        const voucherCode = payload.data?.redemption?.voucherCode;
                        await loadLoyalty();
                        if (voucherCode) {
                            const message = 'Đã đổi thành công. Mã voucher: ' + voucherCode;
                            const notice = document.createElement('p'); notice.className = 'loyalty-voucher-code'; notice.textContent = message;
                            document.getElementById('loyalty-rewards').prepend(notice);
                            setStatus(document.getElementById('profile-status'), message, 'success');
                        }
                    }
                    catch (error) { setStatus(document.getElementById('profile-status'), error.message, 'error'); }
                }); row.append(button); rewardRoot.append(row);
            }
            const history = document.getElementById('loyalty-history'); history.replaceChildren();
            const transactionLabels = { earn: 'Tích điểm đơn hàng', review_bonus: 'Thưởng đánh giá', redeem: 'Đổi thưởng', refund: 'Hoàn điểm', adjustment: 'Điều chỉnh điểm' };
            for (const item of transactions.data.transactions || []) { const row = document.createElement('p'); row.textContent = `${transactionLabels[item.type] || item.type}: ${item.pointsDelta} điểm${item.description ? ` · ${item.description}` : ''}`; history.append(row); }
            if (!(transactions.data.transactions || []).length) history.textContent = 'Chưa có giao dịch điểm.';
            for (const item of redemptions.data.redemptions || []) {
                const row = document.createElement('p');
                row.textContent = `Đổi ${item.rewardName}: ${item.pointsSpent} điểm · ${item.status}${item.voucherCode ? ` · Mã voucher: ${item.voucherCode}` : ''}`;
                history.append(row);
            }
        } catch (error) { document.getElementById('loyalty-balance').textContent = 'Chưa tải được'; document.getElementById('loyalty-tier').textContent = error.message; }
    }

    async function loadSavedSetups() {
        const panel = document.querySelector('[data-account-panel="setups"]');
        if (!panel) return;
        try {
            const response = await window.GocDeskApi.request(getApiEndpoint('studio/setups'), { cache: 'no-store' });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể tải bộ setup đã lưu.');
            const setups = payload.data?.setups || [];
            const root = panel.querySelector('.account-empty-state, .saved-setup-list') || document.createElement('div');
            root.replaceChildren();
            if (!setups.length) {
                root.className = 'account-empty-state';
                const title = document.createElement('h4'); title.textContent = 'Chưa có bộ setup';
                const text = document.createElement('p'); text.textContent = 'Lưu bố cục từ Studio để mở lại trên tài khoản của bạn.';
                const link = document.createElement('a'); link.href = 'setup-3d.html'; link.className = 'account-inline-link'; link.textContent = 'Bắt đầu thiết kế 3D ↗';
                root.append(title, text, link);
            } else {
                root.className = 'saved-setup-list';
                for (const setup of setups) {
                    const card = document.createElement('article'); card.className = 'account-order-card';
                    const title = document.createElement('h4'); title.textContent = setup.name;
                    const description = document.createElement('p'); description.textContent = setup.roomName + ' · ' + setup.itemCount + ' sản phẩm';
                    const link = document.createElement('a'); link.href = 'setup-3d.html?loadSetupId=' + encodeURIComponent(setup.id); link.className = 'account-inline-link'; link.textContent = 'Mở trong Studio ↗';
                    card.append(title, description, link); root.append(card);
                }
            }
            if (!root.isConnected) panel.append(root);
        } catch (error) {
            const status = panel.querySelector('.view-heading');
            if (status) { const note = document.createElement('p'); note.className = 'form-status is-error'; note.textContent = error.message || 'Không thể tải bộ setup.'; status.after(note); }
        }
    }

    function renderAccountProducts(root, products, { favorites = false } = {}) {
        root.replaceChildren();
        if (!products.length) {
            const empty = document.createElement('p');
            empty.className = 'account-product-empty';
            empty.textContent = favorites ? 'Bạn chưa lưu sản phẩm yêu thích.' : 'Chưa có sản phẩm đã xem trong tài khoản.';
            root.append(empty);
            return;
        }
        for (const product of products) {
            const card = document.createElement('article'); card.className = 'account-product-card';
            const link = document.createElement('a'); link.href = 'product-detail.html#' + encodeURIComponent(product.slug);
            const image = document.createElement('img'); image.src = product.imageUrl || 'images/setup-3d-fallback.svg'; image.alt = ''; image.loading = 'lazy';
            const copy = document.createElement('span'); copy.className = 'account-product-copy';
            const title = document.createElement('strong'); title.textContent = product.name;
            const description = document.createElement('small'); description.textContent = product.shortDescription || 'Xem thông tin sản phẩm';
            const price = document.createElement('span'); price.textContent = product.effectivePrice == null ? 'Giá chưa có' : new Intl.NumberFormat('vi-VN').format(Number(product.effectivePrice)) + ' ₫';
            copy.append(title, description, price); link.append(image, copy); card.append(link);
            if (favorites) {
                const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'account-text-button';
                remove.dataset.favoriteRemove = product.slug; remove.textContent = 'Bỏ yêu thích'; card.append(remove);
            }
            root.append(card);
        }
    }

    async function loadFavorites() {
        const root = document.getElementById('favorite-products');
        const status = document.getElementById('favorites-status');
        if (!root || !status) return;
        setStatus(status, 'Đang tải danh sách yêu thích…');
        try {
            const response = await window.GocDeskApi.request(getApiEndpoint('users/me/favorites'), { cache: 'no-store' });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể tải danh sách yêu thích.');
            const products = payload.data?.favorites || [];
            renderAccountProducts(root, products, { favorites: true });
            setStatus(status, products.length ? `Đã tải ${products.length} sản phẩm yêu thích.` : '');
        } catch (error) { root.replaceChildren(); setStatus(status, error.message || 'Không thể tải danh sách yêu thích.', 'error'); }
    }

    async function loadViewedProducts() {
        const root = document.getElementById('viewed-products');
        const status = document.getElementById('viewed-products-status');
        if (!root || !status) return;
        setStatus(status, 'Đang tải sản phẩm đã xem…');
        try {
            const response = await window.GocDeskApi.request(getApiEndpoint('users/me/viewed-products'), { cache: 'no-store' });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể tải lịch sử xem.');
            const products = payload.data?.products || [];
            renderAccountProducts(root, products);
            setStatus(status, products.length ? `Đã tải ${products.length} sản phẩm đã xem.` : '');
        } catch (error) { root.replaceChildren(); setStatus(status, error.message || 'Không thể tải lịch sử xem.', 'error'); }
    }

    document.getElementById('favorite-products')?.addEventListener('click', async (event) => {
        const button = event.target.closest('[data-favorite-remove]');
        if (!button) return;
        button.disabled = true;
        try {
            const response = await window.GocDeskApi.request(getApiEndpoint('users/me/favorites/' + encodeURIComponent(button.dataset.favoriteRemove)), { method: 'DELETE' });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể bỏ sản phẩm khỏi yêu thích.');
            await loadFavorites();
        } catch (error) { button.disabled = false; setStatus(document.getElementById('favorites-status'), error.message, 'error'); }
    });

    document.getElementById('viewed-products-clear')?.addEventListener('click', async (event) => {
        const button = event.currentTarget; button.disabled = true;
        try {
            const response = await window.GocDeskApi.request(getApiEndpoint('users/me/viewed-products'), { method: 'DELETE' });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể xóa lịch sử xem.');
            await loadViewedProducts();
        } catch (error) { setStatus(document.getElementById('viewed-products-status'), error.message, 'error'); }
        finally { button.disabled = false; }
    });

    let activeSupportConversationId = null;
    let pendingSupportCreate = { body: '', key: '' };
    let pendingSupportReply = { body: '', key: '' };
    let supportConversations = [];
    let supportThreadBeforeId = null;
    let supportThreadHasOlder = false;
    let supportListHasMore = false;

    function supportIdBefore(left, right) {
        try { return BigInt(left) < BigInt(right); } catch { return String(left) < String(right); }
    }

    function createRequestKey() {
        return window.crypto?.randomUUID ? window.crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
    }

    async function loadSupportThread(conversationId, { older = false, polling = false } = {}) {
        const thread = document.getElementById('support-thread');
        const heading = document.getElementById('support-thread-title');
        const replyForm = document.getElementById('support-reply-form');
        if (!thread || !heading || !replyForm) return;
        try {
            const nearBottom = thread.scrollHeight - thread.scrollTop - thread.clientHeight < 48;
            const oldHeight = thread.scrollHeight;
            const oldTop = thread.scrollTop;
            const query = new URLSearchParams({ limit: '50' });
            if (older && supportThreadBeforeId) query.set('beforeId', supportThreadBeforeId);
            const response = await window.GocDeskApi.request(getApiEndpoint('support/conversations/' + encodeURIComponent(conversationId) + '/messages?' + query), { cache: 'no-store' });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể tải tin nhắn.');
            const data = payload.data;
            activeSupportConversationId = data.conversation.id;
            heading.textContent = data.conversation.subject + (data.conversation.status === 'closed' ? ' · Đã đóng' : '');
            const fragment = document.createDocumentFragment();
            for (const message of data.messages || []) {
                const article = document.createElement('article'); article.className = 'support-message' + (message.senderRole === 'member' ? ' is-member' : ' is-staff');
                const meta = document.createElement('strong'); meta.textContent = (message.senderRole === 'member' ? 'Bạn' : message.senderName || 'Nhân viên') + ' · ' + new Date(message.createdAt).toLocaleString('vi-VN');
                const body = document.createElement('p'); body.textContent = message.body;
                article.dataset.messageId = message.id;
                article.append(meta, body); fragment.append(article);
            }
            if (older) thread.prepend(fragment);
            else thread.replaceChildren(fragment);
            supportThreadBeforeId = data.beforeId;
            supportThreadHasOlder = Boolean(data.hasOlder);
            const olderButton = document.getElementById('support-thread-older');
            if (olderButton) olderButton.hidden = !supportThreadHasOlder;
            if (older) thread.scrollTop = oldTop + thread.scrollHeight - oldHeight;
            else if (!polling || nearBottom) thread.scrollTop = thread.scrollHeight;
            replyForm.hidden = data.conversation.status !== 'open';
        } catch (error) {
            setStatus(document.getElementById('support-status'), error.message || 'Không thể tải tin nhắn.', 'error');
        }
    }

    async function loadSupportConversations({ append = false, polling = false } = {}) {
        const list = document.getElementById('support-conversations');
        if (!list) return;
        try {
            const query = new URLSearchParams({ limit: '50' });
            if (append && supportConversations.length) query.set('beforeId', supportConversations[supportConversations.length - 1].id);
            const response = await window.GocDeskApi.request(getApiEndpoint('support/conversations?' + query), { cache: 'no-store' });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể tải yêu cầu hỗ trợ.');
            const batch = payload.data?.conversations || [];
            if (append) {
                const seen = new Set(supportConversations.map((item) => item.id));
                supportConversations.push(...batch.filter((item) => !seen.has(item.id)));
            } else {
                const previous = supportConversations;
                const oldestNew = batch.at(-1)?.id;
                const older = oldestNew ? previous.filter((item) => supportIdBefore(item.id, oldestNew)) : previous;
                const seen = new Set(batch.map((item) => item.id));
                supportConversations = batch.concat(older.filter((item) => !seen.has(item.id)));
            }
            supportListHasMore = batch.length === 50;
            const moreButton = document.getElementById('support-conversations-more');
            if (moreButton) moreButton.hidden = !supportListHasMore;
            list.replaceChildren();
            if (!supportConversations.length) { const empty = document.createElement('p'); empty.textContent = 'Chưa có cuộc hội thoại.'; list.append(empty); return; }
            for (const item of supportConversations) {
                const button = document.createElement('button'); button.type = 'button'; button.dataset.conversationId = item.id;
                button.className = 'support-conversation-choice' + (item.id === activeSupportConversationId ? ' is-active' : '');
                const subject = document.createElement('strong'); subject.textContent = item.subject;
                const message = document.createElement('span'); message.textContent = item.lastMessage || '';
                const state = document.createElement('small'); state.textContent = (item.status === 'open' ? 'Đang mở' : 'Đã đóng') + (item.unreadCount ? ` · ${item.unreadCount} tin mới` : '') + (item.assignedToUserId ? ' · Đã giao nhân viên' : '');
                button.append(subject, message, state); list.append(button);
            }
            if (activeSupportConversationId) await loadSupportThread(activeSupportConversationId, { polling });
        } catch (error) { list.replaceChildren(); const note = document.createElement('p'); note.textContent = error.message || 'Không thể tải yêu cầu hỗ trợ.'; list.append(note); }
    }

    document.getElementById('support-conversations')?.addEventListener('click', (event) => {
        const choice = event.target.closest('[data-conversation-id]');
        if (choice) { supportThreadBeforeId = null; loadSupportThread(choice.dataset.conversationId); }
    });

    document.getElementById('support-conversations-more')?.addEventListener('click', () => {
        if (supportListHasMore) loadSupportConversations({ append: true });
    });

    document.getElementById('support-thread-older')?.addEventListener('click', async (event) => {
        const button = event.currentTarget;
        if (!activeSupportConversationId || !supportThreadHasOlder) return;
        button.disabled = true;
        await loadSupportThread(activeSupportConversationId, { older: true });
        button.disabled = false;
    });

    document.getElementById('support-new-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        if (!form.reportValidity()) return;
        const submit = form.querySelector('[type="submit"]'); submit.disabled = true;
        const subject = form.elements.subject.value;
        const body = form.elements.body.value;
        const signature = JSON.stringify({ subject, body });
        if (pendingSupportCreate.body !== signature) pendingSupportCreate = { body: signature, key: createRequestKey() };
        try {
            const response = await window.GocDeskApi.request(getApiEndpoint('support/conversations'), {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ subject, body, idempotencyKey: pendingSupportCreate.key }),
            });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể gửi yêu cầu.');
            activeSupportConversationId = payload.data.conversation.id;
            form.reset(); pendingSupportCreate = { body: '', key: '' }; setStatus(document.getElementById('support-status'), 'Đã gửi yêu cầu cho nhân viên hỗ trợ.', 'success');
            await loadSupportConversations(); await loadSupportThread(activeSupportConversationId);
        } catch (error) { setStatus(document.getElementById('support-status'), error.message || 'Không thể gửi yêu cầu.', 'error'); }
        finally { submit.disabled = false; }
    });

    document.getElementById('support-reply-form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        if (!activeSupportConversationId || !form.reportValidity()) return;
        const submit = form.querySelector('[type="submit"]'); submit.disabled = true;
        const body = form.elements.body.value;
        if (pendingSupportReply.body !== body) pendingSupportReply = { body, key: createRequestKey() };
        try {
            const response = await window.GocDeskApi.request(getApiEndpoint('support/conversations/' + encodeURIComponent(activeSupportConversationId) + '/messages'), {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body, idempotencyKey: pendingSupportReply.key }),
            });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể gửi tin nhắn.');
            form.reset(); pendingSupportReply = { body: '', key: '' }; setStatus(document.getElementById('support-reply-status'), 'Đã gửi tin nhắn.', 'success');
            await loadSupportConversations(); await loadSupportThread(activeSupportConversationId);
        } catch (error) { setStatus(document.getElementById('support-reply-status'), error.message || 'Không thể gửi tin nhắn.', 'error'); }
        finally { submit.disabled = false; }
    });

    window.setInterval(() => {
        const panel = document.querySelector('[data-account-panel="support"]');
        if (!document.hidden && memberAuthenticated && panel && !panel.hidden) loadSupportConversations({ polling: true });
    }, 5000);

    async function loadOrders() {
        const panel = document.querySelector('[data-account-panel="orders"]');
        const root = panel?.querySelector('.account-empty-state, .account-order-list');
        if (!root) return;
        try {
            const response = await window.GocDeskApi.request(getApiEndpoint('orders'), { cache: 'no-store' });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.message || 'Không thể tải đơn hàng.');
            const orders = payload.data?.orders || [];
            root.replaceChildren();
            if (!orders.length) {
                root.className = 'account-empty-state';
                const title = document.createElement('h4'); title.textContent = 'Chưa có đơn hàng';
                const text = document.createElement('p'); text.textContent = 'Đơn đặt hàng COD của bạn sẽ xuất hiện tại đây.';
                const link = document.createElement('a'); link.href = 'products.html'; link.className = 'account-inline-link'; link.textContent = 'Khám phá sản phẩm ↗';
                root.append(title, text, link);
                return;
            }
            root.className = 'account-order-list';
            const cancellable = new Set(['pending_confirmation']);
            const statusLabels = {
                pending_confirmation: 'Chờ xác nhận',
                confirmed: 'Đã xác nhận',
                preparing: 'Đang chuẩn bị',
                shipped: 'Đang giao',
                delivered: 'Đã giao',
                cancelled: 'Đã hủy',
            };
            for (const order of orders) {
                const card = document.createElement('article'); card.className = 'account-order-card';
                const title = document.createElement('h4'); title.textContent = 'Đơn ' + order.orderNumber;
                const status = document.createElement('p'); status.textContent = 'Trạng thái: ' + (statusLabels[order.status] || 'Đang cập nhật');
                const total = document.createElement('p'); total.textContent = 'Tổng tiền: ' + formatVnd(order.totalAmount);
                const summary = document.createElement('p');
                summary.textContent = (order.items || []).map((item) => item.productName + ' × ' + item.quantity).join(', ');
                card.append(title, status, total, summary);
                if (order.status === 'delivered') {
                    const reviewItems = (order.items || []).filter((item) => item.productSlug);
                    for (const item of reviewItems) {
                        const reviewLine = document.createElement('p');
                        if (item.reviewStatus === 'approved') {
                            reviewLine.textContent = `✓ Bạn đã đánh giá ${item.productName}.`;
                        } else if (item.reviewStatus === 'pending') {
                            reviewLine.textContent = `Đánh giá ${item.productName} đang chờ duyệt.`;
                        } else {
                            const link = document.createElement('a');
                            link.className = 'account-inline-link';
                            const params = new URLSearchParams({ orderItemId: item.id });
                            link.href = `product-detail.html?${params.toString()}#${encodeURIComponent(item.productSlug)}`;
                            link.textContent = item.reviewStatus === 'rejected'
                                ? `Gửi lại đánh giá ${item.productName}`
                                : `Đánh giá ${item.productName}${item.reviewBonusPoints > 0 ? ` · nhận ${item.reviewBonusPoints} điểm khi được duyệt` : ''}`;
                            reviewLine.append(link);
                            if (item.reviewStatus === 'rejected' && item.reviewRejectionReason) {
                                const reason = document.createElement('small');
                                reason.textContent = ` Lý do: ${item.reviewRejectionReason}`;
                                reviewLine.append(reason);
                            }
                        }
                        card.append(reviewLine);
                    }
                }
                if (cancellable.has(order.status)) {
                    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Hủy đơn';
                    const cancelStatus = document.createElement('p'); cancelStatus.className = 'form-status'; cancelStatus.setAttribute('role', 'status'); cancelStatus.setAttribute('aria-live', 'polite');
                    cancel.addEventListener('click', async () => {
                        cancel.disabled = true;
                        setStatus(cancelStatus, '');
                        try {
                            const result = await window.GocDeskApi.request(getApiEndpoint('orders/' + encodeURIComponent(order.id) + '/cancel'), { method: 'POST' });
                            const body = await readApiPayload(result);
                            if (!result.ok) throw new Error(body.message || 'Không thể hủy đơn.');
                            await loadOrders();
                        } catch (error) {
                            cancel.disabled = false;
                            setStatus(cancelStatus, error.message || 'Không thể hủy đơn.', 'error');
                        }
                    });
                    card.append(cancel, cancelStatus);
                }
                root.append(card);
            }
        } catch (error) {
            root.replaceChildren();
            const note = document.createElement('p'); note.className = 'form-status is-error'; note.textContent = error.message || 'Không thể tải đơn hàng.';
            root.append(note);
        }
    }

    function formatVnd(value) {
        const amount = String(value ?? '').replace(/\.0+$/, '').replace(/\.\d+$/, '');
        if (!/^\d+$/.test(amount)) return String(value ?? '') + ' ₫';
        return BigInt(amount).toLocaleString('vi-VN') + ' ₫';
    }

    const authRoute = window.location.hash.slice(1);
    if (['admin', 'login', 'register'].includes(authRoute)) showAuthPanel(authRoute);
    loadRegistrationAvailability();
    initializeMemberSession();
})();
