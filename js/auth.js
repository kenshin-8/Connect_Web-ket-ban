import { supabase } from "./supabase.js";

const VERIFY_REDIRECT = `${window.location.origin}${window.location.pathname.replace(/[^/]*$/, "")}login.html?verified=1`;
const RESEND_COOLDOWN = 60;
/* true  = bắt buộc xác minh email (mặc định, an toàn): đăng ký xong -> bấm link trong thư -> vào thẳng Soul Quiz.
   false = chỉ dùng khi đã TẮT "Confirm email" trong Supabase: đăng ký xong là vào Soul Quiz ngay. */
const REQUIRE_EMAIL_VERIFICATION = true;
const QUIZ_URL = "quiz.html";

/* Khối "xác minh email": thông báo + nút gửi lại thư (có đếm ngược chống spam). */
function showVerifyPanel(anchor, email) {
    let panel = anchor.parentElement.querySelector(".auth-verify");
    if (!panel) {
        panel = document.createElement("div");
        panel.className = "auth-verify";
        panel.setAttribute("role", "status");
        anchor.insertAdjacentElement("afterend", panel);
    }
    panel.replaceChildren();
    const title = document.createElement("strong");
    title.textContent = "Cần xác minh email";
    const text = document.createElement("p");
    text.textContent = `Chúng mình đã gửi thư xác minh tới ${email}. Hãy mở thư (kiểm tra cả mục Spam) và bấm vào liên kết để kích hoạt tài khoản, rồi quay lại đăng nhập.`;
    const resend = document.createElement("button");
    resend.type = "button";
    resend.className = "auth-resend";
    panel.append(title, text, resend);

    let remaining = 0, timer = null;
    const paint = () => {
        resend.disabled = remaining > 0;
        resend.textContent = remaining > 0 ? `Gửi lại thư sau ${remaining}s` : "Gửi lại thư xác minh";
    };
    const startCooldown = () => {
        remaining = RESEND_COOLDOWN; paint();
        clearInterval(timer);
        timer = setInterval(() => { remaining -= 1; paint(); if (remaining <= 0) clearInterval(timer); }, 1000);
    };
    resend.addEventListener("click", async () => {
        resend.disabled = true; resend.textContent = "Đang gửi...";
        try {
            const { error } = await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: VERIFY_REDIRECT } });
            if (error) throw error;
            text.textContent = `Đã gửi lại thư xác minh tới ${email}.`;
            startCooldown();
        } catch (error) {
            text.textContent = "Không gửi lại được: " + (error.message || "Lỗi kết nối. Hãy thử lại.");
            remaining = 0;
            paint();
        }
    });
    startCooldown();
}
const registerForm = document.getElementById("registerForm");
if (registerForm) {
    const usernameInput = document.getElementById("username");
    const emailInput = document.getElementById("email");
    const passwordInput = document.getElementById("password");
    const confirmInput = document.getElementById("confirmPassword");
    const submitButton = document.getElementById("registerBtn");
    const message = document.getElementById("registerMessage");
    const confirmMessage = document.getElementById("confirmMessage");
    const strengthBar = document.getElementById("passwordStrengthBar");
    const strengthText = document.getElementById("passwordStrengthText");
    let submitting = false;

    const passwordChecks = () => ({
        length: passwordInput.value.length >= 10,
        letter: /[A-Za-zÀ-ỹ]/.test(passwordInput.value),
        number: /\d/.test(passwordInput.value)
    });
    const updatePasswordUI = () => {
        const checks = passwordChecks();
        const passed = Object.values(checks).filter(Boolean).length;
        document.querySelectorAll(".auth-password-rules [data-rule]").forEach(item => {
            const valid = checks[item.dataset.rule];
            item.classList.toggle("is-valid", valid);
            item.setAttribute("aria-label", `${item.textContent}: ${valid ? "đạt" : "chưa đạt"}`);
        });
        const percent = (passed / 3) * 100;
        strengthBar.style.width = `${percent}%`;
        strengthBar.dataset.level = passed === 3 ? "strong" : passed === 2 ? "medium" : passed === 1 ? "weak" : "empty";
        strengthText.textContent = passwordInput.value
            ? `Độ mạnh mật khẩu: ${passed === 3 ? "Tốt" : passed === 2 ? "Trung bình" : "Yếu"} (${passed}/3 điều kiện)`
            : "Độ mạnh mật khẩu: chưa nhập";
        updateConfirmUI();
    };
    const updateConfirmUI = () => {
        const hasValue = confirmInput.value.length > 0;
        const matches = hasValue && passwordInput.value === confirmInput.value;
        confirmInput.setCustomValidity(hasValue && !matches ? "Hai mật khẩu không khớp." : "");
        confirmInput.classList.toggle("is-invalid", hasValue && !matches);
        confirmInput.classList.toggle("is-valid", matches);
        confirmMessage.textContent = !hasValue ? "" : matches ? "Mật khẩu khớp." : "Hai mật khẩu không khớp.";
        confirmMessage.classList.toggle("is-error", hasValue && !matches);
        confirmMessage.classList.toggle("is-success", matches);
    };
    passwordInput.addEventListener("input", updatePasswordUI);
    confirmInput.addEventListener("input", updateConfirmUI);

    document.querySelectorAll("[data-toggle-password]").forEach(toggle => {
        toggle.addEventListener("click", () => {
            const target = document.getElementById(toggle.dataset.togglePassword);
            const reveal = target.type === "password";
            target.type = reveal ? "text" : "password";
            toggle.textContent = reveal ? "Ẩn" : "Hiện";
            toggle.setAttribute("aria-pressed", String(reveal));
            toggle.setAttribute("aria-label", reveal ? "Ẩn mật khẩu" : "Hiện mật khẩu");
            target.focus();
        });
    });

    // Chuẩn hóa khi người dùng rời trường nhập; tiếp tục chuẩn hóa lần nữa trước khi gửi.
    usernameInput.addEventListener("blur", () => {
        usernameInput.value = usernameInput.value.normalize("NFC").trim().replace(/\s+/g, " ");
    });
    emailInput.addEventListener("blur", () => {
        emailInput.value = emailInput.value.trim().toLowerCase();
    });

    registerForm.addEventListener("submit", async event => {
        event.preventDefault();
        if (submitting) return;
        message.textContent = "";
        message.className = "";

        const username = usernameInput.value.normalize("NFC").trim().replace(/\s+/g, " ");
        const email = emailInput.value.trim().toLowerCase();
        const password = passwordInput.value;
        const confirmPassword = confirmInput.value;

        usernameInput.value = username;
        emailInput.value = email;

        if (username.length < 3 || username.length > 30) {
            message.textContent = "Tên hiển thị cần từ 3 đến 30 ký tự.";
            usernameInput.focus(); return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            message.textContent = "Vui lòng kiểm tra lại địa chỉ email.";
            emailInput.focus(); return;
        }
        const checks = passwordChecks();
        if (!Object.values(checks).every(Boolean)) {
            message.textContent = "Mật khẩu chưa đáp ứng đủ các điều kiện bên trên.";
            passwordInput.focus(); return;
        }
        if (password !== confirmPassword) {
            updateConfirmUI();
            message.textContent = "Hai mật khẩu không khớp.";
            confirmInput.focus(); return;
        }
        if (!document.getElementById("acceptTerms")?.checked) {
            message.textContent = "Bạn cần xác nhận đủ tuổi và đồng ý với Điều khoản để tiếp tục.";
            return;
        }

        submitting = true;
        submitButton.disabled = true;
        submitButton.setAttribute("aria-busy", "true");
        submitButton.textContent = "Đang tạo tài khoản...";
        try {
            const { data, error } = await supabase.auth.signUp({
                email,
                password,
                options: {
                    data: {
                        username,
                        accepted_terms_at: new Date().toISOString(),
                        accepted_terms_version: "2026-11"
                    },
                    emailRedirectTo: VERIFY_REDIRECT
                }
            });
            if (error) throw error;

            if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
                message.textContent = "Không thể hoàn tất đăng ký với email này. Hãy đăng nhập nếu bạn đã có tài khoản hoặc thử địa chỉ khác.";
                message.className = "is-error";
                return;
            }
            if (data.session && !REQUIRE_EMAIL_VERIFICATION) {
                message.textContent = "Đăng ký thành công! Đang chuyển đến Soul Quiz...";
                message.className = "is-success";
                window.setTimeout(() => { window.location.href = QUIZ_URL; }, 700);
                return;
            }
            if (data.session) {
                await supabase.auth.signOut();
                console.warn("Supabase chưa bật Confirm email. Hãy bật trong Authentication → Sign In / Providers → Email.");
                message.textContent = "Cấu hình hệ thống chưa bật xác minh email bắt buộc. Vui lòng liên hệ quản trị viên.";
                message.className = "is-error";
                return;
            }
            message.textContent = "Đăng ký thành công! Hãy mở email và bấm liên kết xác minh — bạn sẽ được chuyển thẳng đến Soul Quiz.";
            message.className = "is-success";
            showVerifyPanel(message, email);
            registerForm.reset();
            updatePasswordUI();
            updateConfirmUI();
        } catch (error) {
            console.error("Registration error:", error);
            message.textContent = "Không thể đăng ký: " + (error.message || "Đã xảy ra lỗi. Vui lòng thử lại.");
            message.className = "is-error";
        } finally {
            submitting = false;
            submitButton.disabled = false;
            submitButton.removeAttribute("aria-busy");
            submitButton.textContent = "Tạo tài khoản";
        }
    });
    updatePasswordUI();
}
const loginForm = document.getElementById("loginForm");
if (loginForm) {
    loginForm.addEventListener("submit", async event => {
        event.preventDefault();
        const email = document.getElementById("email").value.trim();
        const password = document.getElementById("password").value;
        const message = document.getElementById("loginMessage");
        const button = document.getElementById("loginBtn");
        button.disabled = true; button.textContent = "Đang đăng nhập..."; message.textContent = "";
        try {
            const { data: signIn, error } = await supabase.auth.signInWithPassword({ email, password });
            if (error) throw error;
            if (!signIn.user?.email_confirmed_at) {
                await supabase.auth.signOut();
                message.textContent = "Tài khoản chưa được xác minh email.";
                showVerifyPanel(message, email);
                return;
            }
            const { data: s } = await supabase.auth.getUser();
            const { data: pr } = s?.user ? await supabase.from("profiles").select("planet").eq("id", s.user.id).maybeSingle() : { data: null };
            window.location.href = pr?.planet ? "index.html" : "quiz.html";
        } catch (error) {
            if (error.code === "email_not_confirmed" || /not confirmed/i.test(error.message || "")) {
                message.textContent = "Tài khoản chưa được xác minh email.";
                showVerifyPanel(message, email);
            } else if (error.code === "invalid_credentials" || /invalid login/i.test(error.message || "")) {
                message.textContent = "Đăng nhập thất bại: email hoặc mật khẩu không đúng.";
            } else {
                message.textContent = "Đăng nhập thất bại: " + error.message;
            }
        }
        finally { button.disabled = false; button.textContent = "Đăng nhập"; }
    });
}
export async function logout() {
    const { error } = await supabase.auth.signOut();
    if (error) { alert("Đăng xuất thất bại: " + error.message); return; }
    window.location.href = "login.html";
}

// Sau khi bấm liên kết trong thư xác minh, người dùng được đưa về login.html?verified=1
if (loginForm && new URLSearchParams(window.location.search).get("verified") === "1") {
    const message = document.getElementById("loginMessage");
    supabase.auth.getSession().then(async ({ data, error }) => {
        if (error) throw error;
        if (data.session?.user?.email_confirmed_at) {
            message.textContent = "Email đã được xác minh. Đang chuyển đến Soul Quiz...";
            const { data: profile, error: profileError } = await supabase
                .from("profiles").select("planet").eq("id", data.session.user.id).maybeSingle();
            if (profileError) console.warn("Không đọc được hồ sơ sau xác minh email:", profileError);
            const destination = profile?.planet ? "index.html" : QUIZ_URL;
            window.setTimeout(() => { window.location.href = destination; }, 900);
        } else {
            message.textContent = "Email đã được xác minh. Hãy đăng nhập để bắt đầu.";
        }
    }).catch(error => {
        console.warn("Không kiểm tra được phiên sau xác minh email:", error);
        message.textContent = "Email đã được xác minh. Hãy đăng nhập để bắt đầu.";
    });
}

if (loginForm && new URLSearchParams(window.location.search).get("needverify") === "1") {
    document.getElementById("loginMessage").textContent = "Vui lòng xác minh email trước khi sử dụng Connect. Hãy kiểm tra hộp thư của bạn.";
}
