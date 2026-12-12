/**
 * ==========================================================================
 * 👁️ ماژول مراقب هوشمند مطالعه (ProctorModule v2.1) - قطب‌نمای راهینو
 * ==========================================================================
 * اصلاحات نسخه ۲.۱:
 * - دسترسی صحیح به UI / Router / AppState / supabaseClient تعریف‌شده با const در core.js
 * - رفع مشکل تغییر تم در PWA و سافاری + دکمه بستن روی بنر توصیه حالت تیره
 * - باز کردن فوری دوربین داخل کلیک کاربر (قبل از دانلود مدل‌ها) + Fallback منعطف getUserMedia
 * - باز کردن قفل صوتی Web Audio در سافاری iOS + دکمه تست صدا
 * - رفع صفحه سیاه دوربین پس از بازگشت به سافاری (visibilitychange + pageshow + watchdog)
 * - ثبت اخطار خروج از صفحه پس از ۵ ثانیه (تایمر همچنان تا ۶۰ ثانیه قطع نمی‌شود)
 * - بهبود تشخیص روی موبایل (آستانه صورت 0.4، شمارنده تدریجی گوشی، فیلتر مساحت کتاب/دفتر)
 * - فرمول جدید امتیاز تمرکز: رشد تدریجی با مطالعه مفید + کاهش ۰.۵٪ سقف به ازای هر خطا
 * - ذخیره محلی تاریخچه جلسات در localStorage + تابع آماده اتصال آینده به Supabase
 */
const ProctorModule = (() => {
    const VISION_BUNDLE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
    const VISION_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
    const FACE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
    const OBJECT_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

    const HISTORY_STORAGE_KEY = "qotbnama_proctor_history_v1";

    // تنظیمات بهینه‌سازی و فیلترها
    const FACE_INTERVAL_MS = 400;          // تشخیص صورت هر ۴۰۰ms
    const PHONE_INTERVAL_MS = 1200;        // تشخیص گوشی هر ۱۲۰۰ms
    const FACE_MIN_CONFIDENCE = 0.4;       // انعطاف بیشتر برای زاویه گوشی روی میز
    const PHONE_MIN_SCORE = 0.58;          // متعادل برای دوربین موبایل + فیلتر مساحت
    const PHONE_MIN_AREA_RATIO = 0.015;    // حذف نویز خیلی ریز
    const PHONE_MAX_AREA_RATIO = 0.35;     // حذف کتاب و دفتر
    const PHONE_PERSISTENCE_TARGET = 3;    // ۳ چرخه متوالی (با کاهش تدریجی در خطاهای تک‌فریمی)
    const ERROR_PAUSE_THRESHOLD_SEC = 60;  // قطع تایمر مطالعه مفید پس از ۶۰ ثانیه خطای پیوسته
    const SHORT_LEAVE_LOG_SEC = 5;         // ثبت اخطار خروج از صفحه پس از ۵ ثانیه (بدون قطع تایمر زیر ۶۰ ثانیه)

    const VIOLATION_META = {
        phone: {
            title: "استفاده از گوشی موبایل",
            desc: "گوشی موبایل به‌صورت پیوسته در کادر دیده شد. لطفاً آن را کنار بگذارید.",
            badge: "گوشی موبایل",
            badgeClass: "sp-badge-danger",
            urgent: true
        },
        absence: {
            title: "خروج بدون اجازه از کادر",
            desc: "صورت شما در تصویر نیست. برای ترک میز از دکمه استراحت استفاده کنید.",
            badge: "خروج از کادر",
            badgeClass: "sp-badge-danger",
            urgent: true
        },
        lookAway: {
            title: "حواس‌پرتی و نگاه به اطراف",
            desc: "سر شما بیش از حد مجاز از مسیر مطالعه منحرف شده است.",
            badge: "نگاه به اطراف",
            badgeClass: "sp-badge-warn",
            urgent: false
        },
        drowsy: {
            title: "هشدار خواب‌آلودگی",
            desc: "چشم‌های شما بسته مانده است. کمی استراحت کنید یا آب بنوشید.",
            badge: "خواب‌آلودگی",
            badgeClass: "sp-badge-warn",
            urgent: true
        },
        multiFace: {
            title: "حضور نفر اضافه در کادر",
            desc: "بیش از یک نفر در کادر دوربین شناسایی شده است.",
            badge: "نفر اضافه",
            badgeClass: "sp-badge-indigo",
            urgent: false
        },
        screenLock: {
            title: "خروج از صفحه یا قفل شدن گوشی",
            desc: "خروج از برنامه یا قفل شدن صفحه ثبت شد.",
            badge: "خروج از صفحه",
            badgeClass: "sp-badge-warn",
            urgent: false
        }
    };

    // دسترسی ایمن به ماژول‌های const تعریف‌شده در core.js
    const getUI = () => (typeof UI !== "undefined" ? UI : window.UI);
    const getRouter = () => (typeof Router !== "undefined" ? Router : window.Router);
    const getAppState = () => (typeof AppState !== "undefined" ? AppState : window.AppState);
    const getSupabase = () => (typeof supabaseClient !== "undefined" ? supabaseClient : window.supabaseClient);

    const el = (id) => document.getElementById(id);

    const state = {
        initializedEvents: false,
        running: false,
        loading: false,
        modelsReady: false,
        facingMode: "user",
        stream: null,
        detectTimerId: null,
        sessionIntervalId: null,
        breakIntervalId: null,
        resumeWatchdogId: null,

        faceLandmarker: null,
        objectDetector: null,
        activeDelegate: "480×360",
        lastTimestampMs: 0,
        lastFaceDetectMs: 0,
        lastPhoneDetectMs: 0,

        cachedFaceBoxes: [],
        cachedPhoneBoxes: [],
        phoneStreak: 0,

        rules: {
            phone: true,
            absence: true,
            lookAway: true,
            drowsy: true,
            multiFace: true,
            sound: true
        },
        graceSeconds: 3,

        onBreak: false,
        breakRemainingSec: 0,
        isPageHidden: false,
        hiddenSinceMs: null,

        sessionStartedAt: null,
        focusedSeconds: 0,
        distractedSeconds: 0,
        continuousErrorSeconds: 0,
        lastTickWallMs: null,

        // امتیاز تمرکز پویا (برگشت تدریجی تا سقف کاهشی ۰.۵٪ به ازای هر خطا)
        focusScore: 100,
        violations: [],

        condStart: {
            absence: null,
            lookAway: null,
            drowsy: null,
            multiFace: null
        },
        loggedActive: {
            phone: false,
            absence: false,
            lookAway: false,
            drowsy: false,
            multiFace: false
        },
        activeViolationKey: null,
        lastBeepMs: 0,
        audioCtx: null
    };

    function refreshIcons() {
        const ui = getUI();
        if (ui && typeof ui.refreshIcons === "function") {
            ui.refreshIcons();
        } else if (window.lucide && typeof window.lucide.createIcons === "function") {
            window.lucide.createIcons();
        }
    }

    function notify(msg, type = "info") {
        const ui = getUI();
        if (ui && typeof ui.showToast === "function") {
            ui.showToast(msg, type);
        }
    }

    // =========================================================================
    // 🎨 ورود به صفحه و مدیریت تم (رفع کامل باگ PWA و سافاری)
    // =========================================================================
    function open() {
        bindGlobalListeners();

        const router = getRouter();
        if (router && typeof router.openSubPage === "function") {
            router.openSubPage("smart-proctor");
        }
        const target = el("view-smart-proctor");
        if (target && !target.classList.contains("active")) {
            document.querySelectorAll("#shell-app .spa-view").forEach((v) => v.classList.remove("active"));
            target.classList.add("active");
        }

        // باز شدن پیش‌فرض با تم تیره
        setLocalTheme("dark", false);
        updateSessionUI();
        renderViolationLog();
        renderLocalHistory();
        refreshIcons();
    }

    function closeAndReturn() {
        if (state.running) {
            stopCamera(true);
        }
        const router = getRouter();
        if (router && typeof router.switchMainTab === "function") {
            router.switchMainTab("tools");
        }
    }

    function setLocalTheme(theme, showWarn = true) {
        const isDark = theme !== "light";
        const ui = getUI();

        if (ui && typeof ui.setTheme === "function") {
            ui.setTheme(isDark ? "dark" : "light");
        }

        // تضمین هماهنگی هم‌زمان html و body در سافاری و PWA
        if (isDark) {
            document.documentElement.setAttribute("data-theme", "dark");
            document.body.setAttribute("data-theme", "dark");
        } else {
            document.documentElement.removeAttribute("data-theme");
            document.body.removeAttribute("data-theme");
        }

        const btnDark = el("spBtnThemeDark");
        const btnLight = el("spBtnThemeLight");
        const warnBanner = el("spLightThemeWarning");

        if (btnDark) btnDark.classList.toggle("active", isDark);
        if (btnLight) btnLight.classList.toggle("active", !isDark);
        if (warnBanner) {
            warnBanner.style.display = (!isDark && showWarn) ? "flex" : "none";
        }
        refreshIcons();
    }

    function dismissLightWarning() {
        const warnBanner = el("spLightThemeWarning");
        if (warnBanner) warnBanner.style.display = "none";
    }

    function showAlert(msg, techDetail = "") {
        const banner = el("spAlertBanner");
        const txt = el("spAlertText");
        const tech = el("spAlertTech");
        if (txt) txt.textContent = msg;
        if (tech) {
            if (techDetail) {
                tech.textContent = techDetail;
                tech.style.display = "block";
            } else {
                tech.style.display = "none";
            }
        }
        if (banner) banner.style.display = "flex";
    }

    function hideAlert() {
        const banner = el("spAlertBanner");
        if (banner) banner.style.display = "none";
    }

    // =========================================================================
    // 🔊 قفل‌گشایی صوتی مخصوص سافاری iOS + بوق هشدار و تست صدا
    // =========================================================================
    function unlockAudioOnGesture(playSoftStartChime = false) {
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            if (!state.audioCtx) {
                state.audioCtx = new Ctx();
            }
            if (state.audioCtx.state === "suspended") {
                state.audioCtx.resume().catch(() => {});
            }

            // اجرای هم‌زمان یک بافر کوتاه درون کلیک کاربر برای باز شدن قفل صوتی iOS Safari
            const buffer = state.audioCtx.createBuffer(1, 1, 22050);
            const src = state.audioCtx.createBufferSource();
            src.buffer = buffer;
            src.connect(state.audioCtx.destination);
            src.start(0);

            if (playSoftStartChime && state.rules.sound) {
                playSingleTone(520, 0, 0.08, 0.06, "sine");
            }
        } catch (_) {}
    }

    function playSingleTone(freq, offset, dur, volume = 0.14, type = "sine") {
        if (!state.audioCtx) return;
        const now = state.audioCtx.currentTime + offset;
        const osc = state.audioCtx.createOscillator();
        const gain = state.audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        osc.connect(gain);
        gain.connect(state.audioCtx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.02);
    }

    function playWarningBeep(urgent = false) {
        if (!state.rules.sound) return;
        const now = performance.now();
        if (now - state.lastBeepMs < 2600) return;
        state.lastBeepMs = now;

        try {
            if (navigator.vibrate) {
                navigator.vibrate(urgent ? [150, 70, 150] : [100]);
            }
            if (!state.audioCtx) unlockAudioOnGesture(false);
            if (state.audioCtx && state.audioCtx.state === "suspended") {
                state.audioCtx.resume().catch(() => {});
            }
            playSingleTone(urgent ? 880 : 640, 0, 0.16, 0.16, urgent ? "sawtooth" : "sine");
            playSingleTone(urgent ? 700 : 520, 0.19, 0.18, 0.16, urgent ? "sawtooth" : "sine");
        } catch (_) {}
    }

    function testSound() {
        unlockAudioOnGesture(false);
        state.lastBeepMs = 0;
        const prev = state.rules.sound;
        state.rules.sound = true;
        playWarningBeep(false);
        state.rules.sound = prev;
        notify("صدای هشدار پخش شد (در آیفون از غیرفعال بودن کلید سایلنت مطمئن شوید).", "info");
    }

    // =========================================================================
    // 📷 اتصال فوری و منعطف به دوربین (رفع خطای PWA و کروم موبایل)
    // =========================================================================
    async function acquireVideoStream() {
        const video = el("spVideo");
        const canvas = el("spCanvas");

        if (state.stream) {
            state.stream.getTracks().forEach((t) => t.stop());
            state.stream = null;
        }

        // زنجیره منعطف برای جلوگیری از OverconstrainedError روی گوشی‌ها
        const attempts = [
            { video: { facingMode: state.facingMode, width: { ideal: 480 }, height: { ideal: 360 } }, audio: false },
            { video: { facingMode: state.facingMode }, audio: false },
            { video: true, audio: false }
        ];

        let stream = null;
        let lastErr = null;
        for (const constraints of attempts) {
            try {
                stream = await navigator.mediaDevices.getUserMedia(constraints);
                break;
            } catch (e) {
                lastErr = e;
                if (e && (e.name === "NotAllowedError" || e.name === "PermissionDeniedError")) {
                    throw e;
                }
            }
        }

        if (!stream) throw lastErr || new Error("CameraUnavailable");

        state.stream = stream;
        video.srcObject = stream;
        video.setAttribute("playsinline", "");
        video.setAttribute("webkit-playsinline", "");
        video.muted = true;
        await video.play();

        canvas.width = video.videoWidth || 480;
        canvas.height = video.videoHeight || 360;
        video.classList.add("sp-active");
        video.classList.toggle("sp-mirror", state.facingMode === "user");
        el("spReconnectOverlay").style.display = "none";
    }

    async function initModels() {
        if (state.faceLandmarker && state.objectDetector) {
            state.modelsReady = true;
            return;
        }

        const pill = el("spModelLoadingPill");
        const txt = el("spLoadingText");
        if (pill) pill.style.display = "inline-flex";
        if (txt) txt.textContent = "در حال بارگذاری کتابخانه MediaPipe...";

        const visionModule = await import(VISION_BUNDLE_URL);
        const { FilesetResolver, FaceLandmarker, ObjectDetector } = visionModule;

        if (txt) txt.textContent = "در حال آماده‌سازی موتور پردازش...";
        const resolver = await FilesetResolver.forVisionTasks(VISION_WASM_URL);

        const buildTasks = async (delegate) => {
            if (txt) txt.textContent = "بارگذاری مدل تشخیص صورت...";
            const face = await FaceLandmarker.createFromOptions(resolver, {
                baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
                runningMode: "VIDEO",
                numFaces: 2,
                outputFaceBlendshapes: true,
                minFaceDetectionConfidence: FACE_MIN_CONFIDENCE,
                minFacePresenceConfidence: FACE_MIN_CONFIDENCE,
                minTrackingConfidence: FACE_MIN_CONFIDENCE
            });

            if (txt) txt.textContent = "بارگذاری مدل تشخیص گوشی...";
            const obj = await ObjectDetector.createFromOptions(resolver, {
                baseOptions: { modelAssetPath: OBJECT_MODEL_URL, delegate },
                runningMode: "VIDEO",
                scoreThreshold: PHONE_MIN_SCORE,
                maxResults: 3,
                categoryAllowlist: ["cell phone"]
            });

            return { face, obj };
        };

        try {
            const tasks = await buildTasks("GPU");
            state.faceLandmarker = tasks.face;
            state.objectDetector = tasks.obj;
            state.activeDelegate = "GPU · 480×360";
        } catch (_) {
            const tasks = await buildTasks("CPU");
            state.faceLandmarker = tasks.face;
            state.objectDetector = tasks.obj;
            state.activeDelegate = "CPU · 480×360";
        }

        state.modelsReady = true;
        if (pill) pill.style.display = "none";
        const delEl = el("spDelegateLabel");
        if (delEl) delEl.textContent = state.activeDelegate;
    }

    async function startCamera() {
        if (state.loading || state.running) return;
        hideAlert();

        // ۱. باز کردن فوری قفل صدا درون کلیک کاربر
        unlockAudioOnGesture(true);

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            showAlert(
                "مرورگر یا حالت وب‌اپ فعلی اجازه دسترسی به دوربین (getUserMedia) نمی‌دهد. لطفاً صفحه را در محیط امن HTTPS و مرورگر اصلی باز کنید.",
                "navigator.mediaDevices unavailable"
            );
            return;
        }

        state.loading = true;
        el("spIdleOverlay").style.display = "none";
        el("spReconnectOverlay").style.display = "none";
        el("spToggleCamBtn").disabled = true;
        el("spStatusLabel").textContent = "در حال اتصال دوربین...";

        try {
            // ۲. اول درخواست دوربین (درون همان Gesture کلیک) تا در PWA و کروم موبایل بلاک نشود
            await acquireVideoStream();

            el("spLiveHud").style.display = "flex";
            state.running = true;
            if (!state.sessionStartedAt) {
                state.sessionStartedAt = new Date().toISOString();
            }
            state.lastFaceDetectMs = 0;
            state.lastPhoneDetectMs = 0;
            state.phoneStreak = 0;
            state.cachedFaceBoxes = [];
            state.cachedPhoneBoxes = [];
            resetConditionTimers();

            const btn = el("spToggleCamBtn");
            btn.classList.add("sp-btn-stop");
            el("spToggleCamLabel").textContent = "پایان و توقف";
            el("spBreakBtn").disabled = false;
            el("spSwitchCamBtn").disabled = false;
            el("spStatusLabel").textContent = "آماده‌سازی مدل‌ها...";
            el("spTimerSub").textContent = "در حال شمارش";

            startSessionTimer();

            // ۳. بارگذاری مدل‌ها هم‌زمان با نمایش زنده دوربین
            await initModels();

            if (state.running) {
                el("spStatusLabel").textContent = "متمرکز بر مطالعه";
                startDetectionLoop();
            }
            refreshIcons();
        } catch (err) {
            const tech = err ? `${err.name || "Error"}: ${err.message || ""}` : "UnknownError";
            stopCamera(false);
            if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
                showAlert("دسترسی به دوربین رد شد. از تنظیمات مرورگر یا گوشی اجازه Camera را فعال کنید.", tech);
            } else if (err && err.name === "NotFoundError") {
                showAlert("هیچ دوربینی روی این دستگاه پیدا نشد.", tech);
            } else {
                showAlert("خطا در اتصال به دوربین یا بارگذاری مدل‌ها. لطفاً اتصال اینترنت و دسترسی دوربین را بررسی کنید.", tech);
            }
        } finally {
            state.loading = false;
            el("spToggleCamBtn").disabled = false;
        }
    }

    async function reconnectCamera() {
        if (!state.running) return;
        unlockAudioOnGesture(false);
        try {
            await acquireVideoStream();
            if (state.modelsReady) startDetectionLoop();
            el("spStatusLabel").textContent = "متمرکز بر مطالعه";
        } catch (err) {
            showAlert("اتصال مجدد دوربین ناموفق بود. لطفاً یک‌بار توقف و شروع مجدد بزنید.", `${err?.name || ""}: ${err?.message || ""}`);
        }
    }

    function stopCamera(autoSaveLocal = true) {
        const hadData = state.running && (state.focusedSeconds >= 10 || state.violations.length > 0);

        state.running = false;
        stopDetectionLoop();
        stopSessionTimer();
        clearTimeout(state.resumeWatchdogId);
        endBreak();
        resetConditionTimers();

        if (state.stream) {
            state.stream.getTracks().forEach((t) => t.stop());
            state.stream = null;
        }

        const video = el("spVideo");
        const canvas = el("spCanvas");
        if (video) {
            video.srcObject = null;
            video.classList.remove("sp-active");
        }
        if (canvas) {
            canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
        }

        el("spModelLoadingPill").style.display = "none";
        el("spReconnectOverlay").style.display = "none";
        el("spLiveHud").style.display = "none";
        el("spHudPhonePill").style.display = "none";
        el("spHudErrorCountdown").style.display = "none";
        el("spIdleOverlay").style.display = "flex";

        const btn = el("spToggleCamBtn");
        btn.classList.remove("sp-btn-stop");
        el("spToggleCamLabel").textContent = "شروع مراقبت";
        el("spBreakBtn").disabled = true;
        el("spSwitchCamBtn").disabled = true;
        el("spStatusLabel").textContent = "متوقف شده";
        el("spTimerSub").textContent = "متوقف";
        el("spHudFaces").textContent = "0";

        if (autoSaveLocal && hadData) {
            saveSessionLocally("session_end");
        }
    }

    function toggleCamera() {
        if (state.running) stopCamera(true);
        else startCamera();
    }

    async function switchCamera() {
        if (!state.running) return;
        state.facingMode = state.facingMode === "user" ? "environment" : "user";
        try {
            await acquireVideoStream();
        } catch (err) {
            showAlert("امکان تغییر دوربین در این دستگاه وجود نداشت.", `${err?.name || ""}`);
        }
    }

    // =========================================================================
    // ⚡ حلقه پردازش کم‌مصرف (Face: 400ms | Phone: 1200ms)
    // =========================================================================
    function startDetectionLoop() {
        stopDetectionLoop();
        state.detectTimerId = setInterval(runDetectionCycle, FACE_INTERVAL_MS);
    }

    function stopDetectionLoop() {
        if (state.detectTimerId) {
            clearInterval(state.detectTimerId);
            state.detectTimerId = null;
        }
    }

    function runDetectionCycle() {
        if (!state.running || state.onBreak || state.isPageHidden || !state.modelsReady) return;

        const video = el("spVideo");
        const canvas = el("spCanvas");
        if (!video || video.readyState < 2 || !video.videoWidth) return;

        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
        }

        const nowMs = Math.max(Math.floor(performance.now()), state.lastTimestampMs + 1);
        state.lastTimestampMs = nowMs;

        // ۱. تشخیص صورت هر ۴۰۰ms
        let faceCount = 0;
        let lookingAway = false;
        let drowsy = false;

        if (state.faceLandmarker && (nowMs - state.lastFaceDetectMs >= FACE_INTERVAL_MS - 20)) {
            state.lastFaceDetectMs = nowMs;
            try {
                const faceRes = state.faceLandmarker.detectForVideo(video, nowMs);
                const parsed = parseFaceResult(faceRes, canvas.width, canvas.height);
                faceCount = parsed.faceCount;
                lookingAway = parsed.lookingAway;
                drowsy = parsed.drowsy;
                state.cachedFaceBoxes = parsed.boxes;
            } catch (_) {}
        } else {
            faceCount = state.cachedFaceBoxes.length;
        }

        // ۲. تشخیص گوشی هر ۱۲۰۰ms با فیلتر سه‌لایه و شمارنده تدریجی (مناسب موبایل)
        if (state.rules.phone && state.objectDetector && (nowMs - state.lastPhoneDetectMs >= PHONE_INTERVAL_MS - 30)) {
            state.lastPhoneDetectMs = nowMs;
            try {
                const objRes = state.objectDetector.detectForVideo(video, nowMs);
                const validPhones = filterPhoneDetections(objRes?.detections || [], canvas.width, canvas.height);

                if (validPhones.length > 0) {
                    state.phoneStreak = Math.min(PHONE_PERSISTENCE_TARGET + 1, state.phoneStreak + 1);
                    state.cachedPhoneBoxes = validPhones;
                } else {
                    // کاهش تدریجی (به‌جای صفر شدن ناگهانی با یک فریم لرزش روی موبایل)
                    state.phoneStreak = Math.max(0, state.phoneStreak - 1);
                    if (state.phoneStreak === 0) state.cachedPhoneBoxes = [];
                }
            } catch (_) {
                state.phoneStreak = Math.max(0, state.phoneStreak - 1);
            }
        } else if (!state.rules.phone) {
            state.phoneStreak = 0;
            state.cachedPhoneBoxes = [];
        }

        const phoneConfirmed = state.rules.phone && state.phoneStreak >= PHONE_PERSISTENCE_TARGET;

        renderLightweightOverlay(canvas, state.cachedFaceBoxes, phoneConfirmed ? state.cachedPhoneBoxes : []);

        el("spHudFaces").textContent = String(faceCount);
        el("spHudPhonePill").style.display = phoneConfirmed ? "inline-flex" : "none";

        evaluateProctorRules(nowMs, {
            faceCount,
            lookingAway,
            drowsy,
            phoneConfirmed
        });
    }

    function filterPhoneDetections(detections, frameW, frameH) {
        const frameArea = frameW * frameH;
        if (!frameArea) return [];

        const valid = [];
        for (let i = 0; i < detections.length; i++) {
            const det = detections[i];
            const cat = (det.categories || []).find((c) => c.categoryName === "cell phone");
            if (!cat || cat.score < PHONE_MIN_SCORE) continue;

            const box = det.boundingBox;
            if (!box || box.width <= 0 || box.height <= 0) continue;

            const areaRatio = (box.width * box.height) / frameArea;
            if (areaRatio > PHONE_MAX_AREA_RATIO || areaRatio < PHONE_MIN_AREA_RATIO) continue;

            valid.push({
                originX: box.originX,
                originY: box.originY,
                width: box.width,
                height: box.height
            });
        }
        return valid;
    }

    function parseFaceResult(faceRes, frameW, frameH) {
        const faces = faceRes?.faceLandmarks || [];
        const blendshapes = faceRes?.faceBlendshapes || [];
        const isMirrored = state.facingMode === "user";
        const boxes = [];

        let lookingAway = false;
        let drowsy = false;

        for (let f = 0; f < faces.length; f++) {
            const lm = faces[f];
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (let i = 0; i < lm.length; i += 4) {
                const px = (isMirrored ? 1 - lm[i].x : lm[i].x) * frameW;
                const py = lm[i].y * frameH;
                if (px < minX) minX = px;
                if (py < minY) minY = py;
                if (px > maxX) maxX = px;
                if (py > maxY) maxY = py;
            }
            boxes.push({
                x: Math.max(4, minX - 8),
                y: Math.max(4, minY - 8),
                w: Math.min(frameW - 8, (maxX - minX) + 16),
                h: Math.min(frameH - 8, (maxY - minY) + 16),
                isExtra: f > 0
            });
        }

        if (faces.length > 0) {
            const lm = faces[0];
            const nose = lm[1];
            const leftEdge = lm[234];
            const rightEdge = lm[454];
            if (nose && leftEdge && rightEdge) {
                const faceW = Math.abs(rightEdge.x - leftEdge.x);
                if (faceW > 0.04) {
                    const centerX = (leftEdge.x + rightEdge.x) / 2;
                    if (Math.abs(nose.x - centerX) / faceW > 0.26) {
                        lookingAway = true;
                    }
                }
            }

            // آستانه بالاتر (0.66) تا نگاه به پایین روی کتاب به اشتباه خواب‌آلودگی ثبت نشود
            const cats = blendshapes[0]?.categories || [];
            let blinkL = 0, blinkR = 0;
            for (let i = 0; i < cats.length; i++) {
                if (cats[i].categoryName === "eyeBlinkLeft") blinkL = cats[i].score;
                if (cats[i].categoryName === "eyeBlinkRight") blinkR = cats[i].score;
            }
            if (blinkL > 0.66 && blinkR > 0.66) {
                drowsy = true;
            }
        }

        return { faceCount: faces.length, lookingAway, drowsy, boxes };
    }

    function renderLightweightOverlay(canvas, faceBoxes, phoneBoxes) {
        const ctx = canvas.getContext("2d");
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const isMirrored = state.facingMode === "user";
        for (let i = 0; i < faceBoxes.length; i++) {
            const b = faceBoxes[i];
            const color = (b.isExtra && state.rules.multiFace) ? "#ef4444" : "#77bba9";
            drawCornerBox(ctx, b.x, b.y, b.w, b.h, color);
        }
        for (let i = 0; i < phoneBoxes.length; i++) {
            const p = phoneBoxes[i];
            const x = isMirrored ? Math.max(4, canvas.width - (p.originX + p.width)) : p.originX;
            drawCornerBox(ctx, x, p.originY, p.width, p.height, "#ef4444");
        }
    }

    function drawCornerBox(ctx, x, y, w, h, color) {
        const c = Math.max(10, Math.min(22, Math.min(w, h) * 0.22));
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, y + c); ctx.lineTo(x, y); ctx.lineTo(x + c, y);
        ctx.moveTo(x + w - c, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + c);
        ctx.moveTo(x, y + h - c); ctx.lineTo(x, y + h); ctx.lineTo(x + c, y + h);
        ctx.moveTo(x + w - c, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - c);
        ctx.stroke();
        ctx.restore();
    }

    // =========================================================================
    // 🚨 ارزیابی قوانین + تایمر ۶۰ ثانیه‌ای + امتیاز تمرکز با سقف کاهشی ۰.۵٪
    // =========================================================================
    function getMaxFocusCeiling() {
        return Math.max(0, 100 - state.violations.length * 0.5);
    }

    function evaluateProctorRules(nowMs, metrics) {
        const graceMs = state.graceSeconds * 1000;
        let triggeredKey = null;

        if (metrics.phoneConfirmed) {
            if (!state.loggedActive.phone) {
                state.loggedActive.phone = true;
                recordViolation("phone", VIOLATION_META.phone.title);
            }
            triggeredKey = "phone";
        } else {
            state.loggedActive.phone = false;
        }

        const timedChecks = [
            { key: "absence", active: state.rules.absence && metrics.faceCount === 0 },
            { key: "drowsy", active: state.rules.drowsy && metrics.drowsy },
            { key: "multiFace", active: state.rules.multiFace && metrics.faceCount > 1 },
            { key: "lookAway", active: state.rules.lookAway && metrics.lookingAway }
        ];

        for (const item of timedChecks) {
            if (item.active) {
                if (state.condStart[item.key] === null) state.condStart[item.key] = nowMs;
                if (nowMs - state.condStart[item.key] >= graceMs) {
                    if (!state.loggedActive[item.key]) {
                        state.loggedActive[item.key] = true;
                        recordViolation(item.key, VIOLATION_META[item.key].title);
                    }
                    if (!triggeredKey) triggeredKey = item.key;
                }
            } else {
                state.condStart[item.key] = null;
                state.loggedActive[item.key] = false;
            }
        }

        if (triggeredKey) {
            state.activeViolationKey = triggeredKey;
            const meta = VIOLATION_META[triggeredKey];
            el("spViolationTitle").textContent = meta.title;
            el("spViolationDesc").textContent = meta.desc;
            el("spViolationSecChip").textContent = `${state.continuousErrorSeconds}s`;
            el("spViolationBanner").style.display = "flex";
            el("spViewportFrame").classList.add("sp-alarm-active");
            el("spStatusLabel").textContent = meta.badge;
            playWarningBeep(meta.urgent);
        } else {
            clearViolationUI();
            el("spStatusLabel").textContent = "متمرکز بر مطالعه";
        }
    }

    function clearViolationUI() {
        state.activeViolationKey = null;
        if (el("spViolationBanner")) el("spViolationBanner").style.display = "none";
        if (el("spViewportFrame")) el("spViewportFrame").classList.remove("sp-alarm-active");
        if (el("spHudErrorCountdown")) el("spHudErrorCountdown").style.display = "none";
    }

    function resetConditionTimers() {
        Object.keys(state.condStart).forEach((k) => {
            state.condStart[k] = null;
            state.loggedActive[k] = false;
        });
        state.loggedActive.phone = false;
        state.continuousErrorSeconds = 0;
        clearViolationUI();
    }

    function startSessionTimer() {
        stopSessionTimer();
        state.lastTickWallMs = Date.now();
        state.sessionIntervalId = setInterval(() => {
            if (!state.running || state.onBreak || state.isPageHidden) {
                state.lastTickWallMs = Date.now();
                return;
            }

            const now = Date.now();
            const deltaSec = Math.max(1, Math.round((now - state.lastTickWallMs) / 1000));
            state.lastTickWallMs = now;
            const ceiling = getMaxFocusCeiling();

            if (state.activeViolationKey) {
                state.continuousErrorSeconds += deltaSec;

                // افت تدریجی امتیاز تمرکز هنگام ادامه خطا
                state.focusScore = Math.max(0, state.focusScore - 0.3 * deltaSec);

                if (state.continuousErrorSeconds <= ERROR_PAUSE_THRESHOLD_SEC) {
                    state.focusedSeconds += deltaSec;
                    const remain = ERROR_PAUSE_THRESHOLD_SEC - state.continuousErrorSeconds;
                    el("spTimerSub").textContent = `هشدار فعال (${remain} ثانیه تا توقف تایمر)`;
                    const cd = el("spHudErrorCountdown");
                    if (cd) {
                        cd.style.display = "inline-flex";
                        cd.textContent = `توقف تایمر تا ${remain}s`;
                    }
                } else {
                    state.distractedSeconds += deltaSec;
                    el("spTimerSub").textContent = "تایمر متوقف شد (خطای بالای ۱ دقیقه)";
                    const cd = el("spHudErrorCountdown");
                    if (cd) {
                        cd.style.display = "inline-flex";
                        cd.textContent = "تایمر مطالعه متوقف است";
                    }
                }

                const chip = el("spViolationSecChip");
                if (chip) chip.textContent = `${state.continuousErrorSeconds}s`;
            } else {
                state.continuousErrorSeconds = 0;
                state.focusedSeconds += deltaSec;

                // بازگشت تدریجی امتیاز تمرکز با ادامه مطالعه مفید، حداکثر تا سقف جدید
                if (state.focusScore < ceiling) {
                    state.focusScore = Math.min(ceiling, state.focusScore + 0.25 * deltaSec);
                } else {
                    state.focusScore = ceiling;
                }

                el("spTimerSub").textContent = "در حال شمارش مفید";
                if (el("spHudErrorCountdown")) el("spHudErrorCountdown").style.display = "none";
            }

            updateSessionUI();
        }, 1000);
    }

    function stopSessionTimer() {
        if (state.sessionIntervalId) {
            clearInterval(state.sessionIntervalId);
            state.sessionIntervalId = null;
        }
    }

    // =========================================================================
    // 🔒 مدیریت خروج از سافاری / قفل صفحه + رفع صفحه سیاه دوربین
    // =========================================================================
    function handlePageHide() {
        if (!state.running || state.onBreak || state.isPageHidden) return;
        state.isPageHidden = true;
        state.hiddenSinceMs = Date.now();
        stopDetectionLoop();
    }

    function handlePageReturn() {
        if (!state.running || state.onBreak || !state.isPageHidden) return;
        state.isPageHidden = false;

        const awaySec = state.hiddenSinceMs
            ? Math.max(0, Math.round((Date.now() - state.hiddenSinceMs) / 1000))
            : 0;
        state.hiddenSinceMs = null;
        state.lastTickWallMs = Date.now();

        if (awaySec <= ERROR_PAUSE_THRESHOLD_SEC) {
            // زیر ۱ دقیقه: تایمر مطالعه قطع نمی‌شود، اما اگر >= ۵ ثانیه بود اخطار ثبت می‌شود
            state.focusedSeconds += awaySec;
            if (awaySec >= SHORT_LEAVE_LOG_SEC) {
                recordViolation(
                    "screenLock",
                    `خروج کوتاه از صفحه یا قفل گوشی (${formatMinSecFa(awaySec)} - تایمر متوقف نشد)`,
                    awaySec
                );
                notify(`خروج از صفحه (${formatMinSecFa(awaySec)}) در گزارش ثبت شد.`, "info");
            }
        } else {
            // بالای ۱ دقیقه: ۶۰ ثانیه اول محاسبه، مابقی متوقف + ثبت خطا
            state.focusedSeconds += ERROR_PAUSE_THRESHOLD_SEC;
            state.distractedSeconds += (awaySec - ERROR_PAUSE_THRESHOLD_SEC);
            recordViolation(
                "screenLock",
                `خروج از صفحه یا قفل گوشی (${formatMinSecFa(awaySec)} - تایمر از دقیقه ۱ متوقف شد)`,
                awaySec
            );
            notify("به دلیل خروج بیش از ۱ دقیقه، تایمر در آن بازه متوقف شد.", "error");
        }

        updateSessionUI();
        recoverCameraAfterResume();
    }

    function recoverCameraAfterResume() {
        const video = el("spVideo");
        clearTimeout(state.resumeWatchdogId);

        const track = state.stream?.getVideoTracks?.()[0];
        const needsReacquire = !track || track.readyState !== "live" || track.muted;

        if (needsReacquire) {
            acquireVideoStream()
                .then(() => { if (state.modelsReady) startDetectionLoop(); })
                .catch(() => { el("spReconnectOverlay").style.display = "flex"; });
            return;
        }

        const prevTime = video.currentTime;
        video.play().catch(() => {});
        if (state.modelsReady) startDetectionLoop();

        // واچ‌داگ ۱.۳ ثانیه‌ای برای تشخیص فریز/صفحه سیاه سافاری
        state.resumeWatchdogId = setTimeout(() => {
            if (!state.running || state.isPageHidden || state.onBreak) return;
            const stillFrozen = video.paused || video.readyState < 2 || video.currentTime === prevTime;
            if (stillFrozen) {
                acquireVideoStream()
                    .then(() => { if (state.modelsReady) startDetectionLoop(); })
                    .catch(() => { el("spReconnectOverlay").style.display = "flex"; });
            }
        }, 1300);
    }

    function bindGlobalListeners() {
        if (state.initializedEvents) return;
        state.initializedEvents = true;

        document.addEventListener("visibilitychange", () => {
            if (document.hidden) handlePageHide();
            else handlePageReturn();
        });
        window.addEventListener("pagehide", handlePageHide);
        window.addEventListener("pageshow", handlePageReturn);
        window.addEventListener("beforeunload", () => stopCamera(false));
    }

    // =========================================================================
    // ☕ استراحت مجاز ۵ دقیقه‌ای
    // =========================================================================
    function toggleBreak() {
        if (!state.running) return;
        if (state.onBreak) endBreak();
        else startBreak();
    }

    function startBreak() {
        state.onBreak = true;
        state.breakRemainingSec = 5 * 60;
        resetConditionTimers();
        el("spBreakCountdown").textContent = formatMinSec(state.breakRemainingSec);
        el("spBreakOverlay").style.display = "flex";
        el("spBreakBtnLabel").textContent = "پایان استراحت";
        el("spStatusLabel").textContent = "استراحت مجاز";
        el("spTimerSub").textContent = "متوقف (استراحت)";

        if (state.breakIntervalId) clearInterval(state.breakIntervalId);
        state.breakIntervalId = setInterval(() => {
            state.breakRemainingSec -= 1;
            el("spBreakCountdown").textContent = formatMinSec(Math.max(0, state.breakRemainingSec));
            if (state.breakRemainingSec <= 0) endBreak();
        }, 1000);
    }

    function endBreak() {
        state.onBreak = false;
        if (state.breakIntervalId) {
            clearInterval(state.breakIntervalId);
            state.breakIntervalId = null;
        }
        if (el("spBreakOverlay")) el("spBreakOverlay").style.display = "none";
        if (el("spBreakBtnLabel")) el("spBreakBtnLabel").textContent = "استراحت (۵ دقیقه)";
        state.lastTickWallMs = Date.now();
        if (state.running) {
            el("spStatusLabel").textContent = "متمرکز بر مطالعه";
            el("spTimerSub").textContent = "در حال شمارش مفید";
        }
    }

    // =========================================================================
    // 📊 بروزرسانی UI، ذخیره محلی تاریخچه و ساختار آماده Supabase
    // =========================================================================
    function formatPercent(val) {
        const rounded = Math.round(val * 10) / 10;
        return Number.isInteger(rounded) ? `${rounded}%` : `${rounded.toFixed(1)}%`;
    }

    function updateSessionUI() {
        const ceiling = getMaxFocusCeiling();
        if (state.focusScore > ceiling) state.focusScore = ceiling;

        if (el("spStudyTimer")) el("spStudyTimer").textContent = formatClock(state.focusedSeconds);
        if (el("spFocusScore")) el("spFocusScore").textContent = formatPercent(state.focusScore);
        if (el("spFocusGrade")) el("spFocusGrade").textContent = `سقف فعلی: ${formatPercent(ceiling)}`;
        if (el("spViolationCount")) el("spViolationCount").textContent = String(state.violations.length);
    }

    function recordViolation(type, detail, durationSec = 0) {
        const now = new Date();
        state.violations.unshift({
            type,
            label: (VIOLATION_META[type] || VIOLATION_META.absence).badge,
            detail,
            duration_sec: durationSec,
            timestamp_iso: now.toISOString(),
            time_fa: now.toLocaleTimeString("fa-IR", { hour12: false })
        });
        if (state.violations.length > 100) state.violations.pop();

        // افت لحظه‌ای امتیاز هنگام ثبت خطای جدید (سپس با مطالعه مفید تا سقف جدید برمی‌گردد)
        const newCeiling = getMaxFocusCeiling();
        state.focusScore = Math.max(0, Math.min(newCeiling, state.focusScore - 3.5));

        renderViolationLog();
        updateSessionUI();
    }

    function renderViolationLog() {
        const container = el("spViolationLogList");
        if (!container) return;

        if (state.violations.length === 0) {
            container.innerHTML = `<div class="sp-log-empty">هنوز هیچ اخطاری ثبت نشده است. با تمرکز ادامه دهید!</div>`;
            return;
        }

        container.innerHTML = state.violations
            .map((v) => {
                const meta = VIOLATION_META[v.type] || VIOLATION_META.absence;
                return `
                    <div class="sp-log-item">
                        <div class="sp-log-main">
                            <span class="sp-log-badge ${meta.badgeClass}">${meta.badge}</span>
                            <span class="sp-log-detail">${v.detail}</span>
                        </div>
                        <span class="sp-log-time" dir="ltr">${v.time_fa}</span>
                    </div>
                `;
            })
            .join("");
    }

    function buildSessionPayload(trigger = "manual") {
        const appState = getAppState();
        return {
            national_id: appState?.userId || null,
            started_at: state.sessionStartedAt || new Date().toISOString(),
            ended_at: new Date().toISOString(),
            date_fa: new Intl.DateTimeFormat("fa-IR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date()),
            useful_study_seconds: state.focusedSeconds,
            distracted_seconds: state.distractedSeconds,
            focus_score: Math.round(state.focusScore * 10) / 10,
            max_focus_ceiling: getMaxFocusCeiling(),
            violation_count: state.violations.length,
            violations: state.violations.map((v) => ({
                type: v.type,
                label: v.label,
                detail: v.detail,
                time: v.time_fa,
                timestamp_iso: v.timestamp_iso,
                duration_sec: v.duration_sec
            })),
            meta: { trigger, media_uploaded: false }
        };
    }

    function saveSessionLocally(trigger = "manual") {
        const payload = buildSessionPayload(trigger);
        if (payload.useful_study_seconds === 0 && payload.violation_count === 0 && trigger === "manual") {
            notify("هنوز زمان مطالعه‌ای برای ذخیره وجود ندارد.", "info");
            return;
        }
        try {
            const existing = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || "[]");
            existing.unshift(payload);
            localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(existing.slice(0, 14)));
            renderLocalHistory();
            if (trigger === "manual") notify("خلاصه جلسه در تاریخچه دستگاه ذخیره شد.", "success");
        } catch (_) {
            if (trigger === "manual") notify("امکان ذخیره در حافظه مرورگر وجود نداشت.", "error");
        }
    }

    function renderLocalHistory() {
        const wrap = el("spLocalHistoryWrap");
        const list = el("spLocalHistoryList");
        if (!wrap || !list) return;

        let items = [];
        try { items = JSON.parse(localStorage.getItem(HISTORY_STORAGE_KEY) || "[]"); } catch (_) {}

        if (items.length === 0) {
            wrap.style.display = "none";
            return;
        }

        wrap.style.display = "block";
        list.innerHTML = items.slice(0, 5).map((item) => `
            <div class="sp-history-row">
                <span>${item.date_fa || "جلسه اخیر"} · <strong class="success-text">${formatClock(item.useful_study_seconds)}</strong></span>
                <span>تمرکز: <strong class="primary-text">${formatPercent(item.focus_score)}</strong> | اخطار: <strong class="danger-text">${item.violation_count}</strong></span>
            </div>
        `).join("");
    }

    function clearLocalHistory() {
        try { localStorage.removeItem(HISTORY_STORAGE_KEY); } catch (_) {}
        renderLocalHistory();
        notify("تاریخچه محلی مراقب پاک شد.", "info");
    }

    // تابع آماده اتصال آینده به Supabase (هر زمان جدول study_proctor_sessions ساخته شد)
    async function syncSessionToSupabase(trigger = "manual") {
        const payload = buildSessionPayload(trigger);
        const sb = getSupabase();
        if (!sb || typeof sb.from !== "function") return { ok: false, payload };

        const { data, error } = await sb.from("study_proctor_sessions").insert([payload]).select();
        return { ok: !error, data, error, payload };
    }

    function resetSession() {
        state.sessionStartedAt = state.running ? new Date().toISOString() : null;
        state.focusedSeconds = 0;
        state.distractedSeconds = 0;
        state.continuousErrorSeconds = 0;
        state.focusScore = 100;
        state.violations = [];
        resetConditionTimers();
        renderViolationLog();
        updateSessionUI();
        notify("آمار و گزارش جلسه ریست شد.", "success");
    }

    function syncRule(key, value) {
        state.rules[key] = Boolean(value);
        if (key === "phone" && !value) {
            state.phoneStreak = 0;
            state.cachedPhoneBoxes = [];
        }
    }

    function setGraceSeconds(val) {
        state.graceSeconds = Number(val) || 3;
        if (el("spGraceVal")) el("spGraceVal").textContent = `${state.graceSeconds} ثانیه`;
    }

    function formatClock(sec) {
        const h = Math.floor(sec / 3600);
        const m = Math.floor((sec % 3600) / 60);
        const s = sec % 60;
        return [h, m, s].map((n) => String(n).padStart(2, "0")).join(":");
    }

    function formatMinSec(sec) {
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    }

    function formatMinSecFa(sec) {
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        if (m === 0) return `${s} ثانیه`;
        return s > 0 ? `${m} دقیقه و ${s} ثانیه` : `${m} دقیقه`;
    }

    return {
        open,
        closeAndReturn,
        setLocalTheme,
        dismissLightWarning,
        startCamera,
        stopCamera,
        toggleCamera,
        reconnectCamera,
        switchCamera,
        toggleBreak,
        endBreak,
        testSound,
        syncRule,
        setGraceSeconds,
        hideAlert,
        resetSession,
        saveSessionLocally,
        clearLocalHistory,
        buildSessionPayload,
        syncSessionToSupabase
    };
})();

window.ProctorModule = ProctorModule;
