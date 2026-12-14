/* =========================================================
   GÓC DESK — LAYOUT CHUNG (HEADER + FOOTER)
   1. Markup header/footer
   2. Render vào slot
   3. Active navigation
   4. Khởi tạo

   Cách dùng trong mỗi trang (script KHÔNG defer, đặt ngay sau slot header
   để header có mặt trước khi trình duyệt vẽ trang):

       <div id="site-header-slot"></div>
       <script src="js/layout.js"></script>
       <main id="...">...</main>
       <div id="site-footer-slot"></div>

   Không dùng fetch nên chạy được cả khi mở file trực tiếp (file://).
   Thanh thông báo nằm trên cùng trong header dùng chung.
   ========================================================= */

(() => {
    "use strict";

    /* 1. MARKUP */

    const headerMarkup = () => `
<header class="site-header site-shell-header home-site-header">
    <aside class="site-announcement" aria-label="Thông điệp từ Góc Desk">
        <p class="site-announcement-message" aria-live="off">
            <span class="site-announcement-copy">Một góc nhỏ, nhiều niềm vui · Chọn món đồ hợp với góc của bạn</span>
        </p>
    </aside>
    <div class="container">
        <div class="header-top">
            <a href="index.html" class="brand-logo" aria-label="Góc Desk — Trang chủ">
                <img class="brand-art"
                     src="images/logo1.png"
                     width="1632"
                     height="964"
                     alt="Góc Desk — Góc nhỏ, cảm hứng lớn">
            </a>

            <form class="search-bar" role="search" action="products.html">
                <input type="search"
                       name="q"
                       placeholder="Tìm bàn phím, đèn bàn, giá đỡ..."
                       aria-label="Tìm kiếm sản phẩm">
                <button type="submit" aria-label="Tìm kiếm">
                    <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="10.5" cy="10.5" r="6.5"/>
                        <path d="m16 16 4.5 4.5"/>
                    </svg>
                </button>
            </form>

            <div class="header-icons">
                <a href="cart.html" class="icon-btn" title="Giỏ hàng" aria-label="Giỏ hàng">
                    <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M2 3h3l3 12h11l3-9H6"/>
                        <circle cx="9" cy="20" r="1"/>
                        <circle cx="18" cy="20" r="1"/>
                    </svg>
                </a>
                <a href="account.html" class="icon-btn" title="Tài khoản" aria-label="Tài khoản">
                    <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="12" cy="7" r="4"/>
                        <path d="M4 21v-2a8 8 0 0 1 16 0v2Z"/>
                    </svg>
                </a>
            </div>
        </div>

        <nav class="main-nav" id="site-primary-nav" aria-label="Menu điều hướng chính">
            <ul class="nav-list">
                <li><a href="index.html">Trang chủ</a></li>
                <li><a href="products.html">Sản phẩm</a></li>
                <li><a href="points.html">Tích điểm</a></li>
                <li><a href="warranty.html">Bảo hành</a></li>
                <li><a href="news.html">Tin tức</a></li>
                <li><a href="setup-3d.html">Thiết kế 3D</a></li>
            </ul>
        </nav>
    </div>
</header>`;

    const footerMarkup = (backToTopHref) => `
<footer class="site-footer site-shell-footer home-footer" id="site-footer">
    <div class="container">
        <div class="home-footer-grid">

            <div class="home-footer-brand">
                <a class="footer-wordmark" href="index.html" aria-label="Góc Desk — Trang chủ">
                    Góc Desk<span aria-hidden="true">.</span>
                </a>
                <p class="home-footer-tagline">Góc nhỏ, cảm hứng lớn.</p>
                <p>
                    Phụ kiện nhỏ cho góc học tập và làm việc đầy cảm hứng.
                    Chọn vừa nhu cầu, sắp xếp theo cách của bạn.
                </p>
                <a class="home-footer-email" href="mailto:hello@gocdesk.vn">hello@gocdesk.vn</a>
            </div>

            <div class="footer-col">
                <h3>Khám phá</h3>
                <ul>
                    <li><a href="products.html">Tất cả sản phẩm</a></li>
                    <li><a href="index.html#shop-categories">Danh mục sản phẩm</a></li>
                    <li><a href="setup-3d.html">Thiết kế góc 3D</a></li>
                    <li><a href="news.html">Góc cảm hứng</a></li>
                </ul>
            </div>

            <div class="footer-col">
                <h3>Đồng hành cùng bạn</h3>
                <ul>
                    <li><a href="warranty.html">Đổi trả &amp; bảo hành</a></li>
                    <li><a href="warranty.html#warranty-request">Liên hệ hỗ trợ</a></li>
                    <li><a href="index.html#faq">Câu hỏi thường gặp</a></li>
                    <li><a href="points.html">Tích điểm thành viên</a></li>
                </ul>
            </div>

            <div class="home-footer-newsletter">
                <h3>Một chút cảm hứng mỗi tuần</h3>
                <p>
                    Để lại email để nhận thông tin sản phẩm mới
                    và những ý tưởng dành cho góc riêng.
                </p>
                <form class="newsletter-form" id="newsletter-form">
                    <label class="newsletter-label" for="newsletter-email">Email của bạn</label>
                    <div class="newsletter-input">
                        <input id="newsletter-email"
                               type="email"
                               name="email"
                               placeholder="Nhập email của bạn"
                               autocomplete="email"
                               maxlength="254"
                               required
                               aria-describedby="newsletter-status newsletter-consent">
                        <button class="newsletter-submit"
                                type="submit"
                                aria-label="Đăng ký nhận tin">
                            <svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M4 12h15m-6-6 6 6-6 6"/>
                            </svg>
                        </button>
                    </div>
                    <label class="newsletter-consent" id="newsletter-consent">
                        <input type="checkbox" name="consent" required>
                        <span>Tôi đồng ý nhận email từ Góc Desk và có thể hủy đăng ký bất cứ lúc nào.</span>
                    </label>
                    <p class="newsletter-status" id="newsletter-status" role="status" aria-live="polite">Bạn sẽ nhận email để xác nhận đăng ký.</p>
                </form>
                <p class="home-footer-social">Facebook · Instagram · TikTok</p>
            </div>

        </div>

        <div class="footer-bottom">
            <p>&copy; 2026 Góc Desk. Góc nhỏ, cảm hứng lớn.</p>
            <div class="footer-bottom-links">
                <span>Được chăm chút cho từng góc nhỏ.</span>
                <a href="${backToTopHref}" aria-label="Về đầu trang">
                    Về đầu trang <span aria-hidden="true">↑</span>
                </a>
            </div>
        </div>
    </div>
</footer>

`;

    /* 2. RENDER — thay slot bằng markup để DOM giống header/footer viết tay
       (header sticky cần nằm trực tiếp trong <body>). */

    function replaceSlot(selector, markup) {
        const slot = document.querySelector(selector);
        if (!slot) return false;

        slot.insertAdjacentHTML("beforebegin", markup);
        slot.remove();
        return true;
    }

    function renderHeader() {
        return replaceSlot("#site-header-slot", headerMarkup());
    }

    function initializeAnnouncement() {
        const announcement = document.querySelector(".site-shell-header > .site-announcement");
        const messageElement = announcement?.querySelector(".site-announcement-copy");
        if (!announcement || !messageElement) return;

        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

        const messages = [
            messageElement.textContent,
            'Gợi ý sản phẩm cho góc học tập và làm việc',
            'Sắp xếp góc học tập, làm việc theo cách của riêng bạn',
            'Trải nghiệm thiết kế góc 3D miễn phí cùng Góc Desk'
        ];

        let currentIndex = 0;
        let timer = null;
        let scrollAnimation = null;
        let messageDuration = 3000;

        const fitMessage = () => {
            scrollAnimation?.cancel();
            const viewport = messageElement.parentElement;
            messageElement.style.fontSize = '';
            // Khi thiết bị tắt chuyển động, thu chữ vừa dòng thay vì cắt nội dung.
            if (reduceMotion && messageElement.scrollWidth > viewport.clientWidth) {
                const fontSize = parseFloat(getComputedStyle(messageElement).fontSize);
                messageElement.style.fontSize = `${fontSize * viewport.clientWidth / messageElement.scrollWidth * 0.98}px`;
            }
            const distance = Math.max(0, messageElement.scrollWidth - viewport.clientWidth);
            viewport.classList.toggle('is-overflowing', distance > 0);
            const travelTime = distance / 25 * 1000;
            messageDuration = distance > 0 ? travelTime + 3200 : 3000;
            if (distance > 0 && !reduceMotion) {
                scrollAnimation = messageElement.animate([
                    { transform: 'translateX(0)', offset: 0 },
                    { transform: 'translateX(0)', offset: 1200 / messageDuration },
                    { transform: `translateX(-${distance}px)`, offset: (travelTime + 1200) / messageDuration },
                    { transform: `translateX(-${distance}px)`, offset: 1 }
                ], { duration: messageDuration, fill: 'forwards' });
            }
        };

        const stop = () => {
            window.clearTimeout(timer);
            timer = null;
            scrollAnimation?.pause();
        };

        const start = () => {
            if (reduceMotion || document.hidden || timer) return;

            scrollAnimation?.play();
            timer = window.setTimeout(() => {
                timer = null;
                currentIndex = (currentIndex + 1) % messages.length;

                messageElement.classList.add('is-changing');

                window.setTimeout(() => {
                    messageElement.textContent = messages[currentIndex];
                    messageElement.classList.remove('is-changing');
                    fitMessage();
                    start();
                }, 180);

            }, messageDuration);
        };

        announcement.addEventListener('mouseenter', stop);
        announcement.addEventListener('mouseleave', start);
        announcement.addEventListener('focusin', stop);

        announcement.addEventListener('focusout', event => {
            if (!announcement.contains(event.relatedTarget)) {
                start();
            }
        });

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                stop();
            } else {
                start();
            }
        });

        new ResizeObserver(() => {
            stop();
            fitMessage();
            start();
        }).observe(messageElement.parentElement);
        fitMessage();
        start();
        document.fonts.ready.then(() => {
            stop();
            fitMessage();
            start();
        });
    }

    function renderFooter() {
        // Giữ hash của trang (vd. chi tiết sản phẩm) bằng cách trỏ về <main>.
        const mainId = document.querySelector("main")?.id;
        return replaceSlot("#site-footer-slot", footerMarkup(mainId ? `#${mainId}` : "#"));
    }

    function initializeNewsletterForm() {
        const form = document.querySelector("#newsletter-form");
        const status = document.querySelector("#newsletter-status");
        if (!form || !status) return;
        form.addEventListener("submit", async (event) => {
            event.preventDefault();
            const submit = form.querySelector('button[type="submit"]');
            const email = String(form.elements.email.value || "").trim();
            if (!email || !form.elements.consent.checked) return;
            submit.disabled = true;
            status.textContent = "Đang gửi yêu cầu đăng ký…";
            status.classList.remove("is-error");
            try {
                if (!window.GocDeskApi) throw new Error("Trang chưa tải được kết nối Backend. Hãy tải lại trang.");
                const response = await window.GocDeskApi.request("newsletter/subscribe", {
                    method: "POST",
                    body: JSON.stringify({ email, consent: true }),
                });
                const payload = await window.GocDeskApi.json(response);
                if (!response.ok) throw new Error(payload.message || "Chưa thể đăng ký nhận tin.");
                const result = payload.data || {};
                if (result.alreadySubscribed) {
                    status.textContent = "Email này đã xác nhận đăng ký nhận tin.";
                } else if (result.throttled) {
                    status.textContent = "Email xác nhận vừa được gửi. Hãy kiểm tra hộp thư hoặc thử lại sau một phút.";
                } else {
                    status.textContent = "Hãy mở email từ Góc Desk và bấm xác nhận để hoàn tất đăng ký.";
                }
                form.elements.email.value = "";
                form.elements.consent.checked = false;
            } catch (error) {
                status.textContent = error.message || "Chưa thể đăng ký nhận tin. Hãy thử lại.";
                status.classList.add("is-error");
            } finally { submit.disabled = false; }
        });
    }

    /* 3. ACTIVE NAVIGATION */

    // Trang không có mục menu riêng thì làm sáng mục cha.
    const navAliases = {
        "product-detail.html": "products.html",
        "setup-3d.html": "setup-3d-cap-nhat.html"
    };

    function setActiveNavigation() {
        const currentPage =
            window.location.pathname.split("/").pop() || "index.html";
        const navPage = navAliases[currentPage] || currentPage;

        document.querySelectorAll(".site-shell-header .nav-list a[href]").forEach(link => {
            const active = link.getAttribute("href") === navPage;

            link.classList.toggle("active", active);

            if (active) {
                link.setAttribute("aria-current", "page");
            } else {
                link.removeAttribute("aria-current");
            }
        });

        document.querySelectorAll(".site-shell-header .icon-btn[href]").forEach(link => {
            if (link.getAttribute("href") === currentPage) {
                link.setAttribute("aria-current", "page");
            }
        });
    }

    /* 4. KHỞI TẠO */

    if (renderHeader()) {
        setActiveNavigation();
    }

    function finish() {
        initializeAnnouncement();
        renderFooter();
        initializeNewsletterForm();

        const supportStyle = document.createElement("link");
        supportStyle.rel = "stylesheet";
        supportStyle.href = "css/support-chat-widget.css";
        document.head.append(supportStyle);
        const supportScript = document.createElement("script");
        supportScript.src = "js/support-chat-widget.js";
        supportScript.defer = true;
        document.body.append(supportScript);

        // Giữ sự kiện cũ cho các script dùng layout chung
        document.dispatchEvent(new CustomEvent("site-shell:loaded"));
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", finish, { once: true });
    } else {
        finish();
    }

})();
