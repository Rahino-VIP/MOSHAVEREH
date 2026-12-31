// ==========================================
// 🔗 تنظیمات، اتصال به سوپابیس، وضعیت مشترک و ابزارها
// ==========================================
const SUPABASE_URL = 'https://etlutqwwqeahevsskjih.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV0bHV0cXd3cWVhaGV2c3NramloIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2MTYwNjIsImV4cCI6MjA5NzE5MjA2Mn0.kXvSQtGM7w28IffQ4JOtv_xtHenyDV0tC70bOd7N7nQ';
const GAS_REPORT_URL = 'https://script.google.com/macros/s/AKfycbz2CXGMkNTKY8Pn--zI4R2l-we9f6jjaCXxYpljlO5trI4IcFxcO46bYm_ogPOHVAm5/exec';

const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// وضعیت مشترک بین همه ماژول‌ها
const AppState = {
    currentUser: null,
    dbData: { rules: [] },
    activePansion: null,
    availablePansionPlans: [],
    globalUserInstallments: [],
    globalUserPastReservations: [],

    // روزانه و ظرفیت
    window14Dates: [],
    dailyCapacities: {},
    selectedNewDates: [],
    finalAmountToPay: 0,
    base64Image: '',
    pricingTiers: { 1: 220, 2: 210, 3: 200, 4: 190, 5: 180, 6: 175, 7: 170 },
    privateCipSlotPriceMap: {},
    pendingPrivateInvite: null,
    privateInviteReceiptBase64: '',
    panSettings: {
        owner_share_percent: 50,
        total_daily_lockers: 4,
        locker_daily_price: 30000,
        base_daily_capacity: 4,
        cip_daily_price: 350000
    },
    releasedSlotsPublicCount: {},
    releasedSlotsPrivateForMe: {},
    lockerUsedCounts: {},
    calculatedLockerDates: [],
    calculatedLockerCost: 0,
    calculatedSeatPricePerDay: 0,
    calculatedNetBill: 0,

    // ماهانه
    monFinalPayNow: 0,
    monState: {
        txType: 'new',
        planType: 'none',
        basePrice: 0,
        duration: '1',
        payPlan: 'cash',
        startDate: '',
        startDateIndex: 0,
        renewRemainDays: 0,
        renewBaseDate: '',
        konkurMonths: 9,
        receiptBase64: '',
        promoCode: '',
        promoDiscount: 0,
        isFirstMonthly: true,
        selectedVariantCapacity: 1
    },
    groupedPlanVariants: {},
    selectedAbsencePolicy: 'shared',
    selectedBasePlanGroup: '',
    monFinance: { totalBase: 0, discount: 0, finalPrice: 0, upfront: 0, installments: [] },

    // اقساط و تخفیف
    currentInstallmentId: null,
    currentInstallmentAmount: 0,
    instBase64Image: '',
    instPayMethod: 'card',
    currentMonPromoData: null,
    currentPromoData: null
};

// ==========================================
// 🛠 توابع کمکی عمومی
// ==========================================
function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => alert('✅ با موفقیت کپی شد.'));
}

function copyCard() {
    navigator.clipboard.writeText('6219861810380484').then(() => alert('✅ شماره کارت کپی شد.'));
}

let toastTimer = null;
function showToast(message, type = 'info') {
    const el = document.getElementById('appToast');
    const msgEl = document.getElementById('appToastMsg');
    if (!el || !msgEl) {
        alert(message);
        return;
    }
    msgEl.innerHTML = message;
    el.className = `app-toast ${type} show`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        el.classList.remove('show');
    }, 3400);
}

function setLoading(visible, text = '') {
    const loader = document.getElementById('mainLoader');
    if (!loader) return;
    loader.style.display = visible ? 'flex' : 'none';
    const txt = document.getElementById('loaderTxt');
    if (txt && text) txt.innerText = text;
}

function toEngDigits(str) {
    return str ? str.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)) : '';
}

function roundDown100k(amount) {
    return Math.floor(amount / 100000) * 100000;
}

function roundDown50k(amount) {
    return Math.floor(amount / 50000) * 50000;
}

function generateReferralCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = 'RH-';
    for (let i = 0; i < 5; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    return code;
}

function getShamsiDateSafe(dateObj) {
    const parts = new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(dateObj);
    let y, m, d;
    for (const p of parts) {
        if (p.type === 'year') y = p.value;
        if (p.type === 'month') m = p.value;
        if (p.type === 'day') d = p.value;
    }
    return `${y}-${m}-${d}`;
}

function formatShamsiFromIso(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr.split('T')[0].replace(/-/g, '/');
    const datePart = getShamsiDateSafe(d).replace(/-/g, '/');
    const timePart = d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' });
    return `${datePart} - ${timePart}`;
}

function getRelativeDayText(dbDateStr) {
    const todayStr = getShamsiDateSafe(new Date());
    if (dbDateStr === todayStr) return 'امروز';
    const tmrw = new Date(); tmrw.setDate(tmrw.getDate() + 1);
    if (dbDateStr === getShamsiDateSafe(tmrw)) return 'فردا';
    const dayAfter = new Date(); dayAfter.setDate(dayAfter.getDate() + 2);
    if (dbDateStr === getShamsiDateSafe(dayAfter)) return 'پس‌فردا';
    return dbDateStr.replace(/-/g, '/');
}

function calcSimpleShamsi(dateStr, monthsToAdd, daysOffset = 0) {
    const parts = dateStr.replace(/\//g, '-').split('-');
    if (parts.length !== 3) return dateStr;
    let y = parseInt(parts[0], 10), m = parseInt(parts[1], 10), d = parseInt(parts[2], 10);

    m += monthsToAdd;
    d += daysOffset;

    if (d <= 0) {
        m -= 1;
        d += 30;
    } else if (d > 31) {
        d -= 30;
        m += 1;
    }

    while (m > 12) { m -= 12; y += 1; }
    while (m <= 0) { m += 12; y -= 1; }

    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function addShamsiTime(dateStr, monthsToAdd, daysToAdd = 0) {
    const parts = dateStr.replace(/\//g, '-').split('-');
    if (parts.length !== 3) return dateStr;
    let y = parseInt(parts[0], 10), m = parseInt(parts[1], 10), d = parseInt(parts[2], 10);

    d += daysToAdd;
    let currentMonthDays = m <= 6 ? 31 : (m <= 11 ? 30 : 29);
    while (d > currentMonthDays) {
        d -= currentMonthDays;
        m += 1;
        if (m > 12) { m -= 12; y += 1; }
        currentMonthDays = m <= 6 ? 31 : (m <= 11 ? 30 : 29);
    }

    m += monthsToAdd;
    while (m > 12) { m -= 12; y += 1; }

    const newMonthDays = m <= 6 ? 31 : (m <= 11 ? 30 : 29);
    if (d > newMonthDays) d = newMonthDays;

    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function calcShamsiRemainDays(endDateStr) {
    if (!endDateStr) return 0;
    const endParts = endDateStr.replace(/\//g, '-').split('-');
    const todayParts = getShamsiDateSafe(new Date()).split('-');
    if (endParts.length !== 3 || todayParts.length !== 3) return 0;
    const endDays = (parseInt(endParts[0], 10) * 365) + (parseInt(endParts[1], 10) * 30) + parseInt(endParts[2], 10);
    const todayDays = (parseInt(todayParts[0], 10) * 365) + (parseInt(todayParts[1], 10) * 30) + parseInt(todayParts[2], 10);
    return Math.max(0, endDays - todayDays);
}

function calcShamsiPassedDays(startDateStr) {
    if (!startDateStr) return 0;
    const startParts = startDateStr.replace(/\//g, '-').split('-');
    const todayParts = getShamsiDateSafe(new Date()).split('-');
    if (startParts.length !== 3 || todayParts.length !== 3) return 0;
    const startDays = (parseInt(startParts[0], 10) * 365) + (parseInt(startParts[1], 10) * 30) + parseInt(startParts[2], 10);
    const todayDays = (parseInt(todayParts[0], 10) * 365) + (parseInt(todayParts[1], 10) * 30) + parseInt(todayParts[2], 10);
    return todayDays - startDays;
}

function getShortWeekday(dateObj) {
    const w = new Intl.DateTimeFormat('fa-IR', { weekday: 'short' }).format(dateObj);
    return w.replace('شنبه', 'ش').trim();
}

function compressImageToBase64(file, maxSize = 800, quality = 0.5) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = e => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                let w = img.width, h = img.height;
                if (w > h && w > maxSize) { h *= maxSize / w; w = maxSize; }
                else if (h > maxSize) { w *= maxSize / h; h = maxSize; }
                canvas.width = w; canvas.height = h;
                canvas.getContext('2d').drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL('image/jpeg', quality).split(',')[1]);
            };
            img.onerror = reject;
            img.src = e.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}

// ==========================================
// 📡 ارسال یکپارچه گزارش‌ها به بله و پاداش معرف
// ==========================================
function sendBaleReport(title, lines, imageBase64 = '') {
    const text = [title, ...lines].filter(Boolean).join('\n');
    const payload = { text, image_base64: imageBase64 || '' };
    fetch(GAS_REPORT_URL, { method: 'POST', mode: 'no-cors', body: JSON.stringify(payload) }).catch(err => console.log(err));
}

async function rewardReferrer(referralCode, rewardAmount, messageBody) {
    try {
        const payload = {
            action: 'reward_referrer',
            referralCode,
            amount: rewardAmount,
            messageBody
        };
        fetch(GAS_REPORT_URL, { method: 'POST', mode: 'no-cors', body: JSON.stringify(payload) }).catch(err => console.log(err));
    } catch (e) {
        console.error('Error sending reward request to GAS', e);
    }
}

// ==========================================
// 🌗 مدیریت لایوت SPA و تم
// ==========================================
function toggleTheme() {
    const html = document.documentElement;
    if (html.getAttribute('data-theme') === 'dark') {
        html.removeAttribute('data-theme');
        localStorage.setItem('theme', 'light');
    } else {
        html.setAttribute('data-theme', 'dark');
        localStorage.setItem('theme', 'dark');
    }
}
if (localStorage.getItem('theme') === 'light') document.documentElement.removeAttribute('data-theme');

function toggleAppLayout(isLoggedIn) {
    document.querySelector('.app-header').style.display = isLoggedIn ? 'flex' : 'none';
    document.querySelector('.bottom-nav').style.display = isLoggedIn ? 'flex' : 'none';
    if (isLoggedIn) {
        document.getElementById('view-auth-wrap').style.display = 'none';
        switchView('view-dashboard', document.getElementById('navDashboard'));
    } else {
        document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active'));
        document.getElementById('view-auth-wrap').style.display = 'block';
        goToAuthStep('view-phone', 'پرتال جامع راهینو', 'جهت ورود یا ثبت‌نام، شماره موبایل خود را وارد نمایید');
    }
}

function switchView(viewId, navElement) {
    document.querySelectorAll('#mainContentArea > .view-section').forEach(el => el.classList.remove('active'));
    document.getElementById(viewId).classList.add('active');
    if (navElement) {
        document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
        navElement.classList.add('active');
    }
}
