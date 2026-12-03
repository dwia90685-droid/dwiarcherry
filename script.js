
/* =====================================================
   DWIARCHERRY
   VIRTUAL PHOTOBOOTH + SUPABASE + SOCIAL GALLERY
===================================================== */

const SUPABASE_URL = "https://khtdlhepmmrlkewmwaus.supabase.co";
const SUPABASE_KEY = "sb_publishable_fXa7Pt31X7UqjctkLkXf3Q_5MpT6jy3";
const BUCKET_NAME = "dwiarcherry";

let db;
let currentUser = null;
let currentProfile = null;
let currentRole = null;

let cameraStream = null;
let facingMode = "user";

let selectedMode = "single";
let selectedTimer = 0;
let selectedFilter = "none";
let selectedFrame = "none";
let selectedVisibility = "private";

let editorOriginalCanvas = null;
let editingPhoto = null;
let currentEditorPhoto = null;

let decorations = [];
let selectedDecoration = -1;
let draggingDecoration = false;

let userGalleryFilter = "all";
let adminGalleryFilter = "all";

const $ = id => document.getElementById(id);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/* =====================================================
   SUPABASE
===================================================== */

function loadSupabase() {
    return new Promise((resolve, reject) => {
        if (window.supabase) return resolve();

        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";
        script.onload = resolve;
        script.onerror = () => reject(new Error("Supabase gagal dimuat."));
        document.head.appendChild(script);
    });
}

async function initializeApp() {
    try {
        await loadSupabase();

        db = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

        prepareLoginForms();
        prepareEditorDecorations();
        attachEvents();

        const { data, error } = await db.auth.getSession();
        if (error) throw error;

        if (data.session) {
            await restoreSession(data.session.user);
        } else {
            showLogin("user");
        }
    } catch (error) {
        console.error(error);
        alert("Gagal menghubungkan DwiarCherry: " + error.message);
    }
}

/* =====================================================
   LOGIN
===================================================== */

function showLogin(type = "user") {
    $("loginPage")?.classList.remove("hidden");
    $("userApp")?.classList.add("hidden");
    $("adminApp")?.classList.add("hidden");

    $("userLoginForm")?.classList.toggle("hidden", type !== "user");
    $("adminLoginForm")?.classList.toggle("hidden", type !== "admin");

    $("userTab")?.classList.toggle("active", type === "user");
    $("adminTab")?.classList.toggle("active", type === "admin");
}

window.showLogin = showLogin;

function prepareLoginForms() {
    const form = $("userLoginForm");
    if (!form || $("userRegisterNote")) return;

    const note = document.createElement("p");
    note.id = "userRegisterNote";
    note.className = "login-note";
    note.textContent = "Gunakan nama yang ingin ditampilkan di DwiarCherry.";
    form.appendChild(note);
}

async function getProfile(userId) {
    const { data, error } = await db
        .from("profiles")
        .select("id, username, role")
        .eq("id", userId)
        .maybeSingle();

    if (error) throw error;
    return data;
}

async function loginUser(event) {
    event.preventDefault();

    const username = $("userName")?.value.trim();

    if (!username || username.length < 2 || username.length > 30) {
        alert("Nama harus terdiri dari 2 sampai 30 karakter.");
        return;
    }

    const button = $("userLoginForm").querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = "Memproses...";

    try {
        const { data, error } = await db.auth.signInAnonymously({
            options: { data: { username } }
        });

        if (error) throw error;

        currentUser = data.user;
        currentProfile = await getProfile(currentUser.id);

        if (!currentProfile) {
            throw new Error("Profil belum ditemukan. Periksa trigger pembuatan profil di Supabase.");
        }

        if (currentProfile.role === "admin") {
            await db.auth.signOut();
            currentUser = null;
            currentProfile = null;
            throw new Error("Akun Admin tidak dapat masuk melalui login User.");
        }

        currentRole = "user";
        await enterUserApp();

    } catch (error) {
        console.error(error);
        alert("Login User gagal: " + error.message);
    } finally {
        button.disabled = false;
        button.textContent = "Masuk sebagai User";
    }
}

async function loginAdmin(event) {
    event.preventDefault();

    const email = $("adminUsername")?.value.trim();
    const password = $("adminPassword")?.value;

    const button = $("adminLoginForm").querySelector('button[type="submit"]');
    button.disabled = true;
    button.textContent = "Memeriksa...";

    try {
        const { data, error } = await db.auth.signInWithPassword({
            email,
            password
        });

        if (error) throw error;

        currentUser = data.user;
        currentProfile = await getProfile(currentUser.id);

        if (!currentProfile || currentProfile.role !== "admin") {
            await db.auth.signOut();
            currentUser = null;
            currentProfile = null;
            throw new Error("Akun ini bukan akun Admin.");
        }

        currentRole = "admin";
        await enterAdminApp();

    } catch (error) {
        console.error(error);
        alert("Login Admin gagal: " + error.message);
    } finally {
        button.disabled = false;
        button.textContent = "Masuk sebagai Admin";
    }
}

async function restoreSession(user) {
    try {
        currentUser = user;
        currentProfile = await getProfile(user.id);

        if (!currentProfile) {
            await db.auth.signOut();
            showLogin("user");
            return;
        }

        currentRole = currentProfile.role === "admin" ? "admin" : "user";

        if (currentRole === "admin") {
            await enterAdminApp();
        } else {
            await enterUserApp();
        }
    } catch (error) {
        console.error(error);
        showLogin("user");
    }
}

/* =====================================================
   MASUK APLIKASI
===================================================== */

async function enterUserApp() {
    $("loginPage")?.classList.add("hidden");
    $("adminApp")?.classList.add("hidden");
    $("userApp")?.classList.remove("hidden");

    if ($("userDisplayName")) {
        $("userDisplayName").textContent = currentProfile?.username || "Pengguna";
    }

    if ($("profileName")) {
        $("profileName").textContent = currentProfile?.username || "Pengguna";
    }

    showUserPage("home");

    await refreshUserGallery();
    await refreshPublicFeed();
    await refreshHomeStats();
}

async function enterAdminApp() {
    $("loginPage")?.classList.add("hidden");
    $("userApp")?.classList.add("hidden");
    $("adminApp")?.classList.remove("hidden");

    showAdminPage("home");

    await refreshAdminDashboard();
    await renderAdminUsers();
    await renderAdminGallery();
    await renderAdminComments();
}

/* =====================================================
   NAVIGASI
===================================================== */

const userPages = {
    home: "userHome",
    photobooth: "photoboothPage",
    gallery: "myGalleryPage",
    public: "publicPage",
    profile: "userProfilePage"
};

function showUserPage(page) {
    Object.values(userPages).forEach(id => {
        $(id)?.classList.add("hidden");
    });

    if (userPages[page]) {
        $(userPages[page])?.classList.remove("hidden");
    }

    if (page !== "photobooth") stopCamera();
    if (page === "public") refreshPublicFeed();
    if (page === "gallery") refreshUserGallery();

    window.scrollTo({ top: 0, behavior: "smooth" });
}

window.showUserPage = showUserPage;

const adminPages = {
    home: "adminHome",
    users: "adminUsersPage",
    gallery: "adminGalleryPage",
    comments: "adminCommentsPage"
};

function showAdminPage(page) {
    Object.values(adminPages).forEach(id => {
        $(id)?.classList.add("hidden");
    });

    if (adminPages[page]) {
        $(adminPages[page])?.classList.remove("hidden");
    }

    if (page === "home") refreshAdminDashboard();
    if (page === "users") renderAdminUsers();
    if (page === "gallery") renderAdminGallery();
    if (page === "comments") renderAdminComments();

    window.scrollTo({ top: 0, behavior: "smooth" });
}

window.showAdminPage = showAdminPage;

async function logout() {
    stopCamera();

    try {
        await db.auth.signOut();
    } catch (error) {
        console.error(error);
    }

    currentUser = null;
    currentProfile = null;
    currentRole = null;

    $("userLoginForm")?.reset();
    $("adminLoginForm")?.reset();

    showLogin("user");
}

window.logout = logout;

/* =====================================================
   KAMERA
===================================================== */

async function startCamera() {
    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error("Browser tidak mendukung akses kamera.");
        }

        stopCamera();

        cameraStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
                facingMode: { ideal: facingMode },
                width: { ideal: 1920 },
                height: { ideal: 1080 }
            }
        });

        const video = $("cameraVideo");
        if (!video) throw new Error("Elemen kamera tidak ditemukan.");

        video.srcObject = cameraStream;
        video.style.transform = facingMode === "user" ? "scaleX(-1)" : "none";
        video.classList.remove("hidden");

        await video.play();

        $("cameraPlaceholder")?.classList.add("hidden");

        if ($("cameraStatus")) $("cameraStatus").textContent = "Kamera aktif";
        if ($("startCameraBtn")) $("startCameraBtn").disabled = true;
        if ($("captureBtn")) $("captureBtn").disabled = false;

        applyCameraFilter();
        updateLiveFrame();

    } catch (error) {
        console.error(error);
        alert("Kamera tidak dapat dibuka: " + error.message);
    }
}

function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    const video = $("cameraVideo");

    if (video) {
        video.srcObject = null;
        video.style.filter = "";
        video.classList.add("hidden");
    }

    $("cameraPlaceholder")?.classList.remove("hidden");

    if ($("cameraStatus")) $("cameraStatus").textContent = "Kamera belum aktif";
    if ($("startCameraBtn")) $("startCameraBtn").disabled = false;
    if ($("captureBtn")) $("captureBtn").disabled = true;
}

async function flipCamera() {
    facingMode = facingMode === "user" ? "environment" : "user";

    if (cameraStream) {
        await startCamera();
    }
}

/* =====================================================
   FILTER KAMERA
===================================================== */

const cameraFilters = {
    none: "",
    soft: "brightness(1.08) contrast(.96) saturate(1.12)",
    korean: "brightness(1.10) contrast(.94) saturate(.88)",
    vintage: "sepia(.25) contrast(.96) saturate(.82)",
    rosy: "brightness(1.05) saturate(1.2) sepia(.08)",
    dreamy: "brightness(1.14) contrast(.88) saturate(1.12)",
    y2k: "contrast(1.14) saturate(1.35) brightness(1.07)",
    mono: "grayscale(1) contrast(1.12)",
    warm: "sepia(.18) saturate(1.2) brightness(1.05)",
    cool: "hue-rotate(12deg) saturate(.88) brightness(1.04)"
};

function getActiveFilter() {
    const beauty = Number($("beautyRange")?.value || 0);
    let filter = cameraFilters[selectedFilter] || "";

    if (beauty > 0) {
        filter += ` brightness(${1 + beauty * 0.008})`;
        filter += ` saturate(${1 + beauty * 0.012})`;
    }

    return filter.trim() || "none";
}

function applyCameraFilter() {
    const video = $("cameraVideo");
    if (video) video.style.filter = getActiveFilter();

    if ($("beautyValue")) {
        $("beautyValue").textContent = $("beautyRange")?.value || 0;
    }
}

/* =====================================================
   BINGKAI LIVE
===================================================== */

function updateLiveFrame() {
    const frame = $("liveFrame");
    if (!frame) return;

    frame.className = "live-frame";
    frame.classList.add(`frame-${selectedFrame}`);
}

function applyCanvasFrame(ctx, width, height, frameName) {
    if (!frameName || frameName === "none") return;

    ctx.save();

    const border = Math.max(12, width * 0.025);

    const styles = {
        pearl: { color: "#fff5f8", line: "#e8bdcc", width: border * 1.5 },
        lace: { color: "#fff0f5", line: "#e5a5bd", width: border },
        scrapbook: { color: "#f3dfca", line: "#c89b8e", width: border * 1.6 },
        korean: { color: "#ffffff", line: "#e6b7c8", width: border * 1.3 },
        y2k: { color: "#f8d7e6", line: "#ffffff", width: border * 1.5 },
        floral: { color: "#f4d5df", line: "#ffffff", width: border * 1.5 },
        cherry: { color: "#f7e2e9", line: "#b86b83", width: border * 1.6 }
    };

    const style = styles[frameName];

    if (!style) {
        ctx.restore();
        return;
    }

    ctx.fillStyle = style.color;

    ctx.fillRect(0, 0, width, style.width);
    ctx.fillRect(0, height - style.width, width, style.width);
    ctx.fillRect(0, 0, style.width, height);
    ctx.fillRect(width - style.width, 0, style.width, height);

    ctx.strokeStyle = style.line;
    ctx.lineWidth = Math.max(2, border * 0.1);
    ctx.strokeRect(
        style.width / 2,
        style.width / 2,
        width - style.width,
        height - style.width
    );

    if (frameName === "korean") {
        ctx.fillStyle = "#bd7893";
        ctx.textAlign = "center";
        ctx.font = `bold ${Math.max(16, width * 0.025)}px sans-serif`;
        ctx.fillText("DWIARCHERRY", width / 2, height - style.width / 2 + 5);
    }

    if (frameName === "pearl" || frameName === "lace") {
        ctx.fillStyle = "#ffffff";

        for (let x = 15; x < width; x += Math.max(18, width * 0.035)) {
            ctx.beginPath();
            ctx.arc(x, style.width / 2, Math.max(2, border * 0.09), 0, Math.PI * 2);
            ctx.fill();

            ctx.beginPath();
            ctx.arc(x, height - style.width / 2, Math.max(2, border * 0.09), 0, Math.PI * 2);
            ctx.fill();
        }
    }

    if (frameName === "floral" || frameName === "cherry") {
        drawFlower(ctx, style.width, style.width, border * 0.25);
        drawFlower(ctx, width - style.width, style.width, border * 0.25);
        drawFlower(ctx, style.width, height - style.width, border * 0.25);
        drawFlower(ctx, width - style.width, height - style.width, border * 0.25);
    }

    ctx.restore();
}

function drawFlower(ctx, x, y, size) {
    ctx.save();

    ctx.fillStyle = "#e9a2bb";

    for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * 2 / 5;

        ctx.beginPath();
        ctx.arc(
            x + Math.cos(angle) * size * 0.65,
            y + Math.sin(angle) * size * 0.65,
            size * 0.42,
            0,
            Math.PI * 2
        );
        ctx.fill();
    }

    ctx.fillStyle = "#d8a36f";
    ctx.beginPath();
    ctx.arc(x, y, size * 0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

/* =====================================================
   FOTO DAN MODE - JEPRET SATU PER SATU
===================================================== */

function captureFrame() {
    const video = $("cameraVideo");

    if (!video?.videoWidth || !video?.videoHeight) {
        throw new Error("Kamera belum siap.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");

    if (facingMode === "user") {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
    }

    ctx.filter = getActiveFilter();
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    ctx.filter = "none";

    applyCanvasFrame(ctx, canvas.width, canvas.height, selectedFrame);

    return canvas;
}

async function showPhotoCountdown(index, total) {
    const countdown = $("cameraCountdown");
    const status = $("cameraStatus");

    if (status) {
        status.textContent = `Foto ${index} dari ${total}`;
    }

    if (selectedTimer > 0) {
        for (let i = selectedTimer; i > 0; i--) {
            if (countdown) {
                countdown.textContent = i;
                countdown.classList.remove("hidden");
            }

            await wait(1000);
        }
    }

    if (countdown) {
        countdown.textContent = "CHEESE!";
        countdown.classList.remove("hidden");
    }

    await wait(500);

    countdown?.classList.add("hidden");
}

async function capturePhoto() {
    if (!cameraStream) {
        alert("Buka kamera terlebih dahulu.");
        return;
    }

    const button = $("captureBtn");
    if (button) button.disabled = true;

    try {
        let finalCanvas;

        if (selectedMode === "single") {
            await showPhotoCountdown(1, 1);
            finalCanvas = captureFrame();

        } else if (selectedMode === "strip4") {
            finalCanvas = await captureStrip(4);

        } else if (selectedMode === "strip6") {
            finalCanvas = await captureStrip(6);

        } else if (selectedMode === "strip8") {
            finalCanvas = await captureStrip(8);

        } else if (selectedMode === "burst") {
            finalCanvas = await captureBurst();

        } else {
            await showPhotoCountdown(1, 1);
            finalCanvas = captureFrame();
        }

        editingPhoto = null;
        selectedVisibility = "private";
        currentEditorPhoto = finalCanvas;

        openEditor(finalCanvas);

    } catch (error) {
        console.error(error);
        alert("Gagal mengambil foto: " + error.message);

    } finally {
        if (button) button.disabled = false;

        $("cameraCountdown")?.classList.add("hidden");

        if ($("cameraCountdown")) {
            $("cameraCountdown").textContent = "";
        }
    }
}

function drawCover(ctx, image, x, y, width, height) {
    const scale = Math.max(width / image.width, height / image.height);
    const sw = width / scale;
    const sh = height / scale;

    ctx.drawImage(
        image,
        (image.width - sw) / 2,
        (image.height - sh) / 2,
        sw,
        sh,
        x,
        y,
        width,
        height
    );
}

async function captureStrip(count = 4) {
    const frames = [];

    for (let i = 0; i < count; i++) {
        await showPhotoCountdown(i + 1, count);

        const photo = captureFrame();

        if (!photo) {
            throw new Error(`Foto ke-${i + 1} gagal diambil.`);
        }

        frames.push(photo);

        if (i < count - 1) {
            if ($("cameraStatus")) {
                $("cameraStatus").textContent =
                    `Foto ${i + 1} selesai. Bersiap untuk foto berikutnya...`;
            }

            await wait(1200);
        }
    }

    const strip = document.createElement("canvas");

    const width = 720;
    const photoHeight = 405;
    const margin = 25;
    const gap = 15;
    const footer = 100;

    strip.width = width;
    strip.height =
        margin * 2 +
        count * photoHeight +
        (count - 1) * gap +
        footer;

    const ctx = strip.getContext("2d");

    ctx.fillStyle = "#fff8fb";
    ctx.fillRect(0, 0, strip.width, strip.height);

    frames.forEach((frame, index) => {
        const y = margin + index * (photoHeight + gap);

        drawCover(
            ctx,
            frame,
            margin,
            y,
            width - margin * 2,
            photoHeight
        );
    });

    ctx.fillStyle = "#bd7893";
    ctx.font = "bold 27px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("DWIARCHERRY", width / 2, strip.height - 35);

    if ($("cameraStatus")) {
        $("cameraStatus").textContent = "Semua foto berhasil diambil!";
    }

    return strip;
}

async function captureBurst() {
    const frames = [];

    for (let i = 0; i < 4; i++) {
        frames.push(captureFrame());
        await wait(180);
    }

    const canvas = document.createElement("canvas");

    const width = 1000;
    const gap = 14;
    const margin = 20;

    const tileWidth = (width - margin * 2 - gap) / 2;
    const tileHeight = tileWidth * 9 / 16;

    canvas.width = width;
    canvas.height = margin * 2 + tileHeight * 2 + gap + 65;

    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#fff7fa";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    frames.forEach((frame, index) => {
        const x = margin + (index % 2) * (tileWidth + gap);
        const y = margin + Math.floor(index / 2) * (tileHeight + gap);

        drawCover(ctx, frame, x, y, tileWidth, tileHeight);
    });

    ctx.fillStyle = "#bd7893";
    ctx.font = "bold 24px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("DWIARCHERRY", width / 2, canvas.height - 20);

    return canvas;
}

/* =====================================================
   STIKER GAMBAR SVG
===================================================== */

function svgSticker(type) {
    const art = {
        bow: `<path d="M50 50 C20 5 0 20 12 48 C22 68 40 59 50 50 C60 59 78 68 88 48 C100 20 80 5 50 50Z" fill="#e88aaa" stroke="#bd6387" stroke-width="4"/><circle cx="50" cy="50" r="10" fill="#fff0f5" stroke="#bd6387" stroke-width="3"/>`,
        flower: `<g fill="#f3b4ca"><ellipse cx="50" cy="22" rx="14" ry="23"/><ellipse cx="50" cy="78" rx="14" ry="23"/><ellipse cx="22" cy="50" rx="23" ry="14"/><ellipse cx="78" cy="50" rx="23" ry="14"/></g><circle cx="50" cy="50" r="14" fill="#f4d48c"/>`,
        heart: `<path d="M50 88 C35 72 8 53 12 30 C16 6 42 9 50 28 C58 9 84 6 88 30 C92 53 65 72 50 88Z" fill="#e77da4" stroke="#bd6387" stroke-width="4"/>`,
        cherry: `<path d="M48 48 Q40 12 25 13 M52 48 Q63 9 80 16" fill="none" stroke="#638b65" stroke-width="5"/><circle cx="32" cy="66" r="22" fill="#cf4e72"/><circle cx="70" cy="66" r="22" fill="#e66e8e"/><circle cx="24" cy="58" r="6" fill="#fff" opacity=".7"/><circle cx="62" cy="58" r="6" fill="#fff" opacity=".7"/>`,
        butterfly: `<path d="M50 50 C10 0 0 35 18 58 C28 72 42 60 50 50 C58 60 72 72 82 58 C100 35 90 0 50 50Z" fill="#c8a3df" stroke="#9272ad" stroke-width="4"/><path d="M50 35 L50 78" stroke="#72577e" stroke-width="5" stroke-linecap="round"/>`,
        sparkle: `<path d="M50 3 L61 38 L97 50 L61 62 L50 97 L39 62 L3 50 L39 38Z" fill="#e8c17f" stroke="#c99a59" stroke-width="3"/>`,
        daisy: `<g fill="#fff"><ellipse cx="50" cy="20" rx="12" ry="22"/><ellipse cx="50" cy="80" rx="12" ry="22"/><ellipse cx="20" cy="50" rx="22" ry="12"/><ellipse cx="80" cy="50" rx="22" ry="12"/><ellipse cx="29" cy="29" rx="12" ry="22" transform="rotate(-45 29 29)"/><ellipse cx="71" cy="71" rx="12" ry="22" transform="rotate(-45 71 71)"/></g><circle cx="50" cy="50" r="15" fill="#f4d36f"/>`,
        ribbon: `<path d="M50 35 L18 12 L22 48 L50 60 L78 48 L82 12Z" fill="#e99ab8" stroke="#bd6387" stroke-width="4"/><path d="M50 60 L28 94 L45 90 L50 100 L55 90 L72 94Z" fill="#e99ab8" stroke="#bd6387" stroke-width="4"/>`
    };

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${art[type] || art.heart}</svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

const stickerTypes = [
    ["bow", "Pita"],
    ["flower", "Bunga"],
    ["heart", "Hati"],
    ["cherry", "Cherry"],
    ["butterfly", "Kupu-kupu"],
    ["sparkle", "Kilau"],
    ["daisy", "Daisy"],
    ["ribbon", "Pita panjang"]
];

const stickerImages = {};

function loadSticker(type) {
    if (stickerImages[type]) return Promise.resolve(stickerImages[type]);

    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
            stickerImages[type] = image;
            resolve(image);
        };
        image.onerror = reject;
        image.src = svgSticker(type);
    });
}

function prepareEditorDecorations() {
    const panel = $("photoEditor");
    if (!panel || $("decorationTools")) return;

    const tools = document.createElement("div");
    tools.id = "decorationTools";
    tools.className = "decoration-tools";

    tools.innerHTML = `
        <h3>Stiker Foto</h3>
        <p>Pilih stiker gambar, lalu geser untuk mengatur posisinya.</p>
        <div class="sticker-picker" id="stickerPickerNew">
            ${stickerTypes.map(([type, name]) => `
                <button type="button" class="sticker-option" data-sticker="${type}" title="${name}">
                    <img src="${svgSticker(type)}" alt="${name}">
                </button>
            `).join("")}
        </div>
        <div class="sticker-actions">
            <button type="button" class="secondary-btn" id="removeDecorationBtn">Hapus pilihan</button>
            <button type="button" class="secondary-btn" id="clearDecorationsBtn">Hapus semua</button>
        </div>
    `;

    panel.appendChild(tools);

    tools.querySelectorAll("[data-sticker]").forEach(button => {
        button.addEventListener("click", async () => {
            const type = button.dataset.sticker;

            try {
                await loadSticker(type);

                decorations.push({
                    type,
                    x: 0.5,
                    y: 0.5,
                    size: Math.max(55, (editorOriginalCanvas?.width || 700) * 0.10),
                    rotation: 0
                });

                selectedDecoration = decorations.length - 1;
                renderEditor();
            } catch (error) {
                console.error(error);
                alert("Stiker gagal dimuat.");
            }
        });
    });

    $("removeDecorationBtn").addEventListener("click", () => {
        if (selectedDecoration < 0) return;

        decorations.splice(selectedDecoration, 1);
        selectedDecoration = -1;
        renderEditor();
    });

    $("clearDecorationsBtn").addEventListener("click", () => {
        decorations = [];
        selectedDecoration = -1;
        renderEditor();
    });

    const canvas = $("editorCanvas");

    if (!canvas) return;

    canvas.addEventListener("pointerdown", event => {
        const rect = canvas.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width;
        const y = (event.clientY - rect.top) / rect.height;

        selectedDecoration = -1;

        for (let i = decorations.length - 1; i >= 0; i--) {
            const item = decorations[i];
            const distance = Math.hypot(item.x - x, item.y - y);

            if (distance < 0.13) {
                selectedDecoration = i;
                draggingDecoration = true;
                canvas.setPointerCapture(event.pointerId);
                break;
            }
        }

        renderEditor();
    });

    canvas.addEventListener("pointermove", event => {
        if (!draggingDecoration || selectedDecoration < 0) return;

        const rect = canvas.getBoundingClientRect();

        decorations[selectedDecoration].x = Math.max(
            0,
            Math.min(1, (event.clientX - rect.left) / rect.width)
        );

        decorations[selectedDecoration].y = Math.max(
            0,
            Math.min(1, (event.clientY - rect.top) / rect.height)
        );

        renderEditor();
    });

    canvas.addEventListener("pointerup", () => draggingDecoration = false);
    canvas.addEventListener("pointercancel", () => draggingDecoration = false);
}

function drawDecorations(ctx, width, height) {
    decorations.forEach((item, index) => {
        const image = stickerImages[item.type];
        if (!image) return;

        const x = item.x * width;
        const y = item.y * height;

        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(item.rotation || 0);

        const size = item.size;

        ctx.drawImage(image, -size / 2, -size / 2, size, size);

        if (index === selectedDecoration) {
            ctx.strokeStyle = "#d96f99";
            ctx.lineWidth = Math.max(2, width * 0.003);
            ctx.setLineDash([8, 5]);
            ctx.strokeRect(-size / 2, -size / 2, size, size);
        }

        ctx.restore();
    });
}

/* =====================================================
   EDITOR
===================================================== */

function openEditor(canvas) {
    $("photoEditor")?.classList.remove("hidden");

    editorOriginalCanvas = document.createElement("canvas");
    editorOriginalCanvas.width = canvas.width;
    editorOriginalCanvas.height = canvas.height;

    editorOriginalCanvas.getContext("2d").drawImage(canvas, 0, 0);

    decorations = [];
    selectedDecoration = -1;

    if ($("brightnessRange")) $("brightnessRange").value = 100;
    if ($("contrastRange")) $("contrastRange").value = 100;

    if ($("captionInput")) {
        $("captionInput").value = editingPhoto?.caption || "";
    }

    if ($("frameSelect")) {
        $("frameSelect").value = selectedFrame;
    }

    document.querySelectorAll("[data-visibility]").forEach(button => {
        button.classList.toggle("active", button.dataset.visibility === selectedVisibility);
    });

    renderEditor();
    $("photoEditor").scrollIntoView({ behavior: "smooth" });
}

function renderEditor() {
    if (!editorOriginalCanvas || !$("editorCanvas")) return;

    const canvas = $("editorCanvas");
    const ctx = canvas.getContext("2d");

    canvas.width = editorOriginalCanvas.width;
    canvas.height = editorOriginalCanvas.height;

    ctx.filter =
        `brightness(${$("brightnessRange")?.value || 100}%) ` +
        `contrast(${$("contrastRange")?.value || 100}%)`;

    ctx.drawImage(editorOriginalCanvas, 0, 0);
    ctx.filter = "none";

    drawDecorations(ctx, canvas.width, canvas.height);
}

async function retakePhoto() {
    editingPhoto = null;
    $("photoEditor")?.classList.add("hidden");

    if (!cameraStream) await startCamera();
}

/* =====================================================
   SIMPAN FOTO
===================================================== */

function saveCanvasAsBlob(canvas) {
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => {
            if (blob) resolve(blob);
            else reject(new Error("Foto gagal diproses."));
        }, "image/jpeg", 0.94);
    });
}

async function savePhoto() {
    if (!currentUser) {
        alert("Silakan login terlebih dahulu.");
        return;
    }

    const button = $("savePhotoBtn");
    if (!button) return;

    button.disabled = true;
    button.textContent = "Menyimpan...";

    let uploadedPath = null;

    try {
        const blob = await saveCanvasAsBlob($("editorCanvas"));
        const caption = $("captionInput")?.value.trim() || "";

        if (editingPhoto) {
            const newPath = `${currentUser.id}/${crypto.randomUUID()}.jpg`;

            const { error: uploadError } = await db.storage
                .from(BUCKET_NAME)
                .upload(newPath, blob, {
                    contentType: "image/jpeg",
                    upsert: false
                });

            if (uploadError) throw uploadError;
            uploadedPath = newPath;

            const { error } = await db
                .from("photos")
                .update({
                    image_url: newPath,
                    frame_name: selectedFrame,
                    filter_name: selectedFilter,
                    caption,
                    visibility: selectedVisibility
                })
                .eq("id", editingPhoto.id);

            if (error) throw error;

            await db.storage.from(BUCKET_NAME).remove([editingPhoto.image_url]);

            alert("Foto berhasil diperbarui!");
            editingPhoto = null;

        } else {
            const randomId = crypto.randomUUID
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

            const path = `${currentUser.id}/${randomId}.jpg`;

            const { error: uploadError } = await db.storage
                .from(BUCKET_NAME)
                .upload(path, blob, {
                    contentType: "image/jpeg",
                    upsert: false
                });

            if (uploadError) throw uploadError;
            uploadedPath = path;

            const { error } = await db
                .from("photos")
                .insert({
                    user_id: currentUser.id,
                    image_url: path,
                    frame_name: selectedFrame,
                    photo_mode: selectedMode,
                    filter_name: selectedFilter,
                    caption,
                    visibility: selectedVisibility
                });

            if (error) throw error;

            alert(selectedVisibility === "public"
                ? "Foto berhasil dipublikasikan!"
                : "Foto berhasil disimpan secara pribadi!");
        }

        $("photoEditor")?.classList.add("hidden");

        await refreshUserGallery();
        await refreshHomeStats();
        await refreshPublicFeed();

        if (currentRole === "admin") {
            await renderAdminGallery();
            await refreshAdminDashboard();
        } else {
            showUserPage("gallery");
        }

    } catch (error) {
        console.error(error);

        if (uploadedPath) {
            await db.storage.from(BUCKET_NAME).remove([uploadedPath]);
        }

        alert("Foto gagal disimpan: " + error.message);
    } finally {
        button.disabled = false;
        button.textContent = "Simpan Foto";
    }
}

/* =====================================================
   FOTO URL DAN DOWNLOAD
===================================================== */

async function getPhotoURL(path) {
    if (!path) return "";

    if (/^https?:\/\//i.test(path)) return path;

    const { data, error } = await db.storage
        .from(BUCKET_NAME)
        .createSignedUrl(path, 3600);

    if (error) {
        console.error("URL foto gagal dibuat:", error);
        return "";
    }

    return data.signedUrl;
}

async function downloadPhoto(path) {
    try {
        const { data, error } = await db.storage
            .from(BUCKET_NAME)
            .download(path);

        if (error) throw error;

        const objectURL = URL.createObjectURL(data);
        const link = document.createElement("a");

        link.href = objectURL;
        link.download = `DwiarCherry-${Date.now()}.jpg`;

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(objectURL), 1500);

    } catch (error) {
        console.error(error);
        alert("Foto gagal diunduh: " + error.message);
    }
}

/* =====================================================
   EDIT FOTO TERSIMPAN
===================================================== */

async function editSavedPhoto(photo) {
    try {
        const { data, error } = await db.storage
            .from(BUCKET_NAME)
            .download(photo.image_url);

        if (error) throw error;

        const bitmap = await createImageBitmap(data);
        const canvas = document.createElement("canvas");

        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        canvas.getContext("2d").drawImage(bitmap, 0, 0);

        bitmap.close();

        editingPhoto = photo;
        selectedFrame = photo.frame_name || "none";
        selectedFilter = photo.filter_name || "none";
        selectedVisibility = photo.visibility || "private";

        openEditor(canvas);

    } catch (error) {
        console.error(error);
        alert("Foto tidak dapat dibuka: " + error.message);
    }
}

/* =====================================================
   KARTU GALERI
===================================================== */

async function createPhotoCard(photo, admin = false, username = "") {
    const card = document.createElement("article");
    card.className = "photo-card";

    const image = document.createElement("img");
    image.alt = "Foto DwiarCherry";
    image.loading = "lazy";
    image.src = await getPhotoURL(photo.image_url);

    const info = document.createElement("div");
    info.className = "photo-card-info";

    const title = document.createElement("h3");
    title.textContent = admin ? username || "Pengguna" : "Foto Saya";

    const description = document.createElement("p");
    description.textContent =
        `${photo.created_at ? new Date(photo.created_at).toLocaleString("id-ID") : ""} · ` +
        `${photo.visibility === "public" ? "Publik" : "Pribadi"}`;

    const actions = document.createElement("div");
    actions.className = "photo-card-actions";

    const download = document.createElement("button");
    download.type = "button";
    download.textContent = "Unduh";
    download.onclick = () => downloadPhoto(photo.image_url);

    actions.appendChild(download);

    if (!admin && photo.user_id === currentUser?.id) {
        const edit = document.createElement("button");
        edit.type = "button";
        edit.textContent = "Edit";
        edit.onclick = () => editSavedPhoto(photo);
        actions.appendChild(edit);
    }

    if (admin || photo.user_id === currentUser?.id) {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Hapus";
        remove.onclick = () => deletePhoto(photo.id, photo.image_url);
        actions.appendChild(remove);
    }

    info.append(title, description);
    card.append(image, info, actions);

    return card;
}

/* =====================================================
   GALERI USER
===================================================== */

async function refreshUserGallery() {
    if (!currentUser || !db) return;

    const gallery = $("userPhotoGallery");
    if (!gallery) return;

    gallery.innerHTML = "Memuat galeri...";

    const { data, error } = await db
        .from("photos")
        .select("*")
        .eq("user_id", currentUser.id)
        .order("created_at", { ascending: false });

    if (error) {
        gallery.textContent = "Gagal memuat galeri: " + error.message;
        console.error(error);
        return;
    }

    const photos = data || [];

    if ($("galleryPhotoCount")) $("galleryPhotoCount").textContent = photos.length;
    if ($("homePhotoCount")) $("homePhotoCount").textContent = photos.length;
    if ($("profilePhotoCount")) $("profilePhotoCount").textContent = photos.length;

    const filtered = photos.filter(photo =>
        userGalleryFilter === "all" || photo.visibility === userGalleryFilter
    );

    gallery.innerHTML = "";

    if (!filtered.length) {
        gallery.innerHTML = `
            <div class="empty-state">
                <h3>Belum ada foto</h3>
                <p>Foto yang kamu simpan akan muncul di sini.</p>
            </div>
        `;
        return;
    }

    for (const photo of filtered) {
        gallery.appendChild(await createPhotoCard(photo));
    }
}

/* =====================================================
   HAPUS FOTO
===================================================== */

async function deletePhoto(id, path) {
    if (!confirm("Yakin ingin menghapus foto ini?")) return;

    try {
        const { error } = await db
            .from("photos")
            .delete()
            .eq("id", id);

        if (error) throw error;

        if (path && !/^https?:\/\//i.test(path)) {
            const { error: storageError } = await db.storage
                .from(BUCKET_NAME)
                .remove([path]);

            if (storageError) console.warn(storageError);
        }

        alert("Foto berhasil dihapus.");

        if (currentRole === "admin") {
            await renderAdminGallery();
            await refreshAdminDashboard();
        } else {
            await refreshUserGallery();
            await refreshPublicFeed();
            await refreshHomeStats();
        }

    } catch (error) {
        console.error(error);
        alert("Gagal menghapus foto: " + error.message);
    }
}

/* =====================================================
   FEED PUBLIK
===================================================== */

async function refreshPublicFeed() {
    const feed = $("publicPhotoFeed");
    if (!feed || !currentUser) return;

    feed.innerHTML = "Memuat postingan...";

    const { data, error } = await db
        .from("photos")
        .select("*")
        .eq("visibility", "public")
        .order("created_at", { ascending: false });

    if (error) {
        feed.textContent = "Gagal memuat postingan: " + error.message;
        console.error(error);
        return;
    }

    feed.innerHTML = "";

    if (!data?.length) {
        feed.innerHTML = `
            <div class="empty-state">
                <h3>Belum ada postingan</h3>
                <p>Belum ada foto publik yang dibagikan.</p>
            </div>
        `;
        return;
    }

    const userIds = [...new Set(data.map(photo => photo.user_id))];

    const { data: profiles } = await db
        .from("profiles")
        .select("id, username")
        .in("id", userIds);

    const profileMap = {};
    (profiles || []).forEach(profile => {
        profileMap[profile.id] = profile.username;
    });

    for (const photo of data) {
        feed.appendChild(await createPublicPost(
            photo,
            profileMap[photo.user_id] || "Cherry Member"
        ));
    }
}

async function createPublicPost(photo, username) {
    const post = document.createElement("article");
    post.className = "public-post";

    const header = document.createElement("div");
    header.className = "post-header";

    const name = document.createElement("strong");
    name.textContent = username;

    const date = document.createElement("small");
    date.textContent = photo.created_at
        ? new Date(photo.created_at).toLocaleString("id-ID")
        : "";

    header.append(name, date);

    const image = document.createElement("img");
    image.className = "post-image";
    image.alt = "Foto publik";
    image.src = await getPhotoURL(photo.image_url);

    const caption = document.createElement("p");
    caption.className = "post-caption";
    caption.textContent = photo.caption || "Momen dari DwiarCherry";

    const commentSection = document.createElement("div");
    commentSection.className = "comment-section";

    const commentTitle = document.createElement("h4");
    commentTitle.textContent = "Komentar";

    const commentList = document.createElement("div");

    const commentForm = document.createElement("form");
    commentForm.className = "comment-form";

    const commentInput = document.createElement("input");
    commentInput.type = "text";
    commentInput.placeholder = "Tulis komentar...";
    commentInput.maxLength = 500;
    commentInput.required = true;

    const sendButton = document.createElement("button");
    sendButton.type = "submit";
    sendButton.textContent = "Kirim";

    commentForm.append(commentInput, sendButton);
    commentSection.append(commentTitle, commentList, commentForm);

    commentForm.onsubmit = async event => {
        event.preventDefault();

        const content = commentInput.value.trim();
        if (!content) return;

        sendButton.disabled = true;

        try {
            const { error } = await db.from("comments").insert({
                photo_id: photo.id,
                user_id: currentUser.id,
                content
            });

            if (error) throw error;

            commentInput.value = "";
            await renderComments(photo.id, commentList);

        } catch (error) {
            console.error(error);
            alert("Komentar gagal dikirim: " + error.message);
        } finally {
            sendButton.disabled = false;
        }
    };

    await renderComments(photo.id, commentList);

    post.append(header, image, caption, commentSection);
    return post;
}

/* =====================================================
   KOMENTAR
===================================================== */

async function renderComments(photoId, container) {
    container.innerHTML = "";

    const { data, error } = await db
        .from("comments")
        .select("*")
        .eq("photo_id", photoId)
        .order("created_at", { ascending: true });

    if (error) {
        console.error(error);
        container.textContent = "Komentar gagal dimuat.";
        return;
    }

    if (!data?.length) {
        const empty = document.createElement("p");
        empty.textContent = "Belum ada komentar.";
        container.appendChild(empty);
        return;
    }

    const userIds = [...new Set(data.map(comment => comment.user_id))];

    const { data: profiles } = await db
        .from("profiles")
        .select("id, username")
        .in("id", userIds);

    const profileMap = {};
    (profiles || []).forEach(profile => {
        profileMap[profile.id] = profile.username;
    });

    for (const comment of data) {
        const item = document.createElement("div");
        item.className = "comment-item";

        const content = document.createElement("div");
        content.className = "comment-content";

        const author = document.createElement("strong");
        author.textContent = profileMap[comment.user_id] || "Cherry Member";

        const message = document.createElement("p");
        message.textContent = comment.content;

        content.append(author, message);

        if (comment.user_id === currentUser?.id || currentRole === "admin") {
            const remove = document.createElement("button");
            remove.type = "button";
            remove.textContent = "Hapus";
            remove.onclick = () => deleteComment(comment.id, photoId, container);
            content.appendChild(remove);
        }

        item.appendChild(content);
        container.appendChild(item);
    }
}

async function deleteComment(id, photoId, container) {
    if (!confirm("Hapus komentar ini?")) return;

    try {
        const { error } = await db
            .from("comments")
            .delete()
            .eq("id", id);

        if (error) throw error;

        await renderComments(photoId, container);

        if (currentRole === "admin") {
            await renderAdminComments();
            await refreshAdminDashboard();
        }

    } catch (error) {
        console.error(error);
        alert("Komentar gagal dihapus: " + error.message);
    }
}

/* =====================================================
   STATISTIK USER
===================================================== */

async function refreshHomeStats() {
    if (!currentUser) return;

    const [ownPhotos, publicPhotos] = await Promise.all([
        db.from("photos")
            .select("id", { count: "exact", head: true })
            .eq("user_id", currentUser.id),

        db.from("photos")
            .select("id", { count: "exact", head: true })
            .eq("visibility", "public")
    ]);

    if ($("homePhotoCount")) {
        $("homePhotoCount").textContent = ownPhotos.count || 0;
    }

    if ($("homePublicCount")) {
        $("homePublicCount").textContent = publicPhotos.count || 0;
    }

    if ($("profilePhotoCount")) {
        $("profilePhotoCount").textContent = ownPhotos.count || 0;
    }
}

/* =====================================================
   DASHBOARD ADMIN
===================================================== */

async function refreshAdminDashboard() {
    if (currentRole !== "admin") return;

    const [users, photos, publicPhotos, comments] = await Promise.all([
        db.from("profiles").select("id", { count: "exact", head: true }),
        db.from("photos").select("id", { count: "exact", head: true }),
        db.from("photos").select("id", { count: "exact", head: true }).eq("visibility", "public"),
        db.from("comments").select("id", { count: "exact", head: true })
    ]);

    if (users.error || photos.error || publicPhotos.error || comments.error) {
        console.error(users.error, photos.error, publicPhotos.error, comments.error);
    }

    if ($("totalUsers")) $("totalUsers").textContent = users.count || 0;
    if ($("totalAdminPhotos")) $("totalAdminPhotos").textContent = photos.count || 0;
    if ($("totalPublicPhotos")) $("totalPublicPhotos").textContent = publicPhotos.count || 0;
    if ($("totalComments")) $("totalComments").textContent = comments.count || 0;
}

/* =====================================================
   DAFTAR USER ADMIN
===================================================== */

async function renderAdminUsers() {
    const container = $("adminUserList");
    if (!container || currentRole !== "admin") return;

    container.textContent = "Memuat pengguna...";

    const { data, error } = await db
        .from("profiles")
        .select("id, username, role");

    if (error) {
        container.textContent = "Gagal memuat pengguna: " + error.message;
        return;
    }

    container.innerHTML = "";

    if (!data?.length) {
        container.textContent = "Belum ada pengguna.";
        return;
    }

    for (const user of data) {
        const row = document.createElement("div");
        row.className = "admin-list-item";

        const info = document.createElement("div");

        const name = document.createElement("strong");
        name.textContent = user.username || "Tanpa nama";

        const role = document.createElement("p");
        role.textContent = user.role === "admin" ? "Administrator" : "User";

        info.append(name, role);
        row.appendChild(info);
        container.appendChild(row);
    }
}

/* =====================================================
   GALERI ADMIN
===================================================== */

async function renderAdminGallery() {
    const container = $("adminPhotoGallery");
    if (!container || currentRole !== "admin") return;

    container.textContent = "Memuat foto...";

    const { data, error } = await db
        .from("photos")
        .select("*")
        .order("created_at", { ascending: false });

    if (error) {
        container.textContent = "Gagal memuat foto: " + error.message;
        return;
    }

    const photos = (data || []).filter(photo =>
        adminGalleryFilter === "all" || photo.visibility === adminGalleryFilter
    );

    container.innerHTML = "";

    if (!photos.length) {
        container.innerHTML = '<div class="empty-state">Belum ada foto.</div>';
        return;
    }

    const userIds = [...new Set(photos.map(photo => photo.user_id))];

    const { data: profiles } = await db
        .from("profiles")
        .select("id, username")
        .in("id", userIds);

    const profileMap = {};
    (profiles || []).forEach(profile => {
        profileMap[profile.id] = profile.username;
    });

    for (const photo of photos) {
        container.appendChild(await createPhotoCard(
            photo,
            true,
            profileMap[photo.user_id]
        ));
    }
}

/* =====================================================
   KOMENTAR ADMIN
===================================================== */

async function renderAdminComments() {
    const container = $("adminCommentList");
    if (!container || currentRole !== "admin") return;

    container.textContent = "Memuat komentar...";

    const { data, error } = await db
        .from("comments")
        .select("*")
        .order("created_at", { ascending: false });

    if (error) {
        container.textContent = "Gagal memuat komentar: " + error.message;
        return;
    }

    container.innerHTML = "";

    if (!data?.length) {
        container.textContent = "Belum ada komentar.";
        return;
    }

    const userIds = [...new Set(data.map(comment => comment.user_id))];

    const { data: profiles } = await db
        .from("profiles")
        .select("id, username")
        .in("id", userIds);

    const profileMap = {};
    (profiles || []).forEach(profile => {
        profileMap[profile.id] = profile.username;
    });

    for (const comment of data) {
        const row = document.createElement("div");
        row.className = "admin-list-item";

        const info = document.createElement("div");

        const author = document.createElement("strong");
        author.textContent = profileMap[comment.user_id] || "Cherry Member";

        const message = document.createElement("p");
        message.textContent = comment.content;

        info.append(author, message);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Hapus";

        remove.onclick = async () => {
            if (!confirm("Hapus komentar ini?")) return;

            const { error } = await db
                .from("comments")
                .delete()
                .eq("id", comment.id);

            if (error) {
                alert("Gagal menghapus: " + error.message);
                return;
            }

            await renderAdminComments();
            await refreshAdminDashboard();
        };

        row.append(info, remove);
        container.appendChild(row);
    }
}

/* =====================================================
   EVENT LISTENERS
===================================================== */

function attachEvents() {
    $("userLoginForm")?.addEventListener("submit", loginUser);
    $("adminLoginForm")?.addEventListener("submit", loginAdmin);

    $("startCameraBtn")?.addEventListener("click", startCamera);
    $("stopCameraBtn")?.addEventListener("click", stopCamera);
    $("captureBtn")?.addEventListener("click", capturePhoto);
    $("flipCameraBtn")?.addEventListener("click", flipCamera);

    $("savePhotoBtn")?.addEventListener("click", savePhoto);
    $("retakeBtn")?.addEventListener("click", retakePhoto);

    $("beautyRange")?.addEventListener("input", applyCameraFilter);
    $("brightnessRange")?.addEventListener("input", renderEditor);
    $("contrastRange")?.addEventListener("input", renderEditor);

    document.querySelectorAll("[data-mode]").forEach(button => {
        button.addEventListener("click", () => {
            selectedMode = button.dataset.mode;

            document.querySelectorAll("[data-mode]").forEach(item => {
                item.classList.toggle("active", item === button);
            });
        });
    });

    document.querySelectorAll("[data-timer]").forEach(button => {
        button.addEventListener("click", () => {
            selectedTimer = Number(button.dataset.timer);

            document.querySelectorAll("[data-timer]").forEach(item => {
                item.classList.toggle("active", item === button);
            });
        });
    });

    document.querySelectorAll("[data-filter]").forEach(button => {
        button.addEventListener("click", () => {
            selectedFilter = button.dataset.filter;

            document.querySelectorAll("[data-filter]").forEach(item => {
                item.classList.toggle("active", item === button);
            });

            applyCameraFilter();
        });
    });

    $("frameSelect")?.addEventListener("change", event => {
        selectedFrame = event.target.value;
        updateLiveFrame();
    });

    document.querySelectorAll("[data-visibility]").forEach(button => {
        button.addEventListener("click", () => {
            selectedVisibility = button.dataset.visibility;

            document.querySelectorAll("[data-visibility]").forEach(item => {
                item.classList.toggle("active", item === button);
            });
        });
    });

    document.querySelectorAll("[data-gallery]").forEach(button => {
        button.addEventListener("click", () => {
            userGalleryFilter = button.dataset.gallery;

            document.querySelectorAll("[data-gallery]").forEach(item => {
                item.classList.toggle("active", item === button);
            });

            refreshUserGallery();
        });
    });

    document.querySelectorAll("[data-admin-filter]").forEach(button => {
        button.addEventListener("click", () => {
            adminGalleryFilter = button.dataset.adminFilter;

            document.querySelectorAll("[data-admin-filter]").forEach(item => {
                item.classList.toggle("active", item === button);
            });

            renderAdminGallery();
        });
    });
}

/* =====================================================
   JALANKAN APLIKASI
===================================================== */

document.addEventListener("DOMContentLoaded", initializeApp);
