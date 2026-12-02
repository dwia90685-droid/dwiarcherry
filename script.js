
/* =====================================
   DWIARCHERRY PHOTOBOOTH
   Main JavaScript
===================================== */


/* =====================================
   DATA PENGGUNA
===================================== */

let currentUser = "";

let currentUserTab = "home";
let currentAdminTab = "overview";

let userSessions = 0;


/* =====================================
   NAVIGASI HALAMAN
===================================== */

function showPage(pageId) {

    const pages = document.querySelectorAll(".page");

    pages.forEach(page => {
        page.classList.remove("active");
    });

    const selectedPage = document.getElementById(pageId);

    if (selectedPage) {
        selectedPage.classList.add("active");
    }

    window.scrollTo({
        top: 0,
        behavior: "smooth"
    });
}


/* =====================================
   LOGIN USER
===================================== */

function loginUser() {

    const nameInput = document.getElementById("user-name");

    const name = nameInput.value.trim();

    if (name === "") {
        alert("Masukkan nama kamu terlebih dahulu!");
        nameInput.focus();
        return;
    }

    currentUser = name;

    userSessions++;

    document.getElementById("welcome-name").textContent =
        currentUser + " ♡";

    showPage("user-dashboard");

    showUserTab("home");
}


/* =====================================
   NAVIGASI USER
===================================== */

function showUserTab(tab) {

    currentUserTab = tab;

    const content = document.getElementById("user-content");

    if (!content) return;

    const pages = {

        home: `
            <h2>Welcome to your little space ♡</h2>
            <p>
                Selamat datang di DwiarCherry Photobooth.
                Pilih fitur favoritmu dan buat kenangan baru!
            </p>
        `,

        booth: `
            <h2>Photobooth Studio</h2>

            <p>
                Pilih mode foto yang kamu inginkan.
            </p>

            <div class="booth-preview">
                <div class="camera-placeholder">
                    📸
                    <p>Camera Preview</p>
                </div>
            </div>

            <div class="booth-options">
                <button onclick="selectPhotoMode('single')">
                    Single Photo
                </button>

                <button onclick="selectPhotoMode('strip')">
                    4-Frame Strip
                </button>
            </div>

            <div id="photo-mode-result"></div>

            <p>
                Kamera dan editor foto akan diaktifkan
                pada tahap pengembangan berikutnya.
            </p>
        `,

        gallery: `
            <h2>My Gallery ♡</h2>

            <p>
                Semua foto pribadi yang kamu simpan
                nantinya akan muncul di sini.
            </p>

            <div class="empty-gallery">
                <h1>♡</h1>
                <p>Belum ada foto tersimpan.</p>
            </div>
        `,

        shared: `
            <h2>Shared Gallery</h2>

            <p>
                Lihat foto-foto yang dibagikan
                oleh pengguna DwiarCherry lainnya.
            </p>

            <div class="empty-gallery">
                <h1>🍒</h1>
                <p>Belum ada foto yang dibagikan.</p>
            </div>
        `,

        profile: `
            <h2>My Profile</h2>

            <div class="profile-info">
                <h1>♡</h1>

                <h3>${escapeHTML(currentUser)}</h3>

                <p>Member of DwiarCherry Photobooth</p>

                <p>Account type: User</p>
            </div>

            <button onclick="logout()">
                Logout
            </button>
        `

    };

    content.innerHTML = pages[tab] || pages.home;

    const dashboard = document.querySelector(
        "#user-dashboard .dashboard-content"
    );

    if (dashboard) {
        dashboard.scrollIntoView({
            behavior: "smooth",
            block: "start"
        });
    }
}


/* =====================================
   PILIH MODE FOTO
===================================== */

function selectPhotoMode(mode) {

    const result = document.getElementById(
        "photo-mode-result"
    );

    if (!result) return;

    if (mode === "single") {

        result.innerHTML = `
            <h3>Single Photo ♡</h3>
            <p>Mode foto tunggal sudah dipilih.</p>
            <button onclick="openPhotoEditor()">
                Continue
            </button>
        `;

    } else {

        result.innerHTML = `
            <h3>4-Frame Strip ♡</h3>
            <p>Mode empat foto sudah dipilih.</p>
            <button onclick="openPhotoEditor()">
                Continue
            </button>
        `;

    }
}


/* =====================================
   EDITOR FOTO SEMENTARA
===================================== */

function openPhotoEditor() {

    const content = document.getElementById("user-content");

    content.innerHTML = `
        <h2>Photo Editor ♡</h2>

        <div class="empty-gallery">
            <h1>📷</h1>
            <p>Area editor foto.</p>
        </div>

        <h3>Editor Tools</h3>

        <p>
            Background · Stickers · Text · Frames
            · Rotate · Resize
        </p>

        <button onclick="showUserTab('booth')">
            Back to Photobooth
        </button>

        <button onclick="showUserTab('gallery')">
            Go to My Gallery
        </button>
    `;

}


/* =====================================
   DASHBOARD ADMIN
===================================== */

function loginAdmin() {

    const username = document.getElementById(
        "admin-username"
    ).value.trim();

    const password = document.getElementById(
        "admin-password"
    ).value;

    const error = document.getElementById(
        "admin-error"
    );

    /*
       LOGIN INI HANYA DEMO.
       JANGAN GUNAKAN UNTUK KEAMANAN WEBSITE ASLI.
    */

    if (
        username === "admin" &&
        password === "cherry123"
    ) {

        error.textContent = "";

        showPage("admin-dashboard");

        showAdminTab("overview");

    } else {

        error.textContent =
            "Username atau password salah!";

    }

}


/* =====================================
   NAVIGASI ADMIN
===================================== */

function showAdminTab(tab) {

    currentAdminTab = tab;

    const content = document.getElementById(
        "admin-content"
    );

    if (!content) return;

    const pages = {

        overview: `
            <h2>Overview</h2>
            <p>
                Selamat datang di halaman pengelolaan
                DwiarCherry Photobooth.
            </p>
        `,

        users: `
            <h2>User Management</h2>
            <p>
                Data pengguna akan ditampilkan di sini
                setelah database Supabase terhubung.
            </p>
        `,

        activity: `
            <h2>User Activity</h2>
            <p>
                Riwayat login dan aktivitas pengguna
                akan ditampilkan di sini.
            </p>
        `,

        gallery: `
            <h2>Shared Gallery Management</h2>
            <p>
                Foto yang dibagikan secara sukarela
                oleh pengguna akan ditampilkan di sini.
            </p>
        `

    };

    content.innerHTML = pages[tab] || pages.overview;

}


/* =====================================
   LOGOUT
===================================== */

function logout() {

    currentUser = "";

    document.getElementById("user-name").value = "";

    document.getElementById("admin-username").value = "";

    document.getElementById("admin-password").value = "";

    document.getElementById("admin-error").textContent = "";

    showPage("landing-page");

}


/* =====================================
   KEAMANAN TEKS PENGGUNA
===================================== */

function escapeHTML(text) {

    return String(text).replace(/[&<>"']/g, function(char) {

        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        };

        return entities[char];

    });

}


/* =====================================
   SAAT WEBSITE DIBUKA
===================================== */

document.addEventListener("DOMContentLoaded", function() {

    showPage("landing-page");

});
