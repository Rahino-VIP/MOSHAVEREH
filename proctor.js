/**
 * ==========================================================================
 * 👁️ ماژول مراقب هوشمند مطالعه (ProctorModule) - ویژه قطب‌نمای راهینو
 * ==========================================================================
 * ویژگی‌های کلیدی:
 * - بدون HandLandmarker (حذف کامل مدل دست برای کاهش مصرف CPU/GPU و حجم دانلود)
 * - رزولوشن سبک دوربین: 480x360
 * - Throttling هوشمند: صورت هر 400ms | گوشی موبایل هر 1200ms
 * - فیلتر سه‌لایه گوشی: score >= 0.65 + فیلتر مساحت (1.5% تا 35%) + تداوم 3 چرخه متوالی
 * - قانون قطع تایمر مطالعه مفید پس از 60 ثانیه خطای پیوسته
 * - مدیریت ایمن قفل شدن صفحه (visibilitychange) بدون قطع فوری تایمر زیر 1 دقیقه
 * - ارسال صرفاً متنی (JSON) به Supabase بدون ارسال هیچ تصویر یا ویدیویی
 */
const ProctorModule = (() => {
    const VISION_BUNDLE_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs";
    const VISION_WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
    const FACE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
    const OBJECT_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

    // تنظیمات بهینه‌سازی و فیلترها
    const FACE_INTERVAL_MS = 400;          // پردازش صورت هر ۴۰۰ میلی‌ثانیه
    const PHONE_INTERVAL_MS = 1200;        // پردازش گوشی هر ۱۲۰۰ میلی‌ثانیه
    const PHONE_MIN_SCORE = 0.65;          // حداقل آستانه اطمینان برای گوشی
    const PHONE_MIN_AREA_RATIO = 0.015;    // حذف نویزهای بسیار ریز (زیر ۱.۵٪ تصویر)
    const PHONE_MAX_AREA_RATIO = 0.35;     // حذف کتاب و دفتر (بیش از ۳۵٪ تصویر)
    const PHONE_PERSISTENCE_CYCLES = 3;    // حداقل ۳ چرخه متوالی (~۳.۶ ثانیه) برای تایید گوشی
    const ERROR_PAUSE_THRESHOLD_SEC = 60;  // قطع تایمر مطالعه مفید پس از ۶۰ ثانیه خطای پیوسته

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
            title: "قفل شدن صفحه یا خروج از تب",
            desc: "صفحه گوشی بیش از ۱ دقیقه قفل یا خارج از برنامه ماند.",
            badge: "قفل صفحه / تب",
            badgeClass: "sp-badge-warn",
            urgent: false
        }
    };

    const state = {
        initializedEvents: false,
        running: false,
        loading: false,
        facingMode: "user",
        stream: null,
        detectTimerId: null,
        sessionIntervalId: null,
        breakIntervalId: null,

        // مدل‌ها (فقط صورت و تشخیص اشیا - بدون دست)
        faceLandmarker: null,
        objectDetector: null,
        activeDelegate: "480×360",
        lastTimestampMs: 0,
        lastFaceDetectMs: 0,
        lastPhoneDetectMs: 0,

        // نتایج کش‌شده برای رسم سبک روی Canvas
        cachedFaceBoxes: [],
        cachedPhoneBoxes: [],
        phoneStreak: 0,

        // قوانین و تنظیمات
        rules: {
            phone: true,
            absence: true,
            lookAway: true,
            drowsy: true,
            multiFace: true,
            sound: true
        },
        graceSeconds: 3,

        // وضعیت استراحت و قفل صفحه
        onBreak: false,
        breakRemainingSec: 0,
        isPageHidden: false,
        hiddenSinceMs: null,

        // آمار جلسه و تایمر هوشمند
        sessionStartedAt: null,
        focusedSeconds: 0,
        distractedSeconds: 0,
        continuousErrorSeconds: 0,
        lastTickWallMs: null,
        violations: [],

        // ردیابی شرایط خطای فعال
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

    // دسترسی سریع به DOM
    const el = (id) => document.getElementById(id);

    function refreshIcons() {
        if (window.lucide && typeof window.lucide.createIcons === "function") {
            window.lucide.createIcons();
        }
    }

    function notify(msg, type = "info") {
        if (window.UI && typeof window.UI.showToast === "function") {
            window.UI.showToast(msg, type);
        }
    }

    // =========================================================================
    // 🎨 مدیریت ورود به صفحه و تم پیش‌فرض تیره + بنر تذکر تم روشن
    // =========================================================================
    function open() {
        bindGlobalListeners();

        // فعال‌سازی زیرصفحه از طریق Router قطب‌نما (با Fallback ایمن)
        if (window.Router && typeof window.Router.openSubPage === "function") {
            window.Router.openSubPage("smart-proctor");
        }
        const target = el("view-smart-proctor");
        if (target && !target.classList.contains("active")) {
            document.querySelectorAll("#shell-app .spa-view").forEach((v) => v.classList.remove("active"));
            target.classList.add("active");
        }

        // باز شدن پیش‌فرض با تم تیره برای کاهش مصرف باتری
        setLocalTheme("dark", false);
        updateSessionUI();
        renderViolationLog();
        refreshIcons();
    }

    function closeAndReturn() {
        if (state.running) {
            stopCamera(true);
        }
        if (window.Router && typeof window.Router.switchMainTab === "function") {
            window.Router.switchMainTab("tools");
        }
    }

    function setLocalTheme(theme, showWarn = true) {
        const isDark = theme !== "light";
        if (window.UI && typeof window.UI.setTheme === "function") {
            window.UI.setTheme(isDark ? "dark" : "light");
        } else {
            document.body.setAttribute("data-theme", isDark ? "dark" : "light");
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

    function showAlert(msg) {
        const banner = el("spAlertBanner");
        const txt = el("spAlertText");
        if (txt) txt.textContent = msg;
        if (banner) banner.style.display = "flex";
    }

    function hideAlert() {
        const banner = el("spAlertBanner");
        if (banner) banner.style.display = "none";
    }

    // =========================================================================
    // 🔊 بوق هشدار (Web Audio API بدون نیاز به فایل صوتی)
    // =========================================================================
    function ensureAudioContext() {
        if (!state.audioCtx) {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (Ctx) state.audioCtx = new Ctx();
        }
        if (state.audioCtx && state.audioCtx.state === "suspended") {
            state.audioCtx.resume().catch(() => {});
        }
    }

    function playWarningBeep(urgent = false) {
        if (!state.rules.sound) return;
        const now = performance.now();
        if (now - state.lastBeepMs < 2800) return;
        state.lastBeepMs = now;

        try {
            ensureAudioContext();
            if (!state.audioCtx) return;

            const tone = (freq, offset, dur) => {
                const osc = state.audioCtx.createOscillator();
                const gain = state.audioCtx.createGain();
                osc.type = urgent ? "sawtooth" : "sine";
                osc.frequency.setValueAtTime(freq, state.audioCtx.currentTime + offset);
                gain.gain.setValueAtTime(0.001, state.audioCtx.currentTime + offset);
                gain.gain.exponentialRampToValueAtTime(0.12, state.audioCtx.currentTime + offset + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.001, state.audioCtx.currentTime + offset + dur);
                osc.connect(gain);
                gain.connect(state.audioCtx.destination);
                osc.start(state.audioCtx.currentTime + offset);
                osc.stop(state.audioCtx.currentTime + offset + dur + 0.02);
            };
            tone(urgent ? 860 : 620, 0, 0.15);
            tone(urgent ? 700 : 500, 0.18, 0.18);
        } catch (e) {
            // خطای احتمالی محدودیت پخش صوت مرورگر نادیده گرفته می‌شود
        }
    }

    // =========================================================================
    // 🤖 بارگذاری سبک مدل‌های MediaPipe (فقط صورت و گوشی - بدون دست)
    // =========================================================================
    async function initModels() {
        if (state.faceLandmarker && state.objectDetector) return;

        const loadingText = el("spLoadingText");
        if (loadingText) loadingText.textContent = "در حال دریافت کتابخانه MediaPipe...";
        const visionModule = await import(VISION_BUNDLE_URL);
        const { FilesetResolver, FaceLandmarker, ObjectDetector } = visionModule;

        if (loadingText) loadingText.textContent = "در حال آماده‌سازی موتور پردازش سبک...";
        const resolver = await FilesetResolver.forVisionTasks(VISION_WASM_URL);

        const buildTasks = async (delegate) => {
            if (loadingText) loadingText.textContent = "در حال بارگذاری مدل تشخیص صورت...";
            const face = await FaceLandmarker.createFromOptions(resolver, {
                baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
                runningMode: "VIDEO",
                numFaces: 2,
                outputFaceBlendshapes: true,
                minFaceDetectionConfidence: 0.5,
                minFacePresenceConfidence: 0.5,
                minTrackingConfidence: 0.5
            });

            if (loadingText) loadingText.textContent = "در حال بارگذاری مدل تشخیص گوشی موبایل...";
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
        } catch (gpuErr) {
            const tasks = await buildTasks("CPU");
            state.faceLandmarker = tasks.face;
            state.objectDetector = tasks.obj;
            state.activeDelegate = "CPU · 480×360";
        }

        const delEl = el("spDelegateLabel");
        if (delEl) delEl.textContent = state.activeDelegate;
    }

    // =========================================================================
    // 📷 راه‌اندازی و توقف دوربین با رزولوشن سبک 480x360
    // =========================================================================
    async function acquireVideoStream() {
        const video = el("spVideo");
        const canvas = el("spCanvas");

        const stream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: state.facingMode,
                width: { ideal: 480, max: 640 },
                height: { ideal: 360, max: 480 },
                frameRate: { ideal: 15, max: 24 }
            },
            audio: false
        });

        state.stream = stream;
        video.srcObject = stream;
        await video.play();

        canvas.width = video.videoWidth || 480;
        canvas.height = video.videoHeight || 360;
        video.classList.add("sp-active");
        video.classList.toggle("sp-mirror", state.facingMode === "user");
    }

    async function startCamera() {
        if (state.loading || state.running) return;
        ensureAudioContext();
        hideAlert();

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            showAlert("مرورگر شما از دسترسی به دوربین پشتیبانی نمی‌کند یا صفحه روی HTTPS باز نشده است.");
            return;
        }

        state.loading = true;
        el("spIdleOverlay").style.display = "none";
        el("spLoadingOverlay").style.display = "flex";
        el("spToggleCamBtn").disabled = true;
        el("spStatusLabel").textContent = "در حال راه‌اندازی...";

        try {
            await initModels();
            const loadingText = el("spLoadingText");
            if (loadingText) loadingText.textContent = "در حال اتصال به دوربین (480×360)...";

            await acquireVideoStream();

            el("spLoadingOverlay").style.display = "none";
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
            el("spStatusLabel").textContent = "متمرکز بر مطالعه";
            el("spTimerSub").textContent = "در حال شمارش";

            startSessionTimer();
            startDetectionLoop();
            refreshIcons();
        } catch (err) {
            stopCamera(false);
            if (err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError")) {
                showAlert("دسترسی به دوربین رد شد. لطفاً از تنظیمات مرورگر اجازه دوربین را فعال کنید.");
            } else if (err && err.name === "NotFoundError") {
                showAlert("دوربینی روی این دستگاه شناسایی نشد.");
            } else {
                showAlert("خطا در اتصال به دوربین یا بارگذاری مدل‌ها. لطفاً اتصال اینترنت را بررسی کنید.");
            }
        } finally {
            state.loading = false;
            el("spToggleCamBtn").disabled = false;
        }
    }

    function stopCamera(autoSync = true) {
        const hadMeaningfulSession = state.running && (state.focusedSeconds >= 10 || state.violations.length > 0);

        state.running = false;
        stopDetectionLoop();
        stopSessionTimer();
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
            const ctx = canvas.getContext("2d");
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }

        el("spLoadingOverlay").style.display = "none";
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

        if (autoSync && hadMeaningfulSession) {
            syncSessionToSupabase("session_end");
        }
    }

    function toggleCamera() {
        if (state.running) {
            stopCamera(true);
        } else {
            startCamera();
        }
    }

    async function switchCamera() {
        if (!state.running) return;
        state.facingMode = state.facingMode === "user" ? "environment" : "user";
        if (state.stream) {
            state.stream.getTracks().forEach((t) => t.stop());
            state.stream = null;
        }
        try {
            await acquireVideoStream();
        } catch (err) {
            showAlert("امکان جابه‌جایی دوربین در این دستگاه وجود نداشت.");
        }
    }

    // =========================================================================
    // ⚡ حلقه پردازش کم‌مصرف (Face: 400ms | Phone: 1200ms)
    // =========================================================================
    function startDetectionLoop() {
        stopDetectionLoop();
        // تیک پایه هر ۴۰۰ms اجرا می‌شود تا مصرف CPU/GPU به حداقل برسد
        state.detectTimerId = setInterval(runDetectionCycle, FACE_INTERVAL_MS);
    }

    function stopDetectionLoop() {
        if (state.detectTimerId) {
            clearInterval(state.detectTimerId);
            state.detectTimerId = null;
        }
    }

    function runDetectionCycle() {
        if (!state.running || state.onBreak || state.isPageHidden) return;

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
            } catch (e) {
                // جلوگیری از کرش در صورت ناپایداری فریم دوربین
            }
        } else {
            faceCount = state.cachedFaceBoxes.length;
        }

        // ۲. تشخیص گوشی موبایل هر ۱۲۰۰ms با فیلتر سه‌لایه
        if (state.rules.phone && state.objectDetector && (nowMs - state.lastPhoneDetectMs >= PHONE_INTERVAL_MS - 30)) {
            state.lastPhoneDetectMs = nowMs;
            try {
                const objRes = state.objectDetector.detectForVideo(video, nowMs);
                const validPhones = filterPhoneDetections(objRes?.detections || [], canvas.width, canvas.height);

                if (validPhones.length > 0) {
                    state.phoneStreak += 1;
                    state.cachedPhoneBoxes = validPhones;
                } else {
                    state.phoneStreak = 0;
                    state.cachedPhoneBoxes = [];
                }
            } catch (e) {
                state.phoneStreak = 0;
                state.cachedPhoneBoxes = [];
            }
        } else if (!state.rules.phone) {
            state.phoneStreak = 0;
            state.cachedPhoneBoxes = [];
        }

        const phoneConfirmed = state.rules.phone && state.phoneStreak >= PHONE_PERSISTENCE_CYCLES;

        // ۳. رسم بسیار سبک روی Canvas (فقط کادر گوشه‌دار صورت و گوشی تاییدشده)
        renderLightweightOverlay(canvas, state.cachedFaceBoxes, phoneConfirmed ? state.cachedPhoneBoxes : []);

        // ۴. ارزیابی قوانین مراقب
        el("spHudFaces").textContent = String(faceCount);
        el("spHudPhonePill").style.display = phoneConfirmed ? "inline-flex" : "none";

        evaluateProctorRules(nowMs, {
            faceCount,
            lookingAway,
            drowsy,
            phoneConfirmed
        });
    }

    // فیلتر سه‌لایه گوشی موبایل برای حذف کتاب، دفتر و ماشین‌حساب
    function filterPhoneDetections(detections, frameW, frameH) {
        const frameArea = frameW * frameH;
        if (!frameArea) return [];

        const valid = [];
        for (let i = 0; i < detections.length; i++) {
            const det = detections[i];
            const cat = (det.categories || []).find((c) => c.categoryName === "cell phone");
            if (!cat) continue;

            // فیلتر ۱: آستانه اطمینان حداقل 0.65
            if (cat.score < PHONE_MIN_SCORE) continue;

            const box = det.boundingBox;
            if (!box || box.width <= 0 || box.height <= 0) continue;

            // فیلتر ۲: فیلتر ابعاد (نادیده گرفتن کتاب/دفتر > ۳۵٪ یا نویز < ۱.۵٪)
            const areaRatio = (box.width * box.height) / frameArea;
            if (areaRatio > PHONE_MAX_AREA_RATIO || areaRatio < PHONE_MIN_AREA_RATIO) continue;

            valid.push({
                originX: box.originX,
                originY: box.originY,
                width: box.width,
                height: box.height,
                score: Math.round(cat.score * 100)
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
            // نمونه‌برداری با گام ۴ برای سرعت بیشتر محاسبه کادر صورت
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
                    if (Math.abs(nose.x - centerX) / faceW > 0.24) {
                        lookingAway = true;
                    }
                }
            }

            const cats = blendshapes[0]?.categories || [];
            let blinkL = 0, blinkR = 0;
            for (let i = 0; i < cats.length; i++) {
                if (cats[i].categoryName === "eyeBlinkLeft") blinkL = cats[i].score;
                if (cats[i].categoryName === "eyeBlinkRight") blinkR = cats[i].score;
            }
            if (blinkL > 0.58 && blinkR > 0.58) {
                drowsy = true;
            }
        }

        return { faceCount: faces.length, lookingAway, drowsy, boxes };
    }

    // رسم بسیار ساده و کم‌مصرف (بدون مش ۴۶۸ نقطه‌ای)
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
    // 🚨 ارزیابی قوانین مراقب + قانون قطع تایمر پس از ۶۰ ثانیه خطای پیوسته
    // =========================================================================
    function evaluateProctorRules(nowMs, metrics) {
        const graceMs = state.graceSeconds * 1000;
        let triggeredKey = null;

        // ۱. گوشی موبایل (پیش‌تر بافِر ۳ چرخه را گذرانده است)
        if (metrics.phoneConfirmed) {
            if (!state.loggedActive.phone) {
                state.loggedActive.phone = true;
                recordViolation("phone", VIOLATION_META.phone.title);
            }
            triggeredKey = "phone";
        } else {
            state.loggedActive.phone = false;
        }

        // ۲. سایر خطاهای مبتنی بر مهلت ثانیه‌ای
        const timedChecks = [
            { key: "absence", active: state.rules.absence && metrics.faceCount === 0 },
            { key: "drowsy", active: state.rules.drowsy && metrics.drowsy },
            { key: "multiFace", active: state.rules.multiFace && metrics.faceCount > 1 },
            { key: "lookAway", active: state.rules.lookAway && metrics.lookingAway }
        ];

        for (const item of timedChecks) {
            if (item.active) {
                if (state.condStart[item.key] === null) {
                    state.condStart[item.key] = nowMs;
                }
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
        const banner = el("spViolationBanner");
        const frame = el("spViewportFrame");
        const cd = el("spHudErrorCountdown");
        if (banner) banner.style.display = "none";
        if (frame) frame.classList.remove("sp-alarm-active");
        if (cd) cd.style.display = "none";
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

    // =========================================================================
    // ⏱️ تایمر مطالعه مفید با قانون ۶۰ ثانیه خطای پیوسته
    // =========================================================================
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

            if (state.activeViolationKey) {
                state.continuousErrorSeconds += deltaSec;

                // تا ۶۰ ثانیه: تایمر مطالعه مفید همچنان ادامه دارد (فقط هشدار می‌دهد)
                // از ثانیه ۶۱ به بعد: شمارش زمان مطالعه مفید متوقف می‌شود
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
                // بازگشت به تمرکز => ریست شمارنده خطای پیوسته و ادامه عادی تایمر
                state.continuousErrorSeconds = 0;
                state.focusedSeconds += deltaSec;
                el("spTimerSub").textContent = "در حال شمارش مفید";
                const cd = el("spHudErrorCountdown");
                if (cd) cd.style.display = "none";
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
    // 🔒 مدیریت ایمن قفل شدن صفحه گوشی / خروج از تب (visibilitychange)
    // =========================================================================
    function handleVisibilityChange() {
        if (!state.running || state.onBreak) return;

        if (document.hidden) {
            // صفحه قفل یا به تب دیگر رفت: پردازش دوربین را متوقف می‌کنیم تا مرورگر خطا ندهد
            state.isPageHidden = true;
            state.hiddenSinceMs = Date.now();
            stopDetectionLoop();
        } else if (state.isPageHidden) {
            // بازگشت به برنامه
            state.isPageHidden = false;
            const awaySec = state.hiddenSinceMs
                ? Math.max(0, Math.round((Date.now() - state.hiddenSinceMs) / 1000))
                : 0;
            state.hiddenSinceMs = null;
            state.lastTickWallMs = Date.now();

            if (awaySec <= ERROR_PAUSE_THRESHOLD_SEC) {
                // زیر ۱ دقیقه: احتمال قفل ناخواسته صفحه -> زمان مطالعه قطع نمی‌شود
                state.focusedSeconds += awaySec;
            } else {
                // بالای ۱ دقیقه: فقط ۶۰ ثانیه اول محاسبه و مابقی متوقف + ثبت در گزارش متنی
                state.focusedSeconds += ERROR_PAUSE_THRESHOLD_SEC;
                const pausedSec = awaySec - ERROR_PAUSE_THRESHOLD_SEC;
                state.distractedSeconds += pausedSec;
                recordViolation(
                    "screenLock",
                    `قفل شدن صفحه یا خروج از تب (${formatMinSecFa(awaySec)}؛ تایمر پس از ۱ دقیقه متوقف شد)`,
                    awaySec
                );
                notify("به دلیل قفل ماندن صفحه بیش از ۱ دقیقه، تایمر در آن بازه متوقف شد.", "error");
            }

            updateSessionUI();

            // اگر سیستم‌عامل موبایل هنگام قفل صفحه ترک دوربین را بسته بود، دوباره وصل شو
            const tracksAlive = state.stream && state.stream.getVideoTracks().some((t) => t.readyState === "live");
            if (!tracksAlive) {
                acquireVideoStream()
                    .then(() => startDetectionLoop())
                    .catch(() => showAlert("پس از بازگشت از قفل صفحه، لطفاً دوربین را مجدداً فعال کنید."));
            } else {
                startDetectionLoop();
            }
        }
    }

    function bindGlobalListeners() {
        if (state.initializedEvents) return;
        state.initializedEvents = true;
        document.addEventListener("visibilitychange", handleVisibilityChange);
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
        const overlay = el("spBreakOverlay");
        if (overlay) overlay.style.display = "none";
        const label = el("spBreakBtnLabel");
        if (label) label.textContent = "استراحت (۵ دقیقه)";
        state.lastTickWallMs = Date.now();
        if (state.running) {
            el("spStatusLabel").textContent = "متمرکز بر مطالعه";
            el("spTimerSub").textContent = "در حال شمارش مفید";
        }
    }

    // =========================================================================
    // 📊 بروزرسانی UI، ثبت تخلفات و ساختار JSON آماده اتصال به Supabase
    // =========================================================================
    function computeFocusScore() {
        const total = state.focusedSeconds + state.distractedSeconds;
        if (total === 0) return 100;
        const base = Math.round((state.focusedSeconds / total) * 100);
        const penalty = Math.min(25, state.violations.length * 3);
        return Math.max(0, base - penalty);
    }

    function updateSessionUI() {
        const score = computeFocusScore();
        if (el("spStudyTimer")) el("spStudyTimer").textContent = formatClock(state.focusedSeconds);
        if (el("spFocusScore")) el("spFocusScore").textContent = `${score}%`;
        if (el("spViolationCount")) el("spViolationCount").textContent = String(state.violations.length);

        const gradeEl = el("spFocusGrade");
        if (gradeEl) {
            if (score >= 85) gradeEl.textContent = "عالی";
            else if (score >= 60) gradeEl.textContent = "متوسط";
            else gradeEl.textContent = "نیاز به تمرکز";
        }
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

    function resetSession() {
        state.sessionStartedAt = state.running ? new Date().toISOString() : null;
        state.focusedSeconds = 0;
        state.distractedSeconds = 0;
        state.continuousErrorSeconds = 0;
        state.violations = [];
        resetConditionTimers();
        renderViolationLog();
        updateSessionUI();
        notify("آمار و گزارش جلسه ریست شد.", "success");
    }

    /**
     * خروجی متنی خالص (JSON) بدون هیچ تصویر یا ویدیویی برای ذخیره در دیتابیس
     */
    function buildSessionPayload(trigger = "manual") {
        const studentId =
            (window.AppState && (window.AppState.student?.id || window.AppState.user?.id || window.AppState.studentId)) ||
            null;

        return {
            student_id: studentId,
            started_at: state.sessionStartedAt || new Date().toISOString(),
            ended_at: new Date().toISOString(),
            useful_study_seconds: state.focusedSeconds,
            distracted_seconds: state.distractedSeconds,
            total_session_seconds: state.focusedSeconds + state.distractedSeconds,
            focus_score: computeFocusScore(),
            violation_count: state.violations.length,
            violations: state.violations.map((v) => ({
                type: v.type,
                label: v.label,
                detail: v.detail,
                time: v.time_fa,
                timestamp_iso: v.timestamp_iso,
                duration_sec: v.duration_sec
            })),
            meta: {
                trigger,
                theme: document.body.getAttribute("data-theme") || "dark",
                resolution: "480x360",
                media_uploaded: false
            }
        };
    }

    /**
     * تابع آماده اتصال به Supabase (جدول پیشنهادی: study_proctor_sessions)
     */
    async function syncSessionToSupabase(trigger = "manual") {
        const payload = buildSessionPayload(trigger);

        if (payload.total_session_seconds === 0 && payload.violation_count === 0 && trigger === "manual") {
            notify("هنوز زمان مطالعه‌ای برای ثبت در پرونده وجود ندارد.", "info");
            return { ok: false, payload };
        }

        // شناسایی کلاینت Supabase تعریف‌شده در core.js
        const sb = window.supabaseClient || window.sbClient || window.sb || null;

        if (!sb || typeof sb.from !== "function") {
            console.info("[ProctorModule] Payload ready for Supabase:", payload);
            notify("گزارش متنی جلسه آماده شد (کلاینت دیتابیس متصل نیست).", "info");
            return { ok: false, payload };
        }

        try {
            const { data, error } = await sb
                .from("study_proctor_sessions")
                .insert([payload])
                .select();

            if (error) throw error;

            notify("گزارش متنی جلسه با موفقیت در پرونده شما ثبت شد.", "success");
            return { ok: true, data, payload };
        } catch (err) {
            console.error("[ProctorModule] Supabase insert error:", err, payload);
            notify("خطا در ارسال گزارش به سرور؛ داده‌ها در حافظه جلسه حفظ شدند.", "error");
            return { ok: false, error: err, payload };
        }
    }

    // توابع تنظیمات و فرمت زمان
    function syncRule(key, value) {
        state.rules[key] = Boolean(value);
        if (key === "phone" && !value) {
            state.phoneStreak = 0;
            state.cachedPhoneBoxes = [];
        }
    }

    function setGraceSeconds(val) {
        state.graceSeconds = Number(val) || 3;
        const label = el("spGraceVal");
        if (label) label.textContent = `${state.graceSeconds} ثانیه`;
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
        startCamera,
        stopCamera,
        toggleCamera,
        switchCamera,
        toggleBreak,
        endBreak,
        syncRule,
        setGraceSeconds,
        hideAlert,
        resetSession,
        buildSessionPayload,
        syncSessionToSupabase
    };
})();

window.ProctorModule = ProctorModule;
