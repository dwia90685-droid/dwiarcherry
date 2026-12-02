
/* ==========================================
   DWIARCHERRY
   Supabase + Photobooth + Social Gallery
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

let userGalleryFilter = "all";
let adminGalleryFilter = "all";

const $ = id => document.getElementById(id);

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/* ==========================================
   LOAD SUPABASE
========================================== */

function loadSupabase() {
    return new Promise((resolve, reject) => {
        if (window.supabase) {
            resolve();
            return;
        }

        const script = document.createElement("script");
        script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";

        script.onload = resolve;
        script.onerror = () => reject(
            new Error("Supabase gagal dimuat.")
        );

        document.head.appendChild(script);
    });
}

async function initializeApp() {
    try {
        await loadSupabase();

        db = window.supabase.createClient(
            SUPABASE_URL,
            SUPABASE_KEY
        );

        prepareLoginForms();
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
        alert("Gagal menghubungkan DwiarCherry dengan Supabase.");
    }
}

/* ==========================================
   LOGIN PAGE
========================================== */

function showLogin(type) {
    $("loginPage").classList.remove("hidden");
    $("userApp").classList.add("hidden");
    $("adminApp").classList.add("hidden");

    $("userLoginForm").classList.toggle("hidden", type !== "user");
    $("adminLoginForm").classList.toggle("hidden", type !== "admin");

    $("userTab").classList.toggle("active", type === "user");
    $("adminTab").classList.toggle("active", type === "admin");
}

function prepareLoginForms() {
    const userForm = $("userLoginForm");

    if (!userForm || $("userRegisterNote")) return;

    const note = document.createElement("p");
    note.id = "userRegisterNote";
    note.className = "login-note";
    note.textContent =
        "Nama digunakan untuk membuat identitas akun kamu.";

    userForm.appendChild(note);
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

/* ==========================================
   USER LOGIN - ANONYMOUS AUTH
========================================== */

async function loginUser(event) {
    event.preventDefault();

    const username = $("userName").value.trim();

    if (username.length < 2) {
        alert("Nama minimal 2 karakter.");
        return;
    }

    if (username.length > 30) {
        alert("Nama maksimal 30 karakter.");
        return;
    }

    const button = $("userLoginForm").querySelector("button[type=submit]");
    button.disabled = true;
    button.textContent = "Memproses...";

    try {
        // Buat identitas akun tanpa password.
        const { data, error } = await db.auth.signInAnonymously({
            options: {
                data: {
                    username: username
                }
            }
        });

        if (error) throw error;

        currentUser = data.user;

        // Trigger Supabase membuat profil otomatis.
        await wait(500);

        currentProfile = await getProfile(currentUser.id);

        if (!currentProfile) {
            throw new Error("Profil pengguna belum berhasil dibuat.");
        }

        if (currentProfile.role === "admin") {
            await db.auth.signOut();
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

/* ==========================================
   ADMIN LOGIN
========================================== */

async function loginAdmin(event) {
    event.preventDefault();

    const email = $("adminUsername").value.trim();
    const password = $("adminPassword").value;

    const button = $("adminLoginForm").querySelector("button[type=submit]");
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

/* ==========================================
   RESTORE SESSION
========================================== */

async function restoreSession(user) {
    try {
        currentUser = user;
        currentProfile = await getProfile(user.id);

        if (!currentProfile) {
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
   ENTER USER / ADMIN
========================================== */

async function enterUserApp() {
    $("loginPage").classList.add("hidden");
    $("adminApp").classList.add("hidden");
    $("userApp").classList.remove("hidden");

    $("userDisplayName").textContent = currentProfile.username;
    $("profileName").textContent = currentProfile.username;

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
   PAGE NAVIGATION
========================================== */

const userPages = {
    home: "userHome",
    photobooth: "photoboothPage",
    gallery: "myGalleryPage",
    public: "publicPage",
    profile: "userProfilePage"
};

function showUserPage(page) {
    Object.values(userPages).forEach(id => {
        $(id).classList.add("hidden");
    });

    if (userPages[page]) {
        $(userPages[page]).classList.remove("hidden");
    }

    if (page === "photobooth") {
        stopCameraIfNeeded();
    }

    if (page === "public" && db) {
        refreshPublicFeed();
    }

    if (page === "gallery" && db) {
        refreshUserGallery();
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
}

const adminPages = {
    home: "adminHome",
    users: "adminUsersPage",
    gallery: "adminGalleryPage",
    comments: "adminCommentsPage"
};

function showAdminPage(page) {
    Object.values(adminPages).forEach(id => {
        $(id).classList.add("hidden");
    });

    if (adminPages[page]) {
        $(adminPages[page]).classList.remove("hidden");
    }

    if (!db) return;

    if (page === "home") refreshAdminDashboard();
    if (page === "users") renderAdminUsers();
    if (page === "gallery") renderAdminGallery();
    if (page === "comments") renderAdminComments();

    window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ==========================================
   LOGOUT
========================================== */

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

    $("userLoginForm").reset();
    $("adminLoginForm").reset();

    showLogin("user");
}

/* ==========================================
   CAMERA
========================================== */

async function startCamera() {
    try {
        if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error("Browser tidak mendukung akses kamera.");
        }

        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: "user",
                width: { ideal: 1280 },
                height: { ideal: 720 }
            },
            audio: false
        });

        $("cameraVideo").srcObject = cameraStream;
        $("cameraVideo").classList.remove("hidden");
        $("cameraPlaceholder").classList.add("hidden");

        $("cameraStatus").textContent = "Kamera aktif";
        $("startCameraBtn").disabled = true;
        $("captureBtn").disabled = false;

        applyCameraFilter();

    } catch (error) {
        alert("Kamera tidak dapat dibuka: " + error.message);
    }
}

function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    $("cameraVideo").srcObject = null;
    $("cameraVideo").style.filter = "";

    $("cameraVideo").classList.add("hidden");
    $("cameraPlaceholder").classList.remove("hidden");

    $("cameraStatus").textContent = "Kamera belum aktif";
    $("startCameraBtn").disabled = false;
    $("captureBtn").disabled = true;
}

function stopCameraIfNeeded() {
    if (cameraStream && !cameraStream.active) {
        stopCamera();
    }
}

/* ==========================================
   FILTERS
========================================== */

const cameraFilters = {
    none: "none",
    soft: "brightness(1.08) contrast(.92) saturate(1.08)",
    vintage: "sepia(.35) contrast(.9) saturate(.8)",
    rosy: "sepia(.12) saturate(1.35) hue-rotate(320deg)",
    dreamy: "brightness(1.12) saturate(1.12) contrast(.85)",
    y2k: "contrast(1.2) saturate(1.45) brightness(1.08)",
    mono: "grayscale(1) contrast(1.1)",
    warm: "sepia(.22) saturate(1.25) brightness(1.05)"
};

function applyCameraFilter() {
    if (!cameraStream) return;

    const beauty = Number($("beautyRange").value);

    let filter = cameraFilters[selectedFilter] || "none";

    if (beauty > 0) {
        filter += ` blur(${beauty * 0.025}px)`;
    }

    $("cameraVideo").style.filter = filter;
    $("beautyValue").textContent = beauty;
}

/* ==========================================
   PHOTO CAPTURE
========================================== */

function captureFrame() {
    const video = $("cameraVideo");

    const canvas = document.createElement("canvas");

    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;

    const ctx = canvas.getContext("2d");

    ctx.save();
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);

    ctx.filter = getComputedStyle(video).filter;

    ctx.drawImage(
        video,
        0,
        0,
        canvas.width,
        canvas.height
    );

    ctx.restore();

    return canvas;
}

async function capturePhoto() {
    if (!cameraStream) {
        alert("Buka kamera terlebih dahulu.");
        return;
    }

    const button = $("captureBtn");
    button.disabled = true;

    try {
        if (selectedTimer > 0) {
            for (let i = selectedTimer; i > 0; i--) {
                $("cameraCountdown").textContent = i;
                $("cameraCountdown").classList.remove("hidden");
                await wait(1000);
            }

            $("cameraCountdown").classList.add("hidden");
        }

        let finalCanvas;

        if (selectedMode === "strip") {
            finalCanvas = await captureStrip();
        } else {
            finalCanvas = captureFrame();
        }

        currentEditorPhoto = finalCanvas;

        openEditor(finalCanvas);

    } catch (error) {
        console.error(error);
        alert("Gagal mengambil foto.");
    } finally {
        button.disabled = false;
    }
}

/* ==========================================
   FOUR PHOTO STRIP
========================================== */

async function captureStrip() {
    const frames = [];

    for (let i = 0; i < 4; i++) {
        $("cameraStatus").textContent =
            `Mengambil foto ${i + 1} dari 4...`;

        if (selectedTimer > 0) {
            for (let t = selectedTimer; t > 0; t--) {
                $("cameraCountdown").textContent = t;
                $("cameraCountdown").classList.remove("hidden");
                await wait(1000);
            }

            $("cameraCountdown").classList.add("hidden");
        }

        frames.push(captureFrame());

        if (i < 3) {
            await wait(900);
        }
    }

    $("cameraStatus").textContent = "Foto selesai!";

    const width = 600;
    const height = 450;

    const strip = document.createElement("canvas");
    strip.width = width;
    strip.height = height * 4;

    const ctx = strip.getContext("2d");

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, strip.width, strip.height);

    frames.forEach((frame, index) => {
        ctx.drawImage(
            frame,
            0,
            0,
            frame.width,
            frame.height,
            15,
            index * height + 15,
            width - 30,
            height - 30
        );
    });

    return strip;
}

/* ==========================================
   PHOTO FRAME
========================================== */

function drawFrame(ctx, width, height) {
    const styles = {
        none: null,
        pink: "#f6b7d0",
        cherry: "#d96891",
        flower: "#f2c4d9",
        heart: "#e99ab9",
        ribbon: "#d9a6c7",
        classic: "#ffffff"
    };

    const color = styles[selectedFrame];

    if (!color) return;

    ctx.save();

    ctx.lineWidth = 25;
    ctx.strokeStyle = color;
    ctx.strokeRect(12, 12, width - 24, height - 24);

    if (selectedFrame === "classic") {
        ctx.lineWidth = 35;
        ctx.strokeStyle = "#ffffff";
        ctx.strokeRect(0, 0, width, height);
    }

    ctx.restore();
}

/* ==========================================
   PHOTO EDITOR
========================================== */

function openEditor(canvas) {
    $("photoEditor").classList.remove("hidden");

    editorOriginalCanvas = document.createElement("canvas");
    editorOriginalCanvas.width = canvas.width;
    editorOriginalCanvas.height = canvas.height;

    editorOriginalCanvas.getContext("2d").drawImage(canvas, 0, 0);

    $("brightnessRange").value = 100;
    $("contrastRange").value = 100;

    renderEditor();

    $("photoEditor").scrollIntoView({
        behavior: "smooth"
    });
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
}

function retakePhoto() {
    $("photoEditor").classList.add("hidden");

    if (!cameraStream) {
        startCamera();
    }
}

function saveCanvasAsBlob(canvas) {
    return new Promise(resolve => {
        canvas.toBlob(resolve, "image/jpeg", 0.9);
    });
}

/* ==========================================
   SAVE PHOTO TO SUPABASE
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
        const canvas = $("editorCanvas");
        const blob = await saveCanvasAsBlob(canvas);

        if (!blob) throw new Error("Foto gagal diproses.");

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

        const { data, error } = await db
            .from("photos")
            .insert({
                user_id: currentUser.id,
                image_url: path,
                frame_name: selectedFrame,
                photo_mode: selectedMode,
                filter_name: selectedFilter,
                caption: $("captionInput").value.trim(),
                visibility: selectedVisibility
            })
            .select()
            .single();

        if (error) {
            await db.storage.from(BUCKET_NAME).remove([path]);
            throw error;
        }

        alert(
            selectedVisibility === "public"
                ? "Foto berhasil dipublikasikan!"
                : "Foto berhasil disimpan secara pribadi!"
        );

        $("photoEditor").classList.add("hidden");
        $("captionInput").value = "";

        await refreshUserGallery();
        await refreshHomeStats();

        if (selectedVisibility === "public") {
            await refreshPublicFeed();
        }

        showUserPage("gallery");

    } catch (error) {
        console.error(error);
        alert("Foto gagal disimpan: " + error.message);
    } finally {
        button.disabled = false;
        button.textContent = "Simpan Foto";
    }
}

/* ==========================================
   SIGNED IMAGE URL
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

/* ==========================================
   PHOTO CARD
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
    title.textContent = admin
        ? username || "Pengguna"
        : "Foto Saya";

    const description = document.createElement("p");

    const date = new Date(photo.created_at).toLocaleString("id-ID");

    description.textContent =
        `${date} · ${photo.visibility === "public" ? "Publik" : "Pribadi"}`;

    const actions = document.createElement("div");
    actions.className = "photo-card-actions";

    const download = document.createElement("button");
    download.textContent = "Unduh";

    download.onclick = () => {
        const link = document.createElement("a");
        link.href = imageURL;
        link.download = "dwiarcherry-photo.jpg";
        link.click();
    };

    actions.appendChild(download);

    if (!admin || currentRole === "admin") {
        const remove = document.createElement("button");
        remove.textContent = "Hapus";

        remove.onclick = () => deletePhoto(photo.id, photo.image_url);

        actions.appendChild(remove);
    }

    info.append(title, description, actions);
    card.append(image, info);

    return card;
}

/* ==========================================
   USER GALLERY
========================================== */

async function refreshUserGallery() {
    if (!currentUser) return;

    const gallery = $("userPhotoGallery");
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

    $("galleryPhotoCount").textContent = photos.length;
    $("homePhotoCount").textContent = photos.length;
    $("profilePhotoCount").textContent = photos.length;

    const filtered = photos.filter(photo => {
        if (userGalleryFilter === "all") return true;
        return photo.visibility === userGalleryFilter;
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
        const card = await createPhotoCard(photo);
        gallery.appendChild(card);
    }
}

/* ==========================================
   DELETE PHOTO
========================================== */

async function deletePhoto(id, path) {
    if (!confirm("Yakin ingin menghapus foto ini?")) return;

    try {
        const { error: storageError } = await db.storage
            .from(BUCKET_NAME)
            .remove([path]);

        if (storageError) throw storageError;

        const { error } = await db
            .from("photos")
            .delete()
            .eq("id", id);

        if (error) throw error;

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
   PUBLIC FEED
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

    if (!data || data.length === 0) {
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
        const post = await createPublicPost(
            photo,
            profileMap[photo.user_id] || "Cherry Member"
        );

        feed.appendChild(post);
    }
}

/* ==========================================
   CREATE PUBLIC POST
========================================== */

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
    commentButton.innerHTML = `
        <i data-lucide="message-circle"></i>
        Komentar
    `;

    actions.appendChild(commentButton);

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

    commentSection.append(
        commentTitle,
        commentList,
        commentForm
    );

    commentButton.onclick = () => {
        commentSection.scrollIntoView({
            behavior: "smooth",
            block: "center"
        });
    };

    commentForm.onsubmit = async event => {
        event.preventDefault();

        const content = commentInput.value.trim();

        if (!content) return;

        sendButton.disabled = true;

        try {
            const { error } = await db
                .from("comments")
                .insert({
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

    post.append(
        header,
        image,
        caption,
        actions,
        commentSection
    );

    return post;
}

/* ==========================================
   COMMENTS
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
        return;
    }

    if (!data || data.length === 0) {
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

        const avatar = document.createElement("div");
        avatar.className = "comment-avatar";
        avatar.textContent = "♡";

        const content = document.createElement("div");
        content.className = "comment-content";

        const author = document.createElement("strong");
        author.textContent =
            profileMap[comment.user_id] || "Cherry Member";

        const message = document.createElement("p");
        message.textContent = comment.content;

        content.append(author, message);
        item.append(avatar, content);

        if (
            comment.user_id === currentUser.id ||
            currentRole === "admin"
        ) {
            const remove = document.createElement("button");
            remove.className = "admin-delete-btn";
            remove.textContent = "Hapus";

            remove.onclick = () => deleteComment(comment.id, photoId, container);

            content.appendChild(remove);
        }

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
   HOME STATISTICS
========================================== */

async function refreshHomeStats() {
    if (!currentUser) return;

    const { count: publicCount } = await db
        .from("photos")
        .select("id", { count: "exact", head: true })
        .eq("visibility", "public");

    $("homePublicCount").textContent = publicCount || 0;
}

/* ==========================================
   ADMIN DASHBOARD
========================================== */

async function refreshAdminDashboard() {
    if (currentRole !== "admin") return;

    const [users, photos, publicPhotos, comments] = await Promise.all([
        db.from("profiles").select("id", {
            count: "exact",
            head: true
        }),

        db.from("photos").select("id", {
            count: "exact",
            head: true
        }),

        db.from("photos").select("id", {
            count: "exact",
            head: true
        }).eq("visibility", "public"),

        db.from("comments").select("id", {
            count: "exact",
            head: true
        })
    ]);

    $("totalUsers").textContent = users.count || 0;
    $("totalAdminPhotos").textContent = photos.count || 0;
    $("totalPublicPhotos").textContent = publicPhotos.count || 0;
    $("totalComments").textContent = comments.count || 0;
}

/* ==========================================
   ADMIN USER LIST
========================================== */

async function renderAdminUsers() {
    const container = $("adminUserList");

    if (currentRole !== "admin") return;

    container.innerHTML = "Memuat pengguna...";

    const { data, error } = await db
        .from("profiles")
        .select("id, username, role");

    if (error) {
        container.textContent = "Gagal memuat pengguna.";
        console.error(error);
        return;
    }

    container.innerHTML = "";

    if (!data || data.length === 0) {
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
   ADMIN PHOTO GALLERY
========================================== */

async function renderAdminGallery() {
    const container = $("adminPhotoGallery");

    if (currentRole !== "admin") return;

    container.innerHTML = "Memuat foto...";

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
        if (adminGalleryFilter === "all") return true;
        return photo.visibility === adminGalleryFilter;
    });

    container.innerHTML = "";

    if (!photos.length) {
        container.innerHTML = `
            <div class="empty-state">
                <span>♡</span>
                <h3>Belum ada foto</h3>
            </div>
        `;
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
        const card = await createPhotoCard(
            photo,
            true,
            profileMap[photo.user_id]
        );

        container.appendChild(card);
    }
}

/* ==========================================
   ADMIN COMMENTS
========================================== */

async function renderAdminComments() {
    const container = $("adminCommentList");

    if (currentRole !== "admin") return;

    container.innerHTML = "Memuat komentar...";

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

    if (!data || data.length === 0) {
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
        author.textContent =
            profileMap[comment.user_id] || "Cherry Member";

        const message = document.createElement("small");
        message.textContent = comment.content;

        info.append(author, message);

        const remove = document.createElement("button");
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

    // Mode foto
    document.querySelectorAll("[data-mode]").forEach(button => {
        button.addEventListener("click", () => {
            selectedMode = button.dataset.mode;

            document.querySelectorAll("[data-mode]").forEach(item => {
                item.classList.remove("active");
            });

            button.classList.add("active");
        });
    });

    // Timer
    document.querySelectorAll("[data-timer]").forEach(button => {
        button.addEventListener("click", () => {
            selectedTimer = Number(button.dataset.timer);

            document.querySelectorAll("[data-timer]").forEach(item => {
                item.classList.remove("active");
            });

            button.classList.add("active");
        });
    });

    // Filter
    document.querySelectorAll("[data-filter]").forEach(button => {
        button.addEventListener("click", () => {
            selectedFilter = button.dataset.filter;

            document.querySelectorAll("[data-filter]").forEach(item => {
                item.classList.remove("active");
            });

            button.classList.add("active");

            applyCameraFilter();
        });
    });

    // Frame
    $("frameSelect").addEventListener("change", event => {
        selectedFrame = event.target.value;

        if (editorOriginalCanvas) renderEditor();
    });

    // Visibility
    document.querySelectorAll("[data-visibility]").forEach(button => {
        button.addEventListener("click", () => {
            selectedVisibility = button.dataset.visibility;

            document.querySelectorAll("[data-visibility]").forEach(item => {
                item.classList.remove("active");
            });

            button.classList.add("active");
        });
    });

    // Filter galeri user
    document.querySelectorAll("[data-gallery]").forEach(button => {
        button.addEventListener("click", () => {
            userGalleryFilter = button.dataset.gallery;

            document.querySelectorAll("[data-gallery]").forEach(item => {
                item.classList.remove("active");
            });

            button.classList.add("active");

            refreshUserGallery();
        });
    });

    // Filter galeri Admin
    document.querySelectorAll("[data-admin-filter]").forEach(button => {
        button.addEventListener("click", () => {
            adminGalleryFilter = button.dataset.adminFilter;

            document.querySelectorAll("[data-admin-filter]").forEach(item => {
                item.classList.remove("active");
            });

            button.classList.add("active");

            renderAdminGallery();
        });
    });

}

/* ==========================================
   START APPLICATION
========================================== */

document.addEventListener("DOMContentLoaded", initializeApp);
