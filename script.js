
/* =====================================
   DWIARCHERRY - MAIN SCRIPT
===================================== */

const ADMIN_USERNAME = "admin";
const ADMIN_PASSWORD = "cherry123";

const USERS_KEY = "dwiar_users";
const PHOTOS_KEY = "dwiar_photos";

let currentUser = null;
let currentRole = null;

let cameraStream = null;
let selectedTimer = 5;
let selectedMode = "single";
let selectedFilter = "none";
let beautyValue = 0;
let isCapturing = false;


/* =====================================
   STORAGE
===================================== */

function getUsers() {
    try {
        return JSON.parse(localStorage.getItem(USERS_KEY)) || [];
    } catch {
        return [];
    }
}

function saveUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function getPhotos() {
    try {
        return JSON.parse(localStorage.getItem(PHOTOS_KEY)) || [];
    } catch {
        return [];
    }
}

function savePhotos(photos) {
    localStorage.setItem(PHOTOS_KEY, JSON.stringify(photos));
}

function getUserPhotos() {
    return getPhotos().filter(photo => photo.user === currentUser);
}


/* =====================================
   LOGIN
===================================== */

function showLogin(type) {
    const userForm = document.getElementById("userLoginForm");
    const adminForm = document.getElementById("adminLoginForm");

    const userTab = document.getElementById("userTab");
    const adminTab = document.getElementById("adminTab");

    userForm.classList.toggle("hidden", type !== "user");
    adminForm.classList.toggle("hidden", type !== "admin");

    userTab.classList.toggle("active", type === "user");
    adminTab.classList.toggle("active", type === "admin");
}

document.getElementById("userLoginForm").addEventListener("submit", function(event) {
    event.preventDefault();

    const name = document.getElementById("userName").value.trim();

    if (!name) {
        alert("Silakan masukkan nama terlebih dahulu.");
        return;
    }

    currentUser = name;
    currentRole = "user";

    let users = getUsers();

    const existingUser = users.find(
        user => user.name.toLowerCase() === name.toLowerCase()
    );

    if (!existingUser) {
        users.push({
            name: name,
            joined: new Date().toLocaleDateString("id-ID")
        });

        saveUsers(users);
    }

    document.getElementById("loginPage").classList.add("hidden");
    document.getElementById("adminApp").classList.add("hidden");
    document.getElementById("userApp").classList.remove("hidden");

    document.getElementById("userHeaderName").textContent = name;
    document.getElementById("welcomeName").textContent = name;

    showUserPage("userHome");
    refreshUserGallery();
});


document.getElementById("adminLoginForm").addEventListener("submit", function(event) {
    event.preventDefault();

    const username = document.getElementById("adminUsername").value.trim();
    const password = document.getElementById("adminPassword").value;

    if (
        username === ADMIN_USERNAME &&
        password === ADMIN_PASSWORD
    ) {
        currentUser = null;
        currentRole = "admin";

        document.getElementById("loginPage").classList.add("hidden");
        document.getElementById("userApp").classList.add("hidden");
        document.getElementById("adminApp").classList.remove("hidden");

        showAdminPage("adminHome");
        refreshAdminDashboard();

    } else {
        alert("Username atau password admin salah.");
    }
});


/* =====================================
   LOGOUT
===================================== */

function logout() {
    stopCamera();

    currentUser = null;
    currentRole = null;

    document.getElementById("userApp").classList.add("hidden");
    document.getElementById("adminApp").classList.add("hidden");
    document.getElementById("loginPage").classList.remove("hidden");

    document.getElementById("userLoginForm").reset();
    document.getElementById("adminLoginForm").reset();

    showLogin("user");
}


/* =====================================
   USER NAVIGATION
===================================== */

function showUserPage(pageId, button) {
    if (currentRole !== "user") return;

    const pages = [
        "userHome",
        "photoboothPage",
        "myGalleryPage"
    ];

    pages.forEach(id => {
        document.getElementById(id).classList.toggle(
            "hidden",
            id !== pageId
        );
    });

    document.querySelectorAll("#userApp .nav-button").forEach(nav => {
        nav.classList.remove("active");
    });

    if (button) {
        button.classList.add("active");
    } else {
        const navButtons = document.querySelectorAll("#userApp .nav-button");

        navButtons.forEach(nav => {
            if (
                (pageId === "userHome" && nav.textContent.includes("Beranda")) ||
                (pageId === "photoboothPage" && nav.textContent.includes("Photobooth")) ||
                (pageId === "myGalleryPage" && nav.textContent.includes("Galeri"))
            ) {
                nav.classList.add("active");
            }
        });
    }

    if (pageId !== "photoboothPage") {
        stopCamera();
    }

    if (pageId === "myGalleryPage") {
        refreshUserGallery();
    }

    if (pageId === "userHome") {
        refreshUserGallery();
    }
}


/* =====================================
   ADMIN NAVIGATION
===================================== */

function showAdminPage(pageId, button) {
    if (currentRole !== "admin") return;

    const pages = [
        "adminHome",
        "adminUsersPage",
        "adminGalleryPage"
    ];

    pages.forEach(id => {
        document.getElementById(id).classList.toggle(
            "hidden",
            id !== pageId
        );
    });

    document.querySelectorAll("#adminApp .nav-button").forEach(nav => {
        nav.classList.remove("active");
    });

    if (button) {
        button.classList.add("active");
    } else {
        const navButtons = document.querySelectorAll("#adminApp .nav-button");

        navButtons.forEach(nav => {
            if (
                (pageId === "adminHome" && nav.textContent.includes("Dashboard")) ||
                (pageId === "adminUsersPage" && nav.textContent.includes("Data User")) ||
                (pageId === "adminGalleryPage" && nav.textContent.includes("Semua Foto"))
            ) {
                nav.classList.add("active");
            }
        });
    }

    if (pageId === "adminHome") refreshAdminDashboard();
    if (pageId === "adminUsersPage") renderAdminUsers();
    if (pageId === "adminGalleryPage") renderAdminGallery();
}


/* =====================================
   CAMERA
===================================== */

async function startCamera() {
    if (currentRole !== "user") return;

    const video = document.getElementById("cameraVideo");
    const placeholder = document.getElementById("cameraPlaceholder");
    const status = document.getElementById("cameraStatus");

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        alert("Kamera membutuhkan browser yang mendukung HTTPS. Buka website melalui GitHub Pages.");
        return;
    }

    try {
        stopCamera();

        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: "user",
                width: { ideal: 1280 },
                height: { ideal: 720 }
            },
            audio: false
        });

        video.srcObject = cameraStream;

        await video.play();

        placeholder.classList.add("hidden");
        status.textContent = "CAMERA ON";

        applyCameraEffects();

    } catch (error) {
        console.error(error);
        alert("Kamera tidak dapat dibuka. Periksa izin kamera pada browser kamu.");
    }
}


function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    const video = document.getElementById("cameraVideo");

    if (video) {
        video.pause();
        video.srcObject = null;
        video.style.filter = "";
        video.className = "";
    }

    const placeholder = document.getElementById("cameraPlaceholder");
    const status = document.getElementById("cameraStatus");

    if (placeholder) placeholder.classList.remove("hidden");
    if (status) status.textContent = "CAMERA OFF";
}


/* =====================================
   FILTER CAMERA
===================================== */

const filterNames = [
    "none",
    "soft",
    "vintage",
    "rosy",
    "dreamy",
    "y2k",
    "mono",
    "warm"
];

function applyCameraEffects() {
    const video = document.getElementById("cameraVideo");

    filterNames.forEach(name => {
        video.classList.remove("filter-" + name);
    });

    if (selectedFilter !== "none") {
        video.classList.add("filter-" + selectedFilter);
    }

    const beautyBlur = beautyValue / 100 * 1.2;

    const beautyBrightness = 1 + (beautyValue / 100 * 0.08);

    const computedFilter = getComputedStyle(video).filter;

    video.style.filter =
        computedFilter +
        " blur(" + beautyBlur + "px)" +
        " brightness(" + beautyBrightness + ")";
}


document.querySelectorAll(".filter-btn").forEach(button => {
    button.addEventListener("click", function() {
        selectedFilter = this.dataset.filter;

        document.querySelectorAll(".filter-btn").forEach(item => {
            item.classList.remove("selected");
        });

        this.classList.add("selected");

        applyCameraEffects();
    });
});


/* =====================================
   BEAUTY EFFECT
===================================== */

const beautyRange = document.getElementById("beautyRange");
const beautyText = document.getElementById("beautyValue");

beautyRange.addEventListener("input", function() {
    beautyValue = Number(this.value);

    beautyText.textContent = beautyValue + "%";

    applyCameraEffects();
});


/* =====================================
   PHOTO MODE
===================================== */

document.querySelectorAll("[data-mode]").forEach(button => {
    button.addEventListener("click", function() {
        selectedMode = this.dataset.mode;

        document.querySelectorAll("[data-mode]").forEach(item => {
            item.classList.remove("selected");
        });

        this.classList.add("selected");
    });
});


/* =====================================
   TIMER
===================================== */

document.querySelectorAll("[data-timer]").forEach(button => {
    button.addEventListener("click", function() {
        selectedTimer = Number(this.dataset.timer);

        document.querySelectorAll("[data-timer]").forEach(item => {
            item.classList.remove("selected");
        });

        this.classList.add("selected");
    });
});


async function runCountdown() {
    const countdown = document.getElementById("cameraCountdown");

    for (let number = selectedTimer; number > 0; number--) {
        countdown.textContent = number;
        await wait(1000);
    }

    countdown.textContent = "CHEESE!";
    await wait(400);

    countdown.textContent = "";
}


function wait(milliseconds) {
    return new Promise(resolve => setTimeout(resolve, milliseconds));
}


/* =====================================
   TAKE PHOTO
===================================== */

function capturePhoto() {
    const video = document.getElementById("cameraVideo");

    const canvas = document.createElement("canvas");

    const originalWidth = video.videoWidth;
    const originalHeight = video.videoHeight;

    const scale = Math.min(1, 1280 / originalWidth);

    canvas.width = Math.round(originalWidth * scale);
    canvas.height = Math.round(originalHeight * scale);

    const context = canvas.getContext("2d");

    context.save();

    // Membuat hasil foto mengikuti tampilan kamera mirror.
    context.translate(canvas.width, 0);
    context.scale(-1, 1);

    context.filter = video.style.filter || "none";

    context.drawImage(
        video,
        0,
        0,
        canvas.width,
        canvas.height
    );

    context.restore();

    return canvas;
}


function createPhotoStrip(images) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    const gap = 12;
    const columns = 2;
    const rows = 2;

    const photoWidth = images[0].width;
    const photoHeight = images[0].height;

    canvas.width = photoWidth * columns + gap * 3;
    canvas.height = photoHeight * rows + gap * 3;

    context.fillStyle = "#fff0f5";
    context.fillRect(0, 0, canvas.width, canvas.height);

    images.forEach((image, index) => {
        const column = index % columns;
        const row = Math.floor(index / columns);

        const x = gap + column * (photoWidth + gap);
        const y = gap + row * (photoHeight + gap);

        context.drawImage(image, x, y, photoWidth, photoHeight);
    });

    return canvas;
}


function saveNewPhoto(canvas) {
    const photos = getPhotos();

    const photo = {
        id: Date.now().toString() + Math.random().toString(16).slice(2),
        user: currentUser,
        image: canvas.toDataURL("image/jpeg", 0.78),
        filter: selectedFilter,
        date: new Date().toLocaleString("id-ID")
    };

    photos.unshift(photo);
    savePhotos(photos);

    return photo;
}


async function takePhoto() {
    if (currentRole !== "user") return;

    if (isCapturing) return;

    const video = document.getElementById("cameraVideo");

    if (!cameraStream || !video.videoWidth) {
        alert("Nyalakan kamera terlebih dahulu.");
        return;
    }

    isCapturing = true;

    const captureButton = document.getElementById("captureBtn");
    captureButton.disabled = true;

    try {
        if (selectedMode === "single") {
            await runCountdown();

            const photo = capturePhoto();
            saveNewPhoto(photo);

        } else {
            const shots = [];

            for (let index = 0; index < 4; index++) {
                await runCountdown();

                shots.push(capturePhoto());

                if (index < 3) {
                    await wait(500);
                }
            }

            const strip = createPhotoStrip(shots);
            saveNewPhoto(strip);
        }

        refreshUserGallery();

        alert("Foto berhasil disimpan ke galeri kamu!");

    } catch (error) {
        console.error(error);
        alert("Terjadi kesalahan saat mengambil foto.");
    } finally {
        isCapturing = false;
        captureButton.disabled = false;
        document.getElementById("cameraCountdown").textContent = "";
    }
}


/* =====================================
   CAMERA BUTTON EVENTS
===================================== */

document.getElementById("startCameraBtn").addEventListener(
    "click",
    startCamera
);

document.getElementById("stopCameraBtn").addEventListener(
    "click",
    stopCamera
);

document.getElementById("captureBtn").addEventListener(
    "click",
    takePhoto
);


/* =====================================
   GALLERY CARD
===================================== */

function createPhotoCard(photo, admin = false) {
    const card = document.createElement("article");

    card.style.cssText = `
        background: white;
        border: 1px solid #f1d4df;
        border-radius: 14px;
        padding: 10px;
        overflow: hidden;
    `;

    const image = document.createElement("img");
    image.src = photo.image;
    image.alt = "Foto DwiarCherry";

    image.style.cssText = `
        display: block;
        width: 100%;
        aspect-ratio: 4 / 3;
        object-fit: cover;
        border-radius: 9px;
        background: #fff0f5;
    `;

    const details = document.createElement("div");
    details.style.cssText = "padding: 10px 2px;";

    const title = document.createElement("strong");
    title.textContent = admin ? photo.user : "My Photo";
    title.style.cssText = "font-size: 12px;";

    const date = document.createElement("p");
    date.textContent = photo.date || "";
    date.style.cssText = "font-size: 10px; color: #a58a97; margin-top: 5px;";

    details.appendChild(title);
    details.appendChild(date);

    const actions = document.createElement("div");
    actions.style.cssText = "display: flex; gap: 7px; flex-wrap: wrap;";

    const download = document.createElement("button");
    download.textContent = "Download";
    download.className = "secondary-btn";
    download.addEventListener("click", () => {
        downloadPhoto(photo);
    });

    actions.appendChild(download);

    if (admin || photo.user === currentUser) {
        const remove = document.createElement("button");
        remove.textContent = "Hapus";
        remove.className = "secondary-btn";

        remove.addEventListener("click", () => {
            deletePhoto(photo.id);
        });

        actions.appendChild(remove);
    }

    card.appendChild(image);
    card.appendChild(details);
    card.appendChild(actions);

    return card;
}


function downloadPhoto(photo) {
    const link = document.createElement("a");

    link.href = photo.image;
    link.download = "DwiarCherry-" + photo.id + ".jpg";

    document.body.appendChild(link);
    link.click();
    link.remove();
}


function deletePhoto(id) {
    if (!confirm("Yakin ingin menghapus foto ini?")) return;

    const photos = getPhotos().filter(photo => photo.id !== id);

    savePhotos(photos);

    refreshUserGallery();
    refreshAdminDashboard();
    renderAdminGallery();
}


/* =====================================
   USER GALLERY
===================================== */

function refreshUserGallery() {
    if (currentRole !== "user") return;

    const photos = getUserPhotos();

    document.getElementById("homePhotoCount").textContent = photos.length;
    document.getElementById("galleryPhotoCount").textContent =
        photos.length + " Photos";

    const gallery = document.getElementById("userPhotoGallery");

    gallery.innerHTML = "";

    if (photos.length === 0) {
        const empty = document.createElement("div");

        empty.className = "empty-gallery";
        empty.innerHTML = `
            <h3>Belum ada foto</h3>
            <p>Mulai photobooth untuk mengisi galeri kamu.</p>
        `;

        gallery.appendChild(empty);
        return;
    }

    photos.forEach(photo => {
        gallery.appendChild(createPhotoCard(photo));
    });
}


/* =====================================
   ADMIN DASHBOARD
===================================== */

function refreshAdminDashboard() {
    if (currentRole !== "admin") return;

    const users = getUsers();
    const photos = getPhotos();

    document.getElementById("totalUsers").textContent = users.length;

    document.getElementById("totalAdminPhotos").textContent =
        photos.length;
}


/* =====================================
   ADMIN USER LIST
===================================== */

function renderAdminUsers() {
    if (currentRole !== "admin") return;

    const users = getUsers();
    const photos = getPhotos();

    const container = document.getElementById("adminUserList");

    container.innerHTML = "";

    if (users.length === 0) {
        container.textContent = "Belum ada pengguna yang terdaftar.";
        return;
    }

    const table = document.createElement("table");

    table.style.cssText = `
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
        text-align: left;
    `;

    table.innerHTML = `
        <thead>
            <tr style="background:#fff0f5;">
                <th style="padding:14px;">No.</th>
                <th style="padding:14px;">Nama Pengguna</th>
                <th style="padding:14px;">Tanggal Bergabung</th>
                <th style="padding:14px;">Jumlah Foto</th>
            </tr>
        </thead>
        <tbody></tbody>
    `;

    const tbody = table.querySelector("tbody");

    users.forEach((user, index) => {
        const count = photos.filter(
            photo => photo.user === user.name
        ).length;

        const row = document.createElement("tr");

        const values = [
            index + 1,
            user.name,
            user.joined || "-",
            count + " foto"
        ];

        values.forEach(value => {
            const cell = document.createElement("td");

            cell.textContent = value;
            cell.style.cssText =
                "padding:14px; border-bottom:1px solid #f1d4df;";

            row.appendChild(cell);
        });

        tbody.appendChild(row);
    });

    container.appendChild(table);
}


/* =====================================
   ADMIN GALLERY
===================================== */

function renderAdminGallery() {
    if (currentRole !== "admin") return;

    const photos = getPhotos();

    const gallery = document.getElementById("adminPhotoGallery");

    gallery.innerHTML = "";

    if (photos.length === 0) {
        const empty = document.createElement("div");

        empty.className = "empty-gallery";
        empty.innerHTML = `
            <h3>Belum ada foto</h3>
            <p>Foto dari pengguna akan muncul di sini.</p>
        `;

        gallery.appendChild(empty);
        return;
    }

    photos.forEach(photo => {
        gallery.appendChild(createPhotoCard(photo, true));
    });
}


/* =====================================
   INITIAL STATE
===================================== */

showLogin("user");
