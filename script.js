
// PINDAH HALAMAN
function showPage(page) {
    document.querySelectorAll('main, .login-page, .dashboard').forEach(el => {
        el.classList.add('hidden');
    });

    if (page === 'home') {
        document.querySelector('main').classList.remove('hidden');
    } else {
        document.getElementById(page).classList.remove('hidden');
    }
}

// LOGIN USER
function loginUser() {
    const name = document.getElementById('userName').value.trim();

    if (!name) {
        alert('Masukkan nama kamu terlebih dahulu!');
        return;
    }

    localStorage.setItem('cherryUser', name);
    document.getElementById('displayName').textContent = name;

    showPage('userDashboard');
    showTab('home');
}

// LOGIN ADMIN DEMO
function loginAdmin() {
    const username = document.getElementById('adminName').value.trim();
    const password = document.getElementById('adminPassword').value;

    if (username === 'admin' && password === 'cherry123') {
        showPage('adminDashboard');
    } else {
        alert('Username atau password salah!');
    }
}

// MENU DASHBOARD USER
function showTab(tab) {
    const content = document.getElementById('tabContent');

    const pages = {
        home: `
            <h2>Welcome to your little space!</h2>
            <p>Pilih menu di atas untuk mulai membuat kenangan.</p>
            <button class="main-btn" onclick="showTab('booth')">Open Photobooth →</button>
        `,
        booth: `
            <h2>📸 My Photobooth</h2>
            <p>Pilih jenis foto yang ingin kamu buat.</p>
            <div class="booth-options">
                <button class="main-btn" onclick="chooseBooth('single')">Single Photo</button>
                <button class="main-btn" onclick="chooseBooth('strip')">4 Photo Strip</button>
            </div>
            <div id="boothPreview" class="booth-preview">
                <p>Studio foto kecilmu siap digunakan ♡</p>
            </div>
        `,
        gallery: `
            <h2>🖼️ My Gallery</h2>
            <p>Foto-foto yang kamu simpan akan muncul di sini.</p>
            <div id="myPhotos" class="empty-gallery">
                Belum ada foto tersimpan ♡
            </div>
        `,
        shared: `
            <h2>💌 Shared Gallery</h2>
            <p>Galeri foto yang dibagikan oleh pengguna.</p>
            <div class="empty-gallery">Belum ada foto yang dibagikan.</div>
        `,
        profile: `
            <h2>🎀 My Profile</h2>
            <div class="profile-info">
                <p>Nama pengguna:</p>
                <h3>${escapeHTML(localStorage.getItem('cherryUser') || 'User')}</h3>
            </div>
        `
    };

    content.innerHTML = pages[tab] || pages.home;
}

// PILIH MODE FOTO
function chooseBooth(mode) {
    const preview = document.getElementById('boothPreview');

    if (mode === 'single') {
        preview.innerHTML = `
            <h3>Single Photo</h3>
            <div class="camera-placeholder">📷</div>
            <p>Mode satu foto dipilih.</p>
        `;
    } else {
        preview.innerHTML = `
            <h3>4 Photo Strip</h3>
            <div class="strip-placeholder">
                <div>01</div>
                <div>02</div>
                <div>03</div>
                <div>04</div>
            </div>
            <p>Mode empat foto dipilih.</p>
        `;
    }
}

// LOGOUT
function logout() {
    showPage('home');
}

// MENCEGAH TEKS HTML DARI NAMA USER
function escapeHTML(text) {
    return String(text).replace(/[&<>"']/g, function(char) {
        return {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        }[char];
    });
}

// SAAT WEBSITE DIBUKA
document.addEventListener('DOMContentLoaded', function() {
    showPage('home');
});
