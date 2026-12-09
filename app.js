/* ==========================================================================
   RUANG AKSARA — Core Application Logic (EduPortfolio Integration Ready)
   Firebase (aksara-95c10) + LocalStorage Fallback + Prolog/Bab + Logbook +
   Outline + Mentor Feedback + Cover Compression + Internal Notifications
   ========================================================================== */

// Konfigurasi Endpoint Backend Aksara AI:
// - Untuk deploy Vercel (default): '/api/aksara-ai'
// - Untuk hosting PHP sekolah: './aksara-ai.php'
const AI_API_ENDPOINT = '/api/aksara-ai'; // Ganti ke './aksara-ai.php' jika di-hosting di server PHP sekolah

const firebaseConfig = {
    apiKey: "AIzaSyCuQNnAsQe3Epcwiy08yHPKvc4ufvXM5kA",
    authDomain: "aksara-95c10.firebaseapp.com",
    projectId: "aksara-95c10",
    storageBucket: "aksara-95c10.firebasestorage.app",
    messagingSenderId: "594843441511",
    appId: "1:594843441511:web:fd75fc379ac09aa163b7c2",
    measurementId: "G-JPCVRCM8P1"
};

const USE_FIREBASE = Boolean(firebaseConfig.apiKey && firebaseConfig.apiKey.length > 5);
let auth = null;
let db = null;
let fbAuthMod = null;
let fbStoreMod = null;
let notifUnsubscribe = null;

const DAILY_SHARE_LIMIT = 3;

const avatarOptions = [
    "photo 1.png", "photo 2.png", "photo 3.png", "photo 4.png",
    "photo 5.png", "photo 6.png", "photo 7.png"
];

// Akun testing tetap untuk developer (bisa masuk via username "arya" atau NIS "24110157", password "123")
const BUILTIN_DEV_ACCOUNT = {
    username: 'arya',
    nis: '24110157',
    kelas: 'XII C1',
    aliases: ['arya', '24110157'],
    password: '123',
    name: 'Arya Pramana Ramadhan',
    penName: '',
    role: 'dev',
    jabatan: 'Ketua',
    bio: 'Developer & Penulis Ruang Aksara.',
    avatar: 'photo 1.png',
    useGrayscale: false
};

// ==========================================================================
// UTILITIES: SENSOR KATA, HTML ESCAPE, WORD COUNT, COMPRESS IMAGE, DATE
// ==========================================================================

const filterKataKasar = (text) => {
    if (!text) return text;
    const badWords = [
        'anjing', 'babi', 'bangsat', 'kontol', 'memek', 'ngentot',
        'tolol', 'goblok', 'bajingan', 'kampret', 'bodoh', 'sialan', 'asu', 'jancok'
    ];
    let filtered = text;
    badWords.forEach(word => {
        const regex = new RegExp(`\\b${word}\\b`, 'gi');
        filtered = filtered.replace(regex, '***');
    });
    return filtered;
};

const escapeHtml = (str) => {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

const countWordsFromText = (text) => {
    const clean = (text || '').trim();
    if (!clean) return 0;
    return clean.split(/\s+/).filter(Boolean).length;
};

const countWordsFromHtml = (html) => {
    if (!html) return 0;
    const div = document.createElement('div');
    div.innerHTML = html;
    return countWordsFromText(div.innerText || div.textContent || '');
};

const getTodayIso = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
};

const formatDateIndo = (isoDate) => {
    if (!isoDate) return '-';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    const dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return dt.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};

const formatRelativeTime = (ts) => {
    if (!ts) return 'Baru saja';
    const diffMs = Date.now() - Number(ts);
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'Baru saja';
    if (diffMin < 60) return `${diffMin} menit lalu`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr} jam lalu`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 7) return `${diffDay} hari lalu`;
    return new Date(Number(ts)).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

const formatNumberId = (n) => Number(n || 0).toLocaleString('id-ID');

const compressImageToBase64 = (file, maxWidth = 480, maxHeight = 720, quality = 0.78) => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Gagal membaca berkas gambar.'));
        reader.onload = (ev) => {
            const img = new Image();
            img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
            img.onload = () => {
                let { width, height } = img;
                const ratio = Math.min(maxWidth / width, maxHeight / height, 1);
                width = Math.round(width * ratio);
                height = Math.round(height * ratio);

                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#0f172a';
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);

                const compressed = canvas.toDataURL('image/jpeg', quality);
                resolve(compressed);
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    });
};

// ==========================================================================
// DATA MIGRATION & NORMALIZATION FOR WORKS (PROLOG & BAB + OUTLINE)
// ==========================================================================

const normalizeWork = (w) => {
    if (!w) return w;
    const copy = { ...w };
    copy.id = Number(copy.id) || Date.now();
    copy.title = copy.title || 'Tanpa Judul';
    copy.genre = copy.genre || 'Fiksi Remaja';
    copy.status = copy.status || 'On-going';
    copy.visibilitas = copy.visibilitas || 'Publik';
    copy.price = Number(copy.price || 0);
    copy.desc = copy.desc || '';
    copy.dailyTarget = Number(copy.dailyTarget || 500);
    copy.likedBy = Array.isArray(copy.likedBy) ? copy.likedBy : [];
    copy.comments = Array.isArray(copy.comments) ? copy.comments : [];
    copy.buyers = Array.isArray(copy.buyers) ? copy.buyers : [];
    copy.outlineNotes = copy.outlineNotes || '';
    copy.updatedAt = copy.updatedAt || copy.id;

    // Bersihkan legacy cover HTML string jadi empty agar dirender oleh generator estetik baru
    if (typeof copy.cover === 'string' && copy.cover.trim().startsWith('<div')) {
        copy.cover = '';
    }

    if (!copy.wordStats || typeof copy.wordStats !== 'object') {
        copy.wordStats = { Sen: 0, Sel: 0, Rab: 0, Kam: 0, Jum: 0, Sab: 0, Min: 0, monthly: {} };
    } else if (!copy.wordStats.monthly) {
        copy.wordStats.monthly = {};
    }

    // Pastikan setiap novel memiliki struktur chapters (Prolog & Bab)
    copy.allowEmptyChapters = Boolean(copy.allowEmptyChapters);
    const hasLegacyContent = typeof copy.content === 'string' && copy.content.trim().length > 0;
    if (!Array.isArray(copy.chapters) || (copy.chapters.length === 0 && !copy.allowEmptyChapters && hasLegacyContent)) {
        const legacyContent = copy.content || '';
        copy.chapters = [{
            id: 'bab-1',
            type: 'bab',
            title: 'Bab 1',
            content: legacyContent,
            outline: '',
            wordCount: countWordsFromHtml(legacyContent),
            updatedAt: copy.updatedAt,
            history: []
        }];
    } else {
        copy.chapters = copy.chapters.map((ch, idx) => ({
            id: ch.id || (ch.type === 'prolog' ? 'prolog' : `bab-${idx + 1}`),
            type: ch.type === 'prolog' ? 'prolog' : 'bab',
            title: ch.title || (ch.type === 'prolog' ? 'Prolog' : `Bab ${idx + 1}`),
            content: ch.content || '',
            outline: ch.outline || '',
            wordCount: typeof ch.wordCount === 'number' ? ch.wordCount : countWordsFromHtml(ch.content || ''),
            updatedAt: ch.updatedAt || copy.updatedAt,
            history: Array.isArray(ch.history)
                ? ch.history.slice(0, 15).map((h, hIdx) => ({
                    id: h.id || `rev-${h.savedAt || Date.now()}-${hIdx}`,
                    savedAt: Number(h.savedAt) || copy.updatedAt,
                    reason: h.reason || 'Otomatis',
                    title: h.title || ch.title || '',
                    outline: h.outline || '',
                    content: h.content || '',
                    wordCount: typeof h.wordCount === 'number' ? h.wordCount : countWordsFromHtml(h.content || '')
                }))
                : []
        }));
    }

    return copy;
};

const getWorkTotalWords = (w) => {
    const nw = normalizeWork(w);
    return nw.chapters.reduce((sum, ch) => sum + (typeof ch.wordCount === 'number' ? ch.wordCount : countWordsFromHtml(ch.content)), 0);
};

const combineChaptersHtml = (chapters) => {
    return (chapters || []).map(ch => `<h1>${escapeHtml(ch.title)}</h1>${ch.content || ''}`).join('<hr>');
};

// ==========================================================================
// APPLICATION STATE
// ==========================================================================

const loadStoredArray = (newKey, fallbackKeys = []) => {
    try {
        const raw = localStorage.getItem(newKey);
        if (raw) return JSON.parse(raw);
        for (const k of fallbackKeys) {
            const fb = localStorage.getItem(k);
            if (fb) return JSON.parse(fb);
        }
    } catch (e) { }
    return [];
};

const appState = {
    currentUser: null,
    users: loadStoredArray('aksara_data_users_v28', ['aksara_data_users_v27', 'aksara_data_users_v26']),
    works: loadStoredArray('aksara_data_works_v28', []).map(normalizeWork),
    shares: loadStoredArray('aksara_data_shares_v28', []),
    bookmarks: loadStoredArray('aksara_data_bookmarks_v28', []),
    libraryBooks: loadStoredArray('aksara_data_library_v28', ['aksara_data_library_v27', 'aksara_data_library_v26']),
    logbooks: loadStoredArray('aksara_data_logbooks_v28', []),
    mentorFeedback: loadStoredArray('aksara_data_mentor_feedback_v28', []),
    notifications: loadStoredArray('aksara_data_notifications_v28', []),

    activeStoryId: null,
    activeChapterIdx: 0,
    activeDetailWorkId: null,
    activeLogbookWorkId: null,
    initialWordCount: 0,
    editBookId: null,
    targetRedeemWorkId: null,
    activeCommentContext: { type: null, id: null },
    chatHistory: [],
    isChatSending: false,

    // Role & Access Helpers
    isDev(u = this.currentUser) {
        return Boolean(u && u.role === 'dev');
    },
    isPembimbing(u = this.currentUser) {
        return Boolean(u && (u.role === 'pembimbing' || (u.jabatan || '').toLowerCase() === 'pembimbing'));
    },
    isMentorOrDev(u = this.currentUser) {
        return this.isDev(u) || this.isPembimbing(u);
    },
    isPengurusInti(u = this.currentUser) {
        return Boolean(u && ['Ketua', 'Wakil Ketua', 'Sekretaris', 'Bendahara'].includes(u.jabatan));
    },
    canSeeStats(work, u = this.currentUser) {
        if (!u || !work) return false;
        return work.authorUser === u.username || this.isMentorOrDev(u) || this.isPengurusInti(u);
    },

    async initFirebase() {
        if (!USE_FIREBASE) return;
        try {
            const appModule = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js");
            const authModule = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js");
            const fsModule = await import("https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js");

            const app = appModule.initializeApp(firebaseConfig);
            auth = authModule.getAuth(app);
            db = fsModule.getFirestore(app);
            fbAuthMod = authModule;
            fbStoreMod = fsModule;

            // Koleksi announcements dari web admin ke-2 TIDAK dipakai lagi (Mandiri)
            this.loadLibraryFromFirebase();
            this.loadWorksFromFirebase();
            this.loadUsersFromFirebase();
            this.loadSharesFromFirebase();
            this.loadLogbooksFromFirebase();
            this.loadMentorFeedbackFromFirebase();
            this.subscribeNotifications();
        } catch (error) {
            console.warn("Firebase offline / fallback ke LocalStorage:", error);
        }
    },

    ensureBuiltinDevAccount() {
        const idx = this.users.findIndex(u => BUILTIN_DEV_ACCOUNT.aliases.includes((u.username || '').toLowerCase()));
        if (idx === -1) {
            this.users.push({
                username: BUILTIN_DEV_ACCOUNT.username,
                nis: BUILTIN_DEV_ACCOUNT.nis,
                kelas: BUILTIN_DEV_ACCOUNT.kelas,
                password: BUILTIN_DEV_ACCOUNT.password,
                name: BUILTIN_DEV_ACCOUNT.name,
                penName: BUILTIN_DEV_ACCOUNT.penName,
                role: BUILTIN_DEV_ACCOUNT.role,
                jabatan: BUILTIN_DEV_ACCOUNT.jabatan,
                bio: BUILTIN_DEV_ACCOUNT.bio,
                avatar: BUILTIN_DEV_ACCOUNT.avatar,
                useGrayscale: BUILTIN_DEV_ACCOUNT.useGrayscale
            });
        } else {
            this.users[idx] = {
                ...this.users[idx],
                nis: this.users[idx].nis || BUILTIN_DEV_ACCOUNT.nis,
                kelas: this.users[idx].kelas || BUILTIN_DEV_ACCOUNT.kelas,
                penName: this.users[idx].penName || '',
                role: 'dev',
                password: this.users[idx].password || BUILTIN_DEV_ACCOUNT.password
            };
        }
    },

    async init() {
        this.ensureBuiltinDevAccount();

        const session = localStorage.getItem('aksara_session_v28')
            || localStorage.getItem('aksara_session_v27')
            || localStorage.getItem('aksara_session_v26');
        if (session) {
            try {
                this.currentUser = JSON.parse(session);
                if (this.currentUser && BUILTIN_DEV_ACCOUNT.aliases.includes((this.currentUser.username || '').toLowerCase())) {
                    this.currentUser.nis = this.currentUser.nis || BUILTIN_DEV_ACCOUNT.nis;
                    this.currentUser.kelas = this.currentUser.kelas || BUILTIN_DEV_ACCOUNT.kelas;
                }
                if (this.currentUser) {
                    if (typeof this.currentUser.penName !== 'string') this.currentUser.penName = '';
                    if (!this.currentUser.kelas) {
                        this.currentUser.kelas = this.isPembimbing(this.currentUser) ? 'Guru Pendamping' : 'Siswa Sastrakreasi';
                    }
                }
                localStorage.setItem('aksara_session_v28', JSON.stringify(this.currentUser));
                localStorage.setItem('aksara_session_v27', JSON.stringify(this.currentUser));
            } catch (e) {
                this.currentUser = null;
            }
        }

        if (this.libraryBooks.length === 0) {
            this.libraryBooks.push({
                id: 1,
                title: 'Panduan PUEBI & EYD V',
                desc: 'Standar penulisan baku bahasa Indonesia untuk penulis Sastrakreasi',
                cover: 'https://placehold.co/300x450/1e1b4b/f5c451?text=PUEBI',
                link: 'https://drive.google.com/file/d/14z2OALQzS7f9K7R5-GZzQn5M9nF4m0Gz/preview',
                createdAt: Date.now()
            });
            this.saveData();
        }

        this.updateHeroDate();
        this.initSchoolSSO();
        this.initFirebase();
        ui.setupAvatarGrid();
        ui.updateNavAuth();
        ui.navigate('beranda');
        ui.observeElements();

        document.addEventListener('fullscreenchange', () => {
            if (!document.fullscreenElement && window.ui.isWriterMode) {
                window.ui.toggleWriterMode();
            }
        });
    },

    updateHeroDate() {
        const el = document.getElementById('hero-date-label');
        if (el) {
            const todayStr = new Date().toLocaleDateString('id-ID', {
                weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
            });
            el.innerText = `${todayStr} • Ruang Aksara`;
        }
    },

    // ======================================================================
    // INTEGRASI SSO / AUTO-LOGIN AKUN SEKOLAH (PORTAL EDUPORTFOLIO)
    // ======================================================================

    initSchoolSSO() {
        try {
            // 1. Cek query URL dari portal sekolah (?sso_user=...&sso_name=...&sso_kelas=...&sso_nis=...&sso_role=...)
            if (typeof window !== 'undefined' && window.location && window.location.search) {
                const params = new URLSearchParams(window.location.search);
                const ssoUser = (params.get('sso_user') || params.get('user') || params.get('nis') || '').trim().toLowerCase();
                if (ssoUser) {
                    const ssoPayload = {
                        username: ssoUser,
                        nis: (params.get('sso_nis') || params.get('nis') || '').trim(),
                        kelas: (params.get('sso_kelas') || params.get('kelas') || '').trim(),
                        name: (params.get('sso_name') || params.get('name') || ssoUser).trim(),
                        role: (params.get('sso_role') || params.get('role') || '').trim().toLowerCase(),
                        jabatan: (params.get('sso_jabatan') || params.get('jabatan') || '').trim(),
                        avatar: (params.get('sso_avatar') || params.get('avatar') || '').trim()
                    };
                    this.loginFromSchoolPortal(ssoPayload, true);
                    if (window.history && window.history.replaceState) {
                        window.history.replaceState({}, document.title, window.location.pathname);
                    }
                    return;
                }
            }

            // 2. Cek objek global window.EDUPORTFOLIO_USER atau session/localStorage portal sekolah
            const portalObj = (typeof window !== 'undefined' && window.EDUPORTFOLIO_USER)
                || JSON.parse((typeof sessionStorage !== 'undefined' && sessionStorage.getItem('eduportfolio_user')) || 'null')
                || JSON.parse(localStorage.getItem('eduportfolio_user') || 'null');

            if (portalObj && (portalObj.username || portalObj.nis)) {
                this.loginFromSchoolPortal({
                    username: String(portalObj.username || portalObj.nis).trim().toLowerCase(),
                    nis: String(portalObj.nis || '').trim(),
                    kelas: String(portalObj.kelas || portalObj.class || '').trim(),
                    name: String(portalObj.name || portalObj.nama || portalObj.username || portalObj.nis).trim(),
                    role: String(portalObj.role || '').trim().toLowerCase(),
                    jabatan: String(portalObj.jabatan || '').trim(),
                    avatar: portalObj.avatar || ''
                }, true);
            }

            // 3. Listener postMessage untuk integrasi iframe dari portal utama sekolah
            if (typeof window !== 'undefined' && window.addEventListener) {
                window.addEventListener('message', (event) => {
                    const msg = event && event.data;
                    if (msg && msg.type === 'EDUPORTFOLIO_SSO' && msg.user && (msg.user.username || msg.user.nis)) {
                        this.loginFromSchoolPortal({
                            username: String(msg.user.username || msg.user.nis).trim().toLowerCase(),
                            nis: String(msg.user.nis || '').trim(),
                            kelas: String(msg.user.kelas || msg.user.class || '').trim(),
                            name: String(msg.user.name || msg.user.nama || msg.user.username || msg.user.nis).trim(),
                            role: String(msg.user.role || '').trim().toLowerCase(),
                            jabatan: String(msg.user.jabatan || '').trim(),
                            avatar: msg.user.avatar || ''
                        }, false);
                    }
                });
            }
        } catch (e) {
            console.warn('SSO check dilewati:', e);
        }
    },

    loginFromSchoolPortal(schoolUser, silent = false) {
        if (!schoolUser || !schoolUser.username) return;
        const uname = schoolUser.username.trim().toLowerCase().replace(/\s+/g, '');
        if (!uname) return;

        const existing = this.users.find(u => u.username === uname);
        let role = schoolUser.role || existing?.role || 'member';
        let jabatan = schoolUser.jabatan || existing?.jabatan || 'Anggota';

        if (['arya', '24110157', 'arya12', 'admin', 'dev'].includes(uname)) {
            role = 'dev';
        } else if (role === 'pembimbing' || role === 'guru' || jabatan.toLowerCase() === 'pembimbing' || ['pembimbing', 'guru'].includes(uname)) {
            role = 'pembimbing';
            jabatan = 'Pembimbing';
        }

        const defaultKelas = role === 'pembimbing'
            ? 'Guru Pendamping'
            : (BUILTIN_DEV_ACCOUNT.aliases.includes(uname) ? BUILTIN_DEV_ACCOUNT.kelas : 'Siswa Sastrakreasi');

        const merged = {
            ...(existing || {}),
            username: uname,
            nis: schoolUser.nis || existing?.nis || (/^\d{5,}$/.test(uname) ? uname : ''),
            kelas: schoolUser.kelas || existing?.kelas || defaultKelas,
            name: schoolUser.name || existing?.name || uname,
            penName: existing?.penName || '',
            role,
            jabatan,
            bio: existing?.bio || '',
            avatar: schoolUser.avatar || existing?.avatar || avatarOptions[0],
            useGrayscale: Boolean(existing?.useGrayscale),
            authSource: 'school_sso'
        };

        const idx = this.users.findIndex(u => u.username === uname);
        if (idx > -1) this.users[idx] = merged;
        else this.users.push(merged);

        this.currentUser = merged;
        localStorage.setItem('aksara_session_v28', JSON.stringify(merged));
        localStorage.setItem('aksara_session_v27', JSON.stringify(merged));
        this.saveData();

        if (!silent) {
            ui.closeAuth();
            ui.updateNavAuth();
            this.subscribeNotifications();
            ui.renderAll();
            ui.renderLibrary();
            if (ui.currentSection === 'logbook') ui.renderLogbookDashboard();
            ui.showToast(`Terhubung dengan akun sekolah: ${merged.name}`);
        }
    },

    // ======================================================================
    // FIREBASE LOADERS (SAFE FALLBACK)
    // ======================================================================

    async loadLibraryFromFirebase() {
        if (!USE_FIREBASE || !db || !fbStoreMod) { ui.renderLibrary(); return; }
        try {
            const q = await fbStoreMod.getDocs(fbStoreMod.collection(db, "books"));
            const s = [];
            q.forEach((doc) => s.push({ id: doc.id, ...doc.data() }));
            if (s.length > 0) {
                this.libraryBooks = s;
                this.saveData();
            }
            ui.renderLibrary();
        } catch (e) {
            ui.renderLibrary();
        }
    },

    async loadWorksFromFirebase() {
        if (!USE_FIREBASE || !db || !fbStoreMod) return;
        try {
            const q = await fbStoreMod.getDocs(fbStoreMod.collection(db, "works"));
            const s = [];
            q.forEach((doc) => s.push(normalizeWork(doc.data())));
            if (s.length > 0) {
                this.works = s;
                this.saveData();
                ui.renderAll();
                if (ui.currentSection === 'logbook') ui.renderLogbookDashboard();
                if (ui.currentSection === 'detail' && this.activeDetailWorkId) ui.renderNovelDetail(this.activeDetailWorkId);
            }
        } catch (e) { }
    },

    async loadUsersFromFirebase() {
        if (!USE_FIREBASE || !db || !fbStoreMod) return;
        try {
            const q = await fbStoreMod.getDocs(fbStoreMod.collection(db, "users"));
            const s = [];
            q.forEach((doc) => s.push({ uid: doc.id, ...doc.data() }));
            if (s.length > 0) {
                this.users = s;
                this.ensureBuiltinDevAccount();
                this.saveData();
                ui.updateDashboardMetrics();
            }
        } catch (e) { }
    },

    async loadSharesFromFirebase() {
        if (!USE_FIREBASE || !db || !fbStoreMod) return;
        try {
            const q = await fbStoreMod.getDocs(fbStoreMod.collection(db, "shares"));
            const s = [];
            q.forEach((doc) => s.push({ id: Number(doc.id) || doc.id, ...doc.data() }));
            if (s.length > 0) {
                this.shares = s;
                this.saveData();
                ui.renderShares();
                ui.renderWorks();
                ui.updateDashboardMetrics();
            }
        } catch (e) { }
    },

    async loadLogbooksFromFirebase() {
        if (!USE_FIREBASE || !db || !fbStoreMod) return;
        try {
            const q = await fbStoreMod.getDocs(fbStoreMod.collection(db, "logbooks"));
            const s = [];
            q.forEach((doc) => s.push({ id: Number(doc.id) || doc.id, ...doc.data() }));
            if (s.length > 0) {
                this.logbooks = s;
                this.saveData();
                if (ui.currentSection === 'logbook') ui.renderLogbookDashboard();
                ui.updateHeroSummary();
                ui.updateDashboardMetrics();
            }
        } catch (e) { }
    },

    async loadMentorFeedbackFromFirebase() {
        if (!USE_FIREBASE || !db || !fbStoreMod) return;
        try {
            const q = await fbStoreMod.getDocs(fbStoreMod.collection(db, "mentor_feedback"));
            const s = [];
            q.forEach((doc) => s.push({ id: Number(doc.id) || doc.id, ...doc.data() }));
            if (s.length > 0) {
                this.mentorFeedback = s;
                this.saveData();
                if (ui.currentSection === 'logbook') ui.renderMentorFeedback();
            }
        } catch (e) { }
    },

    subscribeNotifications() {
        if (notifUnsubscribe) {
            try { notifUnsubscribe(); } catch (e) { }
            notifUnsubscribe = null;
        }
        if (!USE_FIREBASE || !db || !fbStoreMod || !this.currentUser) {
            ui.updateNotificationBadges();
            return;
        }
        try {
            const q = fbStoreMod.query(
                fbStoreMod.collection(db, "notifications"),
                fbStoreMod.where("recipientUser", "==", this.currentUser.username)
            );
            notifUnsubscribe = fbStoreMod.onSnapshot(q, (snapshot) => {
                const remoteList = [];
                snapshot.forEach((doc) => remoteList.push({ id: Number(doc.id) || doc.id, ...doc.data() }));
                if (remoteList.length > 0) {
                    const otherUsersLocal = this.notifications.filter(n => n.recipientUser !== this.currentUser.username);
                    this.notifications = [...remoteList, ...otherUsersLocal];
                    this.saveData();
                }
                ui.updateNotificationBadges();
                if (!document.getElementById('notification-panel').classList.contains('hidden')) {
                    ui.renderNotificationList();
                }
            }, () => {
                ui.updateNotificationBadges();
            });
        } catch (e) {
            ui.updateNotificationBadges();
        }
    },

    // ======================================================================
    // INTERNAL NOTIFICATIONS (LIKE, KOMENTAR, SARAN GURU PENDAMPING)
    // ======================================================================

    getMyNotifications() {
        if (!this.currentUser) return [];
        return this.notifications
            .filter(n => n.recipientUser === this.currentUser.username)
            .sort((a, b) => (b.createdAt || b.id) - (a.createdAt || a.id));
    },

    getUnreadNotificationCount() {
        return this.getMyNotifications().filter(n => !n.isRead).length;
    },

    async pushNotification({ recipientUser, type, title, message, targetId = null, targetSubType = '' }) {
        if (!recipientUser || !this.currentUser) return;
        if (recipientUser === this.currentUser.username) return; // Tidak perlu notifikasi ke diri sendiri

        const notif = {
            id: Date.now() + Math.floor(Math.random() * 999),
            recipientUser,
            type, // 'like_work' | 'like_share' | 'comment_work' | 'comment_share' | 'mentor_feedback' | 'mentor_reply'
            title,
            senderName: this.currentUser.name,
            senderUser: this.currentUser.username,
            senderAvatar: this.currentUser.avatar || avatarOptions[0],
            message,
            targetId,
            targetSubType,
            isRead: false,
            createdAt: Date.now()
        };

        this.notifications.unshift(notif);
        this.saveData();
        ui.updateNotificationBadges();

        if (USE_FIREBASE && db && fbStoreMod) {
            try {
                await fbStoreMod.setDoc(fbStoreMod.doc(db, "notifications", notif.id.toString()), notif);
            } catch (e) { }
        }
    },

    async markNotificationRead(id) {
        const n = this.notifications.find(x => String(x.id) === String(id));
        if (!n || n.isRead) return;
        n.isRead = true;
        this.saveData();
        ui.updateNotificationBadges();

        if (USE_FIREBASE && db && fbStoreMod) {
            try {
                await fbStoreMod.updateDoc(fbStoreMod.doc(db, "notifications", String(n.id)), { isRead: true });
            } catch (e) { }
        }
    },

    async markAllNotificationsRead() {
        if (!this.currentUser) return;
        const myUnread = this.notifications.filter(n => n.recipientUser === this.currentUser.username && !n.isRead);
        if (myUnread.length === 0) return ui.showToast('Semua pesan sudah dibaca.');

        myUnread.forEach(n => { n.isRead = true; });
        this.saveData();
        ui.updateNotificationBadges();
        ui.renderNotificationList();
        ui.showToast('Semua notifikasi ditandai sudah dibaca.');

        if (USE_FIREBASE && db && fbStoreMod) {
            for (const n of myUnread) {
                try {
                    await fbStoreMod.updateDoc(fbStoreMod.doc(db, "notifications", String(n.id)), { isRead: true });
                } catch (e) { }
            }
        }
    },

    // ======================================================================
    // AUTH & PROFILE
    // ======================================================================

    requireAuth(cb) {
        if (this.currentUser) cb();
        else {
            ui.showToast('Silakan masuk menggunakan akun sekolah terlebih dahulu.');
            ui.openAuth();
        }
    },

    async handleAuth() {
        const user = document.getElementById('auth-user').value.trim().toLowerCase().replace(/\s+/g, '');
        const pass = document.getElementById('auth-pass').value.trim();
        if (!user || !pass) return ui.showToast('NIS / Username dan Password akun sekolah wajib diisi!');

        const deriveSchoolRole = (uname) => {
            if (['arya', '24110157', 'arya12', 'admin', 'dev'].includes(uname)) return { role: 'dev', jabatan: 'Ketua' };
            if (['pembimbing', 'guru'].includes(uname)) return { role: 'pembimbing', jabatan: 'Pembimbing' };
            return { role: 'member', jabatan: 'Anggota' };
        };

        const formatDisplayName = (uname) => uname.replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

        try {
            let loggedInRemote = false;

            // Cek akun testing tetap developer (username "arya" atau NIS "24110157", password "123")
            if (BUILTIN_DEV_ACCOUNT.aliases.includes(user) && pass === BUILTIN_DEV_ACCOUNT.password) {
                this.ensureBuiltinDevAccount();
                const savedDev = this.users.find(u => BUILTIN_DEV_ACCOUNT.aliases.includes((u.username || '').toLowerCase()));
                this.currentUser = {
                    ...(savedDev || {}),
                    username: BUILTIN_DEV_ACCOUNT.username,
                    nis: BUILTIN_DEV_ACCOUNT.nis,
                    kelas: (savedDev && savedDev.kelas) || BUILTIN_DEV_ACCOUNT.kelas,
                    name: (savedDev && savedDev.name) || BUILTIN_DEV_ACCOUNT.name,
                    penName: (savedDev && savedDev.penName) || '',
                    role: 'dev',
                    jabatan: (savedDev && savedDev.jabatan) || BUILTIN_DEV_ACCOUNT.jabatan,
                    bio: (savedDev && savedDev.bio) || BUILTIN_DEV_ACCOUNT.bio,
                    avatar: (savedDev && savedDev.avatar) || BUILTIN_DEV_ACCOUNT.avatar,
                    useGrayscale: Boolean(savedDev && savedDev.useGrayscale)
                };
                loggedInRemote = true;
            }

            if (!loggedInRemote && USE_FIREBASE && auth && db && fbAuthMod && fbStoreMod) {
                try {
                    const cr = await fbAuthMod.signInWithEmailAndPassword(auth, user + "@aksara.local", pass);
                    const docSnap = await fbStoreMod.getDoc(fbStoreMod.doc(db, "users", cr.user.uid));
                    this.currentUser = {
                        uid: cr.user.uid,
                        username: user,
                        name: cr.user.displayName || formatDisplayName(user),
                        ...(docSnap.exists() ? docSnap.data() : {})
                    };
                    loggedInRemote = true;
                } catch (fbErr) {
                    const code = fbErr && fbErr.code;
                    if (code === 'auth/user-not-found') {
                        // Akun sekolah yang belum pernah masuk Ruang Aksara: provisi otomatis tanpa form daftar
                        const { role, jabatan } = deriveSchoolRole(user);
                        const displayName = formatDisplayName(user);
                        try {
                            const cr = await fbAuthMod.createUserWithEmailAndPassword(auth, user + "@aksara.local", pass);
                            await fbAuthMod.updateProfile(cr.user, { displayName });
                            const newProfile = {
                                name: displayName,
                                penName: '',
                                username: user,
                                nis: /^\d{5,}$/.test(user) ? user : '',
                                kelas: role === 'pembimbing' ? 'Guru Pendamping' : 'Siswa Sastrakreasi',
                                role,
                                jabatan,
                                bio: '',
                                avatar: avatarOptions[0],
                                useGrayscale: false
                            };
                            await fbStoreMod.setDoc(fbStoreMod.doc(db, "users", cr.user.uid), newProfile);
                            this.currentUser = { uid: cr.user.uid, ...newProfile };
                            loggedInRemote = true;
                        } catch (createErr) {
                            return ui.showToast('Password minimal 6 karakter atau periksa akun sekolahmu.');
                        }
                    } else if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
                        const localMatch = this.users.find(u => u.username === user && u.password === pass);
                        if (localMatch) {
                            this.currentUser = localMatch;
                            loggedInRemote = true;
                        } else {
                            return ui.showToast('Username atau password akun sekolah salah.');
                        }
                    } else {
                        // Offline / environment tidak mendukung Firebase Auth -> fallback lokal
                        console.warn("Firebase Auth fallback lokal:", fbErr);
                    }
                }
            }

            if (!loggedInRemote) {
                const existing = this.users.find(u => u.username === user);
                if (existing) {
                    if (existing.password && existing.password !== pass) {
                        return ui.showToast('Password akun sekolah tidak cocok.');
                    }
                    this.currentUser = existing;
                } else {
                    // Login langsung akun sekolah baru di mode lokal/offline
                    const { role, jabatan } = deriveSchoolRole(user);
                    const newSchoolUser = {
                        name: formatDisplayName(user),
                        penName: '',
                        username: user,
                        nis: /^\d{5,}$/.test(user) ? user : '',
                        kelas: role === 'pembimbing' ? 'Guru Pendamping' : 'Siswa Sastrakreasi',
                        password: pass,
                        role,
                        jabatan,
                        bio: '',
                        avatar: avatarOptions[0],
                        useGrayscale: false,
                        authSource: 'school_direct'
                    };
                    this.users.push(newSchoolUser);
                    this.currentUser = newSchoolUser;
                }
            }

            if (!this.currentUser.avatar) this.currentUser.avatar = avatarOptions[0];
            if (!this.currentUser.jabatan) {
                this.currentUser.jabatan = this.currentUser.role === 'pembimbing' ? 'Pembimbing' : 'Anggota';
            }
            if (!this.currentUser.kelas) {
                this.currentUser.kelas = this.isPembimbing(this.currentUser)
                    ? 'Guru Pendamping'
                    : (BUILTIN_DEV_ACCOUNT.aliases.includes((this.currentUser.username || '').toLowerCase()) ? BUILTIN_DEV_ACCOUNT.kelas : 'Siswa Sastrakreasi');
            }
            if (typeof this.currentUser.penName !== 'string') this.currentUser.penName = '';

            const uIdx = this.users.findIndex(u => u.username === this.currentUser.username);
            if (uIdx > -1) this.users[uIdx] = { ...this.users[uIdx], ...this.currentUser };
            else this.users.push(this.currentUser);

            document.getElementById('auth-user').value = '';
            document.getElementById('auth-pass').value = '';

            localStorage.setItem('aksara_session_v28', JSON.stringify(this.currentUser));
            localStorage.setItem('aksara_session_v27', JSON.stringify(this.currentUser));
            this.saveData();

            ui.closeAuth();
            ui.updateNavAuth();
            this.subscribeNotifications();
            ui.renderAll();
            ui.renderLibrary();
            if (ui.currentSection === 'logbook') ui.renderLogbookDashboard();
            ui.showToast(`Selamat datang, ${this.currentUser.name}!`);
        } catch (err) {
            ui.showToast('Gagal masuk. Periksa kembali akun sekolahmu.');
        }
    },

    logout() {
        this.currentUser = null;
        if (notifUnsubscribe) {
            try { notifUnsubscribe(); } catch (e) { }
            notifUnsubscribe = null;
        }
        localStorage.removeItem('aksara_session_v28');
        localStorage.removeItem('aksara_session_v27');
        ui.showToast('Sesi diakhiri.');
        ui.updateNavAuth();
        ui.renderLibrary();
        ui.navigate('beranda');
    },

    saveProfileSettings() {
        if (!this.currentUser) return;
        // Data resmi sekolah (Nama Asli, NIS/Username, Kelas, Peran) bersifat read-only dan tidak diubah.
        const penEl = document.getElementById('setting-penname-input');
        const bioEl = document.getElementById('setting-bio-input');
        const jabatanEl = document.getElementById('setting-jabatan-input');

        if (penEl) {
            this.currentUser.penName = filterKataKasar(penEl.value.trim()).slice(0, 48);
        }
        if (bioEl) {
            this.currentUser.bio = filterKataKasar(bioEl.value.trim()).slice(0, 320);
        }

        if (this.isMentorOrDev(this.currentUser) && jabatanEl) {
            this.currentUser.jabatan = jabatanEl.value;
            if (!this.isDev(this.currentUser)) {
                this.currentUser.role = this.currentUser.jabatan === 'Pembimbing' ? 'pembimbing' : 'member';
            }
        }

        this.currentUser.avatar = ui.selectedAvatar || this.currentUser.avatar;
        this.currentUser.useGrayscale = Boolean(window.ui.tempUseGrayscale);

        if (USE_FIREBASE && db && fbStoreMod && this.currentUser.uid) {
            fbStoreMod.updateDoc(fbStoreMod.doc(db, "users", this.currentUser.uid), {
                penName: this.currentUser.penName || '',
                jabatan: this.currentUser.jabatan,
                role: this.currentUser.role,
                bio: this.currentUser.bio,
                avatar: this.currentUser.avatar,
                useGrayscale: this.currentUser.useGrayscale
            }).catch(() => { });
        }

        const idx = this.users.findIndex(u => u.username === this.currentUser.username);
        if (idx > -1) this.users[idx] = { ...this.users[idx], ...this.currentUser };
        else this.users.push(this.currentUser);

        localStorage.setItem('aksara_session_v28', JSON.stringify(this.currentUser));
        localStorage.setItem('aksara_session_v27', JSON.stringify(this.currentUser));
        this.saveData();
        ui.showToast('Profil Penulis berhasil diperbarui!');
        ui.updateNavAuth();
        ui.loadSettingsData();
        ui.renderAll();
        if (ui.currentSection === 'detail' && this.activeDetailWorkId) {
            ui.renderNovelDetail(this.activeDetailWorkId);
        }
        if (ui.currentSection === 'logbook') {
            ui.renderLogbookDashboard();
        }
    },

    // ======================================================================
    // PERPUSTAKAAN PDF
    // ======================================================================

    async saveBook() {
        const title = document.getElementById('lib-book-title').value.trim();
        const desc = document.getElementById('lib-book-desc').value.trim();
        let rawLink = document.getElementById('lib-book-link').value.trim();
        let coverLink = document.getElementById('lib-book-cover').value.trim();

        if (!title || !rawLink) return ui.showToast('Judul dan Link Google Drive wajib diisi!');
        const finalLink = rawLink.includes('/view') ? rawLink.split('/view')[0] + '/preview' : rawLink;

        if (coverLink && coverLink.includes('drive.google.com/file/d/')) {
            const idMatch = coverLink.match(/\/d\/(.+?)\//);
            if (idMatch) coverLink = `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w400`;
        }
        if (!coverLink) coverLink = `https://placehold.co/300x450/1e1b4b/f5c451?text=${encodeURIComponent(title.charAt(0).toUpperCase())}`;

        if (this.editBookId) {
            const idx = this.libraryBooks.findIndex(b => String(b.id) === String(this.editBookId));
            if (idx > -1) {
                this.libraryBooks[idx].title = title;
                this.libraryBooks[idx].desc = desc;
                this.libraryBooks[idx].link = finalLink;
                this.libraryBooks[idx].cover = coverLink;
                if (USE_FIREBASE && db && fbStoreMod) {
                    try {
                        await fbStoreMod.updateDoc(fbStoreMod.doc(db, "books", String(this.editBookId)), {
                            title, desc, link: finalLink, cover: coverLink
                        });
                    } catch (e) { }
                }
                ui.showToast('Buku referensi diperbarui!');
            }
        } else {
            const newBook = { title, desc, cover: coverLink, link: finalLink, createdAt: Date.now() };
            if (USE_FIREBASE && db && fbStoreMod) {
                try {
                    const ref = await fbStoreMod.addDoc(fbStoreMod.collection(db, "books"), newBook);
                    newBook.id = ref.id;
                } catch (e) {
                    newBook.id = Date.now();
                }
            } else {
                newBook.id = Date.now();
            }
            this.libraryBooks.unshift(newBook);
            ui.showToast('Buku referensi ditambahkan!');
        }

        this.saveData();
        document.getElementById('add-book-modal').classList.add('hidden');
        document.getElementById('add-book-modal').classList.remove('flex');
        ui.renderLibrary();
    },

    // ======================================================================
    // SHARING PEMIKIRAN / FEED (SENSOR KATA + LIMIT HARIAN)
    // ======================================================================

    getTodayShareCount(username) {
        if (!username) return 0;
        const today = getTodayIso();
        return this.shares.filter(s => {
            if (s.authorUser !== username) return false;
            if (s.dateIso) return s.dateIso === today;
            const d = new Date(Number(s.id));
            if (isNaN(d.getTime())) return false;
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            return iso === today;
        }).length;
    },

    async postShare() {
        if (!this.currentUser) return;
        const input = document.getElementById('share-input');
        let tVal = filterKataKasar(input.value.trim());
        const iVal = ui.currentShareImageBase64;
        if (!tVal && !iVal) return ui.showToast('Tulis sesuatu atau pilih gambar terlebih dahulu.');

        // Cek limit harian (bebas untuk Developer & Pembimbing)
        if (!this.isMentorOrDev(this.currentUser)) {
            const todayCount = this.getTodayShareCount(this.currentUser.username);
            if (todayCount >= DAILY_SHARE_LIMIT) {
                return ui.showToast(`Limit harian tercapai (${DAILY_SHARE_LIMIT} postingan/hari). Coba lagi besok!`);
            }
        }

        const newShare = {
            id: Date.now(),
            dateIso: getTodayIso(),
            author: this.currentUser.name,
            authorUser: this.currentUser.username,
            avatar: this.currentUser.avatar || avatarOptions[0],
            text: tVal,
            image: iVal,
            time: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) + ', ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
            likedBy: [],
            comments: []
        };

        this.shares.unshift(newShare);
        input.value = '';
        ui.removeShareImage();
        this.saveData();
        ui.renderShares();
        ui.renderWorks();
        ui.updateDashboardMetrics();
        ui.showToast('Pemikiran berhasil dibagikan!');

        if (USE_FIREBASE && db && fbStoreMod) {
            try {
                await fbStoreMod.setDoc(fbStoreMod.doc(db, "shares", newShare.id.toString()), newShare);
            } catch (e) { }
        }
    },

    async deleteShare(id) {
        this.shares = this.shares.filter(s => s.id !== id);
        this.saveData();
        if (USE_FIREBASE && db && fbStoreMod) {
            try {
                await fbStoreMod.deleteDoc(fbStoreMod.doc(db, "shares", id.toString()));
            } catch (e) { }
        }
        ui.renderShares();
        ui.renderWorks();
        ui.updateDashboardMetrics();
        ui.showToast('Postingan sharing dihapus!');
    },

    // ======================================================================
    // WORKS, BOOKMARKS, LIKES, COMMENTS (WITH INTERNAL NOTIFICATIONS)
    // ======================================================================

    toggleBookmark(id) {
        const idx = this.bookmarks.indexOf(id);
        if (idx > -1) this.bookmarks.splice(idx, 1);
        else this.bookmarks.push(id);

        this.saveData();
        ui.renderWorks();
        ui.renderBookmarks();
        if (ui.currentSection === 'detail' && this.activeDetailWorkId === id) {
            ui.renderNovelDetail(id);
        }
        ui.showToast(idx > -1 ? 'Dihapus dari daftar simpanan.' : 'Karya disimpan ke Tersimpan!');
    },

    async toggleLike(type, id) {
        const arr = type === 'share' ? this.shares : this.works;
        const item = arr.find(i => i.id === id);
        if (!item || !this.currentUser) return;

        item.likedBy = Array.isArray(item.likedBy) ? item.likedBy : [];
        const idx = item.likedBy.indexOf(this.currentUser.username);
        const addedLike = idx === -1;

        if (addedLike) item.likedBy.push(this.currentUser.username);
        else item.likedBy.splice(idx, 1);

        this.saveData();
        if (type === 'share') ui.renderShares();
        else {
            ui.renderWorks();
            ui.renderBookmarks();
            if (ui.currentSection === 'detail' && this.activeDetailWorkId === id) ui.renderNovelDetail(id);
        }

        if (USE_FIREBASE && db && fbStoreMod) {
            const collName = type === 'share' ? "shares" : "works";
            try {
                await fbStoreMod.updateDoc(fbStoreMod.doc(db, collName, item.id.toString()), { likedBy: item.likedBy });
            } catch (e) { }
        }

        // Kirim notifikasi internal saat memberi Like
        if (addedLike && item.authorUser) {
            if (type === 'work') {
                this.pushNotification({
                    recipientUser: item.authorUser,
                    type: 'like_work',
                    title: 'Like Baru pada Novelmu',
                    message: `<b>${escapeHtml(this.currentUser.name)}</b> menyukai novelmu berjudul <b>"${escapeHtml(item.title)}"</b>.`,
                    targetId: item.id
                });
            } else {
                const snippet = item.text ? `"${escapeHtml(item.text.slice(0, 70))}${item.text.length > 70 ? '...' : ''}"` : 'postingan fotomu';
                this.pushNotification({
                    recipientUser: item.authorUser,
                    type: 'like_share',
                    title: 'Like Baru di Sharing Feed',
                    message: `<b>${escapeHtml(this.currentUser.name)}</b> menyukai postinganmu: ${snippet}`,
                    targetId: item.id
                });
            }
        }
    },

    async saveWork(data) {
        const normalized = normalizeWork(data);
        normalized.content = combineChaptersHtml(normalized.chapters);
        normalized.updatedAt = Date.now();

        const idx = this.works.findIndex(w => w.id === normalized.id);
        if (idx > -1) this.works[idx] = normalized;
        else this.works.unshift(normalized);

        this.saveData();
        ui.updateDashboardMetrics();

        if (USE_FIREBASE && db && fbStoreMod) {
            try {
                await fbStoreMod.setDoc(fbStoreMod.doc(db, "works", normalized.id.toString()), normalized);
            } catch (e) {
                console.warn("Firestore saveWork fallback:", e);
            }
        }
        return normalized;
    },

    async deleteWork(id) {
        if (!confirm('Hapus karya ini beserta seluruh Prolog dan Bab di dalamnya?')) return;
        this.works = this.works.filter(w => w.id !== id);
        this.saveData();
        if (USE_FIREBASE && db && fbStoreMod) {
            try {
                await fbStoreMod.deleteDoc(fbStoreMod.doc(db, "works", id.toString()));
            } catch (e) { }
        }
        if (this.activeLogbookWorkId === id) this.activeLogbookWorkId = null;
        ui.renderWorks();
        ui.renderBookmarks();
        ui.updateDashboardMetrics();
        ui.showToast('Karya berhasil dihapus!');
    },

    async postComment() {
        const input = document.getElementById('comment-input');
        let text = filterKataKasar(input.value.trim());
        if (!text || !this.currentUser) return;

        const { type, id } = this.activeCommentContext;
        if (!type || !id) return;

        const arr = type === 'share' ? this.shares : this.works;
        const item = arr.find(i => i.id === id);
        if (!item) return;

        if (!Array.isArray(item.comments)) item.comments = [];
        const d = new Date();
        const newComment = {
            id: Date.now(),
            author: this.currentUser.name,
            authorUser: this.currentUser.username,
            avatar: this.currentUser.avatar || avatarOptions[0],
            text,
            time: d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) + ', ' + d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
        };
        item.comments.push(newComment);
        this.saveData();

        if (USE_FIREBASE && db && fbStoreMod) {
            const collName = type === 'share' ? "shares" : "works";
            try {
                await fbStoreMod.updateDoc(fbStoreMod.doc(db, collName, item.id.toString()), { comments: item.comments });
            } catch (e) { }
        }

        // Kirim notifikasi internal untuk pemilik karya/feed
        if (item.authorUser) {
            this.pushNotification({
                recipientUser: item.authorUser,
                type: type === 'work' ? 'comment_work' : 'comment_share',
                title: type === 'work' ? `Komentar Baru di "${item.title}"` : 'Komentar Baru di Sharing Feed',
                message: `<b>${escapeHtml(this.currentUser.name)}</b> berkomentar:<br><blockquote style="margin-top:8px;padding:10px 14px;border-left:3px solid #22d3ee;background:rgba(255,255,255,0.04);border-radius:8px;">"${escapeHtml(text)}"</blockquote>`,
                targetId: item.id
            });
        }

        // Notifikasi untuk @mention jika ada
        const mentions = text.match(/@([a-zA-Z0-9_.]+)/g) || [];
        const notified = new Set([item.authorUser, this.currentUser.username]);
        mentions.forEach(m => {
            const uname = m.slice(1).toLowerCase();
            if (!notified.has(uname) && this.users.some(u => u.username === uname)) {
                notified.add(uname);
                this.pushNotification({
                    recipientUser: uname,
                    type: type === 'work' ? 'comment_work' : 'comment_share',
                    title: `${this.currentUser.name} menyebutmu di komentar`,
                    message: `<b>${escapeHtml(this.currentUser.name)}</b> membalas/menyebutmu:<br><blockquote style="margin-top:8px;padding:10px 14px;border-left:3px solid #38bdf8;background:rgba(56,189,248,0.08);border-radius:8px;">"${escapeHtml(text)}"</blockquote>`,
                    targetId: item.id
                });
            }
        });

        input.value = '';
        ui.renderComments();
        if (type === 'share') ui.renderShares();
        else {
            ui.renderWorks();
            ui.renderBookmarks();
            if (ui.currentSection === 'detail' && this.activeDetailWorkId === id) ui.renderNovelDetail(id);
        }
    },

    async deleteComment(commentId) {
        const { type, id } = this.activeCommentContext;
        const arr = type === 'share' ? this.shares : this.works;
        const item = arr.find(i => i.id === id);
        if (item && item.comments) {
            item.comments = item.comments.filter(c => c.id !== commentId);
            this.saveData();

            if (USE_FIREBASE && db && fbStoreMod) {
                const collName = type === 'share' ? "shares" : "works";
                try {
                    await fbStoreMod.updateDoc(fbStoreMod.doc(db, collName, item.id.toString()), { comments: item.comments });
                } catch (e) { }
            }

            ui.renderComments();
            if (type === 'share') ui.renderShares();
            else {
                ui.renderWorks();
                ui.renderBookmarks();
                if (ui.currentSection === 'detail' && this.activeDetailWorkId === id) ui.renderNovelDetail(id);
            }
            ui.showToast('Komentar dihapus.');
        }
    },

    // ======================================================================
    // LOGBOOK HARIAN & KOMENTAR GURU PENDAMPING (LOG LINE)
    // ======================================================================

    async saveLogbookEntry() {
        if (!this.currentUser) return ui.openAuth();
        const workId = Number(document.getElementById('logbook-work-select').value);
        const date = document.getElementById('logbook-date').value || getTodayIso();
        const wordsWritten = Math.max(0, parseInt(document.getElementById('logbook-words').value, 10) || 0);
        const targetWords = Math.max(50, parseInt(document.getElementById('logbook-target').value, 10) || 500);
        const obstacle = filterKataKasar(document.getElementById('logbook-obstacle').value.trim()) || 'Tidak ada hambatan';
        const followUp = filterKataKasar(document.getElementById('logbook-followup').value.trim()) || '-';

        const work = this.works.find(w => w.id === workId);
        if (!work) return ui.showToast('Buat atau pilih karya terlebih dahulu!');

        // Update dailyTarget karya jika diubah
        if (work.dailyTarget !== targetWords) {
            work.dailyTarget = targetWords;
            await this.saveWork(work);
        }

        const entry = {
            id: Date.now(),
            workId: work.id,
            workTitle: work.title,
            authorUser: work.authorUser,
            authorName: work.author,
            loggedBy: this.currentUser.username,
            date,
            wordsWritten,
            targetWords,
            obstacle,
            followUp,
            createdAt: Date.now()
        };

        this.logbooks.unshift(entry);
        this.saveData();

        if (USE_FIREBASE && db && fbStoreMod) {
            try {
                await fbStoreMod.setDoc(fbStoreMod.doc(db, "logbooks", entry.id.toString()), entry);
            } catch (e) { }
        }

        document.getElementById('logbook-words').value = '';
        document.getElementById('logbook-obstacle').value = '';
        document.getElementById('logbook-followup').value = '';

        ui.renderLogbookDashboard();
        ui.updateHeroSummary();
        ui.updateDashboardMetrics();
        ui.showToast('Logbook harian berhasil disimpan!');
    },

    async deleteLogbookEntry(id) {
        if (!confirm('Hapus catatan logbook ini?')) return;
        this.logbooks = this.logbooks.filter(l => l.id !== id);
        this.saveData();
        if (USE_FIREBASE && db && fbStoreMod) {
            try {
                await fbStoreMod.deleteDoc(fbStoreMod.doc(db, "logbooks", id.toString()));
            } catch (e) { }
        }
        ui.renderLogbookDashboard();
        ui.updateHeroSummary();
        ui.updateDashboardMetrics();
        ui.showToast('Catatan logbook dihapus.');
    },

    async postMentorFeedback() {
        if (!this.currentUser || !this.isMentorOrDev(this.currentUser)) {
            return ui.showToast('Hanya Guru Pendamping atau Developer yang dapat memberikan saran.');
        }
        const work = this.works.find(w => w.id === this.activeLogbookWorkId);
        if (!work) return ui.showToast('Pilih karya siswa terlebih dahulu.');

        const targetType = document.getElementById('mentor-feedback-context').value || 'Logbook';
        const targetRef = document.getElementById('mentor-feedback-ref').value.trim();
        const text = filterKataKasar(document.getElementById('mentor-feedback-input').value.trim());
        if (!text) return ui.showToast('Tuliskan saran atau catatan bimbingan terlebih dahulu.');

        const feedback = {
            id: Date.now(),
            workId: work.id,
            workTitle: work.title,
            studentUser: work.authorUser,
            targetType, // 'Logbook' | 'Outline' | 'Naskah'
            targetRef,
            authorUser: this.currentUser.username,
            authorName: this.currentUser.name,
            authorRole: this.isPembimbing(this.currentUser) ? 'Guru Pendamping' : 'Developer',
            avatar: this.currentUser.avatar || avatarOptions[0],
            text,
            replies: [],
            createdAt: Date.now()
        };

        this.mentorFeedback.unshift(feedback);
        this.saveData();

        if (USE_FIREBASE && db && fbStoreMod) {
            try {
                await fbStoreMod.setDoc(fbStoreMod.doc(db, "mentor_feedback", feedback.id.toString()), feedback);
            } catch (e) { }
        }

        // Kirim notifikasi internal ke siswa pemilik karya
        this.pushNotification({
            recipientUser: work.authorUser,
            type: 'mentor_feedback',
            title: `Saran Pendamping (${targetType}) — ${work.title}`,
            message: `<b>${escapeHtml(this.currentUser.name)}</b> (${feedback.authorRole}) memberi masukan pada <b>${escapeHtml(targetType)}${targetRef ? ` · ${escapeHtml(targetRef)}` : ''}</b> karya <b>"${escapeHtml(work.title)}"</b>:<br><blockquote style="margin-top:8px;padding:10px 14px;border-left:3px solid #f5c451;background:rgba(245,196,81,0.08);border-radius:8px;">${escapeHtml(text)}</blockquote>`,
            targetId: work.id,
            targetSubType: targetType
        });

        document.getElementById('mentor-feedback-input').value = '';
        document.getElementById('mentor-feedback-ref').value = '';
        ui.renderMentorFeedback();
        ui.showToast('Saran bimbingan berhasil dikirim ke siswa!');
    },

    async postMentorReply(feedbackId) {
        if (!this.currentUser) return;
        const input = document.getElementById(`reply-input-${feedbackId}`);
        if (!input) return;
        const text = filterKataKasar(input.value.trim());
        if (!text) return ui.showToast('Tulis balasan terlebih dahulu.');

        const fb = this.mentorFeedback.find(f => f.id === feedbackId);
        if (!fb) return;

        fb.replies = Array.isArray(fb.replies) ? fb.replies : [];
        const reply = {
            id: Date.now(),
            authorUser: this.currentUser.username,
            authorName: this.currentUser.name,
            authorRole: this.isPembimbing(this.currentUser) ? 'Guru Pendamping' : (this.isDev(this.currentUser) ? 'Developer' : 'Penulis'),
            avatar: this.currentUser.avatar || avatarOptions[0],
            text,
            createdAt: Date.now()
        };
        fb.replies.push(reply);
        this.saveData();

        if (USE_FIREBASE && db && fbStoreMod) {
            try {
                await fbStoreMod.updateDoc(fbStoreMod.doc(db, "mentor_feedback", fb.id.toString()), { replies: fb.replies });
            } catch (e) { }
        }

        // Notifikasi ke pihak lawan (jika siswa membalas -> ke mentor; jika mentor membalas -> ke siswa)
        const recipient = this.currentUser.username === fb.studentUser ? fb.authorUser : fb.studentUser;
        if (recipient && recipient !== this.currentUser.username) {
            this.pushNotification({
                recipientUser: recipient,
                type: 'mentor_reply',
                title: `Balasan Diskusi Bimbingan — ${fb.workTitle}`,
                message: `<b>${escapeHtml(this.currentUser.name)}</b> membalas saran pada <b>${escapeHtml(fb.targetType)}</b> karya <b>"${escapeHtml(fb.workTitle)}"</b>:<br><blockquote style="margin-top:8px;padding:10px 14px;border-left:3px solid #38bdf8;background:rgba(56,189,248,0.08);border-radius:8px;">${escapeHtml(text)}</blockquote>`,
                targetId: fb.workId,
                targetSubType: fb.targetType
            });
        }

        input.value = '';
        ui.renderMentorFeedback();
        ui.showToast('Balasan terkirim!');
    },

    async deleteMentorFeedback(feedbackId) {
        if (!confirm('Hapus komentar pendamping ini?')) return;
        this.mentorFeedback = this.mentorFeedback.filter(f => f.id !== feedbackId);
        this.saveData();
        if (USE_FIREBASE && db && fbStoreMod) {
            try {
                await fbStoreMod.deleteDoc(fbStoreMod.doc(db, "mentor_feedback", feedbackId.toString()));
            } catch (e) { }
        }
        ui.renderMentorFeedback();
        ui.showToast('Saran dihapus.');
    },

    // ======================================================================
    // REDEEM CODE PREMIUM & AKSARA AI CHATBOT
    // ======================================================================

    processRedeemCode() {
        const input = document.getElementById('redeem-code-input').value.trim().toUpperCase();
        if (!input) return ui.showToast('Masukkan kode redeem terlebih dahulu!');

        if (input === 'AKSARAPREMIUM' || input === 'SASTRAKREASI') {
            const wId = this.targetRedeemWorkId;
            const w = this.works.find(x => x.id === wId);
            if (w && this.currentUser) {
                w.buyers = Array.isArray(w.buyers) ? w.buyers : [];
                if (!w.buyers.includes(this.currentUser.username)) {
                    w.buyers.push(this.currentUser.username);
                    this.saveWork(w);
                }
                const targetCh = ui.pendingRedeemChapterIdx || 0;
                ui.pendingRedeemChapterIdx = 0;
                ui.closeRedeemModal();
                ui.showToast('Kode diterima! Akses karya premium berhasil dibuka.');
                ui.renderWorks();
                ui.renderBookmarks();
                if (ui.currentSection === 'detail' && this.activeDetailWorkId === wId) {
                    ui.renderNovelDetail(wId);
                }
                setTimeout(() => { ui.openReader(wId, targetCh); }, 350);
            }
        } else {
            ui.showToast('Kode redeem tidak valid atau sudah kadaluarsa.');
        }
    },

    async sendChatMessage() {
        if (this.isChatSending) return;
        const inputEl = document.getElementById('chatbot-input');
        const sendBtn = document.getElementById('chatbot-send-btn');
        if (!inputEl) return;
        const text = inputEl.value.trim();
        if (!text) return;

        this.isChatSending = true;
        if (sendBtn) sendBtn.disabled = true;

        ui.appendChatMessage(escapeHtml(text), 'user');
        inputEl.value = '';
        ui.showChatbotTyping();

        let botHtmlMessage = null;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 15000) : null;

        try {
            const res = await fetch(AI_API_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    message: text,
                    history: this.chatHistory.slice(-10)
                }),
                signal: controller ? controller.signal : undefined
            });

            const rawText = await res.text();
            let data = null;
            let parseFailed = false;
            try {
                data = rawText ? JSON.parse(rawText) : {};
            } catch (parseErr) {
                parseFailed = true;
            }

            if (parseFailed) {
                const cleanedText = rawText
                    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
                    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
                    .replace(/<[^>]+>/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim();
                const snippet = (cleanedText || rawText.trim()).slice(0, 300);
                const errMsg = `Detail error (HTTP ${res.status}): ${snippet || 'Respons server tidak valid (bukan JSON).'}`;
                botHtmlMessage = escapeHtml(errMsg).replace(/\n/g, '<br>');
            } else if (!res.ok || (data && data.error)) {
                const errMsg = data && data.error
                    ? String(data.error)
                    : (rawText.trim()
                        ? `Detail error (HTTP ${res.status}): ${rawText.trim().slice(0, 300)}`
                        : `Detail error: HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}`);
                botHtmlMessage = escapeHtml(errMsg).replace(/\n/g, '<br>');
            } else if (data && data.reply) {
                this.chatHistory.push({ role: 'user', text });
                this.chatHistory.push({ role: 'model', text: data.reply });
                if (this.chatHistory.length > 20) {
                    this.chatHistory = this.chatHistory.slice(-20);
                }

                botHtmlMessage = escapeHtml(data.reply)
                    .replace(/\*\*(.*?)\*\*/g, '<b>$1</b>')
                    .replace(/\*(.*?)\*/g, '<i>$1</i>')
                    .replace(/\n/g, '<br>');
            } else {
                botHtmlMessage = 'Maaf, saya belum menemukan jawaban yang pas. Coba ulangi pertanyaanmu ya!';
            }
        } catch (error) {
            const isLocalFile = typeof window !== 'undefined' && window.location && window.location.protocol === 'file:';
            const isAbort = Boolean(error && error.name === 'AbortError');
            const detail = error && error.message ? ` (${escapeHtml(error.message)})` : '';
            botHtmlMessage = isLocalFile
                ? `Aksara AI membutuhkan server aktif (hosting PHP sekolah untuk <code>aksara-ai.php</code> atau deploy Vercel untuk <code>/api/aksara-ai</code>). Endpoint aktif: <code>${escapeHtml(AI_API_ENDPOINT)}</code>.`
                : isAbort
                    ? 'Detail error: Permintaan ke server Aksara AI melebihi batas waktu (timeout). Silakan coba kirim ulang sebentar lagi.'
                    : `Koneksi ke server Aksara AI terganggu${detail}. Pastikan internet aktif dan coba lagi sebentar lagi ya!`;
        } finally {
            if (timeoutId) clearTimeout(timeoutId);
            ui.removeChatbotTyping();
            this.isChatSending = false;
            if (sendBtn) sendBtn.disabled = false;
            if (botHtmlMessage) {
                ui.appendChatMessage(botHtmlMessage, 'bot');
            }
            if (inputEl) inputEl.focus();
        }
    },

    saveData() {
        try {
            localStorage.setItem('aksara_data_users_v28', JSON.stringify(this.users));
            localStorage.setItem('aksara_data_works_v28', JSON.stringify(this.works));
            localStorage.setItem('aksara_data_shares_v28', JSON.stringify(this.shares));
            localStorage.setItem('aksara_data_bookmarks_v28', JSON.stringify(this.bookmarks));
            localStorage.setItem('aksara_data_library_v28', JSON.stringify(this.libraryBooks));
            localStorage.setItem('aksara_data_logbooks_v28', JSON.stringify(this.logbooks));
            localStorage.setItem('aksara_data_mentor_feedback_v28', JSON.stringify(this.mentorFeedback));
            localStorage.setItem('aksara_data_notifications_v28', JSON.stringify(this.notifications));
        } catch (e) {
            console.warn("Penyimpanan lokal penuh / terbatas:", e);
        }
    }
};

// ==========================================================================
// UI CONTROLLER
// ==========================================================================

const ui = {
    quillInstance: null,
    chartInstance: null,
    currentChartData: null,
    currentChartType: 'weekly',
    toastTimeout: null,
    saveTimeout: null,
    parsedWordHtml: '',
    currentMetaCoverBase64: '',
    currentShareImageBase64: null,
    selectedAvatar: null,
    tempUseGrayscale: false,
    cropper: null,
    observer: null,
    isWriterMode: false,
    isEditorDarkPaper: true,
    isEditorMobileDrawerOpen: false,
    currentSection: 'beranda',
    previousSection: 'beranda',
    editorReturnSection: 'karya',
    currentNotifFilter: 'all',
    activeNotifId: null,

    // Reader state (Prolog & Bab aware)
    activeReadWorkId: null,
    activeReadChapterIdx: 0,
    readPages: [],
    currentReadPage: 0,
    readerTheme: 'dark',
    pendingRedeemChapterIdx: 0,

    // ======================================================================
    // COVER GENERATOR (UPLOADED IMAGE OR AESTHETIC GRADIENT DEFAULT)
    // ======================================================================

    getCoverGradient(genre, title) {
        const map = {
            'Fiksi Remaja': 'from-slate-800 via-teal-900 to-slate-950',
            'Misteri / Sci-Fi': 'from-slate-900 via-sky-950 to-slate-950',
            'Sastra / Puisi': 'from-stone-900 via-amber-950 to-slate-950',
            'Fantasi': 'from-emerald-950 via-teal-950 to-slate-950',
            'Horor': 'from-zinc-950 via-rose-950 to-neutral-950',
            'Non-Fiksi / Esai': 'from-slate-800 via-blue-950 to-slate-950'
        };
        if (map[genre]) return map[genre];
        const fallbacks = Object.values(map);
        let hash = 0;
        const s = String(title || 'Aksara');
        for (let i = 0; i < s.length; i++) hash = ((hash << 5) - hash) + s.charCodeAt(i);
        return fallbacks[Math.abs(hash) % fallbacks.length];
    },

    getWorkAuthorDisplayName(w) {
        if (!w) return 'Penulis';
        if (w.authorUser) {
            const u = appState.users.find(x => x.username === w.authorUser)
                || (appState.currentUser && appState.currentUser.username === w.authorUser ? appState.currentUser : null);
            if (u) {
                return (u.penName || '').trim() || u.name || w.author || w.authorUser || 'Penulis';
            }
        }
        return w.author || w.authorUser || 'Penulis';
    },

    renderCoverMarkup(w, size = 'card') {
        const cover = (w && w.cover && typeof w.cover === 'string' && !w.cover.trim().startsWith('<div')) ? w.cover.trim() : '';
        const title = escapeHtml((w && w.title) || 'Tanpa Judul');
        const genre = escapeHtml((w && w.genre) || 'Fiksi');
        const authorRaw = w ? this.getWorkAuthorDisplayName(w) : (appState.currentUser ? ((appState.currentUser.penName || '').trim() || appState.currentUser.name) : 'Penulis');
        const author = escapeHtml(authorRaw);

        if (cover) {
            const safeWorkId = Number(w && w.id) || 0;
            return `<img src="${cover}" alt="${title}" class="w-full h-full object-cover" onerror="window.ui.replaceWithDefaultCover(this, ${safeWorkId}, '${size}')">`;
        }
        return this.renderDefaultCoverOnly(title, genre, author, size);
    },

    replaceWithDefaultCover(imgEl, workId, size = 'card') {
        const w = appState.works.find(x => x.id === workId);
        const title = escapeHtml((w && w.title) || imgEl.alt || 'Tanpa Judul');
        const genre = escapeHtml((w && w.genre) || 'Fiksi');
        const author = escapeHtml(w ? this.getWorkAuthorDisplayName(w) : 'Penulis');
        imgEl.outerHTML = this.renderDefaultCoverOnly(title, genre, author, size);
    },

    renderDefaultCoverOnly(title, genre, author, size = 'card') {
        const grad = this.getCoverGradient(genre, title);
        const titleSize = size === 'detail' ? 'text-lg md:text-xl'
            : (size === 'preview' ? 'text-sm'
                : (size === 'thumb' ? 'text-[9px]' : 'text-[11px] md:text-xs'));
        const padding = size === 'thumb' ? 'p-1.5' : (size === 'card' ? 'p-2.5' : 'p-4');
        const showGenre = size !== 'thumb';

        return `
            <div class="w-full h-full bg-gradient-to-br ${grad} relative overflow-hidden flex flex-col justify-between ${padding} text-center select-none">
                <div class="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-r from-black/40 to-transparent"></div>
                <div class="absolute -top-6 -right-6 w-20 h-20 rounded-full bg-amber-300/20 blur-xl pointer-events-none"></div>
                <div class="absolute -bottom-8 -left-6 w-24 h-24 rounded-full bg-cyan-400/15 blur-xl pointer-events-none"></div>
                ${showGenre ? `<div class="relative z-10"><span class="inline-block text-[8px] font-extrabold uppercase tracking-widest px-2 py-0.5 rounded-full bg-black/30 text-amber-200 border border-white/15 backdrop-blur-sm line-clamp-1">${genre}</span></div>` : '<div></div>'}
                <div class="relative z-10 my-auto py-1">
                    <div class="font-serif font-bold text-white ${titleSize} leading-snug drop-shadow line-clamp-3">${title}</div>
                    <div class="w-6 h-0.5 bg-amber-300/80 rounded-full mx-auto mt-2"></div>
                </div>
                <div class="relative z-10 text-[8px] md:text-[9px] text-white/75 font-bold uppercase tracking-wider line-clamp-1">${author}</div>
            </div>
        `;
    },

    // ======================================================================
    // GENERAL UI & NAVIGATION
    // ======================================================================

    observeElements() {
        if (!this.observer) {
            this.observer = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) entry.target.classList.add('active');
                });
            }, { threshold: 0.05 });
        }
        setTimeout(() => {
            document.querySelectorAll('.reveal').forEach(el => this.observer.observe(el));
        }, 60);
    },

    togglePassword(id) {
        const i = document.getElementById(id);
        const ic = document.getElementById('icon-' + id);
        if (!i || !ic) return;
        if (i.type === 'password') {
            i.type = 'text';
            ic.classList.replace('fa-eye', 'fa-eye-slash');
        } else {
            i.type = 'password';
            ic.classList.replace('fa-eye-slash', 'fa-eye');
        }
    },

    getUserDisplayData(username, defaultAvatar) {
        const u = appState.users.find(x => x.username === username)
            || (appState.currentUser && appState.currentUser.username === username ? appState.currentUser : null);
        if (u) {
            const realName = u.name || username || 'Penulis';
            const penName = (u.penName || '').trim();
            const isMentor = appState.isPembimbing(u);
            const isDev = appState.isDev(u);
            const roleLabel = isMentor ? 'Guru Pendamping' : (isDev ? 'Siswa • Developer' : 'Siswa');
            const defaultKelas = isMentor
                ? 'Guru Pendamping'
                : (BUILTIN_DEV_ACCOUNT.aliases.includes((u.username || '').toLowerCase()) ? BUILTIN_DEV_ACCOUNT.kelas : 'Siswa Sastrakreasi');
            return {
                av: u.avatar || avatarOptions[0],
                grayClass: u.useGrayscale ? 'is-grayscale' : '',
                name: realName,
                penName,
                displayName: penName || realName,
                nis: u.nis || '',
                kelas: u.kelas || defaultKelas,
                bio: u.bio || '',
                jabatan: u.jabatan || 'Anggota',
                role: u.role || 'member',
                roleLabel
            };
        }
        return {
            av: defaultAvatar || avatarOptions[0],
            grayClass: '',
            name: username || 'Penulis',
            penName: '',
            displayName: username || 'Penulis',
            nis: '',
            kelas: 'Siswa Sastrakreasi',
            bio: '',
            jabatan: 'Anggota',
            role: 'member',
            roleLabel: 'Siswa'
        };
    },

    updateNavAuth() {
        const desktop = document.getElementById('nav-user-area-desktop');
        const mobile = document.getElementById('nav-user-area-mobile');
        const unread = appState.getUnreadNotificationCount();
        const badgeText = unread > 99 ? '99+' : String(unread);
        const badgeHidden = unread === 0 ? 'hidden' : '';

        const bellDesktop = `
            <button onclick="window.ui.toggleNotificationPanel()" title="Pusat Notifikasi"
                class="w-9 h-9 rounded-xl bg-white/5 hover:bg-amber-400/15 text-slate-300 hover:text-amber-300 border border-white/10 hover:border-amber-400/35 flex items-center justify-center transition relative">
                <i class="fa-solid fa-bell text-sm"></i>
                <span id="notif-badge-desktop" class="${badgeHidden} absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white text-[9px] font-extrabold rounded-full border-2 border-[#080d1d] flex items-center justify-center shadow">${badgeText}</span>
            </button>
        `;

        const bellMobile = `
            <button onclick="window.ui.toggleNotificationPanel()" title="Pusat Notifikasi"
                class="w-8 h-8 rounded-full bg-white/5 hover:bg-amber-400/15 text-slate-300 hover:text-amber-300 border border-white/10 flex items-center justify-center transition relative">
                <i class="fa-solid fa-bell text-xs"></i>
                <span id="notif-badge-mobile" class="${badgeHidden} absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 bg-rose-500 text-white text-[8px] font-extrabold rounded-full border-2 border-[#080d1d] flex items-center justify-center">${badgeText}</span>
            </button>
        `;

        if (appState.currentUser) {
            const uData = this.getUserDisplayData(appState.currentUser.username, appState.currentUser.avatar);
            const displayRole = uData.roleLabel;

            desktop.innerHTML = `
                ${bellDesktop}
                <div onclick="window.ui.navigate('pengaturan')" title="Buka Profil Penulis"
                    class="flex items-center gap-2.5 pl-2 pr-3 py-1 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 cursor-pointer transition">
                    <img src="${uData.av}" onerror="this.src='photo 1.png'"
                        class="w-7 h-7 rounded-full border border-amber-400/40 avatar-bw ${uData.grayClass} object-cover">
                    <div class="text-left leading-tight hidden lg:block">
                        <div class="text-xs font-bold text-white max-w-[130px] truncate">${escapeHtml(uData.displayName)}</div>
                        <div class="text-[9px] text-amber-300 uppercase font-bold tracking-wider">${escapeHtml(displayRole)}</div>
                    </div>
                </div>
                <button onclick="window.appState.logout()" title="Keluar"
                    class="w-9 h-9 rounded-xl bg-white/5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400 border border-white/10 hover:border-rose-400/30 transition flex items-center justify-center">
                    <i class="fa-solid fa-power-off text-xs"></i>
                </button>
            `;

            mobile.innerHTML = `
                ${bellMobile}
                <img src="${uData.av}" onerror="this.src='photo 1.png'" onclick="window.ui.navigate('pengaturan')"
                    class="w-8 h-8 rounded-full border border-amber-400/40 cursor-pointer avatar-bw ${uData.grayClass} object-cover">
                <button onclick="window.appState.logout()" title="Keluar"
                    class="w-8 h-8 rounded-full bg-white/5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-400 border border-white/10 transition flex items-center justify-center">
                    <i class="fa-solid fa-power-off text-[10px]"></i>
                </button>
            `;

            const shareInputAv = document.getElementById('share-input-avatar-container');
            if (shareInputAv) shareInputAv.innerHTML = `<img src="${uData.av}" onerror="this.src='photo 1.png'" class="w-full h-full rounded-full avatar-bw ${uData.grayClass} object-cover">`;
        } else {
            desktop.innerHTML = `
                ${bellDesktop}
                <button onclick="window.ui.openAuth()" class="btn-edu-gold text-xs font-extrabold px-4 py-2 rounded-xl flex items-center gap-1.5">
                    <i class="fa-solid fa-right-to-bracket text-[11px]"></i> Masuk Akun Sekolah
                </button>
            `;
            mobile.innerHTML = `
                ${bellMobile}
                <button onclick="window.ui.openAuth()" class="btn-edu-gold text-[10px] font-extrabold px-3 py-1.5 rounded-xl">Masuk</button>
            `;

            const shareInputAv = document.getElementById('share-input-avatar-container');
            if (shareInputAv) shareInputAv.innerHTML = `<i class="fa-solid fa-user"></i>`;
        }

        this.updateHeroSummary();
        this.updateShareQuotaBadge();
    },

    updateNotificationBadges() {
        const unread = appState.getUnreadNotificationCount();
        const text = unread > 99 ? '99+' : String(unread);
        ['notif-badge-desktop', 'notif-badge-mobile'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            el.innerText = text;
            if (unread > 0) el.classList.remove('hidden');
            else el.classList.add('hidden');
        });
        const pill = document.getElementById('notif-panel-unread-pill');
        if (pill) pill.innerText = `${unread} belum dibaca`;

        const heroNotif = document.getElementById('hero-notif-summary');
        if (heroNotif) {
            heroNotif.innerText = unread > 0
                ? `${unread} notifikasi baru belum dibaca`
                : 'Like, komentar & saran pendamping';
        }
    },

    updateHeroSummary() {
        const welcomeSub = document.getElementById('hero-welcome-sub');
        const logStatus = document.getElementById('hero-logbook-status');
        if (appState.currentUser && welcomeSub) {
            const uData = this.getUserDisplayData(appState.currentUser.username, appState.currentUser.avatar);
            welcomeSub.innerHTML = `Selamat berkarya, <span class="text-amber-300 font-bold">${escapeHtml(uData.displayName)}</span>! Susun Prolog &amp; Bab, isi Logbook harian untuk Guru Pendamping, dan publikasikan novel terbaikmu.`;
        }
        if (logStatus) {
            if (!appState.currentUser) {
                logStatus.innerText = 'Masuk untuk mengisi logbook harian';
            } else {
                const today = getTodayIso();
                const filledToday = appState.logbooks.some(l => l.date === today && (l.authorUser === appState.currentUser.username || l.loggedBy === appState.currentUser.username));
                logStatus.innerHTML = filledToday
                    ? '<span class="text-emerald-400 font-semibold">Hari ini sudah terisi ✓</span>'
                    : '<span class="text-amber-300">Hari ini belum diisi</span>';
            }
        }
        this.updateNotificationBadges();
    },

    updateShareQuotaBadge() {
        const badge = document.getElementById('share-quota-badge');
        if (!badge) return;
        if (!appState.currentUser) {
            badge.innerText = `Limit harian: ${DAILY_SHARE_LIMIT}/hari`;
            return;
        }
        if (appState.isMentorOrDev(appState.currentUser)) {
            badge.innerText = 'Kuota: Tanpa Batas (Staff)';
            return;
        }
        const used = appState.getTodayShareCount(appState.currentUser.username);
        const rem = Math.max(0, DAILY_SHARE_LIMIT - used);
        badge.innerText = `Sisa kuota hari ini: ${rem}/${DAILY_SHARE_LIMIT}`;
    },

    updateDashboardMetrics() {
        const resolveName = (uname, fallback) => {
            if (!uname) return fallback || 'Penulis';
            const u = appState.users.find(x => x.username === uname);
            return (u && ((u.penName || '').trim() || u.name)) || fallback || uname;
        };

        // 1. Kotak 1 (Hijau / Emerald): Total Karya
        const worksEl = document.getElementById('metric-total-works');
        const worksSubEl = document.getElementById('metric-total-works-sub');
        if (worksEl) worksEl.innerText = formatNumberId(appState.works.length);
        if (worksSubEl) {
            const pubCount = appState.works.filter(w => (w.visibilitas || 'Publik') !== 'Privat').length;
            const doneCount = appState.works.filter(w => w.status === 'Completed').length;
            worksSubEl.innerText = appState.works.length > 0
                ? `${pubCount} publikasi • ${doneCount} tamat`
                : 'Karya aktif & publikasi';
        }

        // 2. Kotak 2 (Biru / Cyan): Kata Terbanyak Minggu Ini + Nama Penulis
        const weekDays = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
        const now = new Date();
        const sevenDaysAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
        const sevenDaysAgoIso = `${sevenDaysAgo.getFullYear()}-${String(sevenDaysAgo.getMonth() + 1).padStart(2, '0')}-${String(sevenDaysAgo.getDate()).padStart(2, '0')}`;

        const logWords7dByUser = {};
        const editorWeeklyByUser = {};
        const nameHintByUser = {};

        appState.logbooks.forEach(l => {
            if (!l || !l.authorUser) return;
            nameHintByUser[l.authorUser] = l.authorName || nameHintByUser[l.authorUser];
            if (l.date && l.date >= sevenDaysAgoIso) {
                logWords7dByUser[l.authorUser] = (logWords7dByUser[l.authorUser] || 0) + (Number(l.wordsWritten) || 0);
            }
        });

        appState.works.forEach(w => {
            if (!w || !w.authorUser) return;
            nameHintByUser[w.authorUser] = w.author || nameHintByUser[w.authorUser];
            const ws = w.wordStats || {};
            const wkSum = weekDays.reduce((s, d) => s + (Number(ws[d]) || 0), 0);
            editorWeeklyByUser[w.authorUser] = (editorWeeklyByUser[w.authorUser] || 0) + wkSum;
        });

        const allWordUsers = new Set([...Object.keys(logWords7dByUser), ...Object.keys(editorWeeklyByUser)]);
        let topWordsUser = null;
        let topWordsCount = 0;
        allWordUsers.forEach(u => {
            const count = Math.max(logWords7dByUser[u] || 0, editorWeeklyByUser[u] || 0);
            if (count > topWordsCount) {
                topWordsCount = count;
                topWordsUser = u;
            }
        });

        const topWordsValEl = document.getElementById('metric-top-words-val');
        const topWordsUserEl = document.getElementById('metric-top-words-user');
        const topWordsCard = document.getElementById('stat-card-top-words');
        if (topWordsValEl && topWordsUserEl) {
            topWordsValEl.innerHTML = `${formatNumberId(topWordsCount)} <span class="text-sm font-semibold text-slate-400">kata</span>`;
            if (topWordsUser && topWordsCount > 0) {
                const winnerName = resolveName(topWordsUser, nameHintByUser[topWordsUser]);
                topWordsUserEl.innerHTML = `<i class="fa-solid fa-user-pen mr-1"></i>${escapeHtml(winnerName)}`;
                if (topWordsCard) {
                    topWordsCard.classList.add('cursor-pointer');
                    topWordsCard.onclick = () => this.showAuthorProfile(topWordsUser);
                }
            } else {
                topWordsUserEl.innerText = 'Belum ada catatan minggu ini';
                if (topWordsCard) {
                    topWordsCard.classList.remove('cursor-pointer');
                    topWordsCard.onclick = null;
                }
            }
        }

        // 3. Kotak 3 (Ungu Lembut / Indigo): Top Sharing Feed + Nama Penulis
        const shareCountByUser = {};
        appState.shares.forEach(s => {
            if (!s || !s.authorUser) return;
            nameHintByUser[s.authorUser] = s.author || nameHintByUser[s.authorUser];
            shareCountByUser[s.authorUser] = (shareCountByUser[s.authorUser] || 0) + 1;
        });

        let topShareUser = null;
        let topShareCount = 0;
        Object.entries(shareCountByUser).forEach(([u, cnt]) => {
            if (cnt > topShareCount) {
                topShareCount = cnt;
                topShareUser = u;
            }
        });

        const topShareValEl = document.getElementById('metric-top-share-val');
        const topShareUserEl = document.getElementById('metric-top-share-user');
        const topShareCard = document.getElementById('stat-card-top-share');
        if (topShareValEl && topShareUserEl) {
            topShareValEl.innerHTML = `${formatNumberId(topShareCount)} <span class="text-sm font-semibold text-slate-400">post</span>`;
            if (topShareUser && topShareCount > 0) {
                const winnerName = resolveName(topShareUser, nameHintByUser[topShareUser]);
                topShareUserEl.innerHTML = `<i class="fa-solid fa-fire mr-1"></i>${escapeHtml(winnerName)}`;
                if (topShareCard) {
                    topShareCard.classList.add('cursor-pointer');
                    topShareCard.onclick = () => this.showAuthorProfile(topShareUser);
                }
            } else {
                topShareUserEl.innerText = 'Belum ada postingan feed';
                if (topShareCard) {
                    topShareCard.classList.remove('cursor-pointer');
                    topShareCard.onclick = null;
                }
            }
        }

        // 4. Kotak 4 (Kuning / Amber): Penulis Paling Aktif (gabungan menulis, logbook & feed)
        const activityMap = {};
        const ensureUserStats = (uname, hint) => {
            if (!uname) return null;
            if (!activityMap[uname]) {
                activityMap[uname] = { works: 0, chapters: 0, words: 0, logbooks: 0, shares: 0, hint: hint || uname };
            }
            if (hint) activityMap[uname].hint = hint;
            return activityMap[uname];
        };

        appState.works.forEach(rawW => {
            const w = normalizeWork(rawW);
            const st = ensureUserStats(w.authorUser, w.author);
            if (!st) return;
            st.works += 1;
            st.chapters += w.chapters.length;
            st.words += getWorkTotalWords(w);
        });
        appState.logbooks.forEach(l => {
            const st = ensureUserStats(l.authorUser, l.authorName);
            if (st) st.logbooks += 1;
        });
        appState.shares.forEach(s => {
            const st = ensureUserStats(s.authorUser, s.author);
            if (st) st.shares += 1;
        });

        let topActiveUser = null;
        let topActiveScore = 0;
        let topActiveInfo = null;
        Object.entries(activityMap).forEach(([u, st]) => {
            const score = (st.works * 10) + (st.chapters * 4) + Math.min(60, Math.floor(st.words / 150)) + (st.logbooks * 12) + (st.shares * 8);
            if (score > topActiveScore) {
                topActiveScore = score;
                topActiveUser = u;
                topActiveInfo = st;
            }
        });

        const topActiveNameEl = document.getElementById('metric-top-active-name');
        const topActiveSubEl = document.getElementById('metric-top-active-sub');
        const topActiveCard = document.getElementById('stat-card-top-active');
        if (topActiveNameEl && topActiveSubEl) {
            if (topActiveUser && topActiveScore > 0 && topActiveInfo) {
                topActiveNameEl.innerText = resolveName(topActiveUser, topActiveInfo.hint);
                topActiveSubEl.innerText = `${topActiveInfo.works} karya • ${topActiveInfo.logbooks} logbook • ${topActiveInfo.shares} feed`;
                if (topActiveCard) {
                    topActiveCard.classList.add('cursor-pointer');
                    topActiveCard.onclick = () => this.showAuthorProfile(topActiveUser);
                }
            } else {
                topActiveNameEl.innerText = 'Belum ada';
                topActiveSubEl.innerText = 'Gabungan karya, logbook & feed';
                if (topActiveCard) {
                    topActiveCard.classList.remove('cursor-pointer');
                    topActiveCard.onclick = null;
                }
            }
        }
    },

    openAuth() {
        const modal = document.getElementById('view-auth');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        document.body.style.overflow = 'hidden';
        const userInp = document.getElementById('auth-user');
        if (userInp) setTimeout(() => userInp.focus(), 60);
    },

    closeAuth() {
        const modal = document.getElementById('view-auth');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        document.body.style.overflow = 'auto';
    },

    navigate(sId) {
        if (sId === 'tentang') sId = 'beranda';
        if (!document.getElementById('read-modal').classList.contains('hidden')) this.closeReader();
        if (!document.getElementById('sec-editor').classList.contains('hidden')) this.closeEditor(false);

        if (sId !== 'detail') this.previousSection = sId;
        this.currentSection = sId;

        document.querySelectorAll('.view-section:not(#sec-editor)').forEach(el => el.classList.remove('active'));
        if (sId === 'karya') this.showKaryaGrid();
        if (sId === 'pengaturan') this.loadSettingsData();
        if (sId === 'logbook') this.renderLogbookDashboard();

        const targetSec = document.getElementById('sec-' + sId);
        if (targetSec) targetSec.classList.add('active');
        window.scrollTo({ top: 0, behavior: 'smooth' });

        // Highlight Desktop Navbar (tanpa Tentang)
        ['beranda', 'karya', 'logbook', 'perpus', 'tersimpan'].forEach(id => {
            const btn = document.getElementById('nav-btn-' + id);
            if (btn) btn.classList.toggle('active', id === sId);
        });

        // Highlight Mobile Bottom Nav
        ['beranda', 'logbook', 'perpus', 'tersimpan'].forEach(id => {
            const el = document.getElementById('m-nav-' + id);
            if (!el) return;
            if (id === sId) {
                el.classList.add('text-amber-300');
                el.classList.remove('text-slate-400');
            } else {
                el.classList.remove('text-amber-300');
                el.classList.add('text-slate-400');
            }
        });

        this.renderAll();
        this.observeElements();
    },

    showToast(msg) {
        const t = document.getElementById('ui-toast');
        if (!t) return;
        document.getElementById('toast-message').innerText = msg;
        t.classList.remove('translate-y-32', 'opacity-0');
        if (this.toastTimeout) clearTimeout(this.toastTimeout);
        this.toastTimeout = setTimeout(() => {
            t.classList.add('translate-y-32', 'opacity-0');
        }, 3200);
    },

    // ======================================================================
    // AVATAR, CROPPER & PENGATURAN PROFIL
    // ======================================================================

    setupAvatarGrid() {
        const grid = document.getElementById('avatar-selection-grid');
        if (!grid) return;
        grid.innerHTML = avatarOptions.map((url, i) => `
            <img src="${url}" onerror="this.src='https://placehold.co/100x100/1e293b/f5c451?text=P${i + 1}'"
                onclick="window.ui.selectAvatar('${url}', ${i})" id="avatar-opt-${i}"
                class="w-11 h-11 md:w-12 md:h-12 rounded-full avatar-option avatar-bw object-cover mx-auto">
        `).join('');
    },

    selectAvatar(url, idx) {
        this.selectedAvatar = url;
        document.getElementById('current-avatar-preview').src = url;
        document.querySelectorAll('.avatar-option').forEach(el => el.classList.remove('selected'));
        if (idx > -1) {
            const el = document.getElementById(`avatar-opt-${idx}`);
            if (el) el.classList.add('selected');
        }
    },

    handleCustomAvatarUpload(e) {
        const file = e.target.files[0];
        if (!file) return;
        if (typeof Cropper === 'undefined') {
            this.showToast('Library Cropper belum termuat. Periksa koneksi internet.');
            return;
        }
        const r = new FileReader();
        r.onload = (ev) => {
            document.getElementById('cropper-image').src = ev.target.result;
            document.getElementById('cropper-modal').classList.remove('hidden');
            document.getElementById('cropper-modal').classList.add('flex');
            if (this.cropper) this.cropper.destroy();
            this.cropper = new Cropper(document.getElementById('cropper-image'), {
                aspectRatio: 1,
                viewMode: 1,
                autoCropArea: 1
            });
        };
        r.readAsDataURL(file);
        e.target.value = '';
    },

    closeCropper() {
        document.getElementById('cropper-modal').classList.add('hidden');
        document.getElementById('cropper-modal').classList.remove('flex');
        if (this.cropper) {
            this.cropper.destroy();
            this.cropper = null;
        }
    },

    saveCrop() {
        if (!this.cropper) return;
        const canvas = this.cropper.getCroppedCanvas({ width: 256, height: 256 });
        const base64Url = canvas.toDataURL('image/jpeg', 0.82);
        this.selectAvatar(base64Url, -1);
        this.closeCropper();
    },

    setAvatarMode(isKlasik) {
        const preview = document.getElementById('current-avatar-preview');
        const btnNormal = document.getElementById('btn-mode-normal');
        const btnKlasik = document.getElementById('btn-mode-klasik');
        const slider = document.getElementById('mode-slider');

        if (isKlasik) {
            preview.classList.add('is-grayscale');
            btnKlasik.classList.replace('text-slate-400', 'text-slate-950');
            btnNormal.classList.replace('text-slate-950', 'text-slate-400');
            slider.style.transform = 'translateX(100%)';
        } else {
            preview.classList.remove('is-grayscale');
            btnNormal.classList.replace('text-slate-400', 'text-slate-950');
            btnKlasik.classList.replace('text-slate-950', 'text-slate-400');
            slider.style.transform = 'translateX(0)';
        }
        this.tempUseGrayscale = isKlasik;
    },

    loadSettingsData() {
        if (!appState.currentUser) return;
        const u = appState.currentUser;
        const uData = this.getUserDisplayData(u.username, u.avatar);

        const realNameEl = document.getElementById('setting-realname-readonly');
        const nisUserEl = document.getElementById('setting-nis-user-readonly');
        const kelasEl = document.getElementById('setting-kelas-readonly');
        const roleEl = document.getElementById('setting-role-readonly');

        if (realNameEl) realNameEl.value = uData.name || '-';
        if (nisUserEl) nisUserEl.value = uData.nis ? `${uData.nis} / @${u.username}` : `@${u.username}`;
        if (kelasEl) kelasEl.value = uData.kelas || '-';
        if (roleEl) roleEl.value = uData.roleLabel || 'Siswa';

        const penInput = document.getElementById('setting-penname-input');
        const bioInput = document.getElementById('setting-bio-input');
        if (penInput) penInput.value = u.penName || '';
        if (bioInput) bioInput.value = u.bio || '';

        const isStaff = appState.isMentorOrDev(u);
        const jabatanWrap = document.getElementById('setting-jabatan-wrapper');
        const jabatanInput = document.getElementById('setting-jabatan-input');
        if (jabatanWrap) jabatanWrap.classList.toggle('hidden', !isStaff);
        if (jabatanInput) {
            jabatanInput.value = u.jabatan || 'Anggota';
            jabatanInput.disabled = !isStaff;
        }

        const av = u.avatar || avatarOptions[0];
        this.selectedAvatar = av;
        const prevEl = document.getElementById('current-avatar-preview');
        if (prevEl) prevEl.src = av;
        this.setAvatarMode(Boolean(u.useGrayscale));
    },

    previewMyPublicProfile() {
        if (!appState.currentUser) return;
        this.showAuthorProfile(appState.currentUser.username);
    },

    // ======================================================================
    // SHARING FEED RENDER & IMAGE COMPRESSION
    // ======================================================================

    async handleShareImageSelect(e) {
        const f = e.target.files[0];
        if (!f) return;
        try {
            const compressed = await compressImageToBase64(f, 800, 800, 0.78);
            this.currentShareImageBase64 = compressed;
            document.getElementById('share-image-preview').src = compressed;
            document.getElementById('share-image-preview-container').classList.remove('hidden');
        } catch (err) {
            this.showToast('Gagal memproses gambar.');
        }
    },

    removeShareImage() {
        this.currentShareImageBase64 = null;
        const inp = document.getElementById('share-image-input');
        if (inp) inp.value = '';
        document.getElementById('share-image-preview-container').classList.add('hidden');
    },

    renderAll() {
        this.renderShares();
        this.renderWorks();
        this.renderBookmarks();
        this.renderHomeRecommendations();
        this.updateDashboardMetrics();
        this.updateShareQuotaBadge();
        this.updateHeroSummary();
    },

    renderShares() {
        const c = document.getElementById('sharing-feed');
        if (!c) return;

        const sortedShares = [...appState.shares].sort((a, b) => {
            const scoreA = (Number(a.id) || 0) + ((a.likedBy?.length || 0) * 43200000);
            const scoreB = (Number(b.id) || 0) + ((b.likedBy?.length || 0) * 43200000);
            return scoreB - scoreA;
        });

        c.innerHTML = sortedShares.length ? sortedShares.map(s => {
            const uData = this.getUserDisplayData(s.authorUser, s.avatar);
            const numLikes = s.likedBy ? s.likedBy.length : 0;
            const numComments = s.comments ? s.comments.length : 0;
            const isLiked = appState.currentUser && s.likedBy && s.likedBy.includes(appState.currentUser.username);
            const heartClass = isLiked ? "fa-solid text-rose-400" : "fa-regular text-slate-400 hover:text-rose-400";
            const canDel = appState.currentUser && (appState.currentUser.username === s.authorUser || appState.isDev(appState.currentUser));
            const delBtn = canDel ? `
                <button onclick="window.appState.deleteShare(${s.id})"
                    class="absolute top-4 right-4 w-7 h-7 rounded-full bg-rose-500/15 text-rose-400 hover:bg-rose-500/30 border border-rose-400/25 flex items-center justify-center transition">
                    <i class="fa-solid fa-trash text-[10px]"></i>
                </button>` : '';

            return `
                <div class="glass-panel p-4 md:p-5 rounded-2xl flex gap-3.5 reveal relative">
                    <img src="${uData.av}" onerror="this.src='photo 1.png'"
                        class="w-10 h-10 rounded-full border border-white/20 shrink-0 cursor-pointer avatar-bw ${uData.grayClass} object-cover"
                        onclick="window.ui.showAuthorProfile('${escapeHtml(s.authorUser)}')">
                    <div class="w-full pr-8 min-w-0">
                        <div class="font-bold text-xs md:text-sm mb-1 text-white cursor-pointer hover:text-amber-300 transition flex items-center flex-wrap gap-2"
                            onclick="window.ui.showAuthorProfile('${escapeHtml(s.authorUser)}')">
                            <span>${escapeHtml(uData.displayName || s.author)}</span>
                            <span class="font-normal text-[10px] text-slate-400">${escapeHtml(s.time || formatRelativeTime(s.id))}</span>
                        </div>
                        ${s.text ? `<p class="text-xs md:text-sm text-slate-300 mb-3 leading-relaxed break-words">${escapeHtml(s.text)}</p>` : ''}
                        ${s.image ? `<img src="${s.image}" class="max-h-56 md:max-h-72 rounded-xl border border-white/15 mb-3 object-cover shadow-lg w-full md:w-auto">` : ''}
                        <div class="flex gap-5 items-center pt-1">
                            <button onclick="window.appState.requireAuth(() => window.appState.toggleLike('share', ${s.id}))"
                                class="text-xs font-bold transition flex items-center gap-1.5 ${isLiked ? 'text-rose-400' : 'text-slate-400 hover:text-rose-400'}">
                                <i class="${heartClass} fa-heart"></i> ${numLikes}
                            </button>
                            <button onclick="window.ui.openCommentModal('share', ${s.id})"
                                class="text-xs font-bold text-slate-400 hover:text-cyan-400 transition flex items-center gap-1.5">
                                <i class="fa-regular fa-comment"></i> ${numComments}
                            </button>
                        </div>
                    </div>
                    ${delBtn}
                </div>
            `;
        }).join('') : '<div class="glass-panel rounded-2xl p-6 text-center text-xs text-slate-400 italic">Belum ada sharing pemikiran. Jadilah yang pertama berbagi inspirasi hari ini!</div>';
        this.observeElements();
    },

    // ======================================================================
    // PROFIL PUBLIK PENULIS + ETALASE KARYA MODAL
    // ======================================================================

    showAuthorProfile(uName) {
        const uData = this.getUserDisplayData(uName);
        const uObj = appState.users.find(u => u.username === uName)
            || (appState.currentUser && appState.currentUser.username === uName ? appState.currentUser : null);
        const profImg = document.getElementById('view-profile-avatar');

        if (profImg) {
            profImg.src = uData.av;
            profImg.classList.toggle('is-grayscale', Boolean(uData.grayClass));
        }

        const roleBadge = document.getElementById('view-profile-role-badge');
        if (roleBadge) {
            roleBadge.innerText = uData.roleLabel;
            const isMentorOrDev = uData.role === 'pembimbing' || uData.role === 'dev';
            roleBadge.className = isMentorOrDev
                ? 'text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-400/15 text-amber-300 border border-amber-400/30'
                : 'text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/30';
        }

        const kelasBadge = document.getElementById('view-profile-kelas-badge');
        if (kelasBadge) {
            const showKelas = Boolean(uData.kelas && uData.kelas !== uData.roleLabel);
            kelasBadge.innerText = uData.kelas || '';
            kelasBadge.classList.toggle('hidden', !showKelas);
        }

        const nameEl = document.getElementById('view-profile-name');
        if (nameEl) nameEl.innerText = uData.displayName;

        const userSubEl = document.getElementById('view-profile-user');
        if (userSubEl) {
            const subParts = [];
            if (uData.penName) subParts.push(`Nama Asli: ${uData.name}`);
            if (uData.kelas && uData.kelas !== uData.roleLabel) subParts.push(uData.kelas);
            subParts.push(`@${uName}`);
            userSubEl.innerText = subParts.join(' • ');
        }

        const bioEl = document.getElementById('view-profile-bio');
        if (bioEl) {
            bioEl.innerText = uData.bio || 'Penulis kreatif di Ruang Aksara yang belum menambahkan bio singkat.';
        }

        // Etalase Karya Publik Penulis
        const viewerUser = appState.currentUser ? appState.currentUser.username : '';
        const viewerIsStaff = appState.isMentorOrDev(appState.currentUser);
        const isSelf = viewerUser === uName;
        const authorWorks = appState.works
            .map(normalizeWork)
            .filter(w => w.authorUser === uName && ((w.visibilitas || 'Publik') !== 'Privat' || isSelf || viewerIsStaff))
            .sort((a, b) => (b.updatedAt || b.id) - (a.updatedAt || a.id));

        const totalAuthorWords = authorWorks.reduce((sum, w) => sum + getWorkTotalWords(w), 0);
        const totalAuthorLikes = authorWorks.reduce((sum, w) => sum + (w.likedBy ? w.likedBy.length : 0), 0);

        const statsEl = document.getElementById('view-profile-stats');
        if (statsEl) {
            statsEl.innerHTML = `
                <span class="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-[11px] font-bold text-slate-200">
                    <i class="fa-solid fa-book text-emerald-400 mr-1"></i>${formatNumberId(authorWorks.length)} Karya
                </span>
                <span class="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-[11px] font-bold text-slate-200">
                    <i class="fa-solid fa-feather text-sky-400 mr-1"></i>${formatNumberId(totalAuthorWords)} Kata
                </span>
                <span class="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-[11px] font-bold text-rose-300">
                    <i class="fa-solid fa-heart mr-1"></i>${formatNumberId(totalAuthorLikes)} Suka
                </span>
            `;
        }

        const worksCountEl = document.getElementById('view-profile-works-count');
        if (worksCountEl) worksCountEl.innerText = `${authorWorks.length} karya`;

        const worksEl = document.getElementById('view-profile-works');
        if (worksEl) {
            if (authorWorks.length === 0) {
                worksEl.innerHTML = `
                    <div class="col-span-full rounded-2xl bg-[#0b101b]/70 border border-dashed border-white/15 p-6 text-center text-xs text-slate-400">
                        <i class="fa-solid fa-book-open text-amber-400/50 text-xl mb-2 block"></i>
                        Penulis ini belum mempublikasikan karya novel.
                    </div>
                `;
            } else {
                worksEl.innerHTML = authorWorks.map(w => {
                    const words = getWorkTotalWords(w);
                    const vis = w.visibilitas || 'Publik';
                    const isPremium = vis === 'Premium';
                    const visTag = vis === 'Privat'
                        ? '<span class="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-400/25">Privat</span>'
                        : (isPremium
                            ? '<span class="text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/30">Premium</span>'
                            : '');
                    return `
                        <div onclick="window.ui.openWorkFromProfile(${w.id})"
                            class="glass-subcard rounded-2xl p-3 flex gap-3 cursor-pointer group hover:border-amber-400/35 transition-all duration-200 overflow-hidden min-w-0">
                            <div class="w-14 h-20 rounded-xl overflow-hidden shrink-0 border border-white/15 shadow-md group-hover:scale-[1.03] transition-transform">
                                ${this.renderCoverMarkup(w, 'thumb')}
                            </div>
                            <div class="min-w-0 flex-grow flex flex-col justify-between">
                                <div>
                                    <div class="flex items-center gap-1 flex-wrap mb-1">
                                        <span class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10 truncate max-w-[110px]">${escapeHtml(w.genre)}</span>
                                        ${visTag}
                                    </div>
                                    <h4 class="text-xs font-extrabold text-[#f3f0e8] group-hover:text-amber-300 transition line-clamp-2 leading-snug break-words">
                                        ${escapeHtml(w.title)}
                                    </h4>
                                </div>
                                <div class="flex items-center justify-between gap-2 pt-2 mt-auto">
                                    <span class="text-[10px] text-slate-400 font-semibold truncate">
                                        ${w.chapters.length} bagian • ${formatNumberId(words)} kata
                                    </span>
                                    <button type="button" onclick="event.stopPropagation(); window.ui.readWorkFromProfile(${w.id})"
                                        class="btn-edu-gold text-[10px] px-2.5 py-1 rounded-lg font-extrabold shrink-0 active:scale-95">
                                        ${isPremium ? '<i class="fa-solid fa-crown mr-1 text-[9px]"></i>' : ''}Baca
                                    </button>
                                </div>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        let adminPanel = '';
        if (viewerIsStaff && uObj && uObj.username !== appState.currentUser.username) {
            adminPanel = `
                <div class="mt-2 pt-4 border-t border-white/10 text-left">
                    <label class="block text-[10px] uppercase tracking-wider font-bold text-amber-300 mb-2">
                        <i class="fa-solid fa-shield-halved mr-1"></i> Panel Staff (Ubah Jabatan)
                    </label>
                    <div class="flex gap-2">
                        <select id="admin-change-jabatan" class="flex-grow px-3 py-2 dark-input rounded-xl text-xs font-semibold">
                            <option value="Anggota" ${uObj.jabatan === 'Anggota' ? 'selected' : ''}>Anggota</option>
                            <option value="Pembimbing" ${uObj.jabatan === 'Pembimbing' ? 'selected' : ''}>Pembimbing</option>
                            <option value="Ketua" ${uObj.jabatan === 'Ketua' ? 'selected' : ''}>Ketua</option>
                            <option value="Wakil Ketua" ${uObj.jabatan === 'Wakil Ketua' ? 'selected' : ''}>Wakil Ketua</option>
                            <option value="Sekretaris" ${uObj.jabatan === 'Sekretaris' ? 'selected' : ''}>Sekretaris</option>
                            <option value="Bendahara" ${uObj.jabatan === 'Bendahara' ? 'selected' : ''}>Bendahara</option>
                        </select>
                        <button onclick="window.ui.adminSaveJabatan('${escapeHtml(uName)}')"
                            class="btn-edu-gold px-4 py-2 rounded-xl text-xs font-extrabold">Simpan</button>
                    </div>
                </div>
            `;
        }
        const adminPanelEl = document.getElementById('view-profile-admin-panel');
        if (adminPanelEl) adminPanelEl.innerHTML = adminPanel;

        const modal = document.getElementById('profile-modal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        document.body.style.overflow = 'hidden';
    },

    closeProfileModal() {
        const modal = document.getElementById('profile-modal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        const readerOpen = !document.getElementById('read-modal').classList.contains('hidden');
        const editorOpen = !document.getElementById('sec-editor').classList.contains('hidden');
        if (!readerOpen && !editorOpen) {
            document.body.style.overflow = 'auto';
        }
    },

    openWorkFromProfile(workId) {
        this.closeProfileModal();
        if (!document.getElementById('read-modal').classList.contains('hidden')) {
            this.closeReader();
        }
        this.openNovelDetail(workId);
    },

    readWorkFromProfile(workId) {
        const w = appState.works.find(x => x.id === workId);
        if (!w) return;
        this.closeProfileModal();
        const isOwner = Boolean(appState.currentUser && appState.currentUser.username === w.authorUser);
        const isStaff = appState.isMentorOrDev(appState.currentUser);
        const hasBought = Boolean(w.buyers && appState.currentUser && w.buyers.includes(appState.currentUser.username));
        const canDirectRead = (w.visibilitas || 'Publik') !== 'Premium' || hasBought || isOwner || isStaff;
        if (canDirectRead) {
            this.openReader(workId, 0);
        } else {
            appState.requireAuth(() => this.showRedeemModal(workId, 0));
        }
    },

    adminSaveJabatan(uName) {
        const newJabatan = document.getElementById('admin-change-jabatan').value;
        const uObj = appState.users.find(u => u.username === uName);
        if (!uObj) return;

        uObj.jabatan = newJabatan;
        if (uObj.role !== 'dev') {
            uObj.role = newJabatan === 'Pembimbing' ? 'pembimbing' : 'member';
        }
        if (USE_FIREBASE && db && fbStoreMod && uObj.uid) {
            fbStoreMod.updateDoc(fbStoreMod.doc(db, "users", uObj.uid), {
                jabatan: uObj.jabatan,
                role: uObj.role
            }).catch(() => { });
        }
        appState.saveData();
        this.showToast(`Jabatan @${uName} diubah menjadi ${newJabatan}.`);
    },

    // ======================================================================
    // KARTU NOVEL: BERANDA ("BACA") VS KARYA SAYA ("LANJUT MENULIS")
    // ======================================================================

    buildWorkCard(rawW, isOwner = false, context = 'beranda') {
        const w = normalizeWork(rawW);
        const isSaved = appState.bookmarks.includes(w.id);
        const vis = w.visibilitas || 'Publik';

        const visBadge = vis === 'Privat'
            ? 'bg-rose-500/15 text-rose-300 border border-rose-400/25'
            : (vis === 'Premium'
                ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30'
                : 'bg-sky-500/12 text-sky-300 border border-sky-400/25');

        const statusBadge = w.status === 'Completed'
            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-400/25'
            : 'bg-slate-700/60 text-slate-300 border border-white/10';

        const canSeeStats = appState.canSeeStats(w);
        const hasBought = Boolean(w.buyers && appState.currentUser && w.buyers.includes(appState.currentUser.username));
        const canDirectRead = vis !== 'Premium' || hasBought || isOwner || appState.isMentorOrDev(appState.currentUser);

        const numLikes = w.likedBy ? w.likedBy.length : 0;
        const numComments = w.comments ? w.comments.length : 0;
        const totalWords = getWorkTotalWords(w);
        const totalBab = w.chapters.length;
        const isLiked = appState.currentUser && w.likedBy && w.likedBy.includes(appState.currentUser.username);
        const heartClass = isLiked ? "text-rose-400" : "text-slate-400 hover:text-rose-400";

        // Tombol STATS khusus Pembimbing, Pengurus Inti, Dev, Pemilik
        const statsBtn = canSeeStats
            ? `<button onclick="event.stopPropagation(); window.ui.openStatsModal(${w.id})"
                class="text-[10px] sm:text-xs uppercase tracking-wider text-sky-300 hover:text-sky-200 font-bold px-2.5 py-1.5 rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/20 transition-all duration-200 active:scale-95 flex items-center gap-1 shrink-0">
                <i class="fa-solid fa-chart-pie"></i> STATS
               </button>`
            : '';

        // Tombol kuning utama di pojok kanan bawah:
        // - Halaman "Karya Saya": LANJUT MENULIS (langsung buka editor naskah/bab)
        // - Halaman "Beranda" & "Tersimpan": BACA (langsung buka mode baca / Redeem modal)
        let primaryActionBtn = '';
        if (isOwner && context === 'karya') {
            primaryActionBtn = `
                <button onclick="event.stopPropagation(); window.ui.editorReturnSection='karya'; window.ui.openEditorForWork(${w.id}, 0)"
                    class="btn-edu-gold text-[10px] sm:text-xs uppercase tracking-wider px-3 py-1.5 rounded-xl font-extrabold flex items-center justify-center gap-1.5 max-w-full whitespace-nowrap active:scale-95 transition-all duration-200">
                    <i class="fa-solid fa-pen-nib text-[10px] shrink-0"></i><span>LANJUT MENULIS</span>
                </button>`;
        } else if (canDirectRead) {
            primaryActionBtn = `
                <button onclick="event.stopPropagation(); window.ui.openReader(${w.id})"
                    class="btn-edu-gold text-[10px] sm:text-xs uppercase tracking-wider px-3.5 py-1.5 rounded-xl font-extrabold flex items-center justify-center gap-1.5 max-w-full whitespace-nowrap active:scale-95 transition-all duration-200">
                    <i class="fa-solid fa-book-open text-[10px] shrink-0"></i><span>BACA</span>
                </button>`;
        } else {
            primaryActionBtn = `
                <button onclick="event.stopPropagation(); window.appState.requireAuth(() => window.ui.showRedeemModal(${w.id}))"
                    class="btn-edu-gold text-[10px] sm:text-xs uppercase tracking-wider px-3.5 py-1.5 rounded-xl font-extrabold flex items-center justify-center gap-1.5 max-w-full whitespace-nowrap active:scale-95 transition-all duration-200">
                    <i class="fa-solid fa-crown text-[10px] shrink-0"></i><span>BACA</span>
                </button>`;
        }

        // Di halaman Karya Saya: pertahankan 3 tombol ikon di pojok kanan atas (Logbook, Edit, Hapus)
        const ownerQuickBar = (isOwner && context === 'karya') ? `
            <div class="flex items-center gap-1.5 shrink-0">
                <button onclick="event.stopPropagation(); window.ui.openLogbookForWork(${w.id})" title="Logbook & Outline"
                    class="w-7 h-7 rounded-lg bg-sky-500/12 hover:bg-sky-500/25 text-sky-300 border border-sky-400/25 flex items-center justify-center text-[11px] transition active:scale-95">
                    <i class="fa-solid fa-book-journal-whills"></i>
                </button>
                <button onclick="event.stopPropagation(); window.ui.editWork(${w.id})" title="Edit Karya"
                    class="w-7 h-7 rounded-lg bg-amber-400/12 hover:bg-amber-400/25 text-amber-300 border border-amber-400/25 flex items-center justify-center text-[11px] transition active:scale-95">
                    <i class="fa-solid fa-pen"></i>
                </button>
                <button onclick="event.stopPropagation(); window.appState.deleteWork(${w.id})" title="Hapus Karya"
                    class="w-7 h-7 rounded-lg bg-rose-500/12 hover:bg-rose-500/25 text-rose-400 border border-rose-400/25 flex items-center justify-center text-[11px] transition active:scale-95">
                    <i class="fa-solid fa-trash"></i>
                </button>
            </div>
        ` : `
            <button onclick="event.stopPropagation(); window.appState.requireAuth(() => window.appState.toggleBookmark(${w.id}))"
                title="${isSaved ? 'Hapus dari Tersimpan' : 'Simpan Karya'}"
                class="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-sm shrink-0 active:scale-95 ${isSaved ? 'text-amber-300 border-amber-400/35 bg-amber-400/10' : 'text-slate-400 hover:text-amber-300'} transition">
                <i class="fa-solid fa-bookmark"></i>
            </button>
        `;

        // Bagian Daftar Bab interaktif + tombol "+ Tambah Bab" khusus kartu di halaman "Karya Saya"
        const karyaChaptersSection = (isOwner && context === 'karya') ? `
            <div onclick="event.stopPropagation()" class="mb-3.5 pt-3 border-t border-white/10">
                <div class="flex items-center justify-between gap-2 mb-2">
                    <span class="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <i class="fa-solid fa-book-open text-amber-400/80"></i> Daftar Bab
                    </span>
                    <span class="text-[10px] text-slate-500 font-semibold">${totalBab} bagian</span>
                </div>
                <div class="flex flex-wrap items-center gap-1.5 max-h-24 overflow-y-auto pr-0.5">
                    ${w.chapters.map((ch, idx) => `
                        <button type="button"
                            onclick="event.stopPropagation(); window.ui.editorReturnSection='karya'; window.ui.openEditorForWork(${w.id}, ${idx})"
                            title="Buka ${escapeHtml(ch.title)} di editor (${formatNumberId(ch.wordCount)} kata)"
                            class="px-2.5 py-1 rounded-lg text-[11px] font-bold transition active:scale-95 flex items-center gap-1 max-w-[140px] ${ch.type === 'prolog'
                                ? 'bg-amber-400/12 hover:bg-amber-400/25 text-amber-200 border border-amber-400/30'
                                : 'bg-slate-800/85 hover:bg-slate-700/90 text-slate-200 hover:text-white border border-slate-700/80 hover:border-amber-400/40'}">
                            ${ch.type === 'prolog' ? '<i class="fa-solid fa-feather text-[9px] text-amber-300 shrink-0"></i>' : ''}
                            <span class="truncate">${escapeHtml(ch.title)}</span>
                        </button>
                    `).join('')}
                    <button type="button"
                        onclick="event.stopPropagation(); window.ui.quickAddChapterAndOpenEditor(${w.id})"
                        class="px-2.5 py-1 rounded-lg text-[11px] font-extrabold bg-emerald-500/15 hover:bg-emerald-500/28 text-emerald-300 border border-emerald-400/35 transition active:scale-95 flex items-center gap-1 shrink-0">
                        <i class="fa-solid fa-plus text-[9px]"></i> Tambah Bab
                    </button>
                </div>
            </div>
        ` : '';

        return `
            <div onclick="window.ui.openNovelDetail(${w.id})"
                class="glass-panel rounded-3xl p-4 md:p-5 glass-panel-hover flex flex-col h-full group reveal cursor-pointer overflow-hidden min-w-0">
                <div class="flex justify-between items-start gap-2 mb-3.5 min-w-0">
                    <div class="flex gap-1.5 flex-wrap min-w-0">
                        <span class="text-[9px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${statusBadge}">${escapeHtml(w.status)}</span>
                        <span class="text-[9px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${visBadge}">${escapeHtml(vis)}</span>
                    </div>
                    ${ownerQuickBar}
                </div>

                <div class="flex gap-3 sm:gap-3.5 mb-4 flex-grow min-w-0">
                    <div class="w-16 h-24 sm:w-20 sm:h-28 rounded-xl overflow-hidden shrink-0 border border-white/15 shadow-lg group-hover:scale-[1.03] transition-transform duration-300">
                        ${this.renderCoverMarkup(w, 'card')}
                    </div>
                    <div class="min-w-0 flex-grow flex flex-col">
                        <h3 class="font-extrabold text-sm md:text-base text-[#f3f0e8] group-hover:text-amber-300 leading-snug mb-1 line-clamp-2 transition-colors duration-200 break-words">
                            ${escapeHtml(w.title)}
                        </h3>
                        <p class="text-[10px] uppercase tracking-wider text-slate-400 mb-2 hover:text-sky-300 transition w-fit max-w-full truncate"
                            onclick="event.stopPropagation(); window.ui.showAuthorProfile('${escapeHtml(w.authorUser)}')">
                            OLEH ${escapeHtml(this.getWorkAuthorDisplayName(w))} • ${escapeHtml(w.genre)}
                        </p>
                        <p class="text-xs text-slate-300/90 line-clamp-2 leading-relaxed mb-2 flex-grow break-words">
                            ${escapeHtml(w.desc || 'Klik kartu ini untuk membaca sinopsis dan struktur bab.')}
                        </p>
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-400 font-semibold">
                            <span><i class="fa-solid fa-layer-group text-amber-400/80 mr-1"></i>${totalBab} bagian</span>
                            <span>•</span>
                            <span><i class="fa-solid fa-feather text-sky-400 mr-1"></i>${formatNumberId(totalWords)} kata</span>
                        </div>
                    </div>
                </div>

                ${karyaChaptersSection}

                <div class="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 mt-auto min-w-0">
                    <div class="flex items-center gap-3 shrink-0">
                        <button onclick="event.stopPropagation(); window.appState.requireAuth(() => window.appState.toggleLike('work', ${w.id}))"
                            class="text-xs font-bold transition active:scale-95 flex items-center gap-1.5 ${heartClass}">
                            <i class="fa-solid fa-heart"></i> ${numLikes}
                        </button>
                        <button onclick="event.stopPropagation(); window.ui.openCommentModal('work', ${w.id})"
                            class="text-xs font-bold text-slate-400 hover:text-sky-400 transition active:scale-95 flex items-center gap-1.5">
                            <i class="fa-regular fa-comment"></i> ${numComments}
                        </button>
                    </div>
                    <div class="flex flex-wrap items-center justify-end gap-1.5 min-w-0 max-w-full ml-auto">
                        ${statsBtn}
                        ${primaryActionBtn}
                    </div>
                </div>
            </div>
        `;
    },

    async quickAddChapterAndOpenEditor(workId) {
        const rawW = appState.works.find(x => x.id === workId);
        if (!rawW) return;
        const w = normalizeWork(rawW);
        const babCount = w.chapters.filter(c => c.type !== 'prolog').length;
        const newCh = {
            id: 'bab-' + Date.now(),
            type: 'bab',
            title: `Bab ${babCount + 1}`,
            content: '',
            outline: '',
            wordCount: 0,
            updatedAt: Date.now(),
            history: []
        };
        w.allowEmptyChapters = false;
        w.chapters.push(newCh);
        const newIdx = w.chapters.length - 1;
        await appState.saveWork(w);
        this.renderWorks();
        this.editorReturnSection = 'karya';
        this.openEditorForWork(w.id, newIdx);
        this.showToast(`${newCh.title} ditambahkan!`);
    },

    renderWorks() {
        const pubC = document.getElementById('public-works-container');
        const cUser = appState.currentUser ? appState.currentUser.username : '';
        const isStaff = appState.isMentorOrDev(appState.currentUser);

        if (pubC) {
            const searchQ = (document.getElementById('home-work-search')?.value || '').trim().toLowerCase();
            const genreQ = (document.getElementById('home-work-genre')?.value || '').trim();

            const pubW = appState.works.filter(w => {
                if ((w.visibilitas || 'Publik') === 'Privat' && w.authorUser !== cUser && !isStaff) return false;
                if (genreQ && w.genre !== genreQ) return false;
                const authorDisp = this.getWorkAuthorDisplayName(w).toLowerCase();
                if (searchQ && !w.title.toLowerCase().includes(searchQ) && !(w.author || '').toLowerCase().includes(searchQ) && !authorDisp.includes(searchQ)) return false;
                return true;
            });

            pubC.innerHTML = pubW.length
                ? pubW.map(w => this.buildWorkCard(w, w.authorUser === cUser, 'beranda')).join('')
                : `<div class="col-span-full glass-panel rounded-3xl p-10 text-center text-xs text-slate-400">Belum ada karya yang cocok dengan pencarian.</div>`;
        }

        const myW = document.getElementById('my-works-container');
        if (myW && appState.currentUser) {
            const my = appState.works.filter(w => w.authorUser === appState.currentUser.username);
            myW.innerHTML = my.length
                ? my.map(w => this.buildWorkCard(w, true, 'karya')).join('')
                : `<div class="col-span-full text-center py-14 glass-panel rounded-3xl border-dashed border-white/20 space-y-3">
                    <i class="fa-solid fa-feather-pointed text-3xl text-amber-400/60"></i>
                    <p class="text-slate-300 text-sm font-bold">Belum ada karya di studiopribadimu.</p>
                    <button onclick="window.ui.showMetadataForm()" class="btn-edu-gold px-5 py-2.5 rounded-xl text-xs font-extrabold">+ Mulai Karya Pertamamu</button>
                   </div>`;
        }

        const myShares = document.getElementById('my-shares-container');
        if (myShares && appState.currentUser) {
            const myS = appState.shares.filter(s => s.authorUser === appState.currentUser.username).sort((a, b) => b.id - a.id);
            myShares.innerHTML = myS.length ? myS.map(s => {
                const authorData = this.getUserDisplayData(s.authorUser, s.avatar);
                const numLikes = s.likedBy ? s.likedBy.length : 0;
                const dateStr = new Date(s.id).toLocaleDateString('id-ID');
                return `
                    <div class="glass-panel p-4 rounded-2xl flex gap-3 relative">
                        <img src="${authorData.av}" onerror="this.src='photo 1.png'"
                            class="w-10 h-10 rounded-full border border-white/20 shrink-0 avatar-bw ${authorData.grayClass} object-cover">
                        <div class="w-full pr-8 min-w-0">
                            <div class="font-bold text-xs text-white mb-1">${escapeHtml(authorData.displayName)} <span class="font-normal text-[10px] text-slate-400 ml-1">${dateStr}</span></div>
                            ${s.text ? `<p class="text-xs text-slate-300 mb-2 line-clamp-2">${escapeHtml(s.text)}</p>` : ''}
                            ${s.image ? `<div class="text-[10px] text-cyan-400 mb-1.5"><i class="fa-solid fa-image mr-1"></i>Lampiran gambar</div>` : ''}
                            <div class="text-[10px] font-bold text-rose-400"><i class="fa-solid fa-heart mr-1"></i>${numLikes} Disukai</div>
                        </div>
                        <button onclick="window.appState.deleteShare(${s.id})"
                            class="absolute top-4 right-4 w-7 h-7 rounded-full bg-rose-500/15 text-rose-400 hover:bg-rose-500/30 flex items-center justify-center transition">
                            <i class="fa-solid fa-trash text-[10px]"></i>
                        </button>
                    </div>
                `;
            }).join('') : `<p class="text-xs text-slate-400 italic">Belum ada riwayat sharing.</p>`;
        }

        this.observeElements();
    },

    renderBookmarks() {
        const c = document.getElementById('bookmark-container');
        if (!c) return;
        const cUser = appState.currentUser ? appState.currentUser.username : '';
        const sw = appState.works.filter(w => appState.bookmarks.includes(w.id));
        c.innerHTML = sw.length
            ? sw.map(w => this.buildWorkCard(w, w.authorUser === cUser, 'tersimpan')).join('')
            : `<div class="col-span-full text-center py-16 glass-panel rounded-3xl border-dashed border-white/20"><p class="text-slate-400 text-xs">Belum ada novel yang ditandai tersimpan.</p></div>`;
        this.observeElements();
    },

    // ======================================================================
    // HALAMAN DETAIL NOVEL (FULL PAGE) + UBAH COVER LANGSUNG
    // ======================================================================

    openNovelDetail(id) {
        const w = appState.works.find(x => x.id === id);
        if (!w) return;
        appState.activeDetailWorkId = id;
        this.renderNovelDetail(id);

        if (this.currentSection !== 'detail') {
            this.previousSection = this.currentSection;
        }
        this.currentSection = 'detail';
        document.querySelectorAll('.view-section:not(#sec-editor)').forEach(el => el.classList.remove('active'));
        document.getElementById('sec-detail').classList.add('active');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    },

    closeNovelDetail() {
        this.navigate(this.previousSection || 'beranda');
    },

    renderNovelDetail(id) {
        const rawW = appState.works.find(x => x.id === id);
        if (!rawW) return;
        const w = normalizeWork(rawW);

        const isOwner = Boolean(appState.currentUser && appState.currentUser.username === w.authorUser);
        const isStaff = appState.isMentorOrDev(appState.currentUser);
        const canEditCover = isOwner || appState.isDev(appState.currentUser);
        const canSeeStats = appState.canSeeStats(w);
        const isPremium = w.visibilitas === 'Premium';
        const hasBought = Boolean(w.buyers && appState.currentUser && w.buyers.includes(appState.currentUser.username));
        const canRead = !isPremium || hasBought || isOwner || isStaff;
        const isSaved = appState.bookmarks.includes(w.id);
        const isLiked = appState.currentUser && w.likedBy.includes(appState.currentUser.username);
        const totalWords = getWorkTotalWords(w);
        const uData = this.getUserDisplayData(w.authorUser);

        // Cover + Ubah Cover button
        document.getElementById('detail-cover-wrap').innerHTML = this.renderCoverMarkup(w, 'detail');
        document.getElementById('btn-detail-change-cover').classList.toggle('hidden', !canEditCover);

        // Ambient glow behind cover
        const amb = document.getElementById('detail-ambient-bg');
        if (w.cover && !w.cover.startsWith('<div')) {
            amb.style.backgroundImage = `url('${w.cover}')`;
            amb.style.backgroundSize = 'cover';
            amb.style.backgroundPosition = 'center';
        } else {
            amb.style.backgroundImage = 'radial-gradient(circle at 20% 30%, #0284c7 0%, transparent 60%)';
        }

        // Badges & Title
        document.getElementById('detail-badges').innerHTML = `
            <span class="text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-white/10 text-slate-200 border border-white/15">${escapeHtml(w.genre)}</span>
            <span class="text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full ${w.status === 'Completed' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30' : 'bg-white/10 text-slate-200 border border-white/15'}">${escapeHtml(w.status)}</span>
            <span class="text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full ${isPremium ? 'bg-amber-400/20 text-amber-300 border border-amber-400/35' : (w.visibilitas === 'Privat' ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30' : 'bg-sky-500/15 text-sky-300 border border-sky-400/25')}">${escapeHtml(w.visibilitas)}${isPremium && w.price ? ` • Rp ${formatNumberId(w.price)}` : ''}</span>
        `;
        document.getElementById('detail-title').innerText = w.title;
        document.getElementById('detail-desc').innerText = w.desc || 'Belum ada sinopsis untuk novel ini.';

        const authorRow = document.getElementById('detail-author-row');
        authorRow.onclick = () => this.showAuthorProfile(w.authorUser);
        const detailAuthorName = this.getWorkAuthorDisplayName(w);
        const detailAuthorSub = uData.penName
            ? `${uData.name} • ${uData.kelas} • @${w.authorUser} • Diperbarui ${formatRelativeTime(w.updatedAt)}`
            : `@${w.authorUser} • ${uData.kelas} • Diperbarui ${formatRelativeTime(w.updatedAt)}`;
        authorRow.innerHTML = `
            <img src="${uData.av}" onerror="this.src='photo 1.png'" class="w-9 h-9 rounded-full border border-amber-400/40 avatar-bw ${uData.grayClass} object-cover">
            <div>
                <div class="text-xs font-bold text-white group-hover:text-amber-300 transition">${escapeHtml(detailAuthorName)}</div>
                <div class="text-[10px] text-slate-400">${escapeHtml(detailAuthorSub)}</div>
            </div>
        `;

        document.getElementById('detail-quick-metrics').innerHTML = `
            <span class="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-white"><i class="fa-solid fa-feather text-sky-400 mr-1.5"></i>${formatNumberId(totalWords)} Kata</span>
            <span class="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-white"><i class="fa-solid fa-layer-group text-amber-400 mr-1.5"></i>${w.chapters.length} Prolog &amp; Bab</span>
            <span class="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-rose-300"><i class="fa-solid fa-heart mr-1.5"></i>${w.likedBy.length} Suka</span>
            <span class="px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-bold text-slate-300"><i class="fa-regular fa-comment mr-1.5"></i>${w.comments.length} Komentar</span>
        `;

        // Action Bar
        const readCta = canRead
            ? `<button onclick="window.ui.openReader(${w.id}, 0)" class="btn-edu-gold px-6 py-3 rounded-xl text-xs md:text-sm font-extrabold flex items-center gap-2"><i class="fa-solid fa-book-open"></i> Baca Sekarang</button>`
            : `<button onclick="window.appState.requireAuth(() => window.ui.showRedeemModal(${w.id}, 0))" class="btn-edu-gold px-6 py-3 rounded-xl text-xs md:text-sm font-extrabold flex items-center gap-2"><i class="fa-solid fa-crown"></i> Buka Akses Premium</button>`;

        const statsCta = canSeeStats
            ? `<button onclick="window.ui.openStatsModal(${w.id})" class="bg-sky-500/15 hover:bg-sky-500/30 text-sky-200 border border-sky-400/30 px-4 py-3 rounded-xl text-xs font-bold transition flex items-center gap-1.5"><i class="fa-solid fa-chart-pie"></i> STATS</button>`
            : '';

        const ownerCtas = isOwner
            ? `<button onclick="window.ui.openDetailWorkInEditor()" class="bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 border border-amber-400/30 px-4 py-3 rounded-xl text-xs font-bold transition flex items-center gap-1.5"><i class="fa-solid fa-pen-nib"></i> Tulis Naskah</button>
               <button onclick="window.ui.editWork(${w.id})" class="bg-white/5 hover:bg-white/10 text-slate-200 border border-white/15 px-4 py-3 rounded-xl text-xs font-bold transition flex items-center gap-1.5"><i class="fa-solid fa-sliders"></i> Edit Info</button>`
            : '';

        document.getElementById('detail-actions-row').innerHTML = `
            ${readCta}
            <button onclick="window.appState.requireAuth(() => window.appState.toggleLike('work', ${w.id}))"
                class="px-4 py-3 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${isLiked ? 'bg-rose-500/20 text-rose-300 border-rose-400/35' : 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/15'}">
                <i class="fa-solid fa-heart"></i> ${isLiked ? 'Disukai' : 'Sukai'}
            </button>
            <button onclick="window.ui.openCommentModal('work', ${w.id})"
                class="px-4 py-3 rounded-xl text-xs font-bold bg-white/5 hover:bg-white/10 text-slate-200 border border-white/15 transition flex items-center gap-1.5">
                <i class="fa-regular fa-comment"></i> Komentar
            </button>
            <button onclick="window.appState.requireAuth(() => window.appState.toggleBookmark(${w.id}))"
                class="px-4 py-3 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${isSaved ? 'bg-amber-400/20 text-amber-300 border-amber-400/35' : 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/15'}">
                <i class="fa-solid fa-bookmark"></i> ${isSaved ? 'Tersimpan' : 'Simpan'}
            </button>
            ${statsCta}
            ${ownerCtas}
        `;

        // Struktur Prolog & Daftar Bab
        document.getElementById('btn-detail-add-chapter').classList.toggle('hidden', !isOwner);
        document.getElementById('detail-chapters-list').innerHTML = w.chapters.length > 0 ? w.chapters.map((ch, idx) => {
            const clickAction = canRead
                ? `window.ui.openReader(${w.id}, ${idx})`
                : `window.appState.requireAuth(() => window.ui.showRedeemModal(${w.id}, ${idx}))`;
            const isProlog = ch.type === 'prolog';
            return `
                <div onclick="${clickAction}"
                    class="glass-subcard p-3.5 md:p-4 rounded-2xl flex items-center justify-between gap-3 cursor-pointer group">
                    <div class="flex items-center gap-3 min-w-0">
                        <span class="w-9 h-9 rounded-xl flex items-center justify-center text-xs font-extrabold shrink-0 ${isProlog ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30' : 'bg-sky-500/15 text-sky-300 border border-sky-400/25'}">
                            ${isProlog ? '<i class="fa-solid fa-feather"></i>' : (idx + (w.chapters[0]?.type === 'prolog' ? 0 : 1))}
                        </span>
                        <div class="min-w-0">
                            <div class="text-xs md:text-sm font-bold text-white group-hover:text-amber-300 transition truncate">${escapeHtml(ch.title)}</div>
                            <div class="text-[10px] text-slate-400 mt-0.5">${formatNumberId(ch.wordCount)} kata • Diperbarui ${formatRelativeTime(ch.updatedAt)}</div>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                        ${!canRead ? '<i class="fa-solid fa-lock text-amber-400 text-xs"></i>' : ''}
                        <span class="text-[11px] font-bold text-cyan-400 group-hover:translate-x-0.5 transition">Baca <i class="fa-solid fa-chevron-right ml-0.5"></i></span>
                    </div>
                </div>
            `;
        }).join('') : `<div class="glass-subcard p-5 rounded-2xl text-center text-xs text-slate-400 italic">Belum ada Prolog atau Bab pada karya ini.</div>`;

        // Outline & Pendampingan Preview (Owner / Mentor / Dev)
        const outlineCard = document.getElementById('detail-outline-card');
        if (isOwner || isStaff) {
            outlineCard.classList.remove('hidden');
            const summaryLines = w.chapters
                .filter(ch => ch.outline && ch.outline.trim())
                .map(ch => `• ${ch.title}: ${ch.outline.trim()}`);
            if (w.outlineNotes) summaryLines.push(w.outlineNotes.trim());
            document.getElementById('detail-outline-preview').innerText = summaryLines.length
                ? summaryLines.join('\n')
                : 'Belum ada catatan outline untuk karya ini. Buka tab Logbook & Outline untuk menyusun kerangka atau memberi saran.';
            document.getElementById('btn-detail-open-logbook').onclick = () => this.openLogbookForWork(w.id);
        } else {
            outlineCard.classList.add('hidden');
        }

        // Info Table
        document.getElementById('detail-meta-table').innerHTML = `
            <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-slate-400">Genre</span><span class="font-bold text-white">${escapeHtml(w.genre)}</span></div>
            <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-slate-400">Status</span><span class="font-bold text-emerald-300">${escapeHtml(w.status)}</span></div>
            <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-slate-400">Visibilitas</span><span class="font-bold text-amber-300">${escapeHtml(w.visibilitas)}</span></div>
            <div class="flex justify-between py-1.5 border-b border-white/5"><span class="text-slate-400">Target Harian</span><span class="font-bold text-cyan-300">${formatNumberId(w.dailyTarget)} kata</span></div>
            <div class="flex justify-between py-1.5"><span class="text-slate-400">Jumlah Bagian</span><span class="font-bold text-white">${w.chapters.length} bagian</span></div>
        `;

        // Rekomendasi Novel Lainnya
        const recCont = document.getElementById('detail-recommendations');
        const cUser = appState.currentUser ? appState.currentUser.username : '';
        const candidates = appState.works.filter(x => x.id !== w.id && ((x.visibilitas || 'Publik') !== 'Privat' || x.authorUser === cUser || isStaff));
        const recommendations = [...candidates].sort(() => 0.5 - Math.random()).slice(0, 4);

        recCont.innerHTML = recommendations.length ? recommendations.map(r => `
            <div onclick="window.ui.openNovelDetail(${r.id})" class="cursor-pointer group glass-subcard p-3 rounded-2xl flex flex-col">
                <div class="w-full aspect-[2/3] rounded-xl overflow-hidden mb-2.5 border border-white/10 group-hover:border-amber-400/40 transition">
                    ${this.renderCoverMarkup(r, 'rec')}
                </div>
                <h4 class="text-xs font-bold text-white line-clamp-1 group-hover:text-amber-300 transition">${escapeHtml(r.title)}</h4>
                <p class="text-[10px] text-slate-400 line-clamp-1 mt-0.5">${escapeHtml(this.getWorkAuthorDisplayName(r))} • ${escapeHtml(r.genre)}</p>
            </div>
        `).join('') : `<p class="col-span-full text-xs text-slate-400 italic">Belum ada rekomendasi novel lainnya.</p>`;
    },

    async handleDetailCoverUpload(e) {
        const file = e.target.files[0];
        if (!file) return;
        const w = appState.works.find(x => x.id === appState.activeDetailWorkId);
        if (!w) return;
        try {
            const compressed = await compressImageToBase64(file, 480, 720, 0.78);
            w.cover = compressed;
            await appState.saveWork(w);
            this.renderNovelDetail(w.id);
            this.renderWorks();
            this.renderBookmarks();
            this.showToast('Cover novel berhasil diperbarui!');
        } catch (err) {
            this.showToast('Gagal memproses gambar cover.');
        }
        e.target.value = '';
    },

    openDetailWorkInEditor() {
        const w = appState.works.find(x => x.id === appState.activeDetailWorkId);
        if (!w) return;
        this.editorReturnSection = 'detail';
        this.openEditorForWork(w.id, 0);
    },

    // ======================================================================
    // KARYA SAYA: METADATA FORM + UPLOAD COVER NOVEL
    // ======================================================================

    showKaryaGrid() {
        document.getElementById('karya-meta-view').classList.add('hidden');
        document.getElementById('karya-grid-view').classList.remove('hidden');
    },

    togglePriceInput() {
        const vis = document.getElementById('meta-visibilitas').value;
        const container = document.getElementById('meta-harga-container');
        const hargaInput = document.getElementById('meta-harga');
        if (vis === 'Premium') {
            container.classList.remove('hidden');
        } else {
            container.classList.add('hidden');
            hargaInput.value = '';
        }
    },

    refreshMetaCoverPreview() {
        const box = document.getElementById('meta-cover-preview-box');
        const rmBtn = document.getElementById('btn-remove-meta-cover');
        if (!box) return;
        const fakeWork = {
            title: document.getElementById('meta-judul')?.value.trim() || 'Judul Novel',
            genre: document.getElementById('meta-genre')?.value || 'Fiksi Remaja',
            author: appState.currentUser ? ((appState.currentUser.penName || '').trim() || appState.currentUser.name) : 'Penulis',
            authorUser: appState.currentUser ? appState.currentUser.username : '',
            cover: this.currentMetaCoverBase64
        };
        box.innerHTML = this.renderCoverMarkup(fakeWork, 'preview');
        if (rmBtn) rmBtn.classList.toggle('hidden', !this.currentMetaCoverBase64);
    },

    async handleMetaCoverUpload(e) {
        const file = e.target.files[0];
        if (!file) return;
        try {
            this.currentMetaCoverBase64 = await compressImageToBase64(file, 480, 720, 0.78);
            this.refreshMetaCoverPreview();
            this.showToast('Cover siap digunakan!');
        } catch (err) {
            this.showToast('Gagal mengunggah gambar cover.');
        }
        e.target.value = '';
    },

    clearMetaCover() {
        this.currentMetaCoverBase64 = '';
        this.refreshMetaCoverPreview();
        this.showToast('Cover dikembalikan ke desain gradien estetik.');
    },

    showMetadataForm() {
        appState.activeStoryId = Date.now();
        appState.activeChapterIdx = 0;
        document.getElementById('meta-form-heading').innerText = 'Buat Karya Baru';
        document.getElementById('meta-judul').value = '';
        document.getElementById('meta-genre').value = 'Fiksi Remaja';
        document.getElementById('meta-status').value = 'On-going';
        document.getElementById('meta-visibilitas').value = 'Publik';
        document.getElementById('meta-harga').value = '';
        document.getElementById('meta-daily-target').value = '500';
        document.getElementById('meta-sinopsis').value = '';
        document.getElementById('word-upload').value = '';
        this.currentMetaCoverBase64 = '';
        this.parsedWordHtml = '';

        this.togglePriceInput();
        this.refreshMetaCoverPreview();

        const r = document.querySelector('input[name="upload_mode"][value="replace"]');
        if (r) r.checked = true;

        document.getElementById('karya-grid-view').classList.add('hidden');
        document.getElementById('karya-meta-view').classList.remove('hidden');
    },

    editWork(id) {
        const rawW = appState.works.find(x => x.id === id);
        if (!rawW) return;
        const w = normalizeWork(rawW);

        this.navigate('karya');

        appState.activeStoryId = w.id;
        appState.activeChapterIdx = 0;
        document.getElementById('meta-form-heading').innerText = 'Edit Identitas & Cover Karya';
        document.getElementById('meta-judul').value = w.title;
        document.getElementById('meta-genre').value = w.genre;
        document.getElementById('meta-status').value = w.status;
        document.getElementById('meta-visibilitas').value = w.visibilitas || 'Publik';
        document.getElementById('meta-harga').value = w.price || '';
        document.getElementById('meta-daily-target').value = w.dailyTarget || 500;
        document.getElementById('meta-sinopsis').value = w.desc || '';
        document.getElementById('word-upload').value = '';
        this.currentMetaCoverBase64 = w.cover || '';
        this.parsedWordHtml = '';

        this.togglePriceInput();
        this.refreshMetaCoverPreview();

        document.getElementById('karya-grid-view').classList.add('hidden');
        document.getElementById('karya-meta-view').classList.remove('hidden');
    },

    async saveMetadataOnly() {
        const judul = document.getElementById('meta-judul').value.trim();
        if (!judul) return this.showToast('Judul cerita wajib diisi!');
        const existing = appState.works.find(x => x.id === appState.activeStoryId);
        const w = normalizeWork(existing || {
            id: appState.activeStoryId,
            author: appState.currentUser.name,
            authorUser: appState.currentUser.username
        });

        w.title = judul;
        w.genre = document.getElementById('meta-genre').value;
        w.status = document.getElementById('meta-status').value;
        w.visibilitas = document.getElementById('meta-visibilitas').value;
        w.price = parseInt(document.getElementById('meta-harga').value, 10) || 0;
        w.dailyTarget = Math.max(50, parseInt(document.getElementById('meta-daily-target').value, 10) || 500);
        w.desc = document.getElementById('meta-sinopsis').value.trim();
        w.cover = this.currentMetaCoverBase64 || '';

        await appState.saveWork(w);
        this.renderWorks();
        this.showKaryaGrid();
        this.showToast('Informasi & cover karya berhasil disimpan!');
    },

    processAndOpenEditor() {
        const judul = document.getElementById('meta-judul').value.trim();
        if (!judul) return this.showToast('Judul cerita wajib diisi sebelum menulis!');

        const f = document.getElementById('word-upload');
        if (f && f.files.length > 0) {
            if (typeof mammoth === 'undefined') {
                this.showToast('Library pengurai MS Word belum termuat.');
                this.openEditor(true);
                return;
            }
            const r = new FileReader();
            r.onload = (e) => {
                mammoth.convertToHtml({ arrayBuffer: e.target.result }).then(res => {
                    this.parsedWordHtml = res.value;
                    this.openEditor(true);
                }).catch(() => {
                    this.showToast("Gagal mengurai berkas Word.");
                    this.openEditor(true);
                });
            };
            r.readAsArrayBuffer(f.files[0]);
        } else {
            this.openEditor(true);
        }
    },

    // ======================================================================
    // EDITOR STUDIO (PROLOG + BAB + A4 + QUILL + WRITER MODE + DOCX + ToC)
    // ======================================================================

    openEditorForWork(workId, chapterIdx = 0) {
        const rawW = appState.works.find(x => x.id === workId);
        if (!rawW) return;
        const w = normalizeWork(rawW);

        appState.activeStoryId = w.id;
        appState.activeChapterIdx = w.chapters.length > 0
            ? Math.min(Math.max(0, chapterIdx), w.chapters.length - 1)
            : -1;

        // Sinkronkan field metadata form agar saveWorkData tetap akurat
        document.getElementById('meta-judul').value = w.title;
        document.getElementById('meta-genre').value = w.genre;
        document.getElementById('meta-status').value = w.status;
        document.getElementById('meta-visibilitas').value = w.visibilitas || 'Publik';
        document.getElementById('meta-harga').value = w.price || '';
        document.getElementById('meta-daily-target').value = w.dailyTarget || 500;
        document.getElementById('meta-sinopsis').value = w.desc || '';
        this.currentMetaCoverBase64 = w.cover || '';

        this.openEditor(false);
    },

    ensureActiveWorkObject() {
        let w = appState.works.find(x => x.id === appState.activeStoryId);
        if (!w) {
            w = normalizeWork({
                id: appState.activeStoryId || Date.now(),
                title: document.getElementById('meta-judul').value.trim() || 'Tanpa Judul',
                genre: document.getElementById('meta-genre').value || 'Fiksi Remaja',
                status: document.getElementById('meta-status').value || 'On-going',
                visibilitas: document.getElementById('meta-visibilitas').value || 'Publik',
                price: parseInt(document.getElementById('meta-harga').value, 10) || 0,
                dailyTarget: Math.max(50, parseInt(document.getElementById('meta-daily-target').value, 10) || 500),
                desc: document.getElementById('meta-sinopsis').value.trim(),
                cover: this.currentMetaCoverBase64 || '',
                author: appState.currentUser ? appState.currentUser.name : 'Penulis',
                authorUser: appState.currentUser ? appState.currentUser.username : 'guest'
            });
            appState.activeStoryId = w.id;
            appState.works.unshift(w);
        } else {
            const idx = appState.works.indexOf(w);
            w = normalizeWork(w);
            appState.works[idx] = w;
        }
        return w;
    },

    syncEditorBackLabel() {
        const labelEl = document.getElementById('editor-back-label');
        if (!labelEl) return;
        labelEl.innerText = 'Karya Saya';
    },

    syncEditorPaperThemeUI() {
        const paper = document.getElementById('editor-paper');
        const btn = document.getElementById('btn-editor-paper-theme');
        if (paper) {
            paper.classList.toggle('light-paper', !this.isEditorDarkPaper);
        }
        if (btn) {
            btn.innerHTML = this.isEditorDarkPaper
                ? '<i class="fa-solid fa-sun text-amber-300"></i> <span class="hidden md:inline">Terang</span>'
                : '<i class="fa-solid fa-moon text-amber-300"></i> <span class="hidden md:inline">Gelap</span>';
        }
    },

    openEditor(fromMetaForm = false) {
        const w = this.ensureActiveWorkObject();
        if (fromMetaForm) {
            this.editorReturnSection = 'karya';
            w.title = document.getElementById('meta-judul').value.trim() || w.title;
            w.genre = document.getElementById('meta-genre').value;
            w.status = document.getElementById('meta-status').value;
            w.visibilitas = document.getElementById('meta-visibilitas').value;
            w.price = parseInt(document.getElementById('meta-harga').value, 10) || 0;
            w.dailyTarget = Math.max(50, parseInt(document.getElementById('meta-daily-target').value, 10) || 500);
            w.desc = document.getElementById('meta-sinopsis').value.trim();
            w.cover = this.currentMetaCoverBase64 || '';
        }

        if (!this.quillInstance && typeof Quill === 'undefined') {
            this.showToast('Editor Quill.js belum termuat. Periksa koneksi internet lalu muat ulang.');
            return;
        }

        document.getElementById('editor-judul-display').value = w.title;
        this.syncEditorBackLabel();
        this.syncEditorPaperThemeUI();
        this.closeEditorSidebarMobile(true);
        document.getElementById('sec-editor').classList.remove('hidden');
        document.getElementById('sec-editor').classList.add('active');
        document.body.style.overflow = 'hidden';

        if (!this.quillInstance) {
            this.quillInstance = new Quill('#quill-container', {
                theme: 'snow',
                placeholder: 'Mulai merangkai kata di sini...',
                modules: {
                    toolbar: [
                        [{ 'header': [1, 2, false] }],
                        ['bold', 'italic', 'underline'],
                        ['blockquote'],
                        [{ 'list': 'ordered' }],
                        ['clean']
                    ]
                }
            });

            const mapTooltips = {
                'ql-bold': 'Tebal (Bold)',
                'ql-italic': 'Miring (Italic)',
                'ql-underline': 'Garis Bawah (Underline)',
                'ql-blockquote': 'Kutipan (Quote)',
                'ql-list': 'Daftar Angka',
                'ql-clean': 'Hapus Format',
                'ql-header': 'Heading / Sub-bab (untuk Alur & Sub-bab)'
            };

            document.querySelectorAll('.ql-toolbar button, .ql-toolbar .ql-picker').forEach(el => {
                for (const c in mapTooltips) {
                    if (el.classList.contains(c)) el.setAttribute('title', mapTooltips[c]);
                }
            });

            // Writer Mode Fullscreen Toggle di Quill Toolbar
            const toolbar = document.querySelector('#editor-paper .ql-toolbar');
            if (toolbar && !document.getElementById('writer-mode-toggle')) {
                const separator = document.createElement('div');
                separator.className = 'w-px h-5 bg-slate-700/80 mx-1';
                toolbar.appendChild(separator);

                const toggleWrapper = document.createElement('div');
                toggleWrapper.innerHTML = `
                    <div id="writer-mode-toggle" title="Writer Mode (Fokus Fullscreen)"
                        class="flex items-center bg-emerald-500/20 p-1 rounded-full border border-emerald-400/35 relative w-16 h-6 cursor-pointer ml-auto transition-colors duration-300"
                        onclick="window.ui.toggleWriterMode()">
                        <div id="writer-mode-slider" class="absolute top-0.5 left-0.5 w-[calc(50%-2px)] h-5 bg-white rounded-full shadow transition-transform duration-300"></div>
                        <div class="w-1/2 h-full z-10 flex items-center justify-center text-[10px] text-emerald-600 transition-colors" id="icon-mode-normal"><i class="fa-solid fa-pen"></i></div>
                        <div class="w-1/2 h-full z-10 flex items-center justify-center text-[10px] text-slate-400 transition-colors" id="icon-mode-fokus"><i class="fa-solid fa-fire"></i></div>
                    </div>
                `;
                toolbar.appendChild(toggleWrapper.firstElementChild);
            }

            this.quillInstance.on('text-change', () => {
                if (this._suppressQuillChange) return;
                this.updateEditorWordCounters();
                clearTimeout(this.saveTimeout);
                this.saveTimeout = setTimeout(() => {
                    this.silentSave();
                    this.updateEditorToc();
                }, 1200);
                document.getElementById('auto-save-indicator').classList.add('hidden');
            });
        }

        appState.initialWordCount = getWorkTotalWords(w);
        this.loadChapterIntoEditor(appState.activeChapterIdx, true);
        this.renderEditorChapterList();
    },

    updateEditorMobileBar() {
        const w = this.ensureActiveWorkObject();
        const ch = (appState.activeChapterIdx >= 0 && appState.activeChapterIdx < w.chapters.length)
            ? w.chapters[appState.activeChapterIdx]
            : null;

        const mobileLabel = document.getElementById('editor-mobile-chapter-label');
        const mobileCount = document.getElementById('editor-mobile-chapter-count');
        const footerName = document.getElementById('editor-footer-chapter-name');

        if (mobileLabel) {
            mobileLabel.innerText = ch ? `Daftar Bab (${ch.title})` : 'Daftar Bab (Kosong)';
        }
        if (mobileCount) {
            mobileCount.innerText = String(w.chapters.length);
        }
        if (footerName) {
            footerName.innerText = ch ? `${w.title} — ${ch.title}` : `${w.title} — Belum ada bab`;
        }
    },

    updateEditorHistoryBadge() {
        const badge = document.getElementById('editor-history-count');
        if (!badge) return;
        const w = this.ensureActiveWorkObject();
        const ch = w.chapters[appState.activeChapterIdx];
        const count = ch && Array.isArray(ch.history) ? ch.history.length : 0;
        if (count > 0) {
            badge.innerText = String(count);
            badge.classList.remove('hidden');
        } else {
            badge.classList.add('hidden');
        }
    },

    loadChapterIntoEditor(idx, applyPendingWordHtml = false) {
        const w = this.ensureActiveWorkObject();
        const activeShell = document.getElementById('editor-active-chapter-shell');
        const emptyState = document.getElementById('editor-empty-state');
        const outlineInput = document.getElementById('editor-chapter-outline');
        const titleInput = document.getElementById('editor-chapter-title');

        if (!w.chapters || w.chapters.length === 0) {
            appState.activeChapterIdx = -1;
            if (activeShell) activeShell.classList.add('hidden');
            if (emptyState) emptyState.classList.remove('hidden');
            if (titleInput) titleInput.value = '';
            if (outlineInput) {
                outlineInput.value = '';
                outlineInput.disabled = true;
                outlineInput.placeholder = 'Tambahkan Prolog atau Bab untuk mengisi outline...';
            }
            if (this.quillInstance) {
                this._suppressQuillChange = true;
                this.quillInstance.setContents([]);
                this._suppressQuillChange = false;
            }
            document.getElementById('editor-word-count').innerText = '0';
            document.getElementById('editor-total-word-count').innerText = '0';
            this.renderEditorChapterList();
            this.updateEditorMobileBar();
            this.updateEditorHistoryBadge();
            this.updateEditorToc();
            return;
        }

        if (activeShell) activeShell.classList.remove('hidden');
        if (emptyState) emptyState.classList.add('hidden');
        if (outlineInput) {
            outlineInput.disabled = false;
            outlineInput.placeholder = 'Catat poin adegan / kerangka untuk bab ini...';
        }

        if (idx < 0 || idx >= w.chapters.length) idx = 0;
        appState.activeChapterIdx = idx;
        const ch = w.chapters[idx];

        let finalHtml = ch.content || '';
        if (applyPendingWordHtml && this.parsedWordHtml) {
            const m = document.querySelector('input[name="upload_mode"]:checked')?.value || 'replace';
            finalHtml = m === 'append' ? (finalHtml + '<p><br></p>' + this.parsedWordHtml) : this.parsedWordHtml;
            ch.content = finalHtml;
            ch.wordCount = countWordsFromHtml(finalHtml);
            this.parsedWordHtml = '';
        }

        this._suppressQuillChange = true;
        if (titleInput) titleInput.value = ch.title || '';
        if (outlineInput) outlineInput.value = ch.outline || '';
        if (this.quillInstance) {
            this.quillInstance.setContents([]);
            if (finalHtml) {
                this.quillInstance.clipboard.dangerouslyPasteHTML(finalHtml);
            }
        }
        this._suppressQuillChange = false;

        this.updateEditorWordCounters();
        this.renderEditorChapterList();
        this.updateEditorMobileBar();
        this.updateEditorHistoryBadge();
        this.updateEditorToc();
        const scrollArea = document.getElementById('editor-scroll-area');
        if (scrollArea) scrollArea.scrollTop = 0;
    },

    switchEditorChapter(idx) {
        if (appState.activeChapterIdx >= 0) {
            this.saveWorkData({ snapshotReason: 'Ganti Bab' });
        }
        this.loadChapterIntoEditor(idx, false);
        if (window.innerWidth < 768) this.closeEditorSidebarMobile();
    },

    onEditorChapterTitleInput() {
        const w = this.ensureActiveWorkObject();
        const ch = w.chapters[appState.activeChapterIdx];
        if (!ch) return;
        ch.title = document.getElementById('editor-chapter-title').value || (ch.type === 'prolog' ? 'Prolog' : `Bab ${appState.activeChapterIdx + 1}`);
        this.renderEditorChapterList();
        this.updateEditorMobileBar();
        clearTimeout(this.saveTimeout);
        this.saveTimeout = setTimeout(() => this.silentSave(), 1000);
    },

    onEditorChapterOutlineInput() {
        const w = this.ensureActiveWorkObject();
        const ch = w.chapters[appState.activeChapterIdx];
        if (!ch) return;
        ch.outline = document.getElementById('editor-chapter-outline').value;
        clearTimeout(this.saveTimeout);
        this.saveTimeout = setTimeout(() => this.silentSave(), 1000);
    },

    async addPrologChapter() {
        clearTimeout(this.saveTimeout);
        if (appState.activeChapterIdx >= 0) {
            this.saveWorkData({ skipSnapshot: true });
        }
        const w = this.ensureActiveWorkObject();
        const existingIdx = w.chapters.findIndex(c => c.type === 'prolog');
        if (existingIdx > -1) {
            this.loadChapterIntoEditor(existingIdx, false);
            if (window.innerWidth < 768) this.closeEditorSidebarMobile();
            return this.showToast('Prolog sudah tersedia — dialihkan ke Prolog.');
        }
        w.allowEmptyChapters = false;
        w.chapters.unshift({
            id: 'prolog-' + Date.now(),
            type: 'prolog',
            title: 'Prolog',
            content: '',
            outline: '',
            wordCount: 0,
            updatedAt: Date.now(),
            history: []
        });
        await appState.saveWork(w);
        this.renderWorks();
        this.loadChapterIntoEditor(0, false);
        if (window.innerWidth < 768) this.closeEditorSidebarMobile();
        this.showToast('Prolog ditambahkan!');
    },

    async addNewChapter() {
        clearTimeout(this.saveTimeout);
        if (appState.activeChapterIdx >= 0) {
            this.saveWorkData({ skipSnapshot: true });
        }
        const w = this.ensureActiveWorkObject();
        const babCount = w.chapters.filter(c => c.type !== 'prolog').length;
        const newCh = {
            id: 'bab-' + Date.now(),
            type: 'bab',
            title: `Bab ${babCount + 1}`,
            content: '',
            outline: '',
            wordCount: 0,
            updatedAt: Date.now(),
            history: []
        };
        w.allowEmptyChapters = false;
        w.chapters.push(newCh);
        const newIdx = w.chapters.length - 1;
        await appState.saveWork(w);
        this.renderWorks();
        this.loadChapterIntoEditor(newIdx, false);
        if (window.innerWidth < 768) this.closeEditorSidebarMobile();
        this.showToast(`${newCh.title} ditambahkan!`);
    },

    async deleteEditorChapter(idx, ev) {
        if (ev) ev.stopPropagation();
        clearTimeout(this.saveTimeout);

        const previewWork = this.ensureActiveWorkObject();
        if (idx < 0 || idx >= previewWork.chapters.length) return;
        const target = previewWork.chapters[idx];
        if (!target) return;

        if (!confirm(`Hapus "${target.title}"? Isi bagian ini akan dihapus permanen.`)) return;

        // Jika menghapus bab lain (bukan yang sedang aktif), simpan dulu perubahan bab aktif
        // SEBELUM mengambil referensi terbaru dari appState.works agar tidak mengedit objek lama (stale).
        if (idx !== appState.activeChapterIdx && appState.activeChapterIdx >= 0) {
            this.saveWorkData({ skipSnapshot: true });
        }

        const w = this.ensureActiveWorkObject();
        if (idx < 0 || idx >= w.chapters.length) return;
        const [removed] = w.chapters.splice(idx, 1);

        let nextIdx = -1;
        if (w.chapters.length === 0) {
            w.allowEmptyChapters = true;
            nextIdx = -1;
        } else {
            w.allowEmptyChapters = false;
            if (idx === appState.activeChapterIdx) {
                nextIdx = Math.min(idx, w.chapters.length - 1);
            } else if (idx < appState.activeChapterIdx) {
                nextIdx = Math.max(0, appState.activeChapterIdx - 1);
            } else {
                nextIdx = Math.min(appState.activeChapterIdx, w.chapters.length - 1);
            }
        }

        appState.activeChapterIdx = nextIdx;
        await appState.saveWork(w);
        this.renderWorks();
        this.loadChapterIntoEditor(nextIdx, false);

        const indicator = document.getElementById('auto-save-indicator');
        if (indicator) indicator.classList.remove('hidden');
        this.showToast(`"${removed.title}" berhasil dihapus.`);
    },

    renderEditorChapterList() {
        const list = document.getElementById('editor-chapter-list');
        if (!list) return;
        const w = this.ensureActiveWorkObject();
        const hasProlog = w.chapters.some(c => c.type === 'prolog');
        const prologBtn = document.getElementById('btn-add-prolog');
        if (prologBtn) {
            prologBtn.innerHTML = hasProlog
                ? '<i class="fa-solid fa-feather"></i> Prolog'
                : '<i class="fa-solid fa-feather"></i> + Prolog';
        }

        if (w.chapters.length === 0) {
            list.innerHTML = `
                <div class="text-center py-6 px-3 rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40">
                    <i class="fa-solid fa-folder-open text-slate-500 text-lg mb-2"></i>
                    <p class="text-[11px] text-slate-400 leading-relaxed">Belum ada Prolog atau Bab. Klik tombol <b class="text-sky-300">+ Prolog</b> atau <b class="text-amber-300">+ Bab Baru</b> di atas.</p>
                </div>
            `;
            this.updateEditorMobileBar();
            return;
        }

        let babCounter = 0;
        list.innerHTML = w.chapters.map((ch, idx) => {
            const active = idx === appState.activeChapterIdx;
            const isProlog = ch.type === 'prolog';
            if (!isProlog) babCounter += 1;
            const badgeText = isProlog ? 'P' : String(babCounter);
            return `
                <div onclick="window.ui.switchEditorChapter(${idx})"
                    class="toc-item ${active ? 'active' : ''} group">
                    <div class="flex items-center gap-2 min-w-0 flex-1">
                        <span class="w-5 h-5 rounded-md flex items-center justify-center text-[9px] font-bold shrink-0 ${isProlog ? 'bg-amber-400/20 text-amber-300' : 'bg-sky-500/20 text-sky-300'}">
                            ${badgeText}
                        </span>
                        <div class="min-w-0 flex-1">
                            <div class="text-xs truncate ${active ? 'text-white font-bold' : 'text-slate-300'}">${escapeHtml(ch.title)}</div>
                            <div class="text-[9px] text-slate-400">${formatNumberId(ch.wordCount)} kata</div>
                        </div>
                    </div>
                    <button type="button" onclick="window.ui.deleteEditorChapter(${idx}, event)" title="Hapus ${escapeHtml(ch.title)}"
                        class="opacity-75 md:opacity-0 md:group-hover:opacity-100 hover:opacity-100 text-slate-400 hover:text-rose-400 p-1.5 rounded-lg hover:bg-rose-500/15 text-[11px] shrink-0 transition">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            `;
        }).join('');
        this.updateEditorMobileBar();
    },

    switchEditorSidebarTab(tab) {
        const isCh = tab === 'chapters';
        document.getElementById('editor-panel-chapters').classList.toggle('hidden', !isCh);
        document.getElementById('editor-panel-chapters').classList.toggle('flex', isCh);
        document.getElementById('editor-panel-toc').classList.toggle('hidden', isCh);

        const btnCh = document.getElementById('editor-tab-btn-chapters');
        const btnToc = document.getElementById('editor-tab-btn-toc');
        btnCh.className = `flex-1 py-1.5 rounded-lg text-[11px] font-bold transition ${isCh ? 'bg-amber-400/20 text-amber-300' : 'text-slate-400 hover:text-white'}`;
        btnToc.className = `flex-1 py-1.5 rounded-lg text-[11px] font-bold transition ${!isCh ? 'bg-amber-400/20 text-amber-300' : 'text-slate-400 hover:text-white'}`;
        if (!isCh) this.updateEditorToc();
    },

    updateEditorWordCounters() {
        if (!this.quillInstance) return;
        const w = this.ensureActiveWorkObject();
        const ch = (appState.activeChapterIdx >= 0 && appState.activeChapterIdx < w.chapters.length)
            ? w.chapters[appState.activeChapterIdx]
            : null;
        const babWords = ch ? countWordsFromText(this.quillInstance.getText()) : 0;
        if (ch) ch.wordCount = babWords;

        const totalWords = w.chapters.reduce((sum, item, idx) => sum + (idx === appState.activeChapterIdx ? babWords : (item.wordCount || 0)), 0);

        document.getElementById('editor-word-count').innerText = formatNumberId(babWords);
        document.getElementById('editor-total-word-count').innerText = formatNumberId(totalWords);
        this.renderEditorChapterList();
    },

    toggleEditorPaperTheme() {
        this.isEditorDarkPaper = !this.isEditorDarkPaper;
        this.syncEditorPaperThemeUI();
    },

    recordChapterSnapshot(ch, reason = 'Otomatis', force = false) {
        if (!ch) return false;
        if (!Array.isArray(ch.history)) ch.history = [];

        const htmlContent = ch.content || '';
        const plainText = htmlContent.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        if (!force && !plainText && ch.history.length === 0) return false;

        const latest = ch.history[0];
        if (!force && latest && latest.content === htmlContent && latest.title === ch.title && latest.outline === (ch.outline || '')) {
            return false;
        }

        if (!force && reason === 'Otomatis' && latest) {
            const elapsedMs = Date.now() - (Number(latest.savedAt) || 0);
            const wordDiff = Math.abs((ch.wordCount || 0) - (latest.wordCount || 0));
            if (elapsedMs < 60000 && wordDiff < 20) {
                return false;
            }
        }

        ch.history.unshift({
            id: 'rev-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
            savedAt: Date.now(),
            reason,
            title: ch.title || 'Tanpa Judul',
            outline: ch.outline || '',
            content: htmlContent,
            wordCount: typeof ch.wordCount === 'number' ? ch.wordCount : countWordsFromHtml(htmlContent)
        });

        if (ch.history.length > 15) {
            ch.history = ch.history.slice(0, 15);
        }
        return true;
    },

    openChapterHistoryModal() {
        const w = this.ensureActiveWorkObject();
        const ch = w.chapters[appState.activeChapterIdx];
        if (!ch) return this.showToast('Belum ada bab aktif untuk dilihat riwayatnya.');

        // Simpan kondisi terakhir sebelum membuka panel riwayat
        this.saveWorkData({ skipSnapshot: true });
        this.hideChapterHistoryPreview();

        const modal = document.getElementById('editor-history-modal');
        if (!modal) return;
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        this.renderChapterHistoryList();
    },

    closeChapterHistoryModal() {
        const modal = document.getElementById('editor-history-modal');
        if (!modal) return;
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        this.hideChapterHistoryPreview();
    },

    renderChapterHistoryList() {
        const listEl = document.getElementById('editor-history-list');
        const subEl = document.getElementById('editor-history-subtitle');
        if (!listEl) return;

        const w = this.ensureActiveWorkObject();
        const ch = w.chapters[appState.activeChapterIdx];
        if (!ch) return;

        const history = Array.isArray(ch.history) ? ch.history : [];
        if (subEl) {
            subEl.innerText = `${ch.title} • ${history.length} versi tersimpan`;
        }
        this.updateEditorHistoryBadge();

        if (history.length === 0) {
            listEl.innerHTML = `
                <div class="text-center py-12 px-4 rounded-2xl border border-dashed border-slate-700/80 bg-slate-900/40 space-y-2.5">
                    <div class="w-11 h-11 rounded-2xl bg-amber-400/10 border border-amber-400/25 text-amber-300 flex items-center justify-center mx-auto">
                        <i class="fa-solid fa-clock-rotate-left"></i>
                    </div>
                    <p class="text-xs font-bold text-slate-200">Belum ada riwayat revisi untuk bab ini</p>
                    <p class="text-[11px] text-slate-400 max-w-xs mx-auto leading-relaxed">
                        Riwayat tercatat otomatis saat menulis/berganti bab, atau klik tombol <b class="text-amber-300">Simpan Versi</b> di atas kapan saja.
                    </p>
                </div>
            `;
            return;
        }

        listEl.innerHTML = history.map((rev, index) => {
            const dt = new Date(rev.savedAt);
            const dateStr = dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
            const timeStr = dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
            const plainPreview = (rev.content || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
            const snippet = plainPreview ? plainPreview.slice(0, 140) + (plainPreview.length > 140 ? '…' : '') : '(Isi bab kosong)';
            const badgeClass = rev.reason === 'Manual'
                ? 'bg-amber-400/15 text-amber-200 border-amber-400/30'
                : (rev.reason === 'Sebelum Pulihkan'
                    ? 'bg-sky-500/15 text-sky-200 border-sky-400/30'
                    : 'bg-slate-800 text-slate-300 border-slate-700');

            return `
                <div class="p-3.5 rounded-2xl bg-[#0f172a] border border-slate-800 hover:border-amber-400/35 transition space-y-2">
                    <div class="flex items-start justify-between gap-2">
                        <div class="min-w-0">
                            <div class="flex items-center gap-1.5 flex-wrap">
                                <span class="text-xs font-bold text-slate-100">${dateStr}, ${timeStr}</span>
                                <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${badgeClass}">${escapeHtml(rev.reason || 'Otomatis')}</span>
                                ${index === 0 ? '<span class="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">Terbaru</span>' : ''}
                            </div>
                            <div class="text-[11px] text-slate-400 mt-0.5 truncate">
                                ${escapeHtml(rev.title || ch.title)} • <span class="text-amber-300 font-semibold">${formatNumberId(rev.wordCount || 0)} kata</span>
                            </div>
                        </div>
                    </div>
                    <p class="text-[11px] text-slate-300/90 leading-relaxed line-clamp-2 font-serif bg-[#0b1220] px-2.5 py-2 rounded-xl border border-slate-800/80">${escapeHtml(snippet)}</p>
                    <div class="flex items-center justify-end gap-2 pt-0.5">
                        <button type="button" onclick="window.ui.previewChapterHistory('${escapeHtml(rev.id)}')"
                            class="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 border border-slate-700/80 text-[11px] font-bold transition">
                            <i class="fa-regular fa-eye mr-1"></i>Lihat
                        </button>
                        <button type="button" onclick="window.ui.restoreChapterHistory('${escapeHtml(rev.id)}')"
                            class="px-3 py-1.5 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-200 border border-amber-400/35 text-[11px] font-bold transition">
                            <i class="fa-solid fa-rotate-left mr-1"></i>Pulihkan
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    },

    async saveManualChapterSnapshot() {
        const w = this.ensureActiveWorkObject();
        const ch = w.chapters[appState.activeChapterIdx];
        if (!ch) return;

        this.saveWorkData({ skipSnapshot: true });
        const freshW = this.ensureActiveWorkObject();
        const freshCh = freshW.chapters[appState.activeChapterIdx];
        if (!freshCh) return;

        this.recordChapterSnapshot(freshCh, 'Manual', true);
        await appState.saveWork(freshW);
        this.renderChapterHistoryList();
        this.showToast('Versi revisi manual berhasil disimpan!');
    },

    previewChapterHistory(revId) {
        const w = this.ensureActiveWorkObject();
        const ch = w.chapters[appState.activeChapterIdx];
        if (!ch || !Array.isArray(ch.history)) return;
        const rev = ch.history.find(item => item.id === revId);
        if (!rev) return;

        const box = document.getElementById('editor-history-preview-box');
        const meta = document.getElementById('editor-history-preview-meta');
        const content = document.getElementById('editor-history-preview-content');
        if (!box || !meta || !content) return;

        const dt = new Date(rev.savedAt);
        const timeLabel = `${dt.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })}, ${dt.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
        const plainText = (rev.content || '')
            .replace(/<\/(p|div|h1|h2|h3|li|blockquote)>/gi, '\n')
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<[^>]*>/g, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();

        meta.innerText = `Pratinjau: ${rev.title || ch.title} (${timeLabel} • ${formatNumberId(rev.wordCount || 0)} kata)`;
        content.innerText = plainText || '(Isi bab kosong pada versi ini)';
        box.classList.remove('hidden');
        box.classList.add('flex');
    },

    hideChapterHistoryPreview() {
        const box = document.getElementById('editor-history-preview-box');
        if (!box) return;
        box.classList.add('hidden');
        box.classList.remove('flex');
    },

    async restoreChapterHistory(revId) {
        const w = this.ensureActiveWorkObject();
        const ch = w.chapters[appState.activeChapterIdx];
        if (!ch || !Array.isArray(ch.history)) return;
        const rev = ch.history.find(item => item.id === revId);
        if (!rev) return;

        if (!confirm('Pulihkan bab ke versi ini? Versi saat ini akan otomatis dicadangkan terlebih dahulu ke Riwayat.')) {
            return;
        }

        // Cadangkan kondisi saat ini terlebih dahulu
        this.saveWorkData({ skipSnapshot: true });
        const freshW = this.ensureActiveWorkObject();
        const freshCh = freshW.chapters[appState.activeChapterIdx];
        if (!freshCh) return;
        const freshRev = (freshCh.history || []).find(item => item.id === revId);
        if (!freshRev) return;

        this.recordChapterSnapshot(freshCh, 'Sebelum Pulihkan', false);

        freshCh.title = freshRev.title || freshCh.title;
        freshCh.outline = freshRev.outline || '';
        freshCh.content = freshRev.content || '';
        freshCh.wordCount = countWordsFromHtml(freshCh.content);
        freshCh.updatedAt = Date.now();

        await appState.saveWork(freshW);
        this.loadChapterIntoEditor(appState.activeChapterIdx, false);
        this.closeChapterHistoryModal();
        this.showToast('Versi revisi bab berhasil dipulihkan!');
    },

    openEditorDocxModal() {
        const w = this.ensureActiveWorkObject();
        if (!w.chapters || w.chapters.length === 0) {
            return this.showToast('Tambahkan Prolog atau Bab terlebih dahulu sebelum mengimpor .docx.');
        }
        document.getElementById('editor-docx-file').value = '';
        const modal = document.getElementById('editor-docx-modal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    },

    closeEditorDocxModal() {
        const modal = document.getElementById('editor-docx-modal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    },

    processEditorDocxImport() {
        const inp = document.getElementById('editor-docx-file');
        if (!inp || inp.files.length === 0) return this.showToast('Pilih berkas .docx terlebih dahulu.');
        if (typeof mammoth === 'undefined') return this.showToast('Library pengurai MS Word belum termuat.');
        const mode = document.querySelector('input[name="editor_docx_mode"]:checked')?.value || 'replace';
        const r = new FileReader();
        r.onload = (e) => {
            mammoth.convertToHtml({ arrayBuffer: e.target.result }).then(res => {
                // Simpan snapshot sebelum impor .docx menimpa/menambah teks
                this.saveWorkData({ snapshotReason: 'Sebelum Impor .docx', forceSnapshot: true });
                const currentHtml = this.quillInstance.root.innerHTML;
                const finalHtml = mode === 'append' ? (currentHtml + '<p><br></p>' + res.value) : res.value;
                this.quillInstance.clipboard.dangerouslyPasteHTML(finalHtml);
                this.updateEditorWordCounters();
                this.saveWorkData({ snapshotReason: 'Impor .docx', forceSnapshot: true });
                this.updateEditorHistoryBadge();
                this.closeEditorDocxModal();
                this.showToast(`Dokumen Word berhasil diimpor (${mode === 'append' ? 'Append' : 'Replace'})!`);
            }).catch(() => this.showToast('Gagal membaca berkas .docx.'));
        };
        r.readAsArrayBuffer(inp.files[0]);
    },

    toggleWriterMode() {
        this.isWriterMode = !this.isWriterMode;
        const toggle = document.getElementById('writer-mode-toggle');
        const slider = document.getElementById('writer-mode-slider');
        const icNormal = document.getElementById('icon-mode-normal');
        const icFokus = document.getElementById('icon-mode-fokus');
        const editorPaper = document.getElementById('editor-paper');
        const header = document.querySelector('.editor-header-sticky');
        const mobileBar = document.getElementById('editor-mobile-bar');
        const footerBar = document.getElementById('ui-editor-footer');
        const container = document.getElementById('sec-editor');
        const sidebar = document.getElementById('editor-sidebar');

        if (this.isWriterMode) {
            this.closeEditorSidebarMobile(true);
            if (toggle) {
                toggle.classList.replace('bg-emerald-500/20', 'bg-rose-500/25');
                toggle.classList.replace('border-emerald-400/35', 'border-rose-400/40');
            }
            if (slider) slider.style.transform = 'translateX(100%)';
            if (icNormal) icNormal.classList.replace('text-emerald-600', 'text-slate-400');
            if (icFokus) icFokus.classList.replace('text-slate-400', 'text-rose-500');
            if (header) header.classList.add('hidden');
            if (mobileBar) mobileBar.classList.add('!hidden');
            if (footerBar) footerBar.classList.add('!hidden');
            if (sidebar) sidebar.classList.add('!hidden');
            if (editorPaper) editorPaper.classList.add('!mt-2');

            if (!document.fullscreenElement && container.requestFullscreen) {
                container.requestFullscreen().catch(() => { });
            }
        } else {
            if (toggle) {
                toggle.classList.replace('bg-rose-500/25', 'bg-emerald-500/20');
                toggle.classList.replace('border-rose-400/40', 'border-emerald-400/35');
            }
            if (slider) slider.style.transform = 'translateX(0)';
            if (icNormal) icNormal.classList.replace('text-slate-400', 'text-emerald-600');
            if (icFokus) icFokus.classList.replace('text-rose-500', 'text-slate-400');
            if (header) header.classList.remove('hidden');
            if (mobileBar) mobileBar.classList.remove('!hidden');
            if (footerBar) footerBar.classList.remove('!hidden');
            if (sidebar) sidebar.classList.remove('!hidden');
            if (editorPaper) editorPaper.classList.remove('!mt-2');

            if (document.fullscreenElement && document.exitFullscreen) {
                document.exitFullscreen().catch(() => { });
            }
        }
    },

    silentSave() {
        if (!appState.activeStoryId || !this.quillInstance) return;
        this.saveWorkData({ snapshotReason: 'Otomatis' });
        this.updateEditorHistoryBadge();
        document.getElementById('auto-save-indicator').classList.remove('hidden');
    },

    saveWorkData(options = {}) {
        if (!this.quillInstance || !appState.activeStoryId) return;
        const w = this.ensureActiveWorkObject();
        const ch = (appState.activeChapterIdx >= 0 && appState.activeChapterIdx < w.chapters.length)
            ? w.chapters[appState.activeChapterIdx]
            : null;

        if (ch) {
            ch.title = document.getElementById('editor-chapter-title').value.trim() || ch.title;
            ch.outline = document.getElementById('editor-chapter-outline').value;
            ch.content = this.quillInstance.root.innerHTML;
            ch.wordCount = countWordsFromText(this.quillInstance.getText());
            ch.updatedAt = Date.now();

            if (!options.skipSnapshot) {
                this.recordChapterSnapshot(ch, options.snapshotReason || 'Otomatis', Boolean(options.forceSnapshot));
            }
        }

        const totalW = getWorkTotalWords(w);
        const addedWords = totalW - appState.initialWordCount;

        if (addedWords > 0) {
            const tDate = new Date();
            const dStr = tDate.toLocaleDateString('id-ID', { weekday: 'short' }).replace('.', '');
            const mStr = tDate.toLocaleDateString('id-ID', { month: 'short', year: 'numeric' });
            const validDay = Object.keys(w.wordStats).find(k => k.toLowerCase() === dStr.toLowerCase()) || 'Sen';
            w.wordStats[validDay] = (w.wordStats[validDay] || 0) + addedWords;
            w.wordStats.monthly[mStr] = (w.wordStats.monthly[mStr] || 0) + addedWords;
            appState.initialWordCount = totalW;
        }

        appState.saveWork(w);
    },

    closeEditorToKarya() {
        this.editorReturnSection = 'karya';
        this.closeEditor(true);
    },

    closeEditor(navigateBack = true) {
        clearTimeout(this.saveTimeout);
        this.closeEditorSidebarMobile(true);
        this.closeChapterHistoryModal();
        if (this.quillInstance && appState.activeStoryId) {
            this.saveWorkData({ snapshotReason: 'Tutup Editor' });
        }
        document.getElementById('sec-editor').classList.add('hidden');
        document.getElementById('sec-editor').classList.remove('active');
        document.body.style.overflow = 'auto';

        if (this.isWriterMode) this.toggleWriterMode();

        if (navigateBack) {
            if (this.editorReturnSection === 'detail' && appState.activeDetailWorkId) {
                this.openNovelDetail(appState.activeDetailWorkId);
            } else {
                this.navigate(this.editorReturnSection === 'logbook' ? 'logbook' : 'karya');
            }
            this.showToast('Seluruh Prolog & Bab berhasil diamankan!');
        }
    },

    updateEditorToc() {
        if (!this.quillInstance) return;
        const headers = this.quillInstance.root.querySelectorAll('h1, h2');
        const tocList = document.getElementById('editor-toc-list');
        if (!tocList) return;

        if (headers.length === 0) {
            tocList.innerHTML = `
                <div class="text-center p-5 mt-4">
                    <div class="w-10 h-10 bg-white/5 border border-white/10 rounded-full flex items-center justify-center mx-auto mb-2 text-slate-400">
                        <i class="fa-solid fa-heading"></i>
                    </div>
                    <p class="text-[11px] text-slate-400 italic">Gunakan Heading (H1/H2) di dalam bab untuk memetakan alur adegan secara otomatis.</p>
                </div>`;
            return;
        }

        let html = '';
        headers.forEach((h, index) => {
            const isH1 = h.tagName === 'H1';
            const padding = isH1 ? '' : 'pl-6';
            const icon = isH1
                ? '<i class="fa-solid fa-bookmark text-amber-400 mr-2 text-[10px]"></i>'
                : '<i class="fa-solid fa-angle-right text-cyan-400 mr-2 text-[10px]"></i>';
            const text = escapeHtml(h.innerText.trim() || '(Kosong)');
            html += `
                <div onclick="window.ui.scrollToEditorHeading(${index})"
                    class="cursor-pointer hover:bg-indigo-500/20 rounded-xl text-xs transition ${padding} px-3 py-2 flex items-center text-slate-300 hover:text-white">
                    ${icon} <span class="line-clamp-1 ${isH1 ? 'font-bold' : 'font-medium'}">${text}</span>
                </div>`;
        });
        tocList.innerHTML = html;
    },

    scrollToEditorHeading(index) {
        if (!this.quillInstance) return;
        const headers = this.quillInstance.root.querySelectorAll('h1, h2');
        const el = headers[index];
        if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            if (window.innerWidth < 768) this.closeEditorSidebarMobile();
        }
    },

    openEditorSidebarMobile() {
        const sb = document.getElementById('editor-sidebar');
        const backdrop = document.getElementById('editor-sidebar-backdrop');
        if (!sb) return;
        this.isEditorMobileDrawerOpen = true;
        sb.classList.remove('hidden', 'md:hidden');
        sb.classList.add('flex');
        if (backdrop) backdrop.classList.remove('hidden');
        requestAnimationFrame(() => {
            sb.classList.remove('-translate-x-full');
            sb.classList.add('translate-x-0');
        });
        this.renderEditorChapterList();
        this.updateEditorToc();
    },

    closeEditorSidebarMobile(immediate = false) {
        const sb = document.getElementById('editor-sidebar');
        const backdrop = document.getElementById('editor-sidebar-backdrop');
        this.isEditorMobileDrawerOpen = false;
        if (backdrop) backdrop.classList.add('hidden');
        if (!sb) return;
        if (window.innerWidth < 768) {
            sb.classList.add('-translate-x-full');
            sb.classList.remove('translate-x-0');
            const hideFn = () => {
                if (!this.isEditorMobileDrawerOpen && window.innerWidth < 768) {
                    sb.classList.add('hidden');
                    sb.classList.remove('flex');
                }
            };
            if (immediate) hideFn();
            else setTimeout(hideFn, 220);
        }
    },

    toggleEditorToc() {
        const sb = document.getElementById('editor-sidebar');
        if (!sb) return;
        if (window.innerWidth < 768) {
            if (this.isEditorMobileDrawerOpen || (!sb.classList.contains('hidden') && !sb.classList.contains('-translate-x-full'))) {
                this.closeEditorSidebarMobile();
            } else {
                this.openEditorSidebarMobile();
            }
            return;
        }
        // Desktop toggle: sembunyikan/tampilkan sidebar kiri secara halus
        const isHiddenDesktop = sb.classList.contains('md:hidden');
        if (isHiddenDesktop) {
            sb.classList.remove('md:hidden');
            sb.classList.add('md:flex');
            this.renderEditorChapterList();
            this.updateEditorToc();
        } else {
            sb.classList.remove('md:flex');
            sb.classList.add('md:hidden');
        }
    },

    // ======================================================================
    // READER MODE (NAVIGASI ANTAR PROLOG & BAB YANG RAPI + TEMA BACA)
    // ======================================================================

    openReader(workId, chapterIdx = 0) {
        const rawW = appState.works.find(x => x.id === workId);
        if (!rawW) return;
        const w = normalizeWork(rawW);
        if (!w.chapters || w.chapters.length === 0) {
            return this.showToast('Karya ini belum memiliki Prolog atau Bab untuk dibaca.');
        }

        this.activeReadWorkId = w.id;
        this.activeReadChapterIdx = Math.min(Math.max(0, chapterIdx), w.chapters.length - 1);

        document.getElementById('read-title').innerText = w.title;
        document.getElementById('ebook-watermark').classList.toggle('hidden', w.visibilitas !== 'Premium');

        const modal = document.getElementById('read-modal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        document.body.classList.add('overflow-hidden');
        document.body.style.overflow = 'hidden';
        if (document.documentElement) {
            document.documentElement.classList.add('overflow-hidden');
        }

        this.setReaderTheme(this.readerTheme || 'dark');
        this.renderReaderChapter(this.activeReadChapterIdx);
    },

    setReaderTheme(theme) {
        const valid = ['dark', 'sepia', 'light'].includes(theme) ? theme : 'dark';
        this.readerTheme = valid;
        const modal = document.getElementById('read-modal');
        if (modal) {
            modal.classList.remove('reader-mode-dark', 'reader-mode-sepia', 'reader-mode-light');
            modal.classList.add(`reader-mode-${valid}`);
        }
        ['dark', 'sepia', 'light'].forEach(t => {
            const btn = document.getElementById(`btn-reader-theme-${t}`);
            if (btn) btn.classList.toggle('active', t === valid);
        });
    },

    renderReaderChapter(chapterIdx) {
        const rawW = appState.works.find(x => x.id === this.activeReadWorkId);
        if (!rawW) return;
        const w = normalizeWork(rawW);
        if (chapterIdx < 0 || chapterIdx >= w.chapters.length) return;

        this.activeReadChapterIdx = chapterIdx;
        const ch = w.chapters[chapterIdx];
        const isLastChapter = chapterIdx === w.chapters.length - 1;

        document.getElementById('read-chapter-subtitle').innerText = ch.title;
        document.getElementById('read-chapter-header').innerHTML = `
            <span class="text-[10px] font-extrabold uppercase tracking-[0.2em] ${ch.type === 'prolog' ? 'text-sky-400' : 'text-amber-400'}">
                ${ch.type === 'prolog' ? 'Prolog' : `Bagian ${chapterIdx + 1} dari ${w.chapters.length}`}
            </span>
            <h1 class="text-2xl md:text-3xl font-extrabold font-serif mt-1 tracking-tight">${escapeHtml(ch.title)}</h1>
        `;

        const c = document.getElementById('read-content-container');
        c.innerHTML = '';

        const tmp = document.createElement('div');
        tmp.innerHTML = ch.content || '';
        const blocks = Array.from(tmp.querySelectorAll('p, h1, h2, h3, blockquote, ul, ol')).filter(el => el.innerText.trim().length > 0 || el.querySelector('img'));

        this.readPages = [];
        let cPg = '';
        let pc = 0;

        if (blocks.length > 0) {
            blocks.forEach((p, i) => {
                cPg += p.outerHTML;
                pc++;
                if (pc >= 6 || i === blocks.length - 1) {
                    this.readPages.push(cPg);
                    cPg = '';
                    pc = 0;
                }
            });
        } else if (tmp.innerText.trim().length > 0) {
            this.readPages.push(`<p>${escapeHtml(tmp.innerText.trim())}</p>`);
        } else {
            this.readPages.push('<p class="text-sm opacity-60 italic py-8 text-center">Bab ini belum memiliki isi naskah.</p>');
        }

        if (isLastChapter) {
            const uData = this.getUserDisplayData(w.authorUser);
            const readerAuthorName = this.getWorkAuthorDisplayName(w);
            this.readPages[this.readPages.length - 1] += `
                <div class="mt-12 pt-7 border-t border-current/15">
                    <h4 class="text-[10px] font-extrabold uppercase tracking-[0.2em] opacity-60 mb-3">Akhir Bagian • Tentang Penulis</h4>
                    <div class="flex items-center gap-4 bg-amber-500/10 p-4 rounded-2xl border border-amber-500/20">
                        <img src="${uData.av}" onerror="this.src='photo 1.png'" class="w-12 h-12 rounded-full border border-amber-400/40 shrink-0 avatar-bw ${uData.grayClass} object-cover">
                        <div>
                            <p class="font-bold text-sm md:text-base">${escapeHtml(readerAuthorName)}</p>
                            ${uData.penName ? `<p class="text-[11px] opacity-65">${escapeHtml(uData.name)} • ${escapeHtml(uData.kelas)}</p>` : ''}
                            <p class="text-xs opacity-75 line-clamp-2 mt-0.5">${escapeHtml(uData.bio || 'Penulis Ruang Aksara Sastrakreasi.')}</p>
                            <button onclick="window.ui.showAuthorProfile('${escapeHtml(w.authorUser)}')" class="text-xs text-amber-400 font-bold hover:underline mt-1">Lihat Profil Penulis &rarr;</button>
                        </div>
                    </div>
                </div>
            `;
        }

        this.readPages.forEach((pg, i) => {
            const div = document.createElement('div');
            div.className = `reader-page ${i === 0 ? 'active' : ''}`;
            div.id = `r-page-${i}`;
            div.innerHTML = pg;
            c.appendChild(div);
        });

        this.currentReadPage = 0;
        this.renderToC(w);
        this.updateReaderNav(w);
        document.getElementById('reader-scroll-area').scrollTop = 0;
    },

    renderToC(w) {
        const list = document.getElementById('toc-list');
        if (!list) return;
        const hasProlog = w.chapters.some(c => c.type === 'prolog');

        list.innerHTML = w.chapters.map((ch, idx) => {
            const active = idx === this.activeReadChapterIdx;
            const isProlog = ch.type === 'prolog';
            return `
                <div onclick="window.ui.jumpToReaderChapter(${idx})" class="toc-item ${active ? 'active' : ''}">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <span class="w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-extrabold shrink-0 ${isProlog ? 'bg-amber-400/20 text-amber-300' : 'bg-sky-500/20 text-sky-300'}">
                            ${isProlog ? 'P' : (idx + (hasProlog ? 0 : 1))}
                        </span>
                        <div class="min-w-0">
                            <div class="text-xs truncate">${escapeHtml(ch.title)}</div>
                            <div class="text-[9px] text-slate-400">${formatNumberId(ch.wordCount)} kata</div>
                        </div>
                    </div>
                    ${active ? '<i class="fa-solid fa-book-open text-[10px] text-amber-400 shrink-0"></i>' : ''}
                </div>
            `;
        }).join('');
    },

    jumpToReaderChapter(idx) {
        this.renderReaderChapter(idx);
        if (window.innerWidth < 768) this.toggleToc();
    },

    goToPage(pageIdx) {
        if (pageIdx >= 0 && pageIdx < this.readPages.length) {
            const cur = document.getElementById(`r-page-${this.currentReadPage}`);
            if (cur) cur.classList.remove('active');
            this.currentReadPage = pageIdx;
            const nxt = document.getElementById(`r-page-${this.currentReadPage}`);
            if (nxt) nxt.classList.add('active');
            const w = normalizeWork(appState.works.find(x => x.id === this.activeReadWorkId));
            this.updateReaderNav(w);
            document.getElementById('reader-scroll-area').scrollTop = 0;
        }
    },

    changeReadPage(dir) {
        const w = normalizeWork(appState.works.find(x => x.id === this.activeReadWorkId));
        if (!w) return;
        const nextP = this.currentReadPage + dir;

        if (nextP >= 0 && nextP < this.readPages.length) {
            this.goToPage(nextP);
        } else if (nextP < 0 && this.activeReadChapterIdx > 0) {
            this.renderReaderChapter(this.activeReadChapterIdx - 1);
            this.goToPage(this.readPages.length - 1);
        } else if (nextP >= this.readPages.length && this.activeReadChapterIdx < w.chapters.length - 1) {
            this.renderReaderChapter(this.activeReadChapterIdx + 1);
        }
    },

    updateReaderNav(w) {
        const totalPages = this.readPages.length;
        const hasPrev = this.currentReadPage > 0 || this.activeReadChapterIdx > 0;
        const hasNext = this.currentReadPage < totalPages - 1 || (w && this.activeReadChapterIdx < w.chapters.length - 1);

        const prevBtn = document.getElementById('read-prev-btn');
        const nextBtn = document.getElementById('read-next-btn');
        const prevLabel = document.getElementById('read-prev-label');
        const nextLabel = document.getElementById('read-next-label');

        prevBtn.classList.toggle('hidden', !hasPrev);
        nextBtn.classList.toggle('hidden', !hasNext);

        if (this.currentReadPage === 0 && this.activeReadChapterIdx > 0) {
            prevLabel.innerText = w.chapters[this.activeReadChapterIdx - 1].title;
        } else {
            prevLabel.innerText = 'Halaman Sebelumnya';
        }

        if (this.currentReadPage === totalPages - 1 && w && this.activeReadChapterIdx < w.chapters.length - 1) {
            nextLabel.innerText = `Lanjut: ${w.chapters[this.activeReadChapterIdx + 1].title}`;
        } else {
            nextLabel.innerText = 'Halaman Berikutnya';
        }

        const pageInfo = document.getElementById('read-page-info');
        if (pageInfo) pageInfo.innerText = `Hal ${this.currentReadPage + 1}/${totalPages}`;
    },

    toggleToc() {
        const sb = document.getElementById('reader-sidebar');
        if (sb.classList.contains('hidden') || sb.classList.contains('translate-x-[-100%]')) {
            sb.classList.remove('hidden');
            sb.classList.add('flex');
            setTimeout(() => sb.classList.remove('translate-x-[-100%]'), 10);
        } else {
            sb.classList.add('translate-x-[-100%]');
            setTimeout(() => {
                if (window.innerWidth < 768) {
                    sb.classList.add('hidden');
                    sb.classList.remove('flex');
                }
            }, 250);
        }
    },

    closeReader() {
        const modal = document.getElementById('read-modal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        document.body.classList.remove('overflow-hidden');
        document.body.style.overflow = '';
        if (document.documentElement) {
            document.documentElement.classList.remove('overflow-hidden');
        }
    },

    // ======================================================================
    // LOGBOOK HARIAN, KENDALA, OUTLINE & SARAN GURU PENDAMPING
    // ======================================================================

    openLogbookForWork(workId) {
        appState.activeLogbookWorkId = Number(workId);
        this.navigate('logbook');
    },

    selectLogbookWork(workId) {
        appState.activeLogbookWorkId = Number(workId);
        this.renderLogbookDashboard();
    },

    fillNoObstacle() {
        const el = document.getElementById('logbook-obstacle');
        if (el) {
            el.value = 'Tidak ada hambatan';
            el.focus();
            this.showToast('Diisi: Tidak ada hambatan');
        }
    },

    autofillLogbookWords() {
        const w = appState.works.find(x => x.id === appState.activeLogbookWorkId);
        if (!w) return;
        const tDate = new Date();
        const dStr = tDate.toLocaleDateString('id-ID', { weekday: 'short' }).replace('.', '');
        const validDay = Object.keys(w.wordStats || {}).find(k => k.toLowerCase() === dStr.toLowerCase());
        const todayStat = validDay ? (w.wordStats[validDay] || 0) : 0;
        const val = todayStat > 0 ? todayStat : getWorkTotalWords(w);
        document.getElementById('logbook-words').value = val;
        this.updateLogbookProgressPreview();
        this.showToast(`Jumlah kata diisi otomatis (${formatNumberId(val)} kata).`);
    },

    updateLogbookProgressPreview() {
        const preview = document.getElementById('logbook-word-preview');
        if (!preview) return;
        const words = Math.max(0, parseInt(document.getElementById('logbook-words')?.value, 10) || 0);
        const target = Math.max(50, parseInt(document.getElementById('logbook-target')?.value, 10) || 500);
        const pct = Math.round((words / target) * 100);
        if (words === 0) {
            preview.innerHTML = `Target harian: <b class="text-slate-200">${formatNumberId(target)} kata</b>`;
        } else if (pct >= 100) {
            preview.innerHTML = `<span class="text-emerald-400 font-bold">${pct}% — Target ${formatNumberId(target)} kata tercapai!</span>`;
        } else {
            preview.innerHTML = `Progres entri ini: <b class="text-amber-300">${pct}%</b> dari target ${formatNumberId(target)} kata`;
        }
    },

    calculateWritingStreak(workLogs) {
        const dateSet = new Set(workLogs.map(l => l.date).filter(Boolean));
        if (dateSet.size === 0) return 0;
        let streak = 0;
        const cur = new Date();
        // Cek mulai hari ini; jika hari ini belum diisi, cek mulai kemarin
        const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (!dateSet.has(isoOf(cur))) {
            cur.setDate(cur.getDate() - 1);
        }
        while (dateSet.has(isoOf(cur))) {
            streak++;
            cur.setDate(cur.getDate() - 1);
        }
        return streak;
    },

    renderLogbookDashboard() {
        if (!appState.currentUser) return;
        const isStaff = appState.isMentorOrDev(appState.currentUser);
        const myWorks = appState.works.filter(w => w.authorUser === appState.currentUser.username);
        const accessibleWorks = isStaff ? appState.works : myWorks;

        // Mentor Mode Bar (hanya untuk pembimbing & dev)
        const mentorBar = document.getElementById('mentor-mode-bar');
        const mentorSel = document.getElementById('mentor-work-selector');
        if (isStaff && appState.works.length > 0) {
            mentorBar.classList.remove('hidden');
        } else {
            mentorBar.classList.add('hidden');
        }

        // Set default active work
        if (!appState.activeLogbookWorkId || !accessibleWorks.some(w => w.id === appState.activeLogbookWorkId)) {
            appState.activeLogbookWorkId = (myWorks[0] || accessibleWorks[0] || {}).id || null;
        }

        // Populate dropdowns
        const workSelect = document.getElementById('logbook-work-select');
        const optionsHtml = accessibleWorks.map(w => {
            const label = isStaff && w.authorUser !== appState.currentUser.username
                ? `${w.title} — (Siswa: ${w.author})`
                : w.title;
            return `<option value="${w.id}" ${w.id === appState.activeLogbookWorkId ? 'selected' : ''}>${escapeHtml(label)}</option>`;
        }).join('');

        if (workSelect) {
            workSelect.innerHTML = optionsHtml || '<option value="">Belum ada karya</option>';
            if (appState.activeLogbookWorkId) workSelect.value = String(appState.activeLogbookWorkId);
        }
        if (mentorSel) {
            mentorSel.innerHTML = optionsHtml || '<option value="">Belum ada karya siswa</option>';
            if (appState.activeLogbookWorkId) mentorSel.value = String(appState.activeLogbookWorkId);
        }

        // Set default date = today
        const dateEl = document.getElementById('logbook-date');
        if (dateEl && !dateEl.value) dateEl.value = getTodayIso();

        const activeWork = appState.works.find(w => w.id === appState.activeLogbookWorkId);
        const heroCard = document.getElementById('logbook-hero-card');
        const gridEl = document.getElementById('logbook-workspace-grid');

        if (!activeWork) {
            heroCard.innerHTML = `
                <div class="text-center py-10 space-y-4">
                    <div class="w-16 h-16 rounded-2xl bg-amber-400/15 border border-amber-400/30 text-amber-300 flex items-center justify-center mx-auto text-2xl">
                        <i class="fa-solid fa-book-journal-whills"></i>
                    </div>
                    <h2 class="text-xl md:text-2xl font-extrabold text-white">Mulai Karya Pertamamu untuk Mengisi Logbook</h2>
                    <p class="text-xs md:text-sm text-slate-400 max-w-md mx-auto">Logbook Harian, Outline Novel, dan Saran Guru Pendamping terhubung otomatis dengan setiap karya novelmu.</p>
                    <button onclick="window.ui.navigate('karya'); setTimeout(() => window.ui.showMetadataForm(), 100);"
                        class="btn-edu-gold px-6 py-3 rounded-xl text-xs md:text-sm font-extrabold inline-flex items-center gap-2">
                        <i class="fa-solid fa-plus"></i> Buat Karya Baru
                    </button>
                </div>
            `;
            gridEl.classList.add('hidden');
            return;
        }

        gridEl.classList.remove('hidden');
        const w = normalizeWork(activeWork);
        const isOwner = w.authorUser === appState.currentUser.username;
        const workLogs = appState.logbooks.filter(l => l.workId === w.id).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id);
        const totalWords = getWorkTotalWords(w);
        const targetWords = w.dailyTarget || 500;
        const pct = Math.min(100, Math.round((totalWords / targetWords) * 100));
        const streak = this.calculateWritingStreak(workLogs);

        // 7 hari terakhir & 14 hari chart
        const now = new Date();
        let words7d = 0;
        const bars14 = [];
        let maxDayWords = 1;

        for (let i = 13; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(now.getDate() - i);
            const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            const daySum = workLogs.filter(l => l.date === iso).reduce((s, l) => s + (Number(l.wordsWritten) || 0), 0);
            if (i < 7) words7d += daySum;
            if (daySum > maxDayWords) maxDayWords = daySum;
            bars14.push({ iso, label: d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }), words: daySum });
        }

        const lastLog = workLogs[0];
        const lastFilledText = lastLog ? `terakhir mengisi ${formatRelativeTime(lastLog.createdAt || lastLog.id)}` : 'belum pernah mengisi';
        const mentors = appState.users.filter(u => appState.isPembimbing(u));
        const mentorLabel = mentors.length ? mentors[0].name : 'Guru Pendamping Ekskul';

        // Render Hero Summary Card (Upgraded Gambar 2!)
        heroCard.innerHTML = `
            <div class="flex flex-col lg:flex-row justify-between gap-6">
                <div class="flex flex-col sm:flex-row gap-5 flex-grow min-w-0">
                    <div onclick="window.ui.openNovelDetail(${w.id})"
                        class="w-24 h-36 rounded-2xl overflow-hidden border border-white/20 shadow-2xl shrink-0 cursor-pointer hover:scale-105 transition">
                        ${this.renderCoverMarkup(w, 'card')}
                    </div>

                    <div class="flex-grow min-w-0 space-y-3">
                        <div class="flex flex-wrap items-center gap-2 text-[10px]">
                            <span class="px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-400/25 font-bold">${escapeHtml(w.genre)}</span>
                            <span class="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/25 font-bold">${escapeHtml(w.status)}</span>
                            <span class="px-2.5 py-0.5 rounded-full bg-white/5 text-slate-300 border border-white/10 font-bold">${escapeHtml(w.visibilitas)}</span>
                            <span class="text-slate-400"><i class="fa-solid fa-user-pen text-sky-400 mr-1"></i>Penulis: <b class="text-slate-200">${escapeHtml(this.getWorkAuthorDisplayName(w))}</b></span>
                            <span class="text-slate-400"><i class="fa-solid fa-chalkboard-user text-amber-300 mr-1"></i>Pendamping: <b class="text-slate-200">${escapeHtml(mentorLabel)}</b></span>
                        </div>

                        <h2 class="text-2xl md:text-3xl font-extrabold text-white tracking-tight truncate">${escapeHtml(w.title)}</h2>

                        <!-- 3 Key Metrics Pills (Gambar 2) -->
                        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div class="glass-subcard rounded-xl px-3.5 py-2.5">
                                <span class="text-base font-extrabold text-white">${formatNumberId(totalWords)}</span>
                                <span class="text-[11px] text-slate-400 ml-1">kata tertulis</span>
                            </div>
                            <div class="glass-subcard rounded-xl px-3.5 py-2.5">
                                <span class="text-base font-extrabold text-amber-300">${streak}</span>
                                <span class="text-[11px] text-slate-400 ml-1">hari beruntun</span>
                            </div>
                            <div class="glass-subcard rounded-xl px-3.5 py-2.5">
                                <span class="text-base font-extrabold text-cyan-300">${formatNumberId(words7d)}</span>
                                <span class="text-[11px] text-slate-400 ml-1">kata 7 hari terakhir</span>
                            </div>
                        </div>

                        <!-- Progress Bar -->
                        <div>
                            <div class="w-full h-2.5 rounded-full bg-slate-800/90 overflow-hidden border border-white/10">
                                <div class="h-full rounded-full bg-gradient-to-r from-emerald-400 via-teal-400 to-sky-400 transition-all duration-500" style="width: ${pct}%"></div>
                            </div>
                            <div class="flex justify-between text-[11px] mt-1.5 font-semibold">
                                <span class="text-emerald-300">${pct}% dari target</span>
                                <span class="text-slate-400">${formatNumberId(totalWords)} / ${formatNumberId(targetWords)} kata</span>
                            </div>
                        </div>

                        <!-- Action Buttons -->
                        <div class="flex flex-wrap gap-2.5 pt-1">
                            ${isOwner ? `
                                <button onclick="window.ui.openActiveLogbookWorkInEditor()" class="btn-edu-gold px-5 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5">
                                    <i class="fa-solid fa-pen"></i> Lanjut Menulis
                                </button>
                                <button onclick="window.ui.editWork(${w.id})" class="bg-white/5 hover:bg-white/10 text-slate-200 border border-white/15 px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5">
                                    <i class="fa-solid fa-sliders text-cyan-400"></i> Ubah Data Karya
                                </button>
                                <button onclick="window.ui.navigate('karya'); setTimeout(() => window.ui.showMetadataForm(), 80);" class="bg-white/5 hover:bg-white/10 text-slate-200 border border-white/15 px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5">
                                    <i class="fa-solid fa-plus text-amber-300"></i> Karya Baru
                                </button>
                            ` : `
                                <button onclick="window.ui.openReader(${w.id}, 0)" class="btn-edu-gold px-5 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5">
                                    <i class="fa-solid fa-book-open"></i> Baca Naskah Siswa
                                </button>
                                <button onclick="window.ui.openStatsModal(${w.id})" class="bg-cyan-500/15 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/30 px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5">
                                    <i class="fa-solid fa-chart-pie"></i> Lihat Statistik
                                </button>
                            `}
                        </div>
                    </div>
                </div>

                <!-- Right Mini Chart: Aktivitas 14 Hari -->
                <div class="w-full lg:w-64 shrink-0 glass-subcard rounded-2xl p-4 flex flex-col justify-between">
                    <div class="flex justify-between items-start gap-2 mb-3">
                        <span class="text-xs font-extrabold text-white">Aktivitas 14 Hari</span>
                        <span class="text-[10px] text-slate-400 text-right">${lastFilledText}</span>
                    </div>
                    <div class="flex items-end gap-1.5 h-24 pt-2">
                        ${bars14.map(b => {
            const hPct = b.words > 0 ? Math.max(18, Math.round((b.words / maxDayWords) * 100)) : 6;
            return `
                                <div class="flex-1 h-full flex items-end group relative" title="${b.label}: ${formatNumberId(b.words)} kata">
                                    <div class="w-full rounded-t-md ${b.words > 0 ? 'activity-bar-fill' : 'bg-white/10'}" style="height:${hPct}%"></div>
                                </div>
                            `;
        }).join('')}
                    </div>
                    <div class="flex justify-between text-[10px] text-slate-500 mt-2 font-medium">
                        <span>14 hari lalu</span>
                        <span>hari ini</span>
                    </div>
                </div>
            </div>
        `;

        // Update target input & today badge
        document.getElementById('logbook-target').value = targetWords;
        const todayFilled = workLogs.some(l => l.date === getTodayIso());
        const todayBadge = document.getElementById('logbook-today-badge');
        if (todayFilled) {
            todayBadge.className = 'text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-400/30';
            todayBadge.innerText = 'Hari ini sudah diisi ✓';
        } else {
            todayBadge.className = 'text-[11px] font-bold px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-400/30';
            todayBadge.innerText = 'Hari ini belum diisi';
        }

        this.updateLogbookProgressPreview();
        this.renderLogbookHistory();
        this.renderMentorFeedback();
        this.renderLogbookChaptersAndOutline(w, isOwner, isStaff);
    },

    renderLogbookHistory() {
        const list = document.getElementById('logbook-history-list');
        const countEl = document.getElementById('logbook-history-count');
        if (!list || !appState.currentUser) return;

        const filterMode = document.getElementById('logbook-history-filter')?.value || 'active';
        const isStaff = appState.isMentorOrDev(appState.currentUser);

        let logs = [...appState.logbooks];
        if (filterMode === 'active' && appState.activeLogbookWorkId) {
            logs = logs.filter(l => l.workId === appState.activeLogbookWorkId);
        } else if (!isStaff) {
            logs = logs.filter(l => l.authorUser === appState.currentUser.username);
        }
        logs.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id - a.id);

        if (countEl) countEl.innerText = `${logs.length} catatan`;

        if (logs.length === 0) {
            list.innerHTML = `<div class="text-center py-8 text-xs text-slate-400 italic">Belum ada catatan logbook. Isi formulir di atas untuk mencatat progres menulismu hari ini!</div>`;
            return;
        }

        list.innerHTML = logs.map(l => {
            const target = l.targetWords || 500;
            const pct = Math.min(100, Math.round(((l.wordsWritten || 0) / target) * 100));
            const rawPct = Math.round(((l.wordsWritten || 0) / target) * 100);
            const canDelete = appState.currentUser.username === l.authorUser || appState.isDev(appState.currentUser);
            const dateLabel = formatDateIndo(l.date);

            return `
                <div class="glass-subcard rounded-2xl p-4 space-y-2.5">
                    <div class="flex flex-wrap justify-between items-center gap-2">
                        <div class="flex items-center gap-2 flex-wrap">
                            <span class="font-extrabold text-xs md:text-sm text-white">${escapeHtml(dateLabel)}</span>
                            <span class="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 border border-indigo-400/20">${escapeHtml(l.workTitle || 'Karya')}</span>
                        </div>
                        <div class="flex items-center gap-2">
                            <span class="text-xs font-extrabold text-amber-300">${formatNumberId(l.wordsWritten)} <span class="text-slate-400 font-normal">kata</span></span>
                            ${isStaff ? `<button onclick="window.ui.focusMentorFeedback('Logbook', '${escapeHtml(dateLabel)}')" class="text-[10px] font-bold px-2 py-1 rounded-lg bg-sky-500/15 text-sky-200 hover:bg-sky-500/30 border border-sky-400/30 transition"><i class="fa-solid fa-comment-medical mr-1"></i>Beri Saran</button>` : ''}
                            ${canDelete ? `<button onclick="window.appState.deleteLogbookEntry(${l.id})" class="text-slate-500 hover:text-rose-400 text-xs transition" title="Hapus"><i class="fa-solid fa-trash"></i></button>` : ''}
                        </div>
                    </div>

                    <!-- Progress Bar per Entry -->
                    <div>
                        <div class="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                            <div class="h-full rounded-full ${rawPct >= 100 ? 'bg-gradient-to-r from-emerald-400 to-teal-400' : 'bg-gradient-to-r from-amber-400 to-sky-400'}" style="width:${pct}%"></div>
                        </div>
                        <div class="flex justify-between text-[10px] text-slate-400 mt-1">
                            <span>Progres target: <b class="${rawPct >= 100 ? 'text-emerald-300' : 'text-amber-300'}">${rawPct}%</b></span>
                            <span>Target ${formatNumberId(target)} kata</span>
                        </div>
                    </div>

                    <div class="space-y-1.5 pt-1 text-xs">
                        <div class="flex items-start gap-2">
                            <span class="shrink-0 text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-400/15 text-amber-300 border border-amber-400/25">Hambatan</span>
                            <span class="text-slate-300">${escapeHtml(l.obstacle || 'Tidak ada hambatan')}</span>
                        </div>
                        <div class="flex items-start gap-2">
                            <span class="shrink-0 text-[9px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">Tindak Lanjut</span>
                            <span class="text-slate-300">${escapeHtml(l.followUp || '-')}</span>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    },

    focusMentorFeedback(contextType, refText = '') {
        const ctxSel = document.getElementById('mentor-feedback-context');
        const refInp = document.getElementById('mentor-feedback-ref');
        const msgInp = document.getElementById('mentor-feedback-input');
        if (ctxSel) ctxSel.value = contextType;
        if (refInp) refInp.value = refText;
        if (msgInp) {
            msgInp.scrollIntoView({ behavior: 'smooth', block: 'center' });
            msgInp.focus();
        }
    },

    renderMentorFeedback() {
        const list = document.getElementById('mentor-feedback-list');
        const form = document.getElementById('mentor-feedback-form');
        const countEl = document.getElementById('mentor-feedback-count');
        if (!list || !appState.currentUser) return;

        const isStaff = appState.isMentorOrDev(appState.currentUser);
        form.classList.toggle('hidden', !isStaff);

        const items = appState.mentorFeedback
            .filter(f => f.workId === appState.activeLogbookWorkId)
            .sort((a, b) => (b.createdAt || b.id) - (a.createdAt || a.id));

        if (countEl) countEl.innerText = `${items.length} saran`;

        if (items.length === 0) {
            list.innerHTML = `
                <div class="text-center py-8 px-3">
                    <i class="fa-regular fa-comment-dots text-3xl text-sky-400/40 mb-2"></i>
                    <p class="text-xs text-slate-400 leading-relaxed">
                        Belum ada komentar. Guru pendampingmu akan menulis saran di sini setelah membaca naskah, outline, atau logbook-mu; kamu bisa membalasnya langsung.
                    </p>
                </div>
            `;
            return;
        }

        const w = appState.works.find(x => x.id === appState.activeLogbookWorkId);
        const canReply = isStaff || (w && w.authorUser === appState.currentUser.username);

        list.innerHTML = items.map(fb => {
            const uData = this.getUserDisplayData(fb.authorUser, fb.avatar);
            const ctxColor = fb.targetType === 'Outline'
                ? 'bg-indigo-500/20 text-indigo-300 border-indigo-400/30'
                : (fb.targetType === 'Naskah'
                    ? 'bg-amber-400/20 text-amber-300 border-amber-400/30'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30');
            const canDel = appState.currentUser.username === fb.authorUser || appState.isDev(appState.currentUser);

            const repliesHtml = (fb.replies || []).map(rep => {
                const rData = this.getUserDisplayData(rep.authorUser, rep.avatar);
                return `
                    <div class="flex gap-2.5 pl-3 border-l-2 border-sky-400/30 mt-2.5">
                        <img src="${rData.av}" onerror="this.src='photo 1.png'" class="w-6 h-6 rounded-full object-cover shrink-0 border border-white/15 avatar-bw ${rData.grayClass}">
                        <div class="min-w-0 flex-grow bg-slate-900/60 rounded-xl p-2.5 border border-white/5">
                            <div class="flex items-center justify-between gap-2 mb-0.5">
                                <span class="text-[11px] font-bold text-white">${escapeHtml(rData.name || rep.authorName)} <span class="text-[9px] text-cyan-400 font-semibold">(${escapeHtml(rep.authorRole || 'Penulis')})</span></span>
                                <span class="text-[9px] text-slate-500">${formatRelativeTime(rep.createdAt)}</span>
                            </div>
                            <p class="text-xs text-slate-300 leading-relaxed">${escapeHtml(rep.text)}</p>
                        </div>
                    </div>
                `;
            }).join('');

            return `
                <div class="glass-subcard rounded-2xl p-3.5 space-y-2">
                    <div class="flex items-start justify-between gap-2">
                        <div class="flex items-center gap-2.5">
                            <img src="${uData.av}" onerror="this.src='photo 1.png'" class="w-8 h-8 rounded-full border border-amber-400/40 object-cover avatar-bw ${uData.grayClass}">
                            <div>
                                <div class="text-xs font-extrabold text-white">${escapeHtml(uData.name || fb.authorName)}</div>
                                <div class="text-[10px] text-amber-300 font-semibold">${escapeHtml(fb.authorRole || 'Guru Pendamping')} • ${formatRelativeTime(fb.createdAt)}</div>
                            </div>
                        </div>
                        <div class="flex items-center gap-1.5">
                            <span class="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${ctxColor}">${escapeHtml(fb.targetType)}${fb.targetRef ? ` · ${escapeHtml(fb.targetRef)}` : ''}</span>
                            ${canDel ? `<button onclick="window.appState.deleteMentorFeedback(${fb.id})" class="text-slate-500 hover:text-rose-400 text-[10px]"><i class="fa-solid fa-trash"></i></button>` : ''}
                        </div>
                    </div>
                    <p class="text-xs text-slate-200 leading-relaxed bg-white/5 p-3 rounded-xl border border-white/5">${escapeHtml(fb.text)}</p>
                    ${repliesHtml}
                    ${canReply ? `
                        <div class="flex gap-2 pt-2">
                            <input type="text" id="reply-input-${fb.id}"
                                onkeydown="if(event.key==='Enter') window.appState.postMentorReply(${fb.id})"
                                placeholder="Balas saran pendamping..."
                                class="flex-grow px-3 py-1.5 dark-input rounded-xl text-xs">
                            <button onclick="window.appState.postMentorReply(${fb.id})"
                                class="bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 border border-sky-400/30 px-3 py-1.5 rounded-xl text-xs font-bold transition">
                                Balas
                            </button>
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');
    },

    renderLogbookChaptersAndOutline(w, isOwner, isStaff) {
        const totalWords = getWorkTotalWords(w);
        document.getElementById('logbook-bab-count-badge').innerText = `${w.chapters.length} bagian`;
        document.getElementById('logbook-chapters-summary').innerText = `${formatNumberId(totalWords)} kata di ${w.chapters.length} bagian • diubah ${formatRelativeTime(w.updatedAt)}`;

        const continueBtn = document.getElementById('logbook-continue-writing-btn');
        if (continueBtn) {
            continueBtn.innerHTML = isOwner
                ? '<i class="fa-solid fa-pen"></i> Lanjut Menulis'
                : '<i class="fa-solid fa-book-open"></i> Baca Naskah';
        }

        // Chapter pills (clicking opens Editor on that chapter for owner, or Reader for mentor)
        const pillsEl = document.getElementById('logbook-chapters-pills');
        pillsEl.innerHTML = w.chapters.map((ch, idx) => `
            <button onclick="${isOwner ? `window.ui.editorReturnSection='logbook'; window.ui.openEditorForWork(${w.id}, ${idx})` : `window.ui.openReader(${w.id}, ${idx})`}"
                class="px-3 py-1.5 rounded-xl text-[11px] font-bold transition flex items-center gap-1.5 ${ch.type === 'prolog' ? 'bg-amber-400/12 hover:bg-amber-400/25 text-amber-200 border border-amber-400/30' : 'bg-white/5 hover:bg-white/10 text-slate-200 hover:text-white border border-white/10 hover:border-amber-400/35'}">
                <span>${escapeHtml(ch.title)}</span>
                <span class="text-slate-400">·</span>
                <span class="text-amber-300">${formatNumberId(ch.wordCount)}</span>
            </button>
        `).join('') + (isOwner ? `
            <button onclick="window.ui.quickAddChapterFromLogbook(${w.id})"
                class="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-400/30 transition">
                <i class="fa-solid fa-plus mr-1"></i>Bab Baru
            </button>` : '');

        // Populate dropdown Target Bab Tujuan untuk impor MS Word (.docx)
        this.populateLogbookDocxTargets(w);

        // Outline per chapter + general outline notes
        document.getElementById('btn-mentor-comment-outline').classList.toggle('hidden', !isStaff);
        document.getElementById('btn-save-outline').classList.toggle('hidden', !isOwner && !appState.isDev(appState.currentUser));

        const outlineChaptersEl = document.getElementById('logbook-outline-chapters');
        const readonlyAttr = (!isOwner && !appState.isDev(appState.currentUser)) ? 'readonly' : '';

        outlineChaptersEl.innerHTML = w.chapters.map((ch, idx) => `
            <div class="glass-subcard rounded-xl p-2.5">
                <div class="flex justify-between items-center mb-1">
                    <span class="text-[11px] font-bold ${ch.type === 'prolog' ? 'text-amber-300' : 'text-sky-300'}">${escapeHtml(ch.title)}</span>
                    ${isStaff ? `<button onclick="window.ui.focusMentorFeedback('Outline', '${escapeHtml(ch.title)}')" class="text-[9px] text-sky-300 hover:text-sky-200 font-bold"><i class="fa-solid fa-comment-dots mr-0.5"></i>Saran</button>` : ''}
                </div>
                <textarea id="outline-ch-${idx}" rows="2" ${readonlyAttr}
                    placeholder="Kerangka peristiwa untuk ${escapeHtml(ch.title)}..."
                    class="w-full px-2.5 py-1.5 dark-input rounded-lg text-[11px] resize-none">${escapeHtml(ch.outline || '')}</textarea>
            </div>
        `).join('');

        const notesEl = document.getElementById('logbook-outline-notes');
        notesEl.value = w.outlineNotes || '';
        notesEl.readOnly = !isOwner && !appState.isDev(appState.currentUser);
    },

    openActiveLogbookWorkInEditor() {
        const w = appState.works.find(x => x.id === appState.activeLogbookWorkId);
        if (!w) return;
        if (w.authorUser === appState.currentUser.username) {
            this.editorReturnSection = 'logbook';
            this.openEditorForWork(w.id, 0);
        } else {
            this.openReader(w.id, 0);
        }
    },

    async quickAddChapterFromLogbook(workId) {
        const rawW = appState.works.find(x => x.id === workId);
        if (!rawW) return;
        const w = normalizeWork(rawW);
        const babCount = w.chapters.filter(c => c.type !== 'prolog').length;
        w.allowEmptyChapters = false;
        w.chapters.push({
            id: 'bab-' + Date.now(),
            type: 'bab',
            title: `Bab ${babCount + 1}`,
            content: '',
            outline: '',
            wordCount: 0,
            updatedAt: Date.now(),
            history: []
        });
        await appState.saveWork(w);
        this.renderWorks();
        this.renderLogbookDashboard();
        this.showToast(`Bab ${babCount + 1} ditambahkan!`);
    },

    async saveWorkOutline() {
        const rawW = appState.works.find(x => x.id === appState.activeLogbookWorkId);
        if (!rawW) return;
        const w = normalizeWork(rawW);
        w.chapters.forEach((ch, idx) => {
            const el = document.getElementById(`outline-ch-${idx}`);
            if (el) ch.outline = el.value.trim();
        });
        w.outlineNotes = document.getElementById('logbook-outline-notes').value.trim();
        await appState.saveWork(w);
        this.showToast('Outline novel berhasil disimpan!');
    },

    populateLogbookDocxTargets(w) {
        const selectEl = document.getElementById('logbook-docx-target');
        if (!selectEl || !w) return;
        const chapters = Array.isArray(w.chapters) ? w.chapters : [];
        const nextBabNum = chapters.filter(c => c.type !== 'prolog').length + 1;

        const chapterOptions = chapters.map((ch, idx) =>
            `<option value="${idx}">${escapeHtml(ch.title)} (${formatNumberId(ch.wordCount || 0)} kata)</option>`
        ).join('');
        const newOption = `<option value="__new__">+ Buat Bab Baru Otomatis (Bab ${nextBabNum})</option>`;
        selectEl.innerHTML = chapterOptions + newOption;

        if (
            appState.activeStoryId === w.id &&
            appState.activeChapterIdx >= 0 &&
            appState.activeChapterIdx < chapters.length
        ) {
            selectEl.value = String(appState.activeChapterIdx);
        } else {
            selectEl.value = '__new__';
        }
    },

    importDocxFromLogbook(mode) {
        const workId = appState.activeLogbookWorkId;
        const w = appState.works.find(x => x.id === workId);
        if (!w || w.authorUser !== appState.currentUser.username) {
            return this.showToast('Hanya pemilik karya yang dapat mengimpor naskah.');
        }
        const f = document.getElementById('logbook-docx-file');
        if (!f || f.files.length === 0) return this.showToast('Pilih berkas .docx terlebih dahulu.');
        if (typeof mammoth === 'undefined') return this.showToast('Library pengurai MS Word belum termuat.');

        const targetSelect = document.getElementById('logbook-docx-target');
        const targetVal = targetSelect ? targetSelect.value : '__new__';

        const r = new FileReader();
        r.onload = (e) => {
            mammoth.convertToHtml({ arrayBuffer: e.target.result }).then(async res => {
                const freshRaw = appState.works.find(x => x.id === workId) || w;
                const nw = normalizeWork(freshRaw);
                const importedHtml = res.value || '';
                const parsedIdx = targetVal === '__new__' ? -1 : parseInt(targetVal, 10);
                const useNewChapter =
                    targetVal === '__new__' ||
                    isNaN(parsedIdx) ||
                    parsedIdx < 0 ||
                    parsedIdx >= nw.chapters.length;

                let targetTitle = '';
                if (useNewChapter) {
                    const nextBabNum = nw.chapters.filter(c => c.type !== 'prolog').length + 1;
                    const newCh = {
                        id: 'bab-' + Date.now(),
                        type: 'bab',
                        title: `Bab ${nextBabNum}`,
                        content: importedHtml,
                        outline: '',
                        wordCount: countWordsFromHtml(importedHtml),
                        updatedAt: Date.now(),
                        history: []
                    };
                    nw.allowEmptyChapters = false;
                    nw.chapters.push(newCh);
                    targetTitle = newCh.title;
                } else {
                    const targetCh = nw.chapters[parsedIdx];
                    this.recordChapterSnapshot(targetCh, 'Sebelum Impor .docx', false);
                    if (mode === 'append') {
                        const existingHtml = (targetCh.content || '').trim();
                        targetCh.content = existingHtml ? (existingHtml + '<p><br></p>' + importedHtml) : importedHtml;
                    } else {
                        targetCh.content = importedHtml;
                    }
                    targetCh.wordCount = countWordsFromHtml(targetCh.content);
                    targetCh.updatedAt = Date.now();
                    targetTitle = targetCh.title;
                }

                await appState.saveWork(nw);
                f.value = '';
                this.renderWorks();
                this.renderLogbookDashboard();
                this.showToast(`Berhasil mengimpor naskah ke ${targetTitle}`);
            }).catch(() => this.showToast('Gagal mengurai file Word.'));
        };
        r.readAsArrayBuffer(f.files[0]);
    },

    // ======================================================================
    // PERPUSTAKAAN PDF & REKOMENDASI BERANDA
    // ======================================================================

    renderHomeRecommendations() {
        const cont = document.getElementById('home-recommendation-list');
        if (!cont) return;
        const books = appState.libraryBooks.slice(0, 4);
        cont.innerHTML = books.length ? books.map(b => `
            <div onclick="window.ui.openLibraryBook('${escapeHtml(b.id)}')"
                class="glass-subcard p-2.5 rounded-2xl cursor-pointer flex items-center gap-3 group">
                <img src="${b.cover || 'https://placehold.co/100x150/1e1b4b/f5c451?text=Buku'}"
                    class="w-10 h-14 object-cover rounded-lg border border-white/10 shrink-0">
                <div class="min-w-0">
                    <h4 class="text-xs font-bold text-white group-hover:text-amber-300 transition line-clamp-1">${escapeHtml(b.title)}</h4>
                    <p class="text-[10px] text-slate-400 line-clamp-2 mt-0.5">${escapeHtml(b.desc || 'Referensi PDF')}</p>
                </div>
            </div>
        `).join('') : '<p class="text-[11px] text-slate-400 italic">Belum ada rekomendasi.</p>';
    },

    openLibraryBook(bookId) {
        const b = appState.libraryBooks.find(x => String(x.id) === String(bookId));
        this.navigate('perpus');
        if (b && b.link) {
            setTimeout(() => this.loadPDF(b.link), 80);
        }
    },

    renderLibrary() {
        const btnAdmin = document.getElementById('btn-admin-addbook');
        const isStaff = appState.isMentorOrDev(appState.currentUser);
        if (btnAdmin) btnAdmin.classList.toggle('hidden', !isStaff);

        const list = document.getElementById('library-book-list');
        if (!list) return;

        const searchTerm = (document.getElementById('lib-search')?.value || '').toLowerCase();
        const sortType = document.getElementById('lib-sort')?.value || 'newest';

        const filteredBooks = appState.libraryBooks.filter(b =>
            (b.title || '').toLowerCase().includes(searchTerm) ||
            (b.desc || '').toLowerCase().includes(searchTerm)
        ).sort((a, b) => {
            const timeA = Number(a.createdAt || a.id) || 0;
            const timeB = Number(b.createdAt || b.id) || 0;
            if (sortType === 'newest') return timeB - timeA;
            if (sortType === 'oldest') return timeA - timeB;
            if (sortType === 'az') return (a.title || '').localeCompare(b.title || '');
            if (sortType === 'za') return (b.title || '').localeCompare(a.title || '');
            return 0;
        });

        list.innerHTML = filteredBooks.length > 0 ? filteredBooks.map(b => `
            <div class="p-3 glass-subcard rounded-2xl flex items-start gap-3 relative group">
                <img src="${b.cover || 'https://placehold.co/300x450/1e1b4b/f5c451?text=PDF'}"
                    class="w-14 book-cover cursor-pointer shrink-0 border border-white/10"
                    onclick="window.ui.openLibraryBook('${escapeHtml(b.id)}')">
                <div class="cursor-pointer flex-grow min-w-0" onclick="window.ui.openLibraryBook('${escapeHtml(b.id)}')">
                    <h4 class="font-bold text-white group-hover:text-amber-300 text-xs md:text-sm leading-snug line-clamp-2 pr-6 transition">${escapeHtml(b.title)}</h4>
                    <p class="text-[10px] text-slate-400 mt-1 line-clamp-2">${escapeHtml(b.desc || '')}</p>
                </div>
                ${isStaff ? `<button onclick="window.ui.openAddBookModal('${escapeHtml(b.id)}')" class="absolute top-3 right-3 text-slate-400 hover:text-amber-300 transition"><i class="fa-solid fa-pen text-xs"></i></button>` : ''}
            </div>
        `).join('') : '<p class="text-xs text-slate-400 italic text-center py-6">Buku tidak ditemukan.</p>';

        this.renderHomeRecommendations();
    },

    openAddBookModal(editId = null) {
        if (editId) {
            const b = appState.libraryBooks.find(x => String(x.id) === String(editId));
            if (b) {
                document.getElementById('lib-book-title').value = b.title || '';
                document.getElementById('lib-book-desc').value = b.desc || '';
                document.getElementById('lib-book-cover').value = b.cover || '';
                document.getElementById('lib-book-link').value = b.link || '';
                appState.editBookId = editId;
            }
        } else {
            document.getElementById('lib-book-title').value = '';
            document.getElementById('lib-book-desc').value = '';
            document.getElementById('lib-book-cover').value = '';
            document.getElementById('lib-book-link').value = '';
            appState.editBookId = null;
        }
        const modal = document.getElementById('add-book-modal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    },

    closeAddBookModal() {
        const modal = document.getElementById('add-book-modal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    },

    loadPDF(url) {
        document.getElementById('pdf-placeholder').style.display = 'none';
        const i = document.getElementById('pdf-viewer');
        i.src = url;
        i.classList.remove('hidden');
    },

    // ======================================================================
    // STATISTIK KARYA MODAL (DARK FUTURISTIC CHART.JS)
    // ======================================================================

    openStatsModal(id) {
        const rawW = appState.works.find(x => x.id === id);
        if (!rawW) return;
        const w = normalizeWork(rawW);
        this.currentChartData = w;
        this.currentChartType = 'weekly';

        document.getElementById('stats-judul').innerText = `Statistik: ${w.title}`;
        const t = new Date();
        document.getElementById('stats-date-info').innerText = "Data per: " + t.toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        document.getElementById('stats-summary-pills').innerHTML = `
            <span class="text-[11px] font-bold px-3 py-1 rounded-full bg-amber-400/15 text-amber-200 border border-amber-400/30">${formatNumberId(getWorkTotalWords(w))} total kata</span>
            <span class="text-[11px] font-bold px-3 py-1 rounded-full bg-sky-500/15 text-sky-200 border border-sky-400/30">${w.chapters.length} bagian</span>
            <span class="text-[11px] font-bold px-3 py-1 rounded-full bg-rose-500/15 text-rose-300 border border-rose-400/30">${w.likedBy.length} suka</span>
        `;

        const modal = document.getElementById('stats-modal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        this.switchChart('weekly');
    },

    switchChart(type) {
        this.currentChartType = type;
        const bWeek = document.getElementById('btn-chart-week');
        const bMonth = document.getElementById('btn-chart-month');
        if (type === 'weekly') {
            bWeek.className = 'px-4 py-1.5 rounded-full text-xs font-extrabold btn-edu-gold';
            bMonth.className = 'px-4 py-1.5 rounded-full text-xs font-bold bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10 transition';
        } else {
            bMonth.className = 'px-4 py-1.5 rounded-full text-xs font-extrabold btn-edu-gold';
            bWeek.className = 'px-4 py-1.5 rounded-full text-xs font-bold bg-white/5 text-slate-300 border border-white/10 hover:bg-white/10 transition';
        }

        const ctx = document.getElementById('statsChart').getContext('2d');
        if (typeof Chart === 'undefined') {
            this.showToast('Library Chart.js belum termuat.');
            return;
        }
        if (this.chartInstance) this.chartInstance.destroy();

        let labels = [];
        let data = [];
        const ws = this.currentChartData.wordStats || {};
        if (type === 'weekly') {
            labels = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
            data = labels.map(d => ws[d] || 0);
        } else {
            const mStats = ws.monthly || {};
            labels = Object.keys(mStats);
            data = Object.values(mStats);
            if (labels.length === 0) { labels = ["Belum ada data"]; data = [0]; }
        }

        this.chartInstance = new Chart(ctx, {
            type: 'bar',
            data: {
                labels,
                datasets: [{
                    label: 'Kata Ditulis',
                    data,
                    backgroundColor: 'rgba(245, 196, 81, 0.78)',
                    borderColor: '#f59e0b',
                    borderWidth: 1,
                    borderRadius: 8
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { display: false } },
                scales: {
                    y: { grid: { color: 'rgba(148,163,184,0.12)' }, ticks: { color: '#94a3b8' }, beginAtZero: true },
                    x: { grid: { display: false }, ticks: { color: '#cbd5e1' } }
                }
            }
        });
    },

    closeStats() {
        const modal = document.getElementById('stats-modal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    },

    // ======================================================================
    // KOMENTAR MODAL
    // ======================================================================

    replyToComment(username) {
        const input = document.getElementById('comment-input');
        input.value = `@${username} `;
        input.focus();
    },

    openCommentModal(type, id) {
        appState.activeCommentContext = { type, id };
        this.renderComments();
        const modal = document.getElementById('comment-modal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        document.body.style.overflow = 'hidden';
    },

    closeCommentModal() {
        const modal = document.getElementById('comment-modal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        document.body.style.overflow = 'auto';
        appState.activeCommentContext = { type: null, id: null };
    },

    renderComments() {
        const { type, id } = appState.activeCommentContext;
        if (!type || !id) return;
        const arr = type === 'share' ? appState.shares : appState.works;
        const item = arr.find(i => i.id === id);
        const list = document.getElementById('comment-list');
        const countBadge = document.getElementById('comment-count-badge');

        if (!item || !item.comments || item.comments.length === 0) {
            list.innerHTML = '<div class="h-full flex flex-col items-center justify-center text-slate-500 pt-10"><i class="fa-regular fa-comments text-4xl mb-3 opacity-50"></i><p class="text-xs">Jadilah yang pertama berkomentar!</p></div>';
            countBadge.innerText = '0';
            return;
        }

        countBadge.innerText = item.comments.length;
        const currentUser = appState.currentUser ? appState.currentUser.username : '';
        const isStaff = appState.isMentorOrDev(appState.currentUser);

        list.innerHTML = item.comments.map(c => {
            const uData = this.getUserDisplayData(c.authorUser, c.avatar);
            const canDel = currentUser === c.authorUser || currentUser === item.authorUser || isStaff;
            const delBtn = canDel ? `<button onclick="window.appState.deleteComment(${c.id})" class="text-[10px] text-slate-500 hover:text-rose-400 transition ml-2"><i class="fa-solid fa-trash"></i></button>` : '';
            const replyBtn = `<button onclick="window.ui.replyToComment('${escapeHtml(c.authorUser)}')" class="text-[10px] text-cyan-400 hover:text-cyan-300 transition ml-2 font-bold">Balas</button>`;
            const formattedText = escapeHtml(c.text).replace(/@([a-zA-Z0-9_.]+)/g, '<span class="text-amber-300 font-bold bg-amber-400/15 px-1.5 py-0.5 rounded mx-0.5">@$1</span>');

            return `
                <div class="flex gap-3 animate-[slideUpFade_0.25s_ease]">
                    <img src="${uData.av}" onerror="this.src='photo 1.png'"
                        class="w-9 h-9 rounded-full border border-white/15 avatar-bw ${uData.grayClass} object-cover cursor-pointer shrink-0"
                        onclick="window.ui.showAuthorProfile('${escapeHtml(c.authorUser)}')">
                    <div class="glass-subcard p-3.5 rounded-2xl rounded-tl-none w-full relative">
                        <div class="flex justify-between items-start gap-2 mb-1">
                            <div class="font-bold text-xs text-white hover:text-amber-300 cursor-pointer transition"
                                onclick="window.ui.showAuthorProfile('${escapeHtml(c.authorUser)}')">${escapeHtml(uData.displayName || c.author)}</div>
                            <div class="flex items-center shrink-0"><span class="text-[9px] text-slate-400">${escapeHtml(c.time)}</span>${replyBtn}${delBtn}</div>
                        </div>
                        <p class="text-xs text-slate-300 leading-relaxed break-words">${formattedText}</p>
                    </div>
                </div>
            `;
        }).join('');

        setTimeout(() => { list.scrollTop = list.scrollHeight; }, 10);
    },

    // ======================================================================
    // REDEEM CODE PREMIUM MODAL (IN-WEB)
    // ======================================================================

    showRedeemModal(workId, chapterIdx = 0) {
        const w = appState.works.find(x => x.id === workId);
        appState.targetRedeemWorkId = workId;
        this.pendingRedeemChapterIdx = chapterIdx;
        document.getElementById('redeem-code-input').value = '';
        if (w) {
            document.getElementById('redeem-work-title').innerText = w.title;
            document.getElementById('redeem-work-price').innerText = w.price
                ? `Akses Premium (Rp ${formatNumberId(w.price)}) • Tukarkan kode untuk membuka seluruh bab.`
                : 'Masukkan kode redeem untuk membuka seluruh bab karya premium ini.';
        }
        const modal = document.getElementById('redeem-modal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    },

    closeRedeemModal() {
        const modal = document.getElementById('redeem-modal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        appState.targetRedeemWorkId = null;
    },

    // ======================================================================
    // GENSHIN IMPACT-STYLE INTERNAL NOTIFICATION CENTER
    // ======================================================================

    toggleNotificationPanel() {
        const panel = document.getElementById('notification-panel');
        if (panel.classList.contains('hidden')) {
            panel.classList.remove('hidden');
            panel.classList.add('flex');
            document.body.style.overflow = 'hidden';
            this.renderNotificationList();
        } else {
            panel.classList.add('hidden');
            panel.classList.remove('flex');
            document.body.style.overflow = 'auto';
        }
    },

    setNotifFilter(filter) {
        this.currentNotifFilter = filter;
        ['all', 'unread', 'mentor', 'interaction'].forEach(f => {
            const btn = document.getElementById('notif-filter-' + f);
            if (!btn) return;
            btn.className = f === filter
                ? 'notif-filter-btn px-3 py-1 rounded-full text-[11px] font-bold bg-amber-400 text-slate-950 transition whitespace-nowrap'
                : 'notif-filter-btn px-3 py-1 rounded-full text-[11px] font-bold bg-white/5 text-slate-300 hover:bg-white/10 transition whitespace-nowrap';
        });
        this.renderNotificationList();
    },

    getNotifVisuals(type) {
        switch (type) {
            case 'like_work':
            case 'like_share':
                return { icon: 'fa-solid fa-heart', bg: 'bg-rose-500/20 text-rose-400 border-rose-400/35', tag: 'Like' };
            case 'comment_work':
            case 'comment_share':
                return { icon: 'fa-solid fa-comments', bg: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/35', tag: 'Komentar' };
            case 'mentor_feedback':
            case 'mentor_reply':
                return { icon: 'fa-solid fa-chalkboard-user', bg: 'bg-amber-400/20 text-amber-300 border-amber-400/40', tag: 'Pendamping' };
            default:
                return { icon: 'fa-solid fa-envelope', bg: 'bg-indigo-500/20 text-indigo-300 border-indigo-400/35', tag: 'Aktivitas' };
        }
    },

    renderNotificationList() {
        const listCont = document.getElementById('notif-list-container');
        const detailCont = document.getElementById('notif-detail-content');
        if (!listCont) return;

        this.updateNotificationBadges();

        if (!appState.currentUser) {
            listCont.innerHTML = `<div class="text-center py-12 px-4 text-xs text-slate-400">Silakan <button onclick="window.ui.toggleNotificationPanel(); window.ui.openAuth()" class="text-amber-300 font-bold underline">masuk ke akun sekolahmu</button> untuk melihat notifikasi aktivitas.</div>`;
            detailCont.innerHTML = `<div class="h-full flex flex-col items-center justify-center text-slate-500 text-center"><i class="fa-solid fa-lock text-3xl mb-3 text-amber-400/40"></i><p class="text-xs text-slate-400">Masuk untuk menerima notifikasi Like, Komentar, dan Saran Guru Pendamping.</p></div>`;
            return;
        }

        let notifs = appState.getMyNotifications();
        if (this.currentNotifFilter === 'unread') {
            notifs = notifs.filter(n => !n.isRead);
        } else if (this.currentNotifFilter === 'mentor') {
            notifs = notifs.filter(n => n.type === 'mentor_feedback' || n.type === 'mentor_reply');
        } else if (this.currentNotifFilter === 'interaction') {
            notifs = notifs.filter(n => ['like_work', 'like_share', 'comment_work', 'comment_share'].includes(n.type));
        }

        if (notifs.length === 0) {
            listCont.innerHTML = `
                <div class="text-center py-14 px-4">
                    <i class="fa-regular fa-bell-slash text-3xl text-slate-600 mb-2"></i>
                    <p class="text-xs text-slate-400">Belum ada notifikasi di kategori ini.</p>
                </div>`;
            detailCont.innerHTML = `
                <div class="h-full flex flex-col items-center justify-center text-slate-500 text-center px-6">
                    <i class="fa-regular fa-envelope-open text-4xl mb-3 text-amber-400/35"></i>
                    <p class="text-sm font-bold text-slate-300 mb-1">Kotak Surat Bersih</p>
                    <p class="text-xs text-slate-400">Setiap Like, Komentar, atau Saran dari Guru Pendamping akan otomatis muncul di sini.</p>
                </div>`;
            return;
        }

        listCont.innerHTML = notifs.map(n => {
            const vis = this.getNotifVisuals(n.type);
            const active = String(n.id) === String(this.activeNotifId);
            return `
                <div onclick="window.ui.showNotificationDetail('${n.id}')" id="notif-item-${n.id}"
                    class="notif-item ${active ? 'active' : ''} p-3 rounded-2xl flex items-start gap-3 relative">
                    <div class="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${vis.bg}">
                        <i class="${vis.icon} text-xs"></i>
                    </div>
                    <div class="min-w-0 flex-grow">
                        <div class="flex items-center justify-between gap-2 mb-0.5">
                            <span class="text-[9px] font-extrabold uppercase tracking-wider text-amber-300">${vis.tag}</span>
                            <span class="text-[9px] text-slate-400 shrink-0">${formatRelativeTime(n.createdAt)}</span>
                        </div>
                        <h4 class="font-bold text-xs ${n.isRead ? 'text-slate-300' : 'text-white'} leading-snug line-clamp-1">${escapeHtml(n.title)}</h4>
                        <p class="text-[10px] text-slate-400 truncate mt-0.5">Dari: ${escapeHtml(n.senderName)}</p>
                    </div>
                    ${!n.isRead ? '<span class="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_#f5c451] shrink-0 mt-1"></span>' : ''}
                </div>
            `;
        }).join('');

        // Buka detail otomatis jika aktif masih ada
        if (this.activeNotifId && notifs.some(x => String(x.id) === String(this.activeNotifId))) {
            this.renderNotificationDetailPane(notifs.find(x => String(x.id) === String(this.activeNotifId)));
        }
    },

    async showNotificationDetail(id) {
        this.activeNotifId = id;
        await appState.markNotificationRead(id);
        this.renderNotificationList();
        const n = appState.notifications.find(x => String(x.id) === String(id));
        if (n) this.renderNotificationDetailPane(n);
    },

    renderNotificationDetailPane(n) {
        const detailCont = document.getElementById('notif-detail-content');
        if (!detailCont || !n) return;
        const vis = this.getNotifVisuals(n.type);

        let ctaHtml = '';
        if (n.type === 'mentor_feedback' || n.type === 'mentor_reply') {
            ctaHtml = `<button onclick="window.ui.toggleNotificationPanel(); window.ui.openLogbookForWork(${n.targetId})" class="btn-edu-gold px-5 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-2"><i class="fa-solid fa-book-journal-whills"></i> Buka Logbook &amp; Balas Saran</button>`;
        } else if (n.type === 'like_work' || n.type === 'comment_work') {
            ctaHtml = `<button onclick="window.ui.toggleNotificationPanel(); window.ui.openNovelDetail(${n.targetId})" class="btn-edu-gold px-5 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-2"><i class="fa-solid fa-book-open"></i> Lihat Detail Novel</button>`;
        } else {
            ctaHtml = `<button onclick="window.ui.toggleNotificationPanel(); window.ui.navigate('beranda')" class="btn-edu-gold px-5 py-2.5 rounded-xl font-extrabold text-xs flex items-center gap-2"><i class="fa-solid fa-house"></i> Buka Beranda Feed</button>`;
        }

        detailCont.innerHTML = `
            <div class="space-y-5">
                <div class="flex flex-wrap justify-between items-start gap-3 pb-4 border-b border-amber-400/20">
                    <div class="flex items-start gap-3">
                        <div class="w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${vis.bg}">
                            <i class="${vis.icon} text-base"></i>
                        </div>
                        <div>
                            <span class="text-[10px] font-extrabold uppercase tracking-widest text-amber-300">${vis.tag}</span>
                            <h2 class="text-lg md:text-xl font-extrabold text-white tracking-tight leading-snug mt-0.5">${escapeHtml(n.title)}</h2>
                            <p class="text-xs text-slate-400 mt-1"><i class="fa-solid fa-user-circle text-cyan-400 mr-1"></i>Dari: <b class="text-slate-200">${escapeHtml(n.senderName)}</b> (@${escapeHtml(n.senderUser)})</p>
                        </div>
                    </div>
                    <span class="text-[11px] text-amber-300 bg-amber-400/10 border border-amber-400/25 px-3 py-1 rounded-full font-bold">${formatRelativeTime(n.createdAt)}</span>
                </div>

                <div class="text-slate-200 leading-relaxed text-xs md:text-sm bg-slate-950/55 p-5 rounded-2xl border border-white/10">
                    ${n.message}
                </div>
            </div>

            <div class="mt-6 pt-4 border-t border-white/10 flex justify-between items-center gap-3">
                <span class="text-[11px] text-emerald-400 font-semibold"><i class="fa-solid fa-check-double mr-1"></i>Sudah dibaca</span>
                ${ctaHtml}
            </div>
        `;
    },

    // ======================================================================
    // AKSARA AI CHATBOT WIDGET
    // ======================================================================

    toggleChatbot() {
        const panel = document.getElementById('chatbot-panel');
        const btn = document.getElementById('chatbot-toggle-btn');
        if (panel.classList.contains('hidden')) {
            panel.classList.remove('hidden');
            panel.classList.add('flex');
            btn.classList.add('opacity-60');
            const msgCont = document.getElementById('chatbot-messages');
            msgCont.scrollTop = msgCont.scrollHeight;
            const inp = document.getElementById('chatbot-input');
            if (inp) setTimeout(() => inp.focus(), 60);
        } else {
            panel.classList.add('hidden');
            panel.classList.remove('flex');
            btn.classList.remove('opacity-60');
        }
    },

    appendChatMessage(htmlText, sender) {
        const msgCont = document.getElementById('chatbot-messages');
        if (!msgCont) return;
        const isBot = sender === 'bot';
        msgCont.insertAdjacentHTML('beforeend', isBot ? `
            <div class="flex items-start gap-2.5 max-w-[90%]">
                <div class="w-7 h-7 bg-slate-800 border border-amber-400/30 text-amber-300 rounded-full flex items-center justify-center shrink-0 text-[10px]"><i class="fa-solid fa-feather-pointed"></i></div>
                <div class="bg-slate-800/85 border border-slate-700/70 p-3 rounded-2xl rounded-tl-none text-xs text-slate-200 leading-relaxed">${htmlText}</div>
            </div>
        ` : `
            <div class="flex items-start justify-end">
                <div class="bg-amber-500/15 border border-amber-400/35 p-3 rounded-2xl rounded-tr-none text-xs text-amber-50 leading-relaxed max-w-[85%]">${htmlText}</div>
            </div>
        `);
        msgCont.scrollTop = msgCont.scrollHeight;
    },

    showChatbotTyping() {
        const msgCont = document.getElementById('chatbot-messages');
        if (!msgCont) return;
        this.removeChatbotTyping();
        msgCont.insertAdjacentHTML('beforeend', `
            <div id="chatbot-typing" data-chatbot-typing="true" class="flex items-center gap-2.5 max-w-[90%]">
                <div class="w-7 h-7 bg-slate-800 border border-amber-400/30 text-amber-300 rounded-full flex items-center justify-center shrink-0 text-[10px]"><i class="fa-solid fa-feather-pointed"></i></div>
                <div class="bg-slate-800/85 border border-slate-700/70 px-3.5 py-2.5 rounded-2xl rounded-tl-none flex items-center gap-2 text-[11px] text-slate-300">
                    <span>Aksara AI sedang mengetik...</span>
                    <span class="flex gap-1 items-center">
                        <span class="w-1.5 h-1.5 bg-amber-400 rounded-full animate-bounce"></span>
                        <span class="w-1.5 h-1.5 bg-amber-300 rounded-full animate-bounce" style="animation-delay:0.12s"></span>
                        <span class="w-1.5 h-1.5 bg-sky-400 rounded-full animate-bounce" style="animation-delay:0.24s"></span>
                    </span>
                </div>
            </div>
        `);
        msgCont.scrollTop = msgCont.scrollHeight;
    },

    removeChatbotTyping() {
        document.querySelectorAll('#chatbot-typing, [data-chatbot-typing]').forEach(el => el.remove());
    }
};

// Expose globally
window.appState = appState;
window.ui = ui;

// Safe Layered Boot
const bootSystem = () => {
    try {
        appState.init();
    } catch (error) {
        console.error("Error saat boot, mereset sesi:", error);
        localStorage.removeItem('aksara_session_v28');
        localStorage.removeItem('aksara_session_v27');
        appState.currentUser = null;
        appState.init();
    }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootSystem);
} else {
    bootSystem();
}
