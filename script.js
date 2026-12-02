
/* ==========================================
   DWIARCHERRY
   Supabase + Virtual Photobooth + Gallery
========================================== */

const SUPABASE_URL = "https://khtdlhepmmrlkewmwaus.supabase.co";
const SUPABASE_KEY = "sb_publishable_fXa7Pt31X7UqjctkLkXf3Q_5MpT6jy3";
const BUCKET_NAME = "dwiarcherry";

let db = null;
let currentUser = null;
let currentProfile = null;
let currentRole = null;

let cameraStream = null;
let selectedMode = "single";
let selectedTimer = 0;
let selectedFilter = "none";
let selectedFrame = "none";
let selectedVisibility = "private";

let editorOriginalCanvas = null;
let currentEditorPhoto = null;
let editingPhoto = null;
let decorations = [];
let selectedDecoration = -1;
let draggingDecoration = false;

let userGalleryFilter = "all";
let adminGalleryFilter = "all";

const $ = id => document.getElementById(id);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/* ==========================================
   SUPABASE
========================================== */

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

/* ==========================================
   LOGIN
========================================== */

function showLogin(type) {
    $("loginPage")?.classList.remove("hidden");
    $("userApp")?.classList.add("hidden");
    $("adminApp")?.classList.add("hidden");

    $("userLoginForm")?.classList.toggle("hidden", type !== "user");
    $("adminLoginForm")?.classList.toggle("hidden", type !== "admin");

    $("userTab")?.classList.toggle("active", type === "user");
    $("adminTab")?.classList.toggle("active", type === "admin");
}

function prepareLoginForms() {
    const form = $("userLoginForm");
    if (!form || $("userRegisterNote")) return;

    const note = document.createElement("p");
    note.id = "userRegisterNote";
    note.className = "login-note";
    note.textContent = "Nama digunakan untuk membuat identitas akun kamu.";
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

    const username = $("userName").value.trim();

    if (username.length < 2 || username.length > 30) {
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
        await wait(500);

        currentProfile = await getProfile(currentUser.id);

        if (!currentProfile) {
            throw new Error("Profil pengguna belum berhasil dibuat.");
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
        alert("Login gagal: " + error.message);
    } finally {
        button.disabled = false;
        button.textContent = "Masuk sebagai User";
    }
}

async function loginAdmin(event) {
    event.preventDefault();

    const email = $("adminUsername").value.trim();
    const password = $("adminPassword").value;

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

        if (currentProfile.role === "admin") {
            currentRole = "admin";
            await enterAdminApp();
        } else {
            currentRole = "user";
            await enterUserApp();
        }
    } catch (error) {
        console.error(error);
        showLogin("user");
    }
}

/* ==========================================
   MASUK APLIKASI
========================================== */

async function enterUserApp() {
    $("loginPage").classList.add("hidden");
    $("adminApp").classList.add("hidden");
    $("userApp").classList.remove("hidden");

    $("userDisplayName").textContent = currentProfile?.username || "Pengguna";
    $("profileName").textContent = currentProfile?.username || "Pengguna";

    showUserPage("home");

    await refreshUserGallery();
    await refreshPublicFeed();
    await refreshHomeStats();
}

async function enterAdminApp() {
    $("loginPage").classList.add("hidden");
    $("userApp").classList.add("hidden");
    $("adminApp").classList.remove("hidden");

    showAdminPage("home");

    await refreshAdminDashboard();
    await renderAdminUsers();
    await renderAdminGallery();
    await renderAdminComments();
}

/* ==========================================
   NAVIGASI
========================================== */

const userPages = {
    home: "userHome",
    photobooth: "photoboothPage",
    gallery: "myGalleryPage",
    public: "publicPage",
    profile: "userProfilePage"
};

function showUserPage(page) {
    Object.values(userPages).forEach(id => $(id)?.classList.add("hidden"));

    if (userPages[page]) $(userPages[page])?.classList.remove("hidden");

    if (page !== "photobooth") stopCamera();

    if (page === "public" && db) refreshPublicFeed();
    if (page === "gallery" && db) refreshUserGallery();

    window.scrollTo({ top: 0, behavior: "smooth" });
}

const adminPages = {
    home: "adminHome",
    users: "adminUsersPage",
    gallery: "adminGalleryPage",
    comments: "adminCommentsPage"
};

function showAdminPage(page) {
    Object.values(adminPages).forEach(id => $(id)?.classList.add("hidden"));

    if (adminPages[page]) $(adminPages[page])?.classList.remove("hidden");

    if (!db) return;

    if (page === "home") refreshAdminDashboard();
    if (page === "users") renderAdminUsers();
    if (page === "gallery") renderAdminGallery();
    if (page === "comments") renderAdminComments();

    window.scrollTo({ top: 0, behavior: "smooth" });
}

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

/* ==========================================
   KAMERA
========================================== */

async function startCamera() {
    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error("Browser tidak mendukung akses kamera.");
        }

        stopCamera();

        cameraStream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
                facingMode: "user",
                width: { ideal: 1920 },
                height: { ideal: 1080 }
            }
        });

        const video = $("cameraVideo");
        video.srcObject = cameraStream;
        video.style.transform = "scaleX(-1)";
        video.classList.remove("hidden");

        await video.play();

        $("cameraPlaceholder")?.classList.add("hidden");
        $("cameraStatus").textContent = "Kamera aktif";
        $("startCameraBtn").disabled = true;
        $("captureBtn").disabled = false;

        applyCameraFilter();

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

    if ($("cameraVideo")) {
        $("cameraVideo").srcObject = null;
        $("cameraVideo").style.filter = "";
        $("cameraVideo").classList.add("hidden");
    }

    $("cameraPlaceholder")?.classList.remove("hidden");

    if ($("cameraStatus")) $("cameraStatus").textContent = "Kamera belum aktif";
    if ($("startCameraBtn")) $("startCameraBtn").disabled = false;
    if ($("captureBtn")) $("captureBtn").disabled = true;
}

/* ==========================================
   FILTER KAMERA
========================================== */

const cameraFilters = {
    none: "none",
    soft: "brightness(1.08) contrast(.96) saturate(1.12)",
    vintage: "sepia(.22) contrast(1.05) saturate(.85)",
    rosy: "brightness(1.04) saturate(1.18) sepia(.10) hue-rotate(325deg)",
    dreamy: "brightness(1.12) contrast(.90) saturate(1.10)",
    y2k: "contrast(1.12) saturate(1.35) brightness(1.06)",
    mono: "grayscale(1) contrast(1.12)",
    warm: "sepia(.16) saturate(1.20) brightness(1.05)"
};

function getActiveFilter() {
    const beauty = Number($("beautyRange")?.value || 0);
    let filter = cameraFilters[selectedFilter] || "none";

    if (beauty > 0) {
        filter += ` brightness(${1 + beauty * 0.008})`;
        filter += ` saturate(${1 + beauty * 0.012})`;
    }

    return filter;
}

function applyCameraFilter() {
    const video = $("cameraVideo");
    if (video) video.style.filter = getActiveFilter();

    if ($("beautyValue")) {
        $("beautyValue").textContent = $("beautyRange")?.value || 0;
    }
}

/* ==========================================
   AMBIL FOTO
========================================== */

function captureFrame() {
    const video = $("cameraVideo");

    if (!video.videoWidth || !video.videoHeight) {
        throw new Error("Kamera belum siap. Tunggu sebentar.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");
    ctx.save();
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.filter = getActiveFilter();
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    return canvas;
}

async function runCountdown() {
    if (selectedTimer <= 0) return;

    for (let i = selectedTimer; i > 0; i--) {
        $("cameraCountdown").textContent = i;
        $("cameraCountdown").classList.remove("hidden");
        await wait(1000);
    }

    $("cameraCountdown").classList.add("hidden");
}

async function capturePhoto() {
    if (!cameraStream) {
        alert("Buka kamera terlebih dahulu.");
        return;
    }

    const button = $("captureBtn");
    button.disabled = true;

    try {
        let finalCanvas;

        if (selectedMode === "strip") {
            finalCanvas = await captureStrip();
        } else {
            await runCountdown();
            finalCanvas = captureFrame();
        }

        currentEditorPhoto = finalCanvas;
        editingPhoto = null;
        openEditor(finalCanvas);

    } catch (error) {
        console.error(error);
        alert("Gagal mengambil foto: " + error.message);
    } finally {
        button.disabled = false;
        $("cameraCountdown")?.classList.add("hidden");
    }
}

/* ==========================================
   STRIP 4 FOTO
========================================== */

function drawCover(ctx, image, x, y, width, height) {
    const scale = Math.max(width / image.width, height / image.height);
    const sw = width / scale;
    const sh = height / scale;
    const sx = (image.width - sw) / 2;
    const sy = (image.height - sh) / 2;

    ctx.drawImage(image, sx, sy, sw, sh, x, y, width, height);
}

async function captureStrip() {
    const frames = [];

    for (let i = 0; i < 4; i++) {
        $("cameraStatus").textContent = `Foto ${i + 1} dari 4`;
        await runCountdown();
        frames.push(captureFrame());

        if (i < 3) await wait(1000);
    }

    $("cameraStatus").textContent = "Strip selesai!";

    const strip = document.createElement("canvas");
    const width = 720;
    const photoHeight = 405;
    const gap = 16;
    const margin = 24;

    strip.width = width;
    strip.height = margin * 2 + photoHeight * 4 + gap * 3 + 100;

    const ctx = strip.getContext("2d");

    ctx.fillStyle = "#fff8fb";
    ctx.fillRect(0, 0, strip.width, strip.height);

    frames.forEach((frame, index) => {
        const y = margin + index * (photoHeight + gap);

        ctx.save();
        ctx.shadowColor = "rgba(160,80,120,.16)";
        ctx.shadowBlur = 12;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(margin - 5, y - 5, width - margin * 2 + 10, photoHeight + 10);
        ctx.restore();

        drawCover(ctx, frame, margin, y, width - margin * 2, photoHeight);
    });

    ctx.fillStyle = "#d77c9f";
    ctx.font = "bold 30px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("DwiarCherry ♡", width / 2, strip.height - 32);

    return strip;
}

/* ==========================================
   EDITOR + DEKORASI EMOJI
========================================== */

function prepareEditorDecorations() {
    const panel = $("photoEditor");
    if (!panel || $("decorationTools")) return;

    const tools = document.createElement("div");
    tools.id = "decorationTools";
    tools.className = "decoration-tools";

    tools.innerHTML = `
        <h3>Dekorasi Foto</h3>
        <p>Pilih hiasan, lalu geser di atas foto untuk mengatur posisinya.</p>
        <div class="decoration-picker">
            ${["♡", "♥", "✿", "🌸", "🍒", "🎀", "✨", "⭐", "🦋", "☁️", "🌷", "💗", "୨୧", "✧"].map(emoji =>
                `<button type="button" class="decoration-choice" data-emoji="${emoji}">${emoji}</button>`
            ).join("")}
        </div>
        <button type="button" id="removeDecorationBtn" class="secondary-btn">Hapus hiasan terpilih</button>
        <button type="button" id="clearDecorationsBtn" class="secondary-btn">Hapus semua hiasan</button>
    `;

    panel.appendChild(tools);

    tools.querySelectorAll("[data-emoji]").forEach(button => {
        button.addEventListener("click", () => {
            decorations.push({
                emoji: button.dataset.emoji,
                x: 0.5,
                y: 0.5,
                size: Math.max(35, editorOriginalCanvas?.width * 0.07 || 45)
            });

            selectedDecoration = decorations.length - 1;
            renderEditor();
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

    canvas.addEventListener("pointerdown", event => {
        const rect = canvas.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width;
        const y = (event.clientY - rect.top) / rect.height;

        selectedDecoration = -1;

        for (let i = decorations.length - 1; i >= 0; i--) {
            const item = decorations[i];
            if (Math.abs(item.x - x) < 0.09 && Math.abs(item.y - y) < 0.09) {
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
        decorations[selectedDecoration].x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
        decorations[selectedDecoration].y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));

        renderEditor();
    });

    canvas.addEventListener("pointerup", () => {
        draggingDecoration = false;
    });

    canvas.addEventListener("pointercancel", () => {
        draggingDecoration = false;
    });
}

function drawFrame(ctx, width, height) {
    if (selectedFrame === "none") return;

    ctx.save();

    const colors = {
        pink: "#f6b8d1",
        cherry: "#d66b91",
        flower: "#f1c5d8",
        heart: "#e99bb8",
        ribbon: "#d6a0c2",
        classic: "#ffffff"
    };

    const color = colors[selectedFrame] || "#f6b8d1";

    if (selectedFrame === "classic") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(editorOriginalCanvas, 22, 22, width - 44, height - 65);
        ctx.fillStyle = "#c77c9d";
        ctx.font = `bold ${Math.max(18, width * 0.035)}px sans-serif`;
        ctx.textAlign = "center";
        ctx.fillText("DwiarCherry ♡", width / 2, height - 17);
        ctx.restore();
        return;
    }

    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(24, width * 0.035);
    ctx.strokeRect(12, 12, width - 24, height - 24);

    const decorationsByFrame = {
        pink: ["♡", "♡", "✿", "♡"],
        cherry: ["🍒", "🍒", "♡", "🍒"],
        flower: ["✿", "🌸", "✿", "🌸"],
        heart: ["♥", "♡", "♥", "♡"],
        ribbon: ["🎀", "୨୧", "🎀", "୨୧"]
    };

    const symbols = decorationsByFrame[selectedFrame] || ["♡", "✿", "♡", "✿"];
    const size = Math.max(24, width * 0.045);

    ctx.font = `${size}px sans-serif`;
    ctx.textAlign = "center";

    ctx.fillText(symbols[0], size, size);
    ctx.fillText(symbols[1], width - size, size);
    ctx.fillText(symbols[2], size, height - size);
    ctx.fillText(symbols[3], width - size, height - size);

    ctx.restore();
}

function drawDecorations(ctx, width, height) {
    decorations.forEach((item, index) => {
        ctx.save();
        ctx.font = `${item.size}px sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        if (index === selectedDecoration) {
            ctx.strokeStyle = "#e56e9c";
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.arc(item.x * width, item.y * height, item.size * 0.7, 0, Math.PI * 2);
            ctx.stroke();
        }

        ctx.fillText(item.emoji, item.x * width, item.y * height);
        ctx.restore();
    });
}

function openEditor(canvas) {
    $("photoEditor").classList.remove("hidden");

    editorOriginalCanvas = document.createElement("canvas");
    editorOriginalCanvas.width = canvas.width;
    editorOriginalCanvas.height = canvas.height;

    editorOriginalCanvas.getContext("2d").drawImage(canvas, 0, 0);

    decorations = [];
    selectedDecoration = -1;

    $("brightnessRange").value = 100;
    $("contrastRange").value = 100;
    $("captionInput").value = editingPhoto?.caption || "";

    renderEditor();

    $("photoEditor").scrollIntoView({ behavior: "smooth" });
}

function renderEditor() {
    if (!editorOriginalCanvas) return;

    const canvas = $("editorCanvas");
    const ctx = canvas.getContext("2d");

    canvas.width = editorOriginalCanvas.width;
    canvas.height = editorOriginalCanvas.height;

    ctx.filter =
        `brightness(${$("brightnessRange").value}%) ` +
        `contrast(${$("contrastRange").value}%)`;

    ctx.drawImage(editorOriginalCanvas, 0, 0);
    ctx.filter = "none";

    drawFrame(ctx, canvas.width, canvas.height);
    drawDecorations(ctx, canvas.width, canvas.height);
}

async function retakePhoto() {
    editingPhoto = null;
    $("photoEditor").classList.add("hidden");

    if (!cameraStream) await startCamera();
}

async function saveCanvasAsBlob(canvas) {
    return new Promise((resolve, reject) => {
        canvas.toBlob(blob => {
            if (blob) resolve(blob);
            else reject(new Error("Foto gagal diproses."));
        }, "image/jpeg", 0.94);
    });
}

/* ==========================================
   SIMPAN FOTO BARU / SIMPAN EDIT FOTO
========================================== */

async function savePhoto() {
    if (!currentUser) {
        alert("Silakan login terlebih dahulu.");
        return;
    }

    const button = $("savePhotoBtn");
    button.disabled = true;
    button.textContent = "Menyimpan...";

    try {
        const blob = await saveCanvasAsBlob($("editorCanvas"));

        if (editingPhoto) {
            const { error: uploadError } = await db.storage
                .from(BUCKET_NAME)
                .upload(editingPhoto.image_url, blob, {
                    contentType: "image/jpeg",
                    upsert: true
                });

            if (uploadError) throw uploadError;

            const { error } = await db
                .from("photos")
                .update({
                    frame_name: selectedFrame,
                    filter_name: selectedFilter,
                    caption: $("captionInput").value.trim(),
                    visibility: selectedVisibility
                })
                .eq("id", editingPhoto.id);

            if (error) throw error;

            alert("Foto berhasil diperbarui!");
            editingPhoto = null;

        } else {
            const randomId = crypto.randomUUID
                ? crypto.randomUUID()
                : Date.now() + "-" + Math.random().toString(16).slice(2);

            const path = `${currentUser.id}/${randomId}.jpg`;

            const { error: uploadError } = await db.storage
                .from(BUCKET_NAME)
                .upload(path, blob, {
                    contentType: "image/jpeg",
                    upsert: false
                });

            if (uploadError) throw uploadError;

            const { error } = await db
                .from("photos")
                .insert({
                    user_id: currentUser.id,
                    image_url: path,
                    frame_name: selectedFrame,
                    photo_mode: selectedMode,
                    filter_name: selectedFilter,
                    caption: $("captionInput").value.trim(),
                    visibility: selectedVisibility
                });

            if (error) {
                await db.storage.from(BUCKET_NAME).remove([path]);
                throw error;
            }

            alert(selectedVisibility === "public"
                ? "Foto berhasil dipublikasikan!"
                : "Foto berhasil disimpan secara pribadi!");
        }

        $("photoEditor").classList.add("hidden");
        $("captionInput").value = "";

        await refreshUserGallery();
        await refreshHomeStats();
        await refreshPublicFeed();

        if (currentRole === "admin") {
            await renderAdminGallery();
            await refreshAdminDashboard();
        }

        if (currentRole === "user") showUserPage("gallery");

    } catch (error) {
        console.error(error);
        alert("Foto gagal disimpan: " + error.message);
    } finally {
        button.disabled = false;
        button.textContent = "Simpan Foto";
    }
}

/* ==========================================
   URL FOTO DAN DOWNLOAD
========================================== */

async function getPhotoURL(path) {
    const { data, error } = await db.storage
        .from(BUCKET_NAME)
        .createSignedUrl(path, 3600);

    if (error) {
        console.error("Gagal membuka foto:", error);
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
        if (!data) throw new Error("File foto tidak ditemukan.");

        const objectURL = URL.createObjectURL(data);
        const link = document.createElement("a");

        link.href = objectURL;
        link.download = "DwiarCherry-" + Date.now() + ".jpg";
        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => URL.revokeObjectURL(objectURL), 1500);

    } catch (error) {
        console.error(error);
        alert("Foto gagal diunduh: " + error.message);
    }
}

/* ==========================================
   EDIT FOTO LAMA
========================================== */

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

        if ($("frameSelect")) $("frameSelect").value = selectedFrame;

        document.querySelectorAll("[data-visibility]").forEach(button => {
            button.classList.toggle(
                "active",
                button.dataset.visibility === selectedVisibility
            );
        });

        openEditor(canvas);

    } catch (error) {
        console.error(error);
        alert("Foto tidak dapat dibuka untuk diedit: " + error.message);
    }
}

/* ==========================================
   KARTU FOTO
========================================== */

async function createPhotoCard(photo, admin = false, username = "") {
    const card = document.createElement("article");
    card.className = "photo-card";

    const image = document.createElement("img");
    image.alt = "Foto DwiarCherry";
    image.loading = "lazy";

    const imageURL = await getPhotoURL(photo.image_url);
    if (imageURL) image.src = imageURL;

    const info = document.createElement("div");
    info.className = "photo-card-info";

    const title = document.createElement("h3");
    title.textContent = admin ? username || "Pengguna" : "Foto Saya";

    const description = document.createElement("p");
    description.textContent =
        `${new Date(photo.created_at).toLocaleString("id-ID")} · ` +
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

    info.append(title, description, actions);
    card.append(image, info);

    return card;
}

/* ==========================================
   GALERI USER
========================================== */

async function refreshUserGallery() {
    if (!currentUser || !db) return;

    const gallery = $("userPhotoGallery");
    if (!gallery) return;

    gallery.innerHTML = "";

    const { data, error } = await db
        .from("photos")
        .select("*")
        .eq("user_id", currentUser.id)
        .order("created_at", { ascending: false });

    if (error) {
        gallery.textContent = "Gagal memuat galeri.";
        console.error(error);
        return;
    }

    const photos = data || [];

    // Elemen galleryPhotoCount tidak ada di HTML lama.
    if ($("galleryPhotoCount")) $("galleryPhotoCount").textContent = photos.length;
    if ($("homePhotoCount")) $("homePhotoCount").textContent = photos.length;
    if ($("profilePhotoCount")) $("profilePhotoCount").textContent = photos.length;

    const filtered = photos.filter(photo => {
        return userGalleryFilter === "all" ||
            photo.visibility === userGalleryFilter;
    });

    if (!filtered.length) {
        gallery.innerHTML = `
            <div class="empty-state">
                <span>♡</span>
                <h3>Belum ada foto</h3>
                <p>Foto kamu akan muncul di sini.</p>
            </div>
        `;
        return;
    }

    for (const photo of filtered) {
        gallery.appendChild(await createPhotoCard(photo));
    }
}

/* ==========================================
   HAPUS FOTO
========================================== */

async function deletePhoto(id, path) {
    if (!confirm("Yakin ingin menghapus foto ini?")) return;

    try {
        const { error } = await db
            .from("photos")
            .delete()
            .eq("id", id);

        if (error) throw error;

        const { error: storageError } = await db.storage
            .from(BUCKET_NAME)
            .remove([path]);

        if (storageError) console.warn("File Storage belum terhapus:", storageError);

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

/* ==========================================
   FEED PUBLIK
========================================== */

async function refreshPublicFeed() {
    const feed = $("publicPhotoFeed");
    if (!feed || !currentUser) return;

    feed.innerHTML = "";

    const { data, error } = await db
        .from("photos")
        .select("*")
        .eq("visibility", "public")
        .order("created_at", { ascending: false });

    if (error) {
        feed.textContent = "Gagal memuat postingan.";
        console.error(error);
        return;
    }

    if (!data?.length) {
        feed.innerHTML = `
            <div class="empty-state">
                <span>♡</span>
                <h3>Belum ada postingan</h3>
                <p>Jadilah yang pertama membagikan foto!</p>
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

    const avatar = document.createElement("div");
    avatar.className = "post-avatar";
    avatar.textContent = "♡";

    const userInfo = document.createElement("div");
    userInfo.className = "post-user-info";

    const name = document.createElement("strong");
    name.textContent = username;

    const date = document.createElement("span");
    date.textContent = new Date(photo.created_at).toLocaleString("id-ID");

    userInfo.append(name, date);
    header.append(avatar, userInfo);

    const image = document.createElement("img");
    image.className = "post-image";
    image.alt = "Foto publik";
    image.src = await getPhotoURL(photo.image_url);

    const caption = document.createElement("p");
    caption.className = "post-caption";
    caption.textContent = photo.caption || "Momen dari DwiarCherry ♡";

    const actions = document.createElement("div");
    actions.className = "post-actions";

    const commentButton = document.createElement("button");
    commentButton.type = "button";
    commentButton.textContent = "Komentar";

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

    commentButton.onclick = () => {
        commentSection.scrollIntoView({ behavior: "smooth", block: "center" });
    };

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

    actions.appendChild(commentButton);
    post.append(header, image, caption, actions, commentSection);

    return post;
}

/* ==========================================
   KOMENTAR
========================================== */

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
        empty.className = "small-note";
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
            remove.className = "admin-delete-btn";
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

/* ==========================================
   STATISTIK USER
========================================== */

async function refreshHomeStats() {
    if (!currentUser) return;

    const { count, error } = await db
        .from("photos")
        .select("id", { count: "exact", head: true })
        .eq("visibility", "public");

    if (error) console.error(error);

    if ($("homePublicCount")) {
        $("homePublicCount").textContent = count || 0;
    }
}

/* ==========================================
   DASHBOARD ADMIN
========================================== */

async function refreshAdminDashboard() {
    if (currentRole !== "admin") return;

    const [users, photos, publicPhotos, comments] = await Promise.all([
        db.from("profiles").select("id", { count: "exact", head: true }),
        db.from("photos").select("id", { count: "exact", head: true }),
        db.from("photos").select("id", { count: "exact", head: true }).eq("visibility", "public"),
        db.from("comments").select("id", { count: "exact", head: true })
    ]);

    $("totalUsers").textContent = users.count || 0;
    $("totalAdminPhotos").textContent = photos.count || 0;
    $("totalPublicPhotos").textContent = publicPhotos.count || 0;
    $("totalComments").textContent = comments.count || 0;
}

/* ==========================================
   DATA PENGGUNA ADMIN
========================================== */

async function renderAdminUsers() {
    const container = $("adminUserList");
    if (currentRole !== "admin") return;

    container.textContent = "Memuat pengguna...";

    const { data, error } = await db
        .from("profiles")
        .select("id, username, role");

    if (error) {
        container.textContent = "Gagal memuat pengguna.";
        console.error(error);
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
        name.textContent = user.username;

        const role = document.createElement("small");
        role.textContent = user.role === "admin" ? "Administrator" : "User";

        info.append(name, role);
        row.appendChild(info);
        container.appendChild(row);
    }
}

/* ==========================================
   GALERI ADMIN
========================================== */

async function renderAdminGallery() {
    const container = $("adminPhotoGallery");
    if (currentRole !== "admin") return;

    container.textContent = "Memuat foto...";

    const { data, error } = await db
        .from("photos")
        .select("*")
        .order("created_at", { ascending: false });

    if (error) {
        container.textContent = "Gagal memuat foto.";
        console.error(error);
        return;
    }

    const photos = (data || []).filter(photo => {
        return adminGalleryFilter === "all" ||
            photo.visibility === adminGalleryFilter;
    });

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

/* ==========================================
   KOMENTAR ADMIN
========================================== */

async function renderAdminComments() {
    const container = $("adminCommentList");
    if (currentRole !== "admin") return;

    container.textContent = "Memuat komentar...";

    const { data, error } = await db
        .from("comments")
        .select("*")
        .order("created_at", { ascending: false });

    if (error) {
        container.textContent = "Gagal memuat komentar.";
        console.error(error);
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

        const message = document.createElement("small");
        message.textContent = comment.content;

        info.append(author, message);

        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "admin-delete-btn";
        remove.textContent = "Hapus";

        remove.onclick = async () => {
            if (!confirm("Hapus komentar ini?")) return;

            const { error } = await db
                .from("comments")
                .delete()
                .eq("id", comment.id);

            if (error) {
                alert(error.message);
                return;
            }

            await renderAdminComments();
            await refreshAdminDashboard();
        };

        row.append(info, remove);
        container.appendChild(row);
    }
}

/* ==========================================
   EVENT LISTENERS
========================================== */

function attachEvents() {
    $("userLoginForm").addEventListener("submit", loginUser);
    $("adminLoginForm").addEventListener("submit", loginAdmin);

    $("startCameraBtn").addEventListener("click", startCamera);
    $("stopCameraBtn").addEventListener("click", stopCamera);
    $("captureBtn").addEventListener("click", capturePhoto);

    $("savePhotoBtn").addEventListener("click", savePhoto);
    $("retakeBtn").addEventListener("click", retakePhoto);

    $("beautyRange").addEventListener("input", applyCameraFilter);
    $("brightnessRange").addEventListener("input", renderEditor);
    $("contrastRange").addEventListener("input", renderEditor);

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

    $("frameSelect").addEventListener("change", event => {
        selectedFrame = event.target.value;
        if (editorOriginalCanvas) renderEditor();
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

/* ==========================================
   JALANKAN APLIKASI
========================================== */

document.addEventListener("DOMContentLoaded", initializeApp);
