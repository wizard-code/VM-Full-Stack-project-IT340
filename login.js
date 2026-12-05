function eye() {
    const pw = document.getElementById("pwd");
    const icon = document.getElementById("eye");

    if (pw.type === "password") {
        pw.type = "text";
        icon.src = "media/eye_open.png";
        icon.alt = "Hide password";
    } else {
        pw.type = "password";
        icon.src = "media/eye_closed.png";
        icon.alt = "Show password";
    }
}
document.getElementById("eye").addEventListener("click", eye);

const loginForm = document.getElementById("login-form");
const twofaForm = document.getElementById("twofa-form");
const heading   = document.getElementById("form-heading");

loginForm.addEventListener("submit", async function (e) {
    e.preventDefault();

    const res = await fetch("Login.php", {
        method: "POST",
        body: new FormData(loginForm)
    });
    const data = await res.json();

    if (data.ok) {
        loginForm.style.display = "none";
        twofaForm.style.display = "block";
        heading.textContent = "Verify 2FA";
        document.getElementById("otp").focus();
    } else {
        alert(data.error || "Invalid login.");
    }
});

twofaForm.addEventListener("submit", async function (e) {
    e.preventDefault();

    const res = await fetch("verify_2fa.php", {
        method: "POST",
        body: new FormData(twofaForm)
    });
    const data = await res.json();

    if (data.ok) {
        window.location.href = "dashboard.html";
    } else {
        alert(data.error || "Invalid code.");
        if (data.reset) window.location.href = "Loginpage.html";
    }
});