// ==========================================
// 🔗 تنظیمات و اتصال مستقیم به سوپابیس
// ==========================================
const SUPABASE_URL = 'https://etlutqwwqeahevsskjih.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV0bHV0cXd3cWVhaGV2c3NramloIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2MTYwNjIsImV4cCI6MjA5NzE5MjA2Mn0.kXvSQtGM7w28IffQ4JOtv_xtHenyDV0tC70bOd7N7nQ';
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let currentUser = null;
let dbData = { rules: [] };
let activePansion = null;
let availablePansionPlans = [];
let globalUserInstallments = [];

let window14Dates = [];
let dailyCapacities = {};
let userPastReservations = [];
let selectedNewDates = [];
let isFirstEver = false;
let finalAmountToPay = 0;
let base64Image = "";
let appliedDiscountCode = "";
let discountAmount = 0;
let globalUserPastReservations = [];
let pricingTiers = { 1: 220, 2: 210, 3: 200, 4: 190, 5: 180, 6: 175, 7: 170 };
let privateCipSlotPriceMap = {};
let pendingPrivateInvite = null;
let privateInviteReceiptBase64 = "";

// متغیرهای سیستم جدید ظرفیت، کمد و تسویه اجباری کیف پول
let panSettings = { owner_share_percent: 50, total_daily_lockers: 4, locker_daily_price: 30000, base_daily_capacity: 4 };
let releasedSlotsPublicCount = {};
let releasedSlotsPrivateForMe = {};
let lockerUsedCounts = {};
let calculatedLockerDates = [];
let calculatedLockerCost = 0;
let calculatedSeatPricePerDay = 0;
let calculatedNetBill = 0;
let monFinalPayNow = 0;

let monState = {
    txType: 'new', planType: 'none', basePrice: 0, duration: '1',
    payPlan: 'cash',
    startDate: '', renewBaseDate: '', konkurMonths: 9, receiptBase64: "",
    promoCode: "", promoDiscount: 0, isFirstMonthly: true
};

let groupedPlanVariants = {};
let selectedAbsencePolicy = 'shared';
let monFinance = { totalBase: 0, discount: 0, finalPrice: 0, upfront: 0, installments: [] };
let currentInstallmentId = null;
let currentInstallmentAmount = 0;
let instBase64Image = "";
let currentMonPromoData = null;
let currentPromoData = null;

function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => alert('✅ با موفقیت کپی شد.'));
}

const GAS_REPORT_URL = 'https://script.google.com/macros/s/AKfycbz2CXGMkNTKY8Pn--zI4R2l-we9f6jjaCXxYpljlO5trI4IcFxcO46bYm_ogPOHVAm5/exec';

function sendBaleReport(title, lines, imageBase64 = '') {
    const text = [title, ...lines].filter(Boolean).join('\n');
    fetch(GAS_REPORT_URL, {
        method: 'POST',
        mode: 'no-cors',
        body: JSON.stringify({ text, image_base64: imageBase64 || '' })
    }).catch(err => console.log('Bale report error:', err));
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

// ==========================================
// 🛠 توابع کمکی
// ==========================================
function toEngDigits(str) { return str ? str.replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)) : ''; }
function roundDown100k(amount) { return Math.floor(amount / 100000) * 100000; }
function roundDown50k(amount) { return Math.floor(amount / 50000) * 50000; }

function generateReferralCode() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let code = 'RH-';
    for (let i = 0; i < 5; i++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    return code;
}

function getShamsiDateSafe(dateObj) {
    const parts = new Intl.DateTimeFormat('fa-IR-u-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(dateObj);
    let y, m, d;
    for (let p of parts) { if (p.type === 'year') y = p.value; if (p.type === 'month') m = p.value; if (p.type === 'day') d = p.value; }
    return `${y}-${m}-${d}`;
}

function getRelativeDayText(dbDateStr) {
    let todayStr = getShamsiDateSafe(new Date());
    if (dbDateStr === todayStr) return 'امروز';
    let tmrw = new Date(); tmrw.setDate(tmrw.getDate() + 1);
    if (dbDateStr === getShamsiDateSafe(tmrw)) return 'فردا';
    let dayAfter = new Date(); dayAfter.setDate(dayAfter.getDate() + 2);
    if (dbDateStr === getShamsiDateSafe(dayAfter)) return 'پس‌فردا';
    return dbDateStr.replace(/-/g, '/');
}

function calcSimpleShamsi(dateStr, monthsToAdd, daysOffset = 0) {
    let parts = dateStr.replace(/\//g, '-').split('-');
    if (parts.length !== 3) return dateStr;
    let y = parseInt(parts[0]), m = parseInt(parts[1]), d = parseInt(parts[2]);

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

    let mm = m < 10 ? '0' + m : m;
    let dd = d < 10 ? '0' + d : d;
    return `${y}-${mm}-${dd}`;
}

function addShamsiTime(dateStr, monthsToAdd, daysToAdd = 0) {
    let parts = dateStr.replace(/\//g, '-').split('-');
    if (parts.length !== 3) return dateStr;
    let y = parseInt(parts[0]), m = parseInt(parts[1]), d = parseInt(parts[2]);

    d += daysToAdd;
    let currentMonthDays = m <= 6 ? 31 : (m <= 11 ? 30 : 29);
    while (d > currentMonthDays) {
        d -= currentMonthDays;
        m += 1;
        if (m > 12) { m -= 12; y += 1; }
        currentMonthDays = m <= 6 ? 31 : (m <= 11 ? 30 : 29);
    }

    m += monthsToAdd;
    while (m > 12) {
        m -= 12;
        y += 1;
    }

    let newMonthDays = m <= 6 ? 31 : (m <= 11 ? 30 : 29);
    if (d > newMonthDays) d = newMonthDays;

    let mm = m < 10 ? '0' + m : m;
    let dd = d < 10 ? '0' + d : d;
    return `${y}-${mm}-${dd}`;
}

function calcShamsiRemainDays(endDateStr) {
    if (!endDateStr) return 0;
    let endParts = endDateStr.replace(/\//g, '-').split('-');
    let todayStr = getShamsiDateSafe(new Date());
    let todayParts = todayStr.replace(/\//g, '-').split('-');
    if (endParts.length !== 3 || todayParts.length !== 3) return 0;
    let endDays = (parseInt(endParts[0]) * 365) + (parseInt(endParts[1]) * 30) + parseInt(endParts[2]);
    let todayDays = (parseInt(todayParts[0]) * 365) + (parseInt(todayParts[1]) * 30) + parseInt(todayParts[2]);
    return Math.max(0, endDays - todayDays);
}

function copyCard() { navigator.clipboard.writeText('6219861810380484').then(() => alert('✅ شماره کارت کپی شد.')); }

// ==========================================
// 🌗 مدیریت لایوت SPA
// ==========================================
function toggleTheme() {
    const html = document.documentElement;
    if (html.getAttribute('data-theme') === 'dark') {
        html.removeAttribute('data-theme'); localStorage.setItem('theme', 'light');
    } else {
        html.setAttribute('data-theme', 'dark'); localStorage.setItem('theme', 'dark');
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

window.onload = async function() {
    const userPhone = localStorage.getItem('rahino_user_phone');
    if (!userPhone) { document.getElementById('mainLoader').style.display = 'none'; toggleAppLayout(false); }
    else { toggleAppLayout(true); await loadRealDashboardData(userPhone); }
};

// =====================================
// 🔐 توابع احراز هویت (متصل به Supabase Auth)
// =====================================
function goToAuthStep(stepId, title, sub) {
    const authWrap = document.getElementById('view-auth-wrap');
    const targetStep = document.getElementById(stepId);
    if (!authWrap || !targetStep) return;
    authWrap.querySelectorAll('.view-section').forEach(el => el.classList.remove('active'));
    targetStep.classList.add('active');
    document.getElementById('authHeaderTitle').innerText = title;
    document.getElementById('authHeaderSub').innerText = sub;
}

async function checkUserPhone() {
    const phone = toEngDigits(document.getElementById('inpPhone').value.trim());
    if (!phone || phone.length < 10) return alert('شماره موبایل نامعتبر است.');
    document.getElementById('mainLoader').style.display = 'flex';

    try {
        const { data, error } = await supabaseClient.rpc('check_user_status', { p_phone: phone });
        document.getElementById('mainLoader').style.display = 'none';

        if (error) {
            console.error("Supabase Error:", error);
            return alert('ارتباط با سرور برقرار نشد. لطفاً وضعیت اینترنت یا VPN خود را بررسی کنید.');
        }

        if (!data || data.length === 0) {
            goToAuthStep('view-register', 'تکمیل اطلاعات پرونده', 'جهت صدور دسترسی، فرم زیر را تکمیل نمایید');
            return;
        }

        let user = data[0];
        if (user.status === 'pending') {
            goToAuthStep('view-pending', 'وضعیت پرونده', 'نیاز به تایید مدیریت');
        } else if (user.status === 'blocked') {
            goToAuthStep('view-blocked', 'وضعیت پرونده', 'دسترسی محدود شده است');
        } else if (!user.has_password) {
            document.getElementById('recovPhoneStore').value = phone;
            goToAuthStep('view-set-password', 'ارتقای امنیت حساب', 'لطفاً رمز عبور خود را تنظیم کنید');
        } else {
            if (user.security_question) {
                document.getElementById('recoveryQuestionText').innerText = `سوال: ${user.security_question}`;
                document.getElementById('recovPhoneStore').value = phone;
            }
            goToAuthStep('view-login', 'ورود به حساب کاربری', 'خوش آمدید! لطفاً رمز عبور خود را وارد کنید');
        }
    } catch (e) {
        document.getElementById('mainLoader').style.display = 'none';
        alert("خطای اتصال به اینترنت یا سرور");
    }
}

async function submitSetPassword() {
    const phone = document.getElementById('recovPhoneStore').value;
    const pass = document.getElementById('setNewPass').value.trim();
    const secQ = document.getElementById('setSecQ').value;
    const secA = document.getElementById('setSecA').value.trim();

    if (!pass || pass.length < 6 || !secQ || !secA) return alert('لطفا تمام فیلدها را به درستی تکمیل کنید.');

    document.getElementById('mainLoader').style.display = 'flex';
    try {
        const { error: authError } = await supabaseClient.auth.signUp({
            email: phone + '@rahino.ir',
            password: pass
        });
        if (authError) throw authError;

        const { data: existingUser } = await supabaseClient.from('users').select('referral_code').eq('phone_number', phone).single();
        let refCode = (existingUser && existingUser.referral_code) ? existingUser.referral_code : generateReferralCode();

        const { error: dbError } = await supabaseClient.from('users')
            .update({
                password: pass,
                security_question: secQ,
                security_answer: secA,
                referral_code: refCode
            })
            .eq('phone_number', phone);
        if (dbError) throw dbError;

        document.getElementById('mainLoader').style.display = 'none';
        localStorage.setItem('rahino_user_phone', phone);
        alert('رمز عبور با موفقیت ثبت شد.');
        window.location.reload();
    } catch (e) {
        document.getElementById('mainLoader').style.display = 'none';
        alert("خطا در ثبت اطلاعات.");
    }
}

async function submitRegistration() {
    const phone = toEngDigits(document.getElementById('inpPhone').value.trim());
    let gradeVal = document.getElementById('regGrade').value === "" ? null : document.getElementById('regGrade').value;
    let secQVal = document.getElementById('regSecQ').value === "" ? null : document.getElementById('regSecQ').value;
    const pass = document.getElementById('regPass').value.trim();

    const userData = {
        full_name: document.getElementById('regName').value.trim(),
        grade: gradeVal,
        major: document.getElementById('regMajor').value.trim(),
        school_name: document.getElementById('regSchool').value.trim(),
        password: pass,
        security_question: secQVal,
        security_answer: document.getElementById('regSecA').value.trim(),
        invited_by: toEngDigits(document.getElementById('regReferral').value.trim().toUpperCase()) || null,
        referral_code: generateReferralCode(),
        wallet_balance: 0
    };

    if (!userData.full_name || !userData.grade || !userData.major || !userData.school_name || !pass || !userData.security_question || !userData.security_answer) {
        return alert('تکمیل تمامی فیلدها الزامی است.');
    }
    if (pass.length < 6) return alert('رمز عبور باید حداقل ۶ کاراکتر باشد.');

    document.getElementById('mainLoader').style.display = 'flex';
    try {
        const { error: authError } = await supabaseClient.auth.signUp({
            email: phone + '@rahino.ir',
            password: pass
        });
        if (authError) throw authError;

        const { error: dbError } = await supabaseClient.from('users')
            .update(userData)
            .eq('phone_number', phone);
        if (dbError) throw dbError;

        await supabaseClient.auth.signOut();

        document.getElementById('regDoneName').innerText = userData.full_name;
        document.getElementById('regDonePhone').innerText = phone;
        document.getElementById('regDonePass').innerText = pass;
        document.getElementById('regDoneSecQ').innerText = userData.security_question;
        document.getElementById('regDoneSecA').innerText = userData.security_answer;

        document.getElementById('mainLoader').style.display = 'none';
        sendBaleReport('🆕 ثبت‌نام کاربر جدید', [
            `👤 نام: ${userData.full_name}`,
            `📱 موبایل: ${phone}`,
            `🎓 پایه/رشته: ${userData.grade} - ${userData.major}`,
            `🏫 مدرسه: ${userData.school_name}`,
            `🎁 کد معرف واردشده: ${userData.invited_by || 'ندارد'}`,
            `🔑 کد معرف صادرشده: ${userData.referral_code}`,
            '⏳ وضعیت: در انتظار تایید مدیریت'
        ]);
        goToAuthStep('registerSuccessCard', 'ثبت‌نام تکمیل شد', 'از این صفحه اسکرین‌شات بگیرید');
    } catch (e) {
        document.getElementById('mainLoader').style.display = 'none';
        alert("خطا در ثبت‌نام.");
    }
}
async function submitLogin() {
    const phone = toEngDigits(document.getElementById('inpPhone').value.trim());
    const pass = document.getElementById('inpLoginPass').value.trim();
    if (!pass || pass.length < 6) return alert('رمز عبور باید حداقل ۶ کاراکتر باشد.');

    document.getElementById('mainLoader').style.display = 'flex';
    try {
        let { error: authError } = await supabaseClient.auth.signInWithPassword({
            email: phone + '@rahino.ir',
            password: pass
        });

        if (authError) {
            const { data: isOldUser } = await supabaseClient.rpc('verify_old_password', { p_phone: phone, p_pass: pass });
            if (isOldUser) {
                const { error: signUpError } = await supabaseClient.auth.signUp({
                    email: phone + '@rahino.ir',
                    password: pass
                });
                if (signUpError) {
                    document.getElementById('mainLoader').style.display = 'none';
                    return alert('خطا در همگام‌سازی حساب کاربری.');
                }
            } else {
                document.getElementById('mainLoader').style.display = 'none';
                return alert('رمز عبور اشتباه است.');
            }
        }

        const { data: userData } = await supabaseClient.from('users').select('status').eq('phone_number', phone).single();
        if (userData && userData.status !== 'active') {
            await supabaseClient.auth.signOut();
            document.getElementById('mainLoader').style.display = 'none';
            return alert('حساب شما در انتظار تایید است یا مسدود شده است.');
        }

        localStorage.setItem('rahino_user_phone', phone);
        window.location.reload();
    } catch (e) {
        document.getElementById('mainLoader').style.display = 'none';
        alert("خطا در ارتباط با دیتابیس");
    }
}

async function submitRecovery() {
    const phone = document.getElementById('recovPhoneStore').value;
    const answer = document.getElementById('inpRecoveryAns').value.trim();
    const newPass = document.getElementById('inpRecoveryNewPass').value.trim();
    if (!phone || !answer || newPass.length < 6) return alert('اطلاعات ناقص است.');

    document.getElementById('mainLoader').style.display = 'flex';
    try {
        const { data, error: fetchError } = await supabaseClient.from('users').select('security_answer').eq('phone_number', phone).single();
        if (fetchError || !data || data.security_answer.trim() !== answer.trim()) {
            document.getElementById('mainLoader').style.display = 'none'; return alert('پاسخ سوال امنیتی اشتباه است.');
        }
        const { error: updateError } = await supabaseClient.from('users').update({ password: newPass }).eq('phone_number', phone);
        document.getElementById('mainLoader').style.display = 'none';
        if (!updateError) {
            alert('✅ رمز تغییر کرد. لطفاً با رمز جدید وارد شوید.');
            document.getElementById('inpLoginPass').value = '';
            goToAuthStep('view-login', 'ورود به حساب کاربری', 'لطفاً رمز عبور خود را وارد کنید');
        } else alert('خطا در تغییر رمز عبور.');
    } catch (e) { document.getElementById('mainLoader').style.display = 'none'; alert("خطا در ارتباط با دیتابیس"); }
}

function logout() {
    if (confirm("آیا از حساب کاربری خود خارج می‌شوید؟")) { localStorage.removeItem('rahino_user_phone'); window.location.reload(); }
}

// ==========================================
// ⚡ دریافت داده‌های داشبورد (سوپابیس)
// ==========================================
async function loadRealDashboardData(phone) {
    try {
        const [userRes, pansionRes, consultRes, instRes, servicesRes, rulesRes, dailyRes, notifRes, subsHistRes] = await Promise.all([
            supabaseClient.from('users').select('*').eq('phone_number', phone).single(),
            supabaseClient.from('pan_monthly_subs').select('*').eq('phone_number', phone).eq('status', 'active'),
            supabaseClient.from('subscriptions').select('*').eq('user_phone', phone).eq('status', 'active').eq('service_category', 'consult'),
            supabaseClient.from('pan_installments').select('*').eq('phone_number', phone),
            supabaseClient.from('services').select('*').eq('category', 'pansion').eq('is_active', true),
            supabaseClient.from('terms_and_rules').select('*'),
            supabaseClient.from('pan_reservations').select('reserved_dates').eq('phone_number', phone),
            supabaseClient.from('pan_notifications').select('*').eq('phone_number', phone).order('created_at', { ascending: false }),
            supabaseClient.from('pan_monthly_subs').select('id').eq('phone_number', phone)
        ]);

        document.getElementById('mainLoader').style.display = 'none';
        if (userRes.error || !userRes.data) {
            showToast('اطلاعات کاربری یافت نشد.', 'error');
            logout();
            return;
        }

        currentUser = userRes.data;
        dbData.rules = rulesRes.data || [];
        monState.isFirstMonthly = !subsHistRes.data || subsHistRes.data.length === 0;

        let consult = (consultRes.data && consultRes.data.length > 0) ? consultRes.data[0] : null;
        let installments = instRes.data || [];
        globalUserInstallments = installments;
        let availablePlans = servicesRes.data || [];

        let pansionData = pansionRes.data || [];
        let pansion = null;

        if (pansionData.length > 0) {
            let subs = pansionData.sort((a, b) => a.start_date.localeCompare(b.start_date));
            let firstSub = subs[0];
            let lastSub = subs[subs.length - 1];

            pansion = {
                ...firstSub,
                service_type: firstSub.plan_type,
                end_date: lastSub.end_date,
                all_subs: subs
            };
        }

        activePansion = pansion;
        availablePansionPlans = availablePlans;

        let allDailyDates = [];
        if (dailyRes.data) {
            dailyRes.data.forEach(r => {
                let dates = r.reserved_dates;
                try { if (typeof dates === 'string') dates = JSON.parse(dates); } catch (e) {}
                if (Array.isArray(dates)) allDailyDates.push(...dates);
            });
        }
        globalUserPastReservations = allDailyDates;
        let todayShamsi = getShamsiDateSafe(new Date());
        let nextDaily = globalUserPastReservations.filter(d => d >= todayShamsi).sort()[0] || null;

        document.getElementById('uiUserFullName').innerText = `سلام، ${currentUser.full_name.split(' ')[0]} عزیز`;
        document.getElementById('uiUserGradeMajor').innerText = `پایه ${currentUser.grade || 'نامشخص'} (${currentUser.major || 'نامشخص'})`;
        let wBal = Number(currentUser.wallet_balance || 0);
        document.getElementById('uiWalletBalance').innerHTML = `${wBal.toLocaleString()} <span>تومان</span>`;
        if (wBal >= 500000) document.getElementById('btnWithdraw').style.display = 'block';

        renderInstallments(installments);
        renderMessages(notifRes.data || []);
        initMonthlyBooking();
        renderProfile();

        if (pansion) {
            document.getElementById('badgePansion').innerText = 'فعال';
            document.getElementById('badgePansion').className = 'srv-badge';
            document.getElementById('pansionActiveData').style.display = 'block';
            document.getElementById('pansionInactiveData').style.display = 'none';
            document.getElementById('uiPanType').innerHTML = `<span style="direction:ltr; display:inline-block;">${pansion.service_type.toUpperCase()}</span>`;
            document.getElementById('uiPanStart').innerText = pansion.start_date ? pansion.start_date.replace(/-/g, '/') : '--';
            document.getElementById('uiPanEnd').innerText = pansion.end_date ? pansion.end_date.replace(/-/g, '/') : '--';
            document.getElementById('uiPanRemainTxt').innerText = `${calcShamsiRemainDays(pansion.end_date)} روز`;
            document.getElementById('cardDaily').style.display = 'none';
            document.getElementById('navDaily').style.display = 'none';
            renderGatewayActive(pansion);
        } else {
            document.getElementById('cardDaily').style.display = 'block';
            document.getElementById('navDaily').style.display = 'flex';
            if (nextDaily) {
                document.getElementById('badgeDaily').innerText = 'دارای رزرو';
                document.getElementById('badgeDaily').className = 'srv-badge';
                document.getElementById('dailyActiveData').style.display = 'block';
                document.getElementById('dailyInactiveData').style.display = 'none';
                document.getElementById('uiNextDailyDate').innerText = getRelativeDayText(nextDaily);
            }
            await initializeBookingEngine();
            renderGatewayInactive(availablePlans, currentUser.grade);
        }

        if (consult) {
            document.getElementById('badgeConsult').innerText = 'فعال';
            document.getElementById('badgeConsult').className = 'srv-badge';
            document.getElementById('consultActiveData').style.display = 'block';
            document.getElementById('consultInactiveData').style.display = 'none';
            document.getElementById('uiConType').innerText = `طرح ${consult.service_type}`;
            if (consult.end_date) document.getElementById('uiConDays').innerText = getShamsiDateSafe(new Date(consult.end_date)).replace(/-/g, '/');
        }
    } catch (error) {
        document.getElementById('mainLoader').style.display = 'none';
        showToast('خطا در دریافت اطلاعات.', 'error');
        console.error(error);
    }
}

function formatShamsiFromIso(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return isoStr.split('T')[0].replace(/-/g, '/');
    const datePart = getShamsiDateSafe(d).replace(/-/g, '/');
    const timePart = d.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tehran' });
    return `${datePart} - ${timePart}`;
}

function renderMessages(messages) {
    const container = document.getElementById('messagesContainer');
    if (!messages || messages.length === 0) {
        container.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 12px; padding: 20px;">پیامی ندارید.</div>';
        return;
    }
    let html = '';
    messages.forEach(msg => {
        let isRead = Boolean(msg.is_read);
        html += `
            <div onclick="markNotificationRead('${msg.id}', this)" style="cursor:pointer; padding: 15px; border-bottom: 1px solid var(--glass-border); ${isRead ? 'opacity: 0.6;' : ''}">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <strong style="color: var(--text-main); font-size: 13px;">${msg.title} ${isRead ? '' : '<span class="unread-badge" style="color:var(--danger); font-size:10px;">(جدید)</span>'}</strong>
                    <span style="font-size: 10px; color: var(--text-muted);">${formatShamsiFromIso(msg.created_at)}</span>
                </div>
                <div style="font-size: 11px; color: var(--text-muted); line-height: 1.8; text-align: justify;">${msg.body}</div>
            </div>`;
    });
    container.innerHTML = html;
}

async function markNotificationRead(notifId, el) {
    if (!notifId) return;
    const badge = el ? el.querySelector('.unread-badge') : null;
    if (!badge) return;

    badge.remove();
    if (el) el.style.opacity = '0.6';

    const { error } = await supabaseClient
        .from('pan_notifications')
        .update({ is_read: true })
        .eq('id', notifId)
        .eq('phone_number', currentUser.phone_number);

    if (error) console.error('Mark read error:', error);
}
async function rewardReferrer(referralCode, rewardAmount, messageBody) {
    try {
        const gasUrl = "https://script.google.com/macros/s/AKfycbz2CXGMkNTKY8Pn--zI4R2l-we9f6jjaCXxYpljlO5trI4IcFxcO46bYm_ogPOHVAm5/exec";
        const payload = {
            action: 'reward_referrer',
            referralCode: referralCode,
            amount: rewardAmount,
            messageBody: messageBody
        };
        fetch(gasUrl, { method: 'POST', mode: 'no-cors', body: JSON.stringify(payload) }).catch(err => console.log(err));
    } catch (e) { console.error("Error sending reward request to GAS", e); }
}

// ==========================================
// 🗓 رزرو ماهانه
// ==========================================
function updateRules() {
    let rules = [];
    let nGrade = currentUser ? currentUser.grade : 'all';
    if (dbData && dbData.rules) {
        dbData.rules.filter(r => {
            let categoryMatch = (r.target_category === 'all' || (monState.planType !== 'none' && r.target_category === 'pansion'));
            return categoryMatch && (r.target_grade === 'all' || r.target_grade === nGrade);
        }).forEach(r => {
            let lines = r.rule_text.split(/\n|\*/).filter(line => line.trim() !== '');
            rules.push(...lines);
        });
    }
    const rulesContainer = document.getElementById('dynamicRules');
    if (rulesContainer) {
        if (rules.length > 0) rulesContainer.innerHTML = rules.map(r => `<li>${r.trim()}</li>`).join('');
        else rulesContainer.innerHTML = '<li>قوانین آموزشگاه را می‌پذیرم.</li>';
    }
}

function initMonthlyBooking() {
    let today = new Date();
    let options = [
        { text: `امروز`, date: getShamsiDateSafe(today) },
        { text: `فردا`, date: getShamsiDateSafe(new Date(today.getTime() + 86400000)) },
        { text: `پس‌فردا`, date: getShamsiDateSafe(new Date(today.getTime() + 172800000)) }
    ];

    let chipsHtml = '';
    options.forEach((o, index) => {
        let activeCls = index === 0 ? 'active' : '';
        if (index === 0) { monState.startDate = o.date; monState.startDateIndex = 0; }
        chipsHtml += `<div class="date-chip ${activeCls}" onclick="setMonDate('${o.date}', ${index}, this)">
                        <div style="font-size:13px; font-weight:900;">${o.text}</div>
                        <div style="font-size:10px; font-weight:normal; margin-top:4px;">${o.date.replace(/-/g, '/')}</div>
                      </div>`;
    });
    document.getElementById('monDateChipsContainer').innerHTML = chipsHtml;
    updateRules();
}

function renderGatewayActive(pansion) {
    document.getElementById('activeSubGateway').style.display = 'block';
    document.getElementById('noSubGateway').style.display = 'none';
    let remainDays = calcShamsiRemainDays(pansion.end_date);

    const pType = (pansion.service_type || pansion.plan_type || '').toLowerCase();
    const isVip = pType === 'vip' || pType.startsWith('vip_');
    const isCip = pType === 'cip' || pType.startsWith('cip_');
    const isExclusive = (pansion.absence_policy || (pType.endsWith('_exclusive') ? 'exclusive' : 'shared')) === 'exclusive';

    const displayType = pType === 'vip_exclusive' ? 'VIP (انعطاف‌پذیر)'
        : pType === 'vip_shared' ? 'VIP (اقتصادی)'
        : pType.toUpperCase();

    let html = `<div class="gateway-card"><div class="gw-header"><div><div style="font-size: 11px; opacity: 0.9;">پانسیون و میز اختصاصی</div><div class="gw-title" style="direction: rtl;">طرح <span style="direction: ltr; display: inline-block; font-family: sans-serif;">${displayType}</span></div></div><div class="gw-status">✔ فعال</div></div><div class="gw-progress-container"><div class="gw-progress-texts"><span>تا ${pansion.end_date.replace(/-/g, '/')}</span><span>${remainDays} روز مانده</span></div><div class="progress-track"><div class="progress-fill" style="width: 100%;"></div></div></div></div>`;
    document.getElementById('gwCardContainer').innerHTML = html;

    const btnVip = document.getElementById('btnVipAbsence');
    const btnCip = document.getElementById('btnCipInvite');
    const btnStu = document.getElementById('btnStudentPlanDays');

    if (btnVip) btnVip.style.display = (isVip && isExclusive) ? 'block' : 'none';
    if (btnCip) btnCip.style.display = isCip ? 'block' : 'none';
    if (btnStu) btnStu.style.display = 'none';
    loadMyPrivateInvites();
}

function toggleMonthlyDrawer(drawerId) {
    const target = document.getElementById(drawerId);
    if (!target) return;
    const isOpen = target.classList.contains('active');
    document.querySelectorAll('.inline-drawer-panel').forEach(p => p.classList.remove('active'));
    if (!isOpen) {
        target.classList.add('active');
        if (drawerId === 'vipAbsenceDrawer') loadMyReleasedSlots();
        if (drawerId === 'cipInviteDrawer') loadMyCipInvites();
        // if (drawerId === 'studentPlanDrawer') loadStudentPlanDays();
        setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
    }
}

function getShortWeekday(dateObj) {
    const w = new Intl.DateTimeFormat('fa-IR', { weekday: 'short' }).format(dateObj);
    return w.replace('شنبه', 'ش').trim();
}

// ==========================================
// 🎁 دعوت‌نامه‌های اختصاصی و ارتقای CIP برای ماهانه‌ها
// ==========================================
let pendingCipUpgrade = null;
let cipPayReceiptBase64 = "";
let cipGuestNameMap = {};

async function loadMyPrivateInvites() {
    const box = document.getElementById('myPrivateInvitesBox');
    const list = document.getElementById('myPrivateInvitesList');
    const upgBox = document.getElementById('myCipUpgradesBox');
    const upgList = document.getElementById('myCipUpgradesList');
    if (!currentUser) return;

    const todayShamsi = getShamsiDateSafe(new Date()).replace(/\//g, '-');

    const [invRes, setRes, upgRes] = await Promise.all([
        supabaseClient.from('pan_released_slots')
            .select('*')
            .eq('release_type', 'private')
            .eq('target_friend_phone', currentUser.phone_number)
            .eq('status', 'available')
            .gte('target_date', todayShamsi)
            .order('target_date', { ascending: true }),
        supabaseClient.from('pan_settings').select('key, value').in('key', ['cip_daily_price', 'owner_share_percent']),
        supabaseClient.from('pan_cip_transfers')
            .select('*')
            .eq('invite_mode', 'vip_upgrade')
            .eq('guest_phone', currentUser.phone_number)
            .eq('status', 'pending')
            .gte('target_date', todayShamsi)
            .order('target_date', { ascending: true })
    ]);

    const setMap = {};
    (setRes.data || []).forEach(r => { setMap[r.key] = Number(r.value); });
    const cipPrice = setMap.cip_daily_price || 350000;
    const sharePct = setMap.owner_share_percent || 50;
    const invites = invRes.data || [];

    if (box && list) {
        if (invites.length === 0) box.style.display = 'none';
        else {
            box.style.display = 'block';
            list.innerHTML = invites.map(slot => {
                const isCip = (slot.owner_plan_type || '').toLowerCase() === 'cip';
                const price = slot.custom_price ? Number(slot.custom_price) : (isCip ? cipPrice : (pricingTiers[1] || 250) * 1000);
                return `<div class="history-item" style="gap:10px;">
                    <div><div class="history-date">${slot.target_date.replace(/-/g, '/')} — ${isCip ? 'میز CIP' : 'میز روزانه'}</div>
                    <div style="font-size:11px; color:var(--success); margin-top:3px;">مبلغ: ${price.toLocaleString()} تومان</div></div>
                    <button class="btn-action primary" style="flex:0 0 auto; padding:8px 14px;" onclick="acceptPrivateInvite('${slot.id}', ${price}, '${slot.target_date}')">رزرو این روز</button>
                </div>`;
            }).join('');
        }
    }

    const upgrades = upgRes.data || [];
    if (upgBox && upgList) {
        if (upgrades.length === 0) upgBox.style.display = 'none';
        else {
            upgBox.style.display = 'block';
            upgList.innerHTML = upgrades.map(tr => {
                const isPaid = Boolean(tr.charge_guest) && !Boolean(tr.cip_waives_share);
                const amount = isPaid ? Math.round((Number(tr.custom_amount || cipPrice) * sharePct) / 100) : 0;
                const feeNote = isPaid ? `پرداخت ${amount.toLocaleString()} تومان` : 'رایگان / توافقی';
                return `<div class="history-item" style="gap:8px; flex-wrap:wrap;">
                    <div><div class="history-date">${tr.target_date.replace(/-/g, '/')} — ${feeNote}</div>
                    <div style="font-size:10.5px; color:var(--text-muted); margin-top:2px;">با تأیید، میز VIP شما برای رزرو روزانه باز می‌شود.</div></div>
                    <div style="display:flex; gap:6px;">
                        <button class="btn-action primary" style="padding:7px 12px;" onclick="respondCipUpgrade('${tr.id}', true, ${amount}, '${tr.target_date}')">تأیید</button>
                        <button class="btn-action" style="padding:7px 12px; color:var(--danger);" onclick="respondCipUpgrade('${tr.id}', false, 0, '${tr.target_date}')">رد</button>
                    </div>
                </div>`;
            }).join('');
        }
    }
}

function handleCipPayFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const MAX_SIZE = 800;
            let w = img.width, h = img.height;
            if (w > h && w > MAX_SIZE) { h *= MAX_SIZE / w; w = MAX_SIZE; }
            else if (h > MAX_SIZE) { w *= MAX_SIZE / h; h = MAX_SIZE; }
            canvas.width = w; canvas.height = h;
            canvas.getContext('2d').drawImage(img, 0, 0, w, h);
            cipPayReceiptBase64 = canvas.toDataURL('image/jpeg', 0.5).split(',')[1];
            if (pendingPrivateInvite) privateInviteReceiptBase64 = cipPayReceiptBase64;
            document.getElementById('cipPayUploadText').innerText = '✅ فیش آماده ارسال';
            document.getElementById('btnConfirmCipPay').disabled = false;
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(file);
}

function closeCipUpgradePayModal() {
    pendingCipUpgrade = null;
    cipPayReceiptBase64 = "";
    document.getElementById('cipUpgradePayModal').style.display = 'none';
    pendingPrivateInvite = null;
    privateInviteReceiptBase64 = "";
    document.getElementById('btnConfirmCipPay').onclick = confirmCipUpgradeWithReceipt;
}

async function respondCipUpgrade(transferId, accept, amount = 0, targetDate = '') {
    if (!accept) {
        document.getElementById('mainLoader').style.display = 'flex';
        await supabaseClient.from('pan_cip_transfers')
            .update({ status: 'rejected', responded_at: new Date().toISOString() })
            .eq('id', transferId).eq('guest_phone', currentUser.phone_number);
        document.getElementById('mainLoader').style.display = 'none';
        showToast('دعوت ارتقای CIP رد شد.', 'info');
        return loadMyPrivateInvites();
    }

    if (amount > 0) {
        pendingCipUpgrade = { transferId, amount, targetDate };
        cipPayReceiptBase64 = "";
        document.getElementById('cipPayAmountTxt').innerText = `${amount.toLocaleString()} تومان`;
        document.getElementById('cipPayUploadText').innerText = 'آپلود تصویر فیش واریزی';
        document.getElementById('btnConfirmCipPay').disabled = true;
        document.getElementById('cipUpgradePayModal').style.display = 'flex';
        return;
    }

    await executeCipUpgradeRpc(transferId, 0, "", targetDate);
}

async function confirmCipUpgradeWithReceipt() {
    if (!pendingCipUpgrade || !cipPayReceiptBase64) return;
    const { transferId, amount, targetDate } = pendingCipUpgrade;
    const receipt = cipPayReceiptBase64;
    closeCipUpgradePayModal();
    await executeCipUpgradeRpc(transferId, amount, receipt, targetDate);
}

async function executeCipUpgradeRpc(transferId, amount, receiptBase64, targetDate = '') {
    document.getElementById('mainLoader').style.display = 'flex';
    try {
        const { data, error } = await supabaseClient.rpc('accept_vip_to_cip_transfer', {
            p_transfer_id: transferId,
            p_vip_phone: currentUser.phone_number
        });
        if (error) throw error;

        const finalDate = (data && data.target_date) ? data.target_date : targetDate;
        const cipOwnerName = (data && data.cip_name) ? data.cip_name : 'صاحب CIP';
        const guestName = (data && data.guest_name) ? data.guest_name : currentUser.full_name;
        const gasUrl = "https://script.google.com/macros/s/AKfycbz2CXGMkNTKY8Pn--zI4R2l-we9f6jjaCXxYpljlO5trI4IcFxcO46bYm_ogPOHVAm5/exec";
        const modeTxt = amount > 0 ? `💳 تأیید ارتقای VIP به CIP (پولی)` : `🎁 تأیید ارتقای VIP به CIP (رایگان/توافقی)`;

        fetch(gasUrl, {
            method: 'POST',
            mode: 'no-cors',
            body: JSON.stringify({
                text: `${modeTxt}\n👑 از: ${cipOwnerName}\n👤 به: ${guestName}\n📅 تاریخ: ${finalDate.replace(/-/g, '/')}\n💰 مبلغ: ${amount.toLocaleString()} تومان`,
                image_base64: amount > 0 ? receiptBase64 : ""
            })
        }).catch(() => {});

        document.getElementById('mainLoader').style.display = 'none';
        showToast('ارتقای CIP تأیید و ۱ ظرفیت روزانه از میز VIP باز شد.', 'success');
        await loadMyPrivateInvites();
        await loadMyReleasedSlots();
    } catch (e) {
        document.getElementById('mainLoader').style.display = 'none';
        showToast(e.message || 'خطا در تأیید دعوت.', 'error');
    }
}

async function acceptPrivateInvite(slotId, price, targetDate) {
    const wBal = Number(currentUser.wallet_balance || 0);
    const buffetDebt = wBal < 0 ? Math.abs(wBal) : 0;
    const walletCreditUsed = wBal > 0 ? Math.min(wBal, price) : 0;
    const payable = Math.max(0, price + buffetDebt - walletCreditUsed);

    if (payable > 0) {
        pendingPrivateInvite = { slotId, price, payable, buffetDebt, walletCreditUsed, targetDate };
        privateInviteReceiptBase64 = "";
        document.getElementById('cipPayAmountTxt').innerText = `${payable.toLocaleString()} تومان`;
        document.getElementById('cipPayUploadText').innerText = 'آپلود تصویر فیش واریزی';
        document.getElementById('btnConfirmCipPay').disabled = true;
        document.getElementById('btnConfirmCipPay').onclick = confirmPrivateInviteWithReceipt;
        document.getElementById('cipUpgradePayModal').style.display = 'flex';
        return;
    }

    await finalizePrivateInviteBooking(slotId, price, 0, buffetDebt, walletCreditUsed, "");
}

async function confirmPrivateInviteWithReceipt() {
    if (!pendingPrivateInvite || !privateInviteReceiptBase64) return;
    const { slotId, price, payable, buffetDebt, walletCreditUsed } = pendingPrivateInvite;
    const receipt = privateInviteReceiptBase64;
    pendingPrivateInvite = null;
    privateInviteReceiptBase64 = "";
    document.getElementById('btnConfirmCipPay').onclick = confirmCipUpgradeWithReceipt;
    document.getElementById('cipUpgradePayModal').style.display = 'none';
    await finalizePrivateInviteBooking(slotId, price, payable, buffetDebt, walletCreditUsed, receipt);
}

async function finalizePrivateInviteBooking(slotId, price, payable, buffetDebt, walletCreditUsed, receiptBase64) {
    document.getElementById('mainLoader').style.display = 'flex';
    const { data, error } = await supabaseClient.from('pan_released_slots')
        .update({ status: 'booked', booked_by_phone: currentUser.phone_number, booked_price: price })
        .eq('id', slotId)
        .eq('status', 'available')
        .select('id, target_date');

    if (error || !data || data.length === 0) {
        document.getElementById('mainLoader').style.display = 'none';
        showToast('این دعوت‌نامه قبلاً رزرو یا لغو شده است.', 'error');
        return loadMyPrivateInvites();
    }

    const wBal = Number(currentUser.wallet_balance || 0);
    if (wBal !== 0) {
        const newBal = wBal < 0 ? 0 : Math.max(0, wBal - price);
        await supabaseClient.from('users').update({ wallet_balance: newBal }).eq('phone_number', currentUser.phone_number);
        currentUser.wallet_balance = newBal;
    }

    let breakdown = `🎟️ رزرو دعوت اختصاصی\n👤 کاربر: ${currentUser.full_name}\n📅 تاریخ: ${(data[0].target_date || '').replace(/-/g, '/')}\n💵 مبلغ پایه رزرو: ${Number(price).toLocaleString()} تومان`;
    if (buffetDebt > 0) {
        breakdown += `\n🍽️ بدهی بوفه (تسویه اجباری): +${Number(buffetDebt).toLocaleString()} تومان`;
    }
    if (walletCreditUsed > 0) {
        breakdown += `\n💳 کسر از اعتبار کیف پول: -${Number(walletCreditUsed).toLocaleString()} تومان`;
    }
    breakdown += `\n💰 جمع واریزی/قابل پرداخت: ${Number(payable).toLocaleString()} تومان`;

    const gasUrl = "https://script.google.com/macros/s/AKfycbz2CXGMkNTKY8Pn--zI4R2l-we9f6jjaCXxYpljlO5trI4IcFxcO46bYm_ogPOHVAm5/exec";
    fetch(gasUrl, {
        method: 'POST',
        mode: 'no-cors',
        body: JSON.stringify({
            text: breakdown,
            image_base64: receiptBase64 || ""
        })
    }).catch(() => {});

    document.getElementById('mainLoader').style.display = 'none';
    showToast('دعوت‌نامه با موفقیت رزرو شد.', 'success');
    await loadMyPrivateInvites();
}

// ==========================================
// 🏖️ عدم حضور VIP (تقویم ۷ ستونه)
// ==========================================
let vipSelectedDays = [];
let vipAlreadyReleasedDates = [];

function toggleFriendPhoneInput() {
    const isPrivate = document.getElementById('chkVipPrivate').checked;
    document.getElementById('vipFriendPhoneGroup').style.display = isPrivate ? 'block' : 'none';
}

function renderVipAbsenceGrid() {
    const grid = document.getElementById('vipAbsenceGrid');
    if (!grid) return;
    grid.innerHTML = '';

    for (let i = 0; i < 14; i++) {
        let d = new Date(); d.setDate(d.getDate() + i);
        let shamsi = getShamsiDateSafe(d).replace(/\//g, '-');
        let miladi = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' });
        const dayNum = shamsi.split('-')[2];
        const shortDay = getShortWeekday(d);

        let isReleased = vipAlreadyReleasedDates.includes(shamsi);
        let isSelected = vipSelectedDays.some(item => item.shamsi === shamsi);

        let cls = 'compact-day-cell';
        let sub = 'آزاد';
        let clickAttr = '';

        if (isReleased) { cls += ' disabled'; sub = 'ثبت‌شده'; }
        else if (isSelected) { cls += ' selected'; sub = 'عدم حضور'; clickAttr = `onclick="toggleVipAbsenceDate('${shamsi}','${miladi}')"`; }
        else { clickAttr = `onclick="toggleVipAbsenceDate('${shamsi}','${miladi}')"`; }

        grid.innerHTML += `<div class="${cls}" ${clickAttr}><div class="c-weekday">${shortDay}</div><div class="c-num">${dayNum}</div><div class="c-sub">${sub}</div></div>`;
    }

    const btn = document.getElementById('btnSubmitVipAbs');
    btn.disabled = vipSelectedDays.length === 0;
    btn.innerText = vipSelectedDays.length > 0 ? `ثبت عدم حضور (${vipSelectedDays.length} روز)` : 'ثبت عدم حضور (۰ روز)';
}

function toggleVipAbsenceDate(shamsi, miladi) {
    if (vipSelectedDays.some(item => item.shamsi === shamsi)) vipSelectedDays = vipSelectedDays.filter(item => item.shamsi !== shamsi);
    else vipSelectedDays.push({ shamsi, miladi });
    renderVipAbsenceGrid();
}

async function loadMyReleasedSlots() {
    const container = document.getElementById('vipReleasedList');
    const { data, error } = await supabaseClient.from('pan_released_slots')
        .select('*').eq('owner_phone', currentUser.phone_number).neq('status', 'cancelled')
        .order('target_date', { ascending: false });

    vipAlreadyReleasedDates = data ? data.map(s => s.target_date) : [];
    renderVipAbsenceGrid();

    if (error || !data || data.length === 0) {
        container.innerHTML = '<div style="text-align:center; font-size:11px; color:#94a3b8;">موردی ثبت نشده است.</div>';
        return;
    }

    const statusMap = {
        available: 'منتظر رزرو روزانه',
        booked: 'رزرو شد',
        attended: 'تسویه شد',
        no_show: 'عدم حضور'
    };

    container.innerHTML = data.map(slot => {
        const isCipUpgrade = slot.source_type === 'cip_upgrade';
        const typeTxt = isCipUpgrade ? 'ارتقای CIP (غیرقابل لغو)' : (slot.release_type === 'private' ? 'اختصاصی' : 'عمومی');
        const actions = (!isCipUpgrade && slot.status === 'available')
            ? `<div style="display:flex; gap:6px;">
                ${slot.release_type === 'private' ? `<button class="btn-action" style="padding:5px 8px; font-size:10px;" onclick="makeSlotPublic('${slot.id}')">تبدیل به عمومی</button>` : ''}
                <button class="btn-action" style="padding:5px 8px; font-size:10px; color:var(--danger);" onclick="cancelVipSlot('${slot.id}')">لغو</button>
               </div>`
            : '';

        return `
            <div class="history-item" style="flex-direction:column; align-items:stretch; gap:6px; background:rgba(255,255,255,0.05);">
                <div style="display:flex; justify-content:space-between; align-items:center;">
                    <span class="history-date" style="color:#f8fafc; font-size:12px;">${slot.target_date.replace(/-/g, '/')} (${typeTxt})</span>
                    <span class="history-status status-upcoming">${statusMap[slot.status] || slot.status}</span>
                </div>
                ${actions}
            </div>`;
    }).join('');
}

async function submitVipAbsence() {
    if (vipSelectedDays.length === 0) return;
    const isPrivate = document.getElementById('chkVipPrivate').checked;
    const friendPhone = toEngDigits(document.getElementById('vipFriendPhone').value.trim());
    if (isPrivate && friendPhone.length < 10) return showToast('شماره موبایل دوست نامعتبر است.', 'warning');

    const rows = vipSelectedDays.map(item => ({
        owner_phone: currentUser.phone_number,
        owner_plan_type: 'vip',
        target_date: item.shamsi,
        target_date_miladi: item.miladi,
        release_type: isPrivate ? 'private' : 'public',
        target_friend_phone: isPrivate ? friendPhone : null
    }));

    document.getElementById('mainLoader').style.display = 'flex';
    const { error } = await supabaseClient.from('pan_released_slots').insert(rows);
    document.getElementById('mainLoader').style.display = 'none';

    if (error) return showToast('خطا در ثبت عدم حضور.', 'error');
    vipSelectedDays = [];
    document.getElementById('chkVipPrivate').checked = false;
    document.getElementById('vipFriendPhoneGroup').style.display = 'none';
    document.getElementById('vipFriendPhone').value = '';
    showToast('عدم حضور شما ثبت و ظرفیت آزاد شد.', 'success');
    await loadMyReleasedSlots();
}

async function cancelVipSlot(slotId) {
    const { data: row } = await supabaseClient
        .from('pan_released_slots')
        .select('source_type, status')
        .eq('id', slotId)
        .single();

    if (!row || row.source_type === 'cip_upgrade' || row.status !== 'available') {
        showToast('این روز رزرو شده یا قابل لغو نیست.', 'warning');
        return loadMyReleasedSlots();
    }

    const { data: updated, error } = await supabaseClient
        .from('pan_released_slots')
        .update({ status: 'cancelled' })
        .eq('id', slotId)
        .eq('status', 'available')
        .select('id');

    if (error || !updated || updated.length === 0) {
        showToast('هم‌زمان رزرو شد و امکان لغو آن وجود ندارد.', 'warning');
        return loadMyReleasedSlots();
    }

    showToast('درخواست عدم حضور لغو شد.', 'info');
    await loadMyReleasedSlots();
}

async function makeSlotPublic(slotId) {
    await supabaseClient.from('pan_released_slots').update({ release_type: 'public', target_friend_phone: null }).eq('id', slotId).eq('status', 'available');
    showToast('ظرفیت به حالت عمومی تبدیل شد.', 'success');
    await loadMyReleasedSlots();
}

// ==========================================
// 👑 دعوت اختصاصی دوست توسط CIP (تقویم ۷ ستونه)
// ==========================================
let cipSelectedDays = [];
let cipAlreadyDates = [];

function renderCipInviteGrid() {
    const grid = document.getElementById('cipInviteGrid');
    if (!grid) return;
    grid.innerHTML = '';

    for (let i = 0; i < 14; i++) {
        let d = new Date(); d.setDate(d.getDate() + i);
        let shamsi = getShamsiDateSafe(d).replace(/\//g, '-');
        let miladi = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' });
        const dayNum = shamsi.split('-')[2];
        const shortDay = getShortWeekday(d);

        let isUsed = cipAlreadyDates.includes(shamsi);
        let isSelected = cipSelectedDays.some(item => item.shamsi === shamsi);

        let cls = 'compact-day-cell';
        let sub = 'انتخاب';
        let clickAttr = '';

        if (isUsed) { cls += ' disabled'; sub = 'ثبت‌شده'; }
        else if (isSelected) { cls += ' selected'; sub = 'دعوت'; clickAttr = `onclick="toggleCipInviteDate('${shamsi}','${miladi}')"`; }
        else { clickAttr = `onclick="toggleCipInviteDate('${shamsi}','${miladi}')"`; }

        grid.innerHTML += `<div class="${cls}" ${clickAttr}><div class="c-weekday">${shortDay}</div><div class="c-num">${dayNum}</div><div class="c-sub">${sub}</div></div>`;
    }

    const btn = document.getElementById('btnSubmitCipInvite');
    btn.disabled = cipSelectedDays.length === 0;
    btn.innerText = cipSelectedDays.length > 0 ? `ثبت دعوت اختصاصی (${cipSelectedDays.length} روز)` : 'ثبت دعوت اختصاصی (۰ روز)';
}

function toggleCipInviteMode() {
    const mode = document.getElementById('cipInviteMode').value;
    document.getElementById('cipExternalPhoneGroup').style.display = (mode === 'external') ? 'block' : 'none';
    document.getElementById('cipVipSelectGroup').style.display = (mode === 'vip_upgrade') ? 'block' : 'none';
}

async function loadVipMembersForCip() {
    const sel = document.getElementById('cipVipMemberSelect');
    if (!sel) return;

    let rows = [];
    const { data: rpcData, error: rpcErr } = await supabaseClient.rpc('get_active_vip_members_for_cip');

    if (!rpcErr && Array.isArray(rpcData)) {
        rows = rpcData;
    } else {
        const { data: subs, error } = await supabaseClient
            .from('pan_monthly_subs')
            .select('phone_number, plan_type')
            .eq('status', 'active')
            .in('plan_type', ['vip', 'vip_shared', 'vip_exclusive']);

        if (error) {
            console.error('loadVipMembersForCip error:', error);
            sel.innerHTML = '<option value="">خطا در دریافت لیست VIP</option>';
            return;
        }

        const phones = [...new Set((subs || []).map(s => s.phone_number).filter(p => p && p !== currentUser.phone_number))];
        if (phones.length > 0) {
            const { data: users } = await supabaseClient
                .from('users')
                .select('phone_number, full_name')
                .in('phone_number', phones);
            const nameMap = {};
            (users || []).forEach(u => { nameMap[u.phone_number] = u.full_name || 'عضو VIP'; });
            rows = phones.map(p => ({ phone_number: p, full_name: nameMap[p] || 'عضو VIP' }));
        }
    }

    cipGuestNameMap = {};
    const filtered = rows.filter(r => r.phone_number && r.phone_number !== currentUser.phone_number);
    filtered.forEach(r => { cipGuestNameMap[r.phone_number] = r.full_name || 'عضو VIP'; });

    if (filtered.length === 0) {
        sel.innerHTML = '<option value="">عضو VIP فعالی یافت نشد</option>';
        return;
    }

    sel.innerHTML = '<option value="">انتخاب عضو VIP...</option>' + filtered.map(r =>
        `<option value="${r.phone_number}">${cipGuestNameMap[r.phone_number]}</option>`
    ).join('');
}

function renderCipInviteGrid() {
    const grid = document.getElementById('cipInviteGrid');
    if (!grid) return;
    grid.innerHTML = '';

    for (let i = 0; i < 14; i++) {
        let d = new Date(); d.setDate(d.getDate() + i);
        let shamsi = getShamsiDateSafe(d).replace(/\//g, '-');
        let miladi = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' });
        const dayNum = shamsi.split('-')[2];
        const shortDay = getShortWeekday(d);

        let isUsed = cipAlreadyDates.includes(shamsi);
        let isSelected = cipSelectedDays.some(item => item.shamsi === shamsi);

        let cls = 'compact-day-cell';
        let sub = 'انتخاب';
        let clickAttr = `onclick="toggleCipInviteDate('${shamsi}','${miladi}')"`;

        if (isUsed) { cls += ' disabled'; sub = 'ثبت‌شده'; clickAttr = ''; }
        else if (isSelected) { cls += ' selected'; sub = 'دعوت'; }

        grid.innerHTML += `<div class="${cls}" ${clickAttr}><div class="c-weekday">${shortDay}</div><div class="c-num">${dayNum}</div><div class="c-sub">${sub}</div></div>`;
    }

    const btn = document.getElementById('btnSubmitCipInvite');
    btn.disabled = cipSelectedDays.length === 0;
    btn.innerText = cipSelectedDays.length > 0 ? `ثبت دعوت CIP (${cipSelectedDays.length} روز)` : 'ثبت دعوت CIP (۰ روز)';
}

function toggleCipInviteDate(shamsi, miladi) {
    if (cipSelectedDays.some(item => item.shamsi === shamsi)) cipSelectedDays = cipSelectedDays.filter(item => item.shamsi !== shamsi);
    else cipSelectedDays.push({ shamsi, miladi });
    renderCipInviteGrid();
}

async function loadMyCipInvites() {
    await loadVipMembersForCip();
    const container = document.getElementById('cipReleasedList');
    const [slotRes, trRes] = await Promise.all([
        supabaseClient.from('pan_released_slots')
            .select('*').eq('owner_phone', currentUser.phone_number).eq('owner_plan_type', 'cip').neq('status', 'cancelled')
            .order('target_date', { ascending: false }),
        supabaseClient.from('pan_cip_transfers')
            .select('*').eq('cip_owner_phone', currentUser.phone_number).neq('status', 'cancelled')
            .order('target_date', { ascending: false })
    ]);

    const slots = slotRes.data || [];
    const transfers = trRes.data || [];
    cipAlreadyDates = [...new Set([...slots.map(s => s.target_date), ...transfers.filter(t => t.status !== 'rejected').map(t => t.target_date)])];
    renderCipInviteGrid();

    const missingPhones = [...new Set(transfers.map(t => t.guest_phone).filter(p => p && !cipGuestNameMap[p]))];
    if (missingPhones.length > 0) {
        const { data: extraUsers } = await supabaseClient.from('users').select('phone_number, full_name').in('phone_number', missingPhones);
        (extraUsers || []).forEach(u => { cipGuestNameMap[u.phone_number] = u.full_name || 'عضو VIP'; });
    }

    const rows = [
        ...slots.map(s => ({
            id: s.id, kind: 'slot', date: s.target_date,
            label: `مهمان بیرونی: ${s.target_friend_phone}`,
            status: s.status === 'available' ? 'در انتظار رزرو' : 'رزرو شده',
            canCancel: s.status === 'available'
        })),
        ...transfers.map(t => ({
            id: t.id, kind: 'transfer', date: t.target_date,
            label: `دعوت ${cipGuestNameMap[t.guest_phone] || 'عضو VIP'}`,
            status: t.status === 'pending' ? 'منتظر تأیید' : (t.status === 'accepted' ? 'تأیید شد' : 'رد شد'),
            canCancel: t.status === 'pending'
        }))
    ];

    if (rows.length === 0) {
        container.innerHTML = '<div style="text-align:center; font-size:11px; color:#94a3b8;">دعوت‌نامه‌ای ثبت نشده است.</div>';
        return;
    }

    container.innerHTML = rows.map(r => `
        <div class="history-item" style="background:rgba(255,255,255,0.05); gap:8px;">
            <span class="history-date" style="color:#f8fafc; font-size:12px;">${r.date.replace(/-/g, '/')} — ${r.label}</span>
            ${r.canCancel ? `<button class="btn-action" style="flex:0 0 auto; padding:5px 8px; font-size:10px; color:var(--danger);" onclick="cancelCipItem('${r.kind}','${r.id}')">لغو</button>` : `<span class="history-status status-done">${r.status}</span>`}
        </div>`).join('');
}

async function submitCipInvite() {
    if (cipSelectedDays.length === 0) return;
    const mode = document.getElementById('cipInviteMode').value;
    const billingMode = document.getElementById('cipBillingMode').value;
    const chargeGuest = billingMode === 'charged';
    const waiveShare = billingMode === 'free_waived';

    document.getElementById('mainLoader').style.display = 'flex';
    try {
        if (mode === 'external') {
            const friendPhone = toEngDigits(document.getElementById('cipFriendPhone').value.trim());
            if (friendPhone.length < 10) throw new Error('شماره موبایل مهمان نامعتبر است.');

            const { data: setRow } = await supabaseClient.from('pan_settings').select('value').eq('key', 'cip_daily_price').single();
            const cipPrice = setRow ? Number(setRow.value) : 350000;

            const rows = cipSelectedDays.map(item => ({
                owner_phone: currentUser.phone_number,
                owner_plan_type: 'cip',
                source_type: 'cip_external',
                target_date: item.shamsi,
                target_date_miladi: item.miladi,
                release_type: 'private',
                target_friend_phone: friendPhone,
                custom_price: waiveShare ? Math.round(cipPrice * 0.5) : cipPrice
            }));
            const { error } = await supabaseClient.from('pan_released_slots').insert(rows);
            if (error) throw error;
        } else {
            const vipPhone = document.getElementById('cipVipMemberSelect').value;
            if (!vipPhone) throw new Error('لطفاً عضو VIP را انتخاب کنید.');

            const rows = cipSelectedDays.map(item => ({
                cip_owner_phone: currentUser.phone_number,
                target_date: item.shamsi,
                target_date_miladi: item.miladi,
                invite_mode: 'vip_upgrade',
                guest_phone: vipPhone,
                charge_guest: chargeGuest,
                cip_waives_share: waiveShare
            }));
            const { error } = await supabaseClient.from('pan_cip_transfers').insert(rows);
            if (error) throw error;
        }

        const datesSummary = cipSelectedDays.map(x => x.shamsi.replace(/-/g, '/')).join(' ، ');
        cipSelectedDays = [];
        document.getElementById('cipFriendPhone').value = '';
        document.getElementById('mainLoader').style.display = 'none';

        if (mode === 'vip_upgrade' && !chargeGuest) {
            const selectedNames = cipSelectedDays.map(item => `${item.shamsi.replace(/-/g, '/')} (${cipGuestNameMap[vipPhone] || 'عضو VIP'})`).join(' ، ');
            const gasUrl = "https://script.google.com/macros/s/AKfycbz2CXGMkNTKY8Pn--zI4R2l-we9f6jjaCXxYpljlO5trI4IcFxcO46bYm_ogPOHVAm5/exec";
            fetch(gasUrl, {
                method: 'POST',
                mode: 'no-cors',
                body: JSON.stringify({
                    text: `🎁 انتقال رایگان به اتاق CIP\n👑 صاحب CIP: ${currentUser.full_name}\n📅 روزها و مهمان: ${selectedNames}`,
                    image_base64: ""
                })
            }).catch(() => {});
        }

        showToast('دعوت‌نامه با موفقیت ثبت شد.', 'success');
        await loadMyCipInvites();
    } catch (e) {
        document.getElementById('mainLoader').style.display = 'none';
        showToast(e.message || 'خطا در ثبت دعوت‌نامه.', 'error');
    }
}

async function cancelCipItem(kind, id) {
    if (kind === 'slot') {
        await supabaseClient.from('pan_released_slots').update({ status: 'cancelled' }).eq('id', id).eq('status', 'available');
    } else {
        await supabaseClient.from('pan_cip_transfers').update({ status: 'cancelled' }).eq('id', id).eq('status', 'pending');
    }
    showToast('دعوت‌نامه لغو شد.', 'info');
    await loadMyCipInvites();
}

// ==========================================
// 📆 تقویم اعلام حضور طرح دانش‌آموزی (قانون ۳ روز قبل)
// ==========================================
let studentPlannedDates = [];
let studentLockedMissedDates = [];

async function loadStudentPlanDays() {
    const { data } = await supabaseClient.from('pan_student_plan_days')
        .select('target_date, status, is_locked')
        .eq('phone_number', currentUser.phone_number);

    const rows = data || [];
    studentPlannedDates = rows.filter(r => r.status === 'planned').map(r => r.target_date);
    studentLockedMissedDates = rows.filter(r => r.is_locked || r.status === 'locked_missed').map(r => r.target_date);
    renderStudentPlanGrid();
}

function renderStudentPlanGrid() {
    const grid = document.getElementById('studentPlanGrid');
    if (!grid) return;
    grid.innerHTML = '';

    const remain = Math.max(0, 15 - studentPlannedDates.length);
    document.getElementById('studentPlanQuotaInfo').innerText = `انتخاب‌شده: ${studentPlannedDates.length} از ۱۵ روز (باقی‌مانده: ${remain} روز)`;

    for (let i = 0; i < 14; i++) {
        let d = new Date(); d.setDate(d.getDate() + i);
        let shamsi = getShamsiDateSafe(d).replace(/\//g, '-');
        const dayNum = shamsi.split('-')[2];
        const shortDay = getShortWeekday(d);

        const isSelected = studentPlannedDates.includes(shamsi);
        const isLockedByRule = i < 3 || studentLockedMissedDates.includes(shamsi);

        let cls = 'compact-day-cell';
        let sub = 'آزاد';
        if (isLockedByRule && isSelected) { cls += ' locked'; sub = 'قفل'; }
        else if (isLockedByRule) { cls += ' disabled'; sub = 'روزانه'; }
        else if (isSelected) { cls += ' selected'; sub = 'حضور'; }

        grid.innerHTML += `<div class="${cls}" onclick="toggleStudentPlanDate('${shamsi}', ${i})"><div class="c-weekday">${shortDay}</div><div class="c-num">${dayNum}</div><div class="c-sub">${sub}</div></div>`;
    }
}

function toggleStudentPlanDate(dateStr, dayOffset) {
    if (dayOffset < 3 || studentLockedMissedDates.includes(dateStr)) {
        return showToast('کمتر از ۳ روز مانده قفل است؛ برای حضور از رزرو روزانه استفاده کنید.', 'warning');
    }
    if (studentPlannedDates.includes(dateStr)) {
        studentPlannedDates = studentPlannedDates.filter(d => d !== dateStr);
    } else {
        if (studentPlannedDates.length >= 15) return showToast('سقف ۱۵ روزه این ماه تکمیل شده است.', 'warning');
        studentPlannedDates.push(dateStr);
    }
    renderStudentPlanGrid();
}

let isSavingStudentPlan = false;
async function saveStudentPlanDays() {
    if (isSavingStudentPlan) return;
    isSavingStudentPlan = true;
    document.getElementById('mainLoader').style.display = 'flex';
    try {
        const uniqueDates = [...new Set(studentPlannedDates)].slice(0, 15);
        await supabaseClient
            .from('pan_student_plan_days')
            .delete()
            .eq('phone_number', currentUser.phone_number)
            .neq('status', 'locked_missed');

        if (uniqueDates.length > 0) {
            const inserts = uniqueDates.map(dt => ({
                phone_number: currentUser.phone_number,
                target_date: dt,
                status: 'planned',
                is_locked: false
            }));
            const { error } = await supabaseClient
                .from('pan_student_plan_days')
                .upsert(inserts, { onConflict: 'phone_number,target_date' });
            if (error) throw error;
        }
        showToast('برنامه حضور شما ذخیره شد.', 'success');
        await loadStudentPlanDays();
    } catch (e) {
        showToast('خطا در ذخیره برنامه.', 'error');
    } finally {
        isSavingStudentPlan = false;
        document.getElementById('mainLoader').style.display = 'none';
    }
}

function renderGatewayInactive(plans, userGrade) {
    document.getElementById('activeSubGateway').style.display = 'none';
    document.getElementById('noSubGateway').style.display = 'block';
    let container = document.getElementById('newPlansContainer');
    container.innerHTML = '';
    container.className = 'store-grid';
    groupedPlanVariants = {};

    let isPostKonkurOrUni = userGrade && (userGrade.includes('پشت') || userGrade.includes('فارغ') || userGrade.includes('دانشجو'));

    const groups = [];
    const groupMap = {};

    plans.forEach(plan => {
        if (plan.type === 'student_plan' && isPostKonkurOrUni) return;
        if (plan.type === 'cip_shared' || plan.type === 'cip_exclusive') return;

        let baseKey = plan.type;
        let policy = 'shared';
        if (plan.type.startsWith('vip_')) {
            baseKey = 'vip';
            policy = plan.type.endsWith('exclusive') ? 'exclusive' : 'shared';
        }

        if (!groupedPlanVariants[baseKey]) groupedPlanVariants[baseKey] = {};
        if (baseKey === 'vip') {
            groupedPlanVariants[baseKey][policy] = plan;
        }

        if (!groupMap[baseKey]) {
            groupMap[baseKey] = {
                key: baseKey,
                title: baseKey === 'vip' ? 'طرح VIP' : (baseKey === 'cip' ? 'طرح CIP' : plan.title),
                description: plan.description || '',
                features: plan.features || '',
                variants: []
            };
            groups.push(groupMap[baseKey]);
        }
        groupMap[baseKey].variants.push(plan);
    });

    groups.forEach(grp => {
        const sharedPlan = groupedPlanVariants[grp.key]?.shared;
        const exclPlan = groupedPlanVariants[grp.key]?.exclusive;
        const primaryPlan = sharedPlan || exclPlan || grp.variants[0];
        if (!primaryPlan) return;

        const totalCapacity = grp.variants.reduce((sum, p) => sum + (parseInt(p.capacity) || 0), 0);
        const isFull = totalCapacity <= 0;
        const capHtml = isFull
            ? `<div class="cap-status cap-full">تکمیل ظرفیت</div>`
            : `<div class="cap-status cap-available">موجودی کل: ${totalCapacity} نفر</div>`;

        let priceHtml = `${Number(primaryPlan.base_price).toLocaleString()} <span style="font-size: 12px; color: var(--text-muted);">/ ماه</span>`;
        if (grp.key === 'vip' && sharedPlan && exclPlan) {
            const sCap = parseInt(sharedPlan.capacity) || 0;
            const eCap = parseInt(exclPlan.capacity) || 0;
            priceHtml = `
                <div style="font-size:14px; font-weight:900; color:var(--primary);">اقتصادی: ${Number(sharedPlan.base_price).toLocaleString()} (${sCap > 0 ? sCap + ' جا' : 'تکمیل'})</div>
                <div style="font-size:13px; font-weight:800; color:var(--accent); margin-top:4px;">انعطاف‌پذیر: ${Number(exclPlan.base_price).toLocaleString()} (${eCap > 0 ? eCap + ' جا' : 'تکمیل'})</div>
                <div style="font-size:10.5px; color:var(--text-muted); margin-top:3px;">تومان / ماه</div>
            `;
        }

        let featuresHtml = '';
        if (grp.features) {
            let listItems = grp.features.split('\n').map(l => {
                let text = l.replace('✅', '').trim();
                if (!text) return '';
                return `<li style="display:flex; align-items:flex-start; gap:6px; margin-bottom:8px;">
                            <span style="color:var(--success); flex-shrink:0;">✔️</span>
                            <span>${text}</span>
                        </li>`;
            }).join('');
            featuresHtml = `<details class="feat-details">
                                <summary class="feat-summary">مشاهده امکانات و توضیحات طرح 🔻</summary>
                                <ul class="feat-list" style="list-style:none; padding:0; margin-top:10px; font-size:11px; text-align:right;">${listItems}</ul>
                            </details>`;
        }

        const onclickAttr = isFull ? '' : `onclick="selectNewPlan('${grp.key}', ${primaryPlan.base_price})"`;
        const cardClass = isFull ? 'store-card disabled' : 'store-card';

        container.innerHTML += `
            <div class="${cardClass}" id="card_${grp.key}" ${onclickAttr}>
                <div style="font-size: 18px; font-weight: 900; color: var(--text-main); margin-bottom: 5px; text-align: center;">${grp.title}</div>
                <div style="font-size: 11px; color: var(--text-muted); font-weight: bold; text-align: center;">${grp.description}</div>
                <div style="margin-top: 15px; text-align: center;">${priceHtml}</div>
                ${capHtml} ${featuresHtml}
            </div>`;
    });
}

function openRenewal() {
    if (!activePansion) return;

    let pType = (activePansion.plan_type || activePansion.service_type || 'vip').toLowerCase();
    let lookupType = pType;
    if (pType === 'vip') {
        lookupType = (activePansion.absence_policy === 'exclusive') ? 'vip_exclusive' : 'vip_shared';
    }

    let activePlanData =
        availablePansionPlans.find(p => p.type === lookupType) ||
        availablePansionPlans.find(p => p.type === pType) ||
        { base_price: 3600000 };

    let remainDays = calcShamsiRemainDays(activePansion.end_date);

    monState.txType = 'renew';
    monState.planType = lookupType;
    monState.basePrice = Number(activePlanData.base_price) || 3600000;
    selectedAbsencePolicy = lookupType.endsWith('exclusive') ? 'exclusive' : 'shared';

    if (remainDays <= 0) {
        monState.startDate = getShamsiDateSafe(new Date());
        monState.renewRemainDays = 0;
    } else {
        monState.startDate = calcSimpleShamsi(activePansion.end_date, 0, 1);
        monState.renewRemainDays = remainDays;
    }

    let policyBox = document.getElementById('planPolicyBox');
    if (policyBox) policyBox.style.display = 'none';

    let checkoutBox = document.getElementById('bookingCheckoutSection');
    if (checkoutBox) document.getElementById('view-monthly').appendChild(checkoutBox);

    let dateBox = document.getElementById('monDateSelectionBox');
    if (dateBox) dateBox.style.display = 'none';

    if (checkoutBox) checkoutBox.style.display = 'block';

    updateRules();
    calculateMonthly();
    setTimeout(() => { if (checkoutBox) checkoutBox.scrollIntoView({ behavior: 'smooth' }); }, 100);
}

let selectedBasePlanGroup = '';

function setPlanPolicy(policy) {
    const baseGroup = selectedBasePlanGroup || (monState.planType || '').replace(/_(shared|exclusive)$/, '');
    const variants = groupedPlanVariants[baseGroup] || {};
    const sharedPlan = variants.shared;
    const exclPlan = variants.exclusive;

    const btnShared = document.getElementById('segPolicyShared');
    const btnExcl = document.getElementById('segPolicyExclusive');
    const sharedCap = sharedPlan ? (parseInt(sharedPlan.capacity) || 0) : 0;
    const exclCap = exclPlan ? (parseInt(exclPlan.capacity) || 0) : 0;

    if (btnShared) {
        btnShared.disabled = sharedCap <= 0;
        btnShared.style.opacity = sharedCap <= 0 ? '0.45' : '1';
        btnShared.style.cursor = sharedCap <= 0 ? 'not-allowed' : 'pointer';
    }
    if (btnExcl) {
        btnExcl.disabled = exclCap <= 0;
        btnExcl.style.opacity = exclCap <= 0 ? '0.45' : '1';
        btnExcl.style.cursor = exclCap <= 0 ? 'not-allowed' : 'pointer';
    }

    const chosen = variants[policy];
    const chosenCap = chosen ? (parseInt(chosen.capacity) || 0) : 0;

    if (!chosen || chosenCap <= 0) {
        const fallbackPolicy = (policy === 'shared' && exclCap > 0) ? 'exclusive' : ((policy === 'exclusive' && sharedCap > 0) ? 'shared' : null);
        if (fallbackPolicy) {
            showToast('ظرفیت این مدل تکمیل است؛ مدل دارای ظرفیت انتخاب شد.', 'warning');
            policy = fallbackPolicy;
        } else {
            selectedAbsencePolicy = policy;
            monState.selectedVariantCapacity = 0;
            btnShared?.classList.toggle('active', policy === 'shared');
            btnExcl?.classList.toggle('active', policy === 'exclusive');
            const descEl = document.getElementById('planPolicyDesc');
            if (descEl) descEl.innerHTML = '<span style="color:var(--danger); font-weight:900;">ظرفیت هر دو مدل اقتصادی و انعطاف‌پذیر تکمیل است.</span>';
            validateMonSubmit();
            return;
        }
    }

    const activePlan = variants[policy];
    selectedAbsencePolicy = policy;
    monState.planType = activePlan.type;
    monState.basePrice = Number(activePlan.base_price) || 0;
    monState.selectedVariantCapacity = parseInt(activePlan.capacity) || 0;

    btnShared?.classList.toggle('active', policy === 'shared');
    btnExcl?.classList.toggle('active', policy === 'exclusive');

    const descEl = document.getElementById('planPolicyDesc');
    if (descEl) {
        descEl.innerHTML = policy === 'exclusive'
            ? `در <strong>مدل انعطاف‌پذیر VIP</strong> (موجودی: ${monState.selectedVariantCapacity} نفر)، در پنل می‌توانید روزهای عدم حضور را ثبت کنید و ۵۰٪ سهم روزانه به کیف پول شما واریز می‌شود.`
            : `در <strong>مدل اقتصادی VIP</strong> (موجودی: ${monState.selectedVariantCapacity} نفر)، هزینه کمتر است؛ در سایت گزینه اعلام عدم حضور ندارد و در صورت غیبت، پانسیون می‌تواند روزانه بگیرد (بدون سهم ۵۰٪).`;
    }

    calculateMonthly();
}

function selectNewPlan(type, price) {
    monState.txType = 'new';
    selectedBasePlanGroup = type;

    let checkoutBox = document.getElementById('bookingCheckoutSection');
    if (checkoutBox) document.getElementById('view-monthly').appendChild(checkoutBox);

    let dateBox = document.getElementById('monDateSelectionBox');
    if (dateBox) dateBox.style.display = 'block';

    document.querySelectorAll('.store-card').forEach(card => card.classList.remove('selected'));
    let selectedCard = document.getElementById('card_' + type);
    if (selectedCard) selectedCard.classList.add('selected');

    const policyBox = document.getElementById('planPolicyBox');
    const variants = groupedPlanVariants[type];

    if (type === 'vip' && variants && (variants.shared || variants.exclusive)) {
        if (policyBox) policyBox.style.display = 'block';
        const sharedCap = variants.shared ? (parseInt(variants.shared.capacity) || 0) : 0;
        const exclCap = variants.exclusive ? (parseInt(variants.exclusive.capacity) || 0) : 0;
        const initialPolicy = sharedCap > 0 ? 'shared' : (exclCap > 0 ? 'exclusive' : 'shared');
        setPlanPolicy(initialPolicy);
    } else {
        if (policyBox) policyBox.style.display = 'none';
        selectedAbsencePolicy = 'exclusive';
        const planObj = (availablePansionPlans || []).find(p => p.type === type);
        monState.planType = type;
        monState.basePrice = planObj ? Number(planObj.base_price) : (Number(price) || 0);
        monState.selectedVariantCapacity = planObj ? (parseInt(planObj.capacity) || 0) : 1;
        calculateMonthly();
    }

    if (checkoutBox) checkoutBox.style.display = 'block';
    updateRules();
    setTimeout(() => { if (checkoutBox) checkoutBox.scrollIntoView({ behavior: 'smooth' }); }, 100);
}

function setMonDur(dur) {
    monState.duration = dur;
    document.querySelectorAll('.dur-seg').forEach(el => el.classList.remove('active'));
    document.getElementById('segDur' + dur).classList.add('active');
    calculateMonthly();
}

function setMonDate(dateStr, index, element) {
    monState.startDate = dateStr;
    monState.startDateIndex = index;
    document.querySelectorAll('.date-chip').forEach(el => el.classList.remove('active'));
    element.classList.add('active');
    calculateMonthly();
}

function setMonPlan(plan) {
    monState.payPlan = plan;
    document.getElementById('segPayCash').classList.remove('active');
    document.getElementById('segPayInst').classList.remove('active');
    if (plan === 'cash') document.getElementById('segPayCash').classList.add('active');
    else document.getElementById('segPayInst').classList.add('active');
    calculateMonthly();
}

function calculateMonthly() {
    let duration = parseInt(monState.duration);
    let totalBase = monState.basePrice * duration;
    let finalPrice = totalBase;

    const segPayInst = document.getElementById('segPayInst');
    if (totalBase < 3400000) {
        if (segPayInst) segPayInst.style.display = 'none';
        if (monState.payPlan === 'monthly') setMonPlan('cash');
    } else {
        if (segPayInst) segPayInst.style.display = 'block';
    }

    let timeDiscountRate = 0;
    let badgeText = '۱ ماهه';

    if (duration === 9) {
        timeDiscountRate = monState.payPlan === 'cash' ? 0.15 : 0.08;
        badgeText = `۹ ماهه - ${monState.payPlan === 'cash' ? '۱۵٪ تخفیف' : '۸٪ تخفیف قسطی'}`;
    } else if (duration === 6) {
        timeDiscountRate = monState.payPlan === 'cash' ? 0.10 : 0.06;
        badgeText = `۶ ماهه - ${monState.payPlan === 'cash' ? '۱۰٪ تخفیف' : '۶٪ تخفیف قسطی'}`;
    } else if (duration === 3) {
        timeDiscountRate = monState.payPlan === 'cash' ? 0.05 : 0.03;
        badgeText = `۳ ماهه - ${monState.payPlan === 'cash' ? '۵٪ تخفیف' : '۳٪ تخفیف قسطی'}`;
    }

    let badgeEl = document.getElementById('monLblDurationBadge');
    if (badgeEl) badgeEl.innerText = badgeText;

    let timeDiscountAmount = totalBase * timeDiscountRate;
    finalPrice -= timeDiscountAmount;

    let noticeMsg = "";

    let referralDiscountAmount = 0;
    let isFirstMonthlyReg = !document.getElementById('pansionActiveData') || document.getElementById('pansionActiveData').style.display === 'none';
    if (monState.isFirstMonthly && currentUser && currentUser.invited_by && isFirstMonthlyReg) {
        referralDiscountAmount = 100000;
        finalPrice -= referralDiscountAmount;
        noticeMsg += `🎁 ۱۰۰ هزار تومان هدیه اولین ثبت‌نام (معرف) اعمال شد!<br>`;
    }

    let promoDiscountAmount = 0;
    if (currentMonPromoData && finalPrice > 0) {
        if (currentMonPromoData.discount_type === 'percent') {
            promoDiscountAmount = finalPrice * (currentMonPromoData.discount_value / 100);
        } else {
            promoDiscountAmount = currentMonPromoData.discount_value;
        }
        finalPrice -= promoDiscountAmount;
        noticeMsg += `✅ کد تخفیف اعمال شد.<br>`;
    }

    finalPrice = Math.max(0, finalPrice);

    let originalFinal = finalPrice;
    finalPrice = Math.round(finalPrice / 50000) * 50000;
    let roundingDiff = originalFinal - finalPrice;

    let totalDiscount = timeDiscountAmount + promoDiscountAmount + referralDiscountAmount + roundingDiff;

    monFinance.totalBase = totalBase;
    monFinance.discount = totalDiscount;
    monFinance.finalPrice = finalPrice;
    monFinance.installments = [];

    document.getElementById('monLblBase').innerText = totalBase.toLocaleString() + ' تومان';
    document.getElementById('monLblDisc').innerText = totalDiscount.toLocaleString() + ' تومان';
    document.getElementById('monLblFinal').innerText = finalPrice.toLocaleString();
    if (document.getElementById('monDiscountNotice')) document.getElementById('monDiscountNotice').innerHTML = noticeMsg;

    let listHtml = '';

    if (monState.payPlan === 'monthly' && totalBase >= 3400000) {
        let baseInstDate = monState.startDate || getShamsiDateSafe(new Date());
        if (monState.txType !== 'renew' && monState.startDateIndex > 0) {
            baseInstDate = calcSimpleShamsi(baseInstDate, 0, monState.startDateIndex);
        }

        if (duration === 1) {
            let upfrontRounded = Math.ceil((finalPrice * 0.50) / 50000) * 50000;
            let remaining = finalPrice - upfrontRounded;
            monFinance.upfront = upfrontRounded;
            let d1 = calcSimpleShamsi(baseInstDate, 0, 10);
            monFinance.installments.push({ due_date: d1, amount: remaining, installment_number: 1 });
            listHtml = `<li><strong style="color:var(--danger)">پیش‌پرداخت نقد:</strong> ${upfrontRounded.toLocaleString()} تومان</li><li>موعد قسط اول (${remaining.toLocaleString()} تومان): <b>${d1.replace(/-/g, '/')}</b> (۱۰ روز پس از شروع)</li>`;
        } else if (duration === 3) {
            let upfrontRounded = Math.ceil((finalPrice * 0.50) / 50000) * 50000;
            let remaining = finalPrice - upfrontRounded;
            monFinance.upfront = upfrontRounded;
            let d1 = calcSimpleShamsi(baseInstDate, 1, 0);
            monFinance.installments.push({ due_date: d1, amount: remaining, installment_number: 1 });
            listHtml = `<li><strong style="color:var(--danger)">پیش‌پرداخت نقد:</strong> ${upfrontRounded.toLocaleString()} تومان</li><li>موعد قسط اول (${remaining.toLocaleString()} تومان): <b>${d1.replace(/-/g, '/')}</b> (یک ماه پس از شروع)</li>`;
        } else if (duration === 6) {
            let upfrontRounded = Math.ceil((finalPrice * 0.25) / 50000) * 50000;
            monFinance.upfront = upfrontRounded;
            let checkAmt = Math.round((finalPrice * 0.25) / 50000) * 50000;
            let lastCheckAmt = finalPrice - upfrontRounded - (checkAmt * 2);
            let d1 = calcSimpleShamsi(baseInstDate, 1, 0);
            let d2 = calcSimpleShamsi(baseInstDate, 2, 0);
            let d3 = calcSimpleShamsi(baseInstDate, 4, 0);
            monFinance.installments.push({ due_date: d1, amount: checkAmt, installment_number: 1 });
            monFinance.installments.push({ due_date: d2, amount: checkAmt, installment_number: 2 });
            monFinance.installments.push({ due_date: d3, amount: lastCheckAmt, installment_number: 3 });
            listHtml = `<li><strong style="color:var(--danger)">پیش‌پرداخت نقد:</strong> ${upfrontRounded.toLocaleString()} تومان</li><li>قسط اول (${checkAmt.toLocaleString()} تومان): <b>${d1.replace(/-/g, '/')}</b> (۱ ماه پس از شروع)</li><li>قسط دوم (${checkAmt.toLocaleString()} تومان): <b>${d2.replace(/-/g, '/')}</b> (۲ ماه پس از شروع)</li><li>قسط سوم (${lastCheckAmt.toLocaleString()} تومان): <b>${d3.replace(/-/g, '/')}</b> (۴ ماه پس از شروع)</li>`;
        } else if (duration === 9) {
            let upfrontRounded = Math.ceil((finalPrice * 0.20) / 50000) * 50000;
            monFinance.upfront = upfrontRounded;
            let checkAmt = Math.round((finalPrice * 0.20) / 50000) * 50000;
            let lastCheckAmt = finalPrice - upfrontRounded - (checkAmt * 3);
            let d1 = calcSimpleShamsi(baseInstDate, 1, 0);
            let d2 = calcSimpleShamsi(baseInstDate, 2, 0);
            let d3 = calcSimpleShamsi(baseInstDate, 4, 0);
            let d4 = calcSimpleShamsi(baseInstDate, 6, 0);
            monFinance.installments.push({ due_date: d1, amount: checkAmt, installment_number: 1 });
            monFinance.installments.push({ due_date: d2, amount: checkAmt, installment_number: 2 });
            monFinance.installments.push({ due_date: d3, amount: checkAmt, installment_number: 3 });
            monFinance.installments.push({ due_date: d4, amount: lastCheckAmt, installment_number: 4 });
            listHtml = `<li><strong style="color:var(--danger)">پیش‌پرداخت نقد:</strong> ${upfrontRounded.toLocaleString()} تومان</li><li>قسط اول (${checkAmt.toLocaleString()} تومان): <b>${d1.replace(/-/g, '/')}</b> (۱ ماه پس از شروع)</li><li>قسط دوم (${checkAmt.toLocaleString()} تومان): <b>${d2.replace(/-/g, '/')}</b> (۲ ماه پس از شروع)</li><li>قسط سوم (${checkAmt.toLocaleString()} تومان): <b>${d3.replace(/-/g, '/')}</b> (۴ ماه پس از شروع)</li><li>قسط چهارم (${lastCheckAmt.toLocaleString()} تومان): <b>${d4.replace(/-/g, '/')}</b> (۶ ماه پس از شروع)</li>`;
        }
    } else {
        monFinance.upfront = finalPrice;
        listHtml = '<div style="text-align:center; color:var(--text-muted);">فاقد اقساط بعدی (تسویه کامل)</div>';
    }

    document.getElementById('monLblUpfront').innerText = monFinance.upfront.toLocaleString() + ' تومان';
    document.getElementById('monInstList').innerHTML = `<ul style="list-style:none; padding:0; margin:0; line-height: 2;">${listHtml}</ul>`;

    // تسویه اجباری کیف پول برای اشتراک ماهانه
    let wBal = Number(currentUser ? currentUser.wallet_balance : 0);
    let monWLabel = document.getElementById('monWalletAdjLabel');
    let monWVal = document.getElementById('monWalletAdjVal');

    if (wBal < 0) {
        monFinalPayNow = monFinance.upfront + Math.abs(wBal);
        if (monWLabel) monWLabel.innerText = 'بدهی کیف پول (بوفه):';
        if (monWVal) { monWVal.style.color = 'var(--danger)'; monWVal.innerText = `+ ${Math.abs(wBal).toLocaleString()} تومان`; }
    } else if (wBal > 0) {
        let used = Math.min(wBal, monFinance.upfront);
        monFinalPayNow = monFinance.upfront - used;
        if (monWLabel) monWLabel.innerText = 'کسر خودکار از کیف پول:';
        if (monWVal) { monWVal.style.color = 'var(--success)'; monWVal.innerText = `- ${used.toLocaleString()} تومان`; }
    } else {
        monFinalPayNow = monFinance.upfront;
        if (monWLabel) monWLabel.innerText = 'موجودی کیف پول:';
        if (monWVal) { monWVal.style.color = 'var(--text-muted)'; monWVal.innerText = '۰ تومان'; }
    }

    let payNowBig = document.getElementById('monLblPayNowBig');
    if (payNowBig) payNowBig.innerText = monFinalPayNow.toLocaleString() + ' تومان';

    let ibanBox = document.getElementById('monIbanBox');
    if (ibanBox) ibanBox.style.display = (monFinalPayNow >= 15000000) ? 'block' : 'none';

    let payCardBox = document.getElementById('monPayCardBox');
    let uploadBox = document.getElementById('monUploadBox');
    if (payCardBox) payCardBox.style.display = (monFinalPayNow > 0) ? 'block' : 'none';
    if (uploadBox) uploadBox.style.display = (monFinalPayNow > 0) ? 'flex' : 'none';

    validateMonSubmit();
}

async function applyMonDiscount() {
    const code = document.getElementById('monDiscountCode').value.trim().toUpperCase();
    if (!code) return;

    document.getElementById('mainLoader').style.display = 'flex';
    try {
        const { data: promo, error } = await supabaseClient.from('promos_codes')
            .select('*')
            .eq('code', code)
            .eq('is_active', true)
            .single();

        document.getElementById('mainLoader').style.display = 'none';

        if (error || !promo) return alert('کد تخفیف نامعتبر است یا منقضی شده.');
        if (promo.target_service !== 'all' && promo.target_service !== 'monthly') return alert('این کد برای خدمات ماهانه معتبر نیست.');
        if (promo.max_uses && promo.used_count >= promo.max_uses) return alert('ظرفیت استفاده از این کد به پایان رسیده است.');

        currentMonPromoData = promo;
        calculateMonthly();
    } catch (e) {
        document.getElementById('mainLoader').style.display = 'none';
        alert('خطا در ارتباط با سرور.');
    }
}

function handleMonFileSelect(event) {
    const file = event.target.files[0];
    if (file) {
        document.getElementById('monUploadText').innerText = `⏳ در حال فشرده‌سازی و بهینه‌سازی...`;
        const reader = new FileReader();
        reader.onload = function(e) {
            const img = new Image();
            img.onload = function() {
                const canvas = document.createElement('canvas');
                let w = img.width, h = img.height;
                const MAX_SIZE = 800;

                if (w > h && w > MAX_SIZE) { h *= MAX_SIZE / w; w = MAX_SIZE; }
                else if (h > MAX_SIZE) { w *= MAX_SIZE / h; h = MAX_SIZE; }

                canvas.width = w; canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);

                monState.receiptBase64 = canvas.toDataURL('image/jpeg', 0.5).split(',')[1];
                document.getElementById('monUploadText').innerText = `✅ فیش ضمیمه شد`;
                document.getElementById('monUploadBox').style.borderColor = "var(--success)";
                document.getElementById('monUploadBox').style.background = "rgba(16, 185, 129, 0.05)";
                validateMonSubmit();
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }
}

function validateMonSubmit() {
    let hasCapacity = (monState.selectedVariantCapacity === undefined) || (Number(monState.selectedVariantCapacity) > 0);
    let hasReceipt = (monFinalPayNow === 0) || (monState.receiptBase64 !== "");
    let rulesChecked = document.getElementById('monRulesCheckbox') ? document.getElementById('monRulesCheckbox').checked : true;
    document.getElementById('btnSubmitMonthly').disabled = !(hasCapacity && hasReceipt && rulesChecked);
}

async function submitMonthly() {
    document.getElementById('mainLoader').style.display = 'flex';
    if (document.getElementById('loaderTxt')) document.getElementById('loaderTxt').innerText = 'در حال پردازش قرارداد...';

    let duration = monState.duration === 'konkur' ? monState.konkurMonths : parseInt(monState.duration);
    let baseDateStr = monState.startDate || getShamsiDateSafe(new Date());
    let endDateStr = calcSimpleShamsi(baseDateStr, duration, -1);

    try {
        let invDetails = `طرح: ${monState.planType} | مدت: ${duration} ماه | شروع: ${baseDateStr}`;
        let payMethodDB = monFinalPayNow === 0 ? 'wallet' : (monState.payPlan === 'cash' ? 'cash' : 'monthly');

        const { data: invData, error: invError } = await supabaseClient.from('pan_invoices').insert([{
            phone_number: currentUser.phone_number,
            invoice_type: monState.txType === 'new' ? 'ثبت‌نام ماهانه' : 'تمدید ماهانه',
            total_amount: monFinance.totalBase,
            discount_amount: monFinance.discount,
            final_amount: monFinance.finalPrice,
            paid_upfront: monFinance.upfront,
            payment_method: payMethodDB,
            status: 'approved',
            details_text: invDetails
        }]).select('id').single();
        if (invError) throw invError;

        const { error: subError } = await supabaseClient.from('pan_monthly_subs').insert([{
            invoice_id: invData.id,
            phone_number: currentUser.phone_number,
            plan_type: monState.planType,
            absence_policy: selectedAbsencePolicy,
            start_date: baseDateStr,
            end_date: endDateStr,
            status: 'active'
        }]);
        if (subError) throw subError;

        if (monFinance.installments.length > 0 && invData) {
            let instInserts = monFinance.installments.map(inst => ({
                invoice_id: invData.id,
                phone_number: currentUser.phone_number,
                amount: inst.amount,
                due_date: inst.due_date,
                installment_number: inst.installment_number,
                status: 'pending_upload'
            }));
            await supabaseClient.from('pan_installments').insert(instInserts);
        }

        // تسویه اجباری کیف پول پس از ثبت قرارداد ماهانه
        let wBal = Number(currentUser.wallet_balance || 0);
        if (wBal !== 0) {
            let newWBal = wBal < 0 ? 0 : Math.max(0, wBal - monFinance.upfront);
            let txAmt = wBal < 0 ? Math.abs(wBal) : -Math.min(wBal, monFinance.upfront);
            await supabaseClient.from('users').update({ wallet_balance: newWBal }).eq('phone_number', currentUser.phone_number);
            await supabaseClient.from('wallet_transactions').insert([{
                phone_number: currentUser.phone_number,
                amount: txAmt,
                tx_type: 'monthly_settlement',
                reference_id: 'mon_inv_' + invData.id,
                description: wBal < 0 ? 'تسویه بدهی کیف پول همراه با اشتراک ماهانه' : 'استفاده از موجودی کیف پول در اشتراک ماهانه'
            }]);
        }

        if (monState.isFirstMonthly && currentUser.invited_by) {
            await rewardReferrer(
                currentUser.invited_by,
                150000,
                `یکی از دوستان شما با کد معرف شما اولین رزرو ماهانه خود را ثبت کرد. مبلغ ۱۵۰,۰۰۰ تومان به کیف پول شما اضافه شد!`
            );
        }

        const { data: srv } = await supabaseClient.from('services').select('capacity').eq('type', monState.planType).single();
        if (srv && srv.capacity > 0) await supabaseClient.from('services').update({ capacity: srv.capacity - 1 }).eq('type', monState.planType);
        
        if (currentMonPromoData) {
            await supabaseClient.from('promos_codes').update({ used_count: currentMonPromoData.used_count + 1 }).eq('id', currentMonPromoData.id);
        }

        const wBalRep = Number(currentUser.wallet_balance || 0);
        const buffetDebtRep = wBalRep < 0 ? Math.abs(wBalRep) : 0;
        const creditUsedRep = wBalRep > 0 ? Math.min(wBalRep, monFinance.upfront) : 0;
        const policyFa = selectedAbsencePolicy === 'exclusive' ? 'انعطاف‌پذیر' : 'اقتصادی';
        const payPlanFa = monState.payPlan === 'cash' ? 'نقدی' : 'اقساطی';
        const instCount = (monFinance.installments && monFinance.installments.length) ? monFinance.installments.length : 0;
        const promoText = currentMonPromoData ? `${currentMonPromoData.code}` : 'ندارد';

        const gasUrl = "https://script.google.com/macros/s/AKfycbz2CXGMkNTKY8Pn--zI4R2l-we9f6jjaCXxYpljlO5trI4IcFxcO46bYm_ogPOHVAm5/exec";
        const payload = {
            text: `🚨 ${monState.txType === 'new' ? 'ثبت‌نام جدید ماهانه' : 'تمدید ماهانه'} 🚨\n👤 نام: ${currentUser.full_name}\n📱 موبایل: ${currentUser.phone_number}\n🎓 پایه/رشته: ${currentUser.grade || '-'} - ${currentUser.major || '-'}\n📦 طرح: ${monState.planType} (${policyFa})\n⏱️ مدت: ${duration} ماه (${baseDateStr.replace(/-/g, '/')} تا ${endDateStr.replace(/-/g, '/')})\n💳 نوع تسویه: ${payPlanFa} | تعداد اقساط: ${instCount}\n🏷️ مبلغ پایه: ${monFinance.totalBase.toLocaleString()} | تخفیف: ${monFinance.discount.toLocaleString()} | کد: ${promoText}\n💵 پیش‌پرداخت طرح: ${monFinance.upfront.toLocaleString()} تومان\n🍽️ بدهی بوفه (تسویه اجباری): +${buffetDebtRep.toLocaleString()} تومان\n💳 کسر از اعتبار کیف پول: -${creditUsedRep.toLocaleString()} تومان\n💰 پرداختی نقدی الان: ${monFinalPayNow.toLocaleString()} تومان\n🎁 معرف: ${currentUser.invited_by || 'ندارد'}`,
            image_base64: monFinalPayNow > 0 ? monState.receiptBase64 : ""
        };
        fetch(gasUrl, { method: 'POST', mode: 'no-cors', body: JSON.stringify(payload) }).catch(err => console.log(err));

        document.getElementById('mainLoader').style.display = 'none';

        const successModalHtml = `
        <div class="modal-overlay" id="successChannelModal" style="display: flex; align-items: center; justify-content: center; z-index: 10000; background: rgba(0,0,0,0.8); backdrop-filter: blur(8px);">
            <div class="glass-panel" style="width: 90%; max-width: 400px; padding: 25px 20px; border-radius: 28px; text-align: center; border: 1px solid var(--success);">
                <div style="font-size: 50px; margin-bottom: 10px;">🎉</div>
                <h3 style="color: var(--success); margin-bottom: 10px; font-weight: 900;">ثبت‌نام با موفقیت انجام شد!</h3>
                <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 20px; line-height: 1.8; font-weight: bold; text-align: justify;">
                    قرارداد شما فعال شد. لطفاً لینک‌های زیر را کپی کرده و در پیام‌رسان مربوطه جای‌گذاری (Paste) کنید تا عضو کانال خانواده راهینو شوید:
                </p>
                <div style="display: flex; flex-direction: column; margin-bottom: 25px;">
                    <div style="text-align: right; margin-bottom: 5px; font-size: 12px; font-weight: bold; color: #2AABEE;">کانال تلگرام راهینو:</div>
                    <div style="background: rgba(42, 171, 238, 0.1); border: 1px dashed #2AABEE; padding: 12px; border-radius: 16px; display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 15px;">
                        <span style="font-size: 12px; font-weight: bold; color: #2AABEE; direction: ltr; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">https://t.me/+d8Ijxk_im8M3ZmQ0</span>
                        <button onclick="copyToClipboard('https://t.me/+d8Ijxk_im8M3ZmQ0')" style="background: #2AABEE; color: white; border: none; padding: 8px 15px; border-radius: 10px; font-size: 11px; font-weight: bold; cursor: pointer; flex-shrink: 0;">کپی لینک</button>
                    </div>
                    <div style="text-align: right; margin-bottom: 5px; font-size: 12px; font-weight: bold; color: #10b981;">کانال بله راهینو:</div>
                    <div style="background: rgba(16, 185, 129, 0.1); border: 1px dashed #10b981; padding: 12px; border-radius: 16px; display: flex; align-items: center; justify-content: space-between; gap: 10px;">
                        <span style="font-size: 12px; font-weight: bold; color: #10b981; direction: ltr; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">https://ble.ir/join/CghLcw3J4k</span>
                        <button onclick="copyToClipboard('https://web.bale.ai/ble.ir/join/CghLcw3J4k')" style="background: #10b981; color: white; border: none; padding: 8px 15px; border-radius: 10px; font-size: 11px; font-weight: bold; cursor: pointer; flex-shrink: 0;">کپی لینک</button>
                    </div>
                </div>
                <button class="btn-action" style="width: 100%; border-radius: 16px; background: transparent;" onclick="window.location.reload()">بستن و ورود به داشبورد</button>
            </div>
        </div>`;
        document.body.insertAdjacentHTML('beforeend', successModalHtml);
    } catch (e) {
        console.error(e);
        document.getElementById('mainLoader').style.display = 'none';
        alert('خطا در ثبت پایگاه داده.');
    }
}

// ==========================================
// 📅 رزرو روزانه (موتور جدید اتمیک + کمد + تسویه اجباری کیف پول)
// ==========================================
function normalizePricingTiers(raw) {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    const out = {};
    Object.keys(parsed).forEach(k => {
        const dayKey = parseInt(k, 10);
        const val = Number(parsed[k]);
        if (!isNaN(dayKey) && !isNaN(val)) out[dayKey] = val;
    });
    return Object.keys(out).length ? out : null;
}

async function initializeBookingEngine() {
    window14Dates = [];
    for (let i = 0; i < 14; i++) {
        let d = new Date(); d.setDate(d.getDate() + i);
        const parts = new Intl.DateTimeFormat('fa-IR', { weekday: 'long' }).formatToParts(d);
        let formattedDate = getShamsiDateSafe(d).replace(/\//g, '-');
        let miladiDate = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' });
        window14Dates.push({
            date: formattedDate,
            miladi: miladiDate,
            dayName: parts.find(p => p.type === 'weekday').value
        });
    }

    let justDates = window14Dates.map(d => d.date);

    try {
        const [setRes, capRes, relRes, lockRes] = await Promise.all([
            supabaseClient.from('pan_settings').select('key, value'),
            supabaseClient.from('pan_daily_capacity').select('*').in('target_date', justDates),
            supabaseClient.from('pan_released_slots')
                .select('target_date, release_type, target_friend_phone, owner_plan_type, custom_price')
                .in('target_date', justDates)
                .eq('status', 'available'),
            supabaseClient.from('pan_locker_bookings').select('target_date').in('target_date', justDates)
        ]);

        if (setRes.data) {
            setRes.data.forEach(s => {
                if (s.key === 'daily_pricing_tiers') {
                    try {
                        const normalized = normalizePricingTiers(s.value);
                        if (normalized) pricingTiers = normalized;
                    } catch (e) {}
                } else {
                    const num = Number(s.value);
                    if (!isNaN(num)) panSettings[s.key] = num;
                }
            });
        }

        dailyCapacities = {};
        if (capRes.data) capRes.data.forEach(d => { dailyCapacities[d.target_date] = d; });

        releasedSlotsPublicCount = {};
        releasedSlotsPrivateForMe = {};
        privateCipSlotPriceMap = {};

        if (relRes.data) {
            relRes.data.forEach(slot => {
                if (slot.release_type === 'public') {
                    releasedSlotsPublicCount[slot.target_date] = (releasedSlotsPublicCount[slot.target_date] || 0) + 1;
                } else if (slot.release_type === 'private' && slot.target_friend_phone === currentUser.phone_number) {
                    releasedSlotsPrivateForMe[slot.target_date] = (releasedSlotsPrivateForMe[slot.target_date] || 0) + 1;
                    if ((slot.owner_plan_type || '').toLowerCase() === 'cip') {
                        const cipRate = slot.custom_price ? Number(slot.custom_price) : (panSettings.cip_daily_price || 350000);
                        privateCipSlotPriceMap[slot.target_date] = cipRate;
                    }
                }
            });
        }

        lockerUsedCounts = {};
        if (lockRes.data) {
            lockRes.data.forEach(l => {
                lockerUsedCounts[l.target_date] = (lockerUsedCounts[l.target_date] || 0) + 1;
            });
        }
    } catch (e) { console.error("خطا در دریافت ظرفیت‌ها", e); }

    renderCalendar();
}

function renderCalendar() {
    const grid = document.getElementById('calendarGrid');
    grid.innerHTML = '';
    selectedNewDates = [];

    window14Dates.forEach(d => {
        let baseCap = dailyCapacities[d.date] ? dailyCapacities[d.date].available_capacity : panSettings.base_daily_capacity;
        let pubRel = releasedSlotsPublicCount[d.date] || 0;
        let privRel = releasedSlotsPrivateForMe[d.date] || 0;
        let totalAvailable = baseCap + pubRel + privRel;

        let isPastBooked = globalUserPastReservations.some(past => past.replace(/\//g, '-') === d.date);

        let cardClass = 'cal-card';
        let onclickEvent = '';
        let statusText = `${totalAvailable} نفر ظرفیت`;
        let privateLine = '';

        if (isPastBooked) {
            cardClass += ' past-booked';
            statusText = 'رزرو شما ✅';
        } else if (totalAvailable <= 0) {
            cardClass += ' full';
            statusText = 'تکمیل ❌';
        } else {
            cardClass += ' available';
            onclickEvent = `onclick="toggleDate('${d.date}', this)"`;
            if (privRel > 0) {
                privateLine = `<div class="private-slot-inline">اختصاصی (${privRel})</div>`;
            }
        }

        let displayDateStr = d.date.replace(/-/g, '/').substring(5);
        grid.innerHTML += `<div class="${cardClass}" ${onclickEvent}><div class="cal-day">${d.dayName}</div><div class="cal-date">${displayDateStr}</div>${privateLine}<div class="cal-cap">${statusText}</div></div>`;
    });
    updatePricing();
}
function toggleDate(dateStr, element) {
    if (element.classList.contains('selected')) {
        element.classList.remove('selected');
        selectedNewDates = selectedNewDates.filter(d => d !== dateStr);
    } else {
        element.classList.add('selected');
        selectedNewDates.push(dateStr);
    }
    updatePricing();
}

function getContiguousDateRange(selectedDates) {
    if (!selectedDates || selectedDates.length === 0) return [];
    let indices = selectedDates.map(dt => window14Dates.findIndex(w => w.date === dt)).filter(i => i >= 0);
    if (indices.length === 0) return [];
    let minIdx = Math.min(...indices);
    let maxIdx = Math.max(...indices);
    let range = [];
    for (let i = minIdx; i <= maxIdx; i++) range.push(window14Dates[i].date);
    return range;
}

function updatePricing() {
    let activeBookedDaysInWindow = globalUserPastReservations.filter(pastDate =>
        window14Dates.some(w => w.date === pastDate.replace(/\//g, '-'))
    ).length;

    let newSelectedDays = selectedNewDates.length;
    let totalD = activeBookedDaysInWindow + newSelectedDays;

    let applicableRate = 0;
    if (totalD > 0) {
        applicableRate = pricingTiers[totalD] || pricingTiers[7] || 180;
    }

    let seatsTotal = 0;
    let cipDaysCount = 0;
    selectedNewDates.forEach(dt => {
        if (privateCipSlotPriceMap[dt] !== undefined) {
            seatsTotal += Number(privateCipSlotPriceMap[dt]);
            cipDaysCount += 1;
        } else {
            seatsTotal += applicableRate * 1000;
        }
    });

    let discountMsg = "";
    if (cipDaysCount > 0) {
        discountMsg += `👑 نرخ دعوت اختصاصی CIP برای ${cipDaysCount} روز اعمال شد.<br>`;
    }

    let isFirstEverDaily = (globalUserPastReservations.length === 0);
    if (isFirstEverDaily && newSelectedDays > 0) {
        seatsTotal -= 50000;
        discountMsg += `۵۰,۰۰۰ تومان هدیه اولین رزرو اعمال شد.<br>`;
    } else if (activeBookedDaysInWindow > 0 && newSelectedDays > 0) {
        discountMsg += `روزهای عادی با نرخ پلکانی (${applicableRate} هزار تومان) محاسبه شد.<br>`;
    }

    if (isFirstEverDaily && currentUser.invited_by && newSelectedDays > 0) {
        seatsTotal -= 20000;
        discountMsg += `۲۰,۰۰۰ تومان هدیه کد معرف کسر شد.<br>`;
    }

    if (currentPromoData && seatsTotal > 0) {
        let promoDisc = currentPromoData.discount_type === 'percent'
            ? seatsTotal * (currentPromoData.discount_value / 100)
            : currentPromoData.discount_value;
        seatsTotal -= promoDisc;
        discountMsg += `کد تخفیف اعمال شد.<br>`;
    }

    seatsTotal = Math.max(0, seatsTotal);
    calculatedSeatPricePerDay = newSelectedDays > 0 ? Math.round(seatsTotal / newSelectedDays) : 0;

    const chkLocker = document.getElementById('chkNeedLocker');
    const lockerInfo = document.getElementById('lockerInfoTxt');
    calculatedLockerDates = [];
    calculatedLockerCost = 0;

    if (newSelectedDays === 0) {
        if (chkLocker) { chkLocker.checked = false; chkLocker.disabled = true; }
        if (lockerInfo) lockerInfo.innerText = 'ابتدا روزهای حضور خود را انتخاب کنید.';
    } else {
        let range = getContiguousDateRange(selectedNewDates);
        let fullDay = range.find(dt => (lockerUsedCounts[dt] || 0) >= panSettings.total_daily_lockers);
        if (fullDay) {
            if (chkLocker) { chkLocker.checked = false; chkLocker.disabled = true; }
            if (lockerInfo) lockerInfo.innerHTML = `<span style="color:var(--danger);">ظرفیت کمد در تاریخ ${fullDay.replace(/-/g, '/')} تکمیل است.</span>`;
        } else {
            if (chkLocker) chkLocker.disabled = false;
            let cost = range.length * panSettings.locker_daily_price;
            if (chkLocker && chkLocker.checked) {
                calculatedLockerDates = range;
                calculatedLockerCost = cost;
            }
            if (lockerInfo) {
                lockerInfo.innerText = `بازه پیوسته کمد: ${range.length} روز (${range[0].replace(/-/g, '/').substring(5)} تا ${range[range.length - 1].replace(/-/g, '/').substring(5)}) — هزینه: ${cost.toLocaleString()} تومان`;
            }
        }
    }

    calculatedNetBill = seatsTotal + calculatedLockerCost;
    let wBal = Number(currentUser.wallet_balance || 0);
    let walletAdj = 0;

    const wLabel = document.getElementById('walletAdjLabel');
    const wVal = document.getElementById('walletAdjVal');

    if (wBal < 0) {
        walletAdj = Math.abs(wBal);
        finalAmountToPay = calculatedNetBill + walletAdj;
        if (wLabel) wLabel.innerText = 'بدهی کیف پول (بوفه):';
        if (wVal) { wVal.style.color = 'var(--danger)'; wVal.innerText = `+ ${walletAdj.toLocaleString()} تومان`; }
    } else if (wBal > 0) {
        let used = Math.min(wBal, calculatedNetBill);
        finalAmountToPay = calculatedNetBill - used;
        if (wLabel) wLabel.innerText = 'کسر خودکار از کیف پول:';
        if (wVal) { wVal.style.color = 'var(--success)'; wVal.innerText = `- ${used.toLocaleString()} تومان`; }
    } else {
        finalAmountToPay = calculatedNetBill;
        if (wLabel) wLabel.innerText = 'موجودی کیف پول:';
        if (wVal) { wVal.style.color = 'var(--text-muted)'; wVal.innerText = '۰ تومان'; }
    }

    const payBox = document.getElementById('paymentInfoBox');
    if (payBox) payBox.style.display = (finalAmountToPay > 0) ? 'block' : 'none';

    document.getElementById('newDaysCountTxt').innerText = `${newSelectedDays} روز`;
    document.getElementById('pastDaysCountTxt').innerText = `${activeBookedDaysInWindow} روز`;
    document.getElementById('rateAppliedTxt').innerText = cipDaysCount > 0 ? `CIP + ${applicableRate}k` : `${applicableRate} هزار تومان`;
    if (document.getElementById('netBillTxt')) document.getElementById('netBillTxt').innerText = `${calculatedNetBill.toLocaleString()} تومان`;
    document.getElementById('finalPriceTxt').innerText = finalAmountToPay.toLocaleString();
    if (document.getElementById('discountNotice')) document.getElementById('discountNotice').innerHTML = discountMsg;

    validateSubmitButton();
}

async function applyDiscount() {
    const code = document.getElementById('discountCode').value.trim().toUpperCase();
    if (!code) return;

    let newSelectedDays = selectedNewDates.length;
    if (newSelectedDays === 0) return alert('ابتدا روزهای مورد نظر خود را از تقویم انتخاب کنید.');

    document.getElementById('mainLoader').style.display = 'flex';
    try {
        const { data: promo, error } = await supabaseClient.from('promos_codes')
            .select('*')
            .eq('code', code)
            .eq('is_active', true)
            .single();

        document.getElementById('mainLoader').style.display = 'none';

        if (error || !promo) return alert('کد تخفیف نامعتبر است یا منقضی شده.');
        if (promo.target_service !== 'all' && promo.target_service !== 'daily') return alert('این کد برای خدمات روزانه معتبر نیست.');
        if (promo.max_uses && promo.used_count >= promo.max_uses) return alert('ظرفیت استفاده از این کد به پایان رسیده است.');

        currentPromoData = promo;
        updatePricing();
    } catch (e) {
        document.getElementById('mainLoader').style.display = 'none';
        alert('خطا در ارتباط با سرور.');
    }
}

function handleFileSelect(event) {
    const file = event.target.files[0];
    if (file) {
        document.getElementById('uploadText').innerText = `⏳ در حال فشرده‌سازی و بهینه‌سازی...`;
        const reader = new FileReader();
        reader.onload = function(e) {
            const img = new Image();
            img.onload = function() {
                const canvas = document.createElement('canvas');
                let w = img.width, h = img.height;
                const MAX_SIZE = 800;

                if (w > h && w > MAX_SIZE) { h *= MAX_SIZE / w; w = MAX_SIZE; }
                else if (h > MAX_SIZE) { w *= MAX_SIZE / h; h = MAX_SIZE; }

                canvas.width = w; canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);

                base64Image = canvas.toDataURL('image/jpeg', 0.5).split(',')[1];
                document.getElementById('uploadText').innerText = `✅ فیش پرداختی ضمیمه شد`;
                document.getElementById('uploadBox').style.borderColor = "var(--success)";
                document.getElementById('uploadBox').style.background = "rgba(16, 185, 129, 0.05)";
                validateSubmitButton();
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }
}

function validateSubmitButton() {
    const btn = document.getElementById('btnSubmitBooking');
    let isRulesChecked = document.getElementById('rulesCheckbox') ? document.getElementById('rulesCheckbox').checked : true;
    let isValid = (selectedNewDates.length > 0) && isRulesChecked;
    if (finalAmountToPay > 0) isValid = isValid && (base64Image !== "");
    btn.disabled = !isValid;
}

async function submitBooking() {
    document.getElementById('mainLoader').style.display = 'flex';
    if (document.getElementById('loaderTxt')) document.getElementById('loaderTxt').innerText = 'در حال ثبت رزرو...';

    try {
        let dbSelectedDates = selectedNewDates.map(d => d.replace(/\//g, '-'));
        let needsLocker = document.getElementById('chkNeedLocker')?.checked || false;

        const { data, error } = await supabaseClient.rpc('book_daily_atomic', {
            p_phone: currentUser.phone_number,
            p_dates: dbSelectedDates,
            p_seat_price_per_day: calculatedSeatPricePerDay,
            p_net_bill: calculatedNetBill,
            p_needs_locker: needsLocker,
            p_locker_dates: needsLocker ? calculatedLockerDates : [],
            p_locker_cost: needsLocker ? calculatedLockerCost : 0,
            p_receipt_base64: finalAmountToPay > 0 ? base64Image : null
        });

        if (error) throw error;

        let isFirstEverDaily = (globalUserPastReservations.length === 0);
        if (isFirstEverDaily && currentUser.invited_by) {
            await rewardReferrer(currentUser.invited_by, 50000, `یکی از دوستان شما با کد معرف شما اولین رزرو روزانه خود را ثبت کرد. مبلغ ۵۰,۰۰۰ تومان به کیف پول شما اضافه شد!`);
        }

        if (currentPromoData) {
            await supabaseClient.from('promos_codes').update({ used_count: currentPromoData.used_count + 1 }).eq('id', currentPromoData.id);
        }

        const wBalDaily = Number(currentUser.wallet_balance || 0);
        const buffetDebtDaily = wBalDaily < 0 ? Math.abs(wBalDaily) : 0;
        const creditUsedDaily = wBalDaily > 0 ? Math.min(wBalDaily, calculatedNetBill) : 0;
        const promoDailyText = currentPromoData ? `${currentPromoData.code}` : 'ندارد';

        const gasUrl = "https://script.google.com/macros/s/AKfycbz2CXGMkNTKY8Pn--zI4R2l-we9f6jjaCXxYpljlO5trI4IcFxcO46bYm_ogPOHVAm5/exec";
        const lockerTxt = needsLocker ? `\n🔐 کمد: بله (${calculatedLockerDates.length} روز - ${calculatedLockerCost.toLocaleString()} تومان)` : '\n🔐 کمد: خیر';
        const payload = {
            text: `🚨 رزرو جدید روزانه 🚨\n👤 نام: ${currentUser.full_name}\n📱 موبایل: ${currentUser.phone_number}\n🎓 پایه: ${currentUser.grade || '-'}\n📅 روزها (${selectedNewDates.length} روز): ${selectedNewDates.map(d => d.replace(/-/g, '/')).join(' ، ')}${lockerTxt}\n💵 نرخ میانگین روزانه: ${calculatedSeatPricePerDay.toLocaleString()} تومان\n🧮 هزینه خالص صندلی و کمد: ${calculatedNetBill.toLocaleString()} تومان\n🍽️ بدهی بوفه (تسویه اجباری): +${buffetDebtDaily.toLocaleString()} تومان\n💳 کسر از اعتبار کیف پول: -${creditUsedDaily.toLocaleString()} تومان\n🏷️ کد تخفیف: ${promoDailyText}\n💰 پرداختی نقدی نهایی: ${finalAmountToPay.toLocaleString()} تومان\n🎁 معرف: ${currentUser.invited_by || 'ندارد'}`,
            image_base64: finalAmountToPay > 0 ? base64Image : ""
        };
        fetch(gasUrl, { method: 'POST', mode: 'no-cors', body: JSON.stringify(payload) }).catch(() => {});

        document.getElementById('mainLoader').style.display = 'none';
        alert('🎉 رزرو با موفقیت انجام شد.\n⏰ ما از ۷ صبح تا ۱۰ شب هستیم.');
        window.location.reload();
    } catch (e) {
        document.getElementById('mainLoader').style.display = 'none';
        alert(e.message || 'خطا در ثبت رزرو. لطفاً دوباره تلاش کنید.');
        await initializeBookingEngine();
    }
}

// ==========================================
// ❌ توابع لغو قرارداد
// ==========================================
function calcShamsiPassedDays(startDateStr) {
    if (!startDateStr) return 0;
    let startParts = startDateStr.replace(/\//g, '-').split('-');
    let todayStr = getShamsiDateSafe(new Date());
    let todayParts = todayStr.replace(/\//g, '-').split('-');
    if (startParts.length !== 3 || todayParts.length !== 3) return 0;

    let startDays = (parseInt(startParts[0]) * 365) + (parseInt(startParts[1]) * 30) + parseInt(startParts[2]);
    let todayDays = (parseInt(todayParts[0]) * 365) + (parseInt(todayParts[1]) * 30) + parseInt(todayParts[2]);
    return todayDays - startDays;
}

async function openCancellation() {
    if (!activePansion || !activePansion.all_subs) return;

    document.getElementById('mainLoader').style.display = 'flex';
    if (document.getElementById('loaderTxt')) document.getElementById('loaderTxt').innerText = 'در حال محاسبه دقیق حساب‌ها...';

    try {
        let totalPaid = 0;
        let totalDeduction = 0;
        let deductionDetailsHTML = '';

        for (let sub of activePansion.all_subs) {
            let pType = sub.plan_type;
            let activePlanData = availablePansionPlans.find(p => p.type === pType) || { base_price: 3600000 };
            let basePrice = activePlanData.base_price;

            const { data: inv } = await supabaseClient.from('pan_invoices').select('paid_upfront').eq('id', sub.invoice_id).single();
            let paidUpfront = inv ? Number(inv.paid_upfront || 0) : 0;

            const { data: insts } = await supabaseClient.from('pan_installments').select('amount').eq('invoice_id', sub.invoice_id).in('status', ['paid', 'approved']);
            let paidInstSum = 0;
            if (insts) paidInstSum = insts.reduce((sum, i) => sum + Number(i.amount || 0), 0);

            let subTotalPaid = paidUpfront + paidInstSum;
            totalPaid += subTotalPaid;

            let rawDiff = calcShamsiPassedDays(sub.start_date);
            let subDeduction = 0;

            if (rawDiff < 0) {
                subDeduction = 0;
            } else if (rawDiff <= 3) {
                let daysToCharge = rawDiff === 0 ? 1 : rawDiff;
                subDeduction = daysToCharge * 200000;
            } else {
                let monthsUsed = Math.ceil(rawDiff / 30);
                subDeduction = monthsUsed * basePrice;
            }
            totalDeduction += subDeduction;

            deductionDetailsHTML += `
                <div style="background: rgba(0,0,0,0.2); padding: 12px; border-radius: 12px; margin-bottom: 10px; border: 1px dashed var(--glass-border);">
                    <div style="display:flex; justify-content:space-between; margin-bottom: 8px; font-size: 12px;">
                        <span style="color: var(--text-muted);">شروع: ${sub.start_date.replace(/-/g, '/')}</span>
                        <strong style="color: var(--text-main);">گذشته: ${rawDiff < 0 ? 0 : rawDiff} روز</strong>
                    </div>
                    <div style="display:flex; justify-content:space-between; font-size: 13px;">
                        <span>پرداختی: <b style="color:var(--success)">${subTotalPaid.toLocaleString()}</b></span>
                        <span>کسری: <b style="color:var(--warning)">${subDeduction.toLocaleString()}</b></span>
                    </div>
                </div>
            `;
        }

        let refund = totalPaid - totalDeduction;

        window.pendingCancellationData = {
            totalPaid: totalPaid,
            totalDeduction: totalDeduction,
            refundAmount: refund > 0 ? refund : 0
        };

        let refundText = refund > 0 ? `${refund.toLocaleString()} تومان` : `0 تومان (بدهی: ${Math.abs(refund).toLocaleString()} تومان)`;

        let html = `
            <div style="margin-bottom: 15px;">${deductionDetailsHTML}</div>
            <div style="background: rgba(15, 23, 42, 0.4); padding: 15px; border-radius: 14px; border: 1px solid var(--glass-border);">
                <div class="price-row" style="margin-bottom: 12px; font-size:13px;"><span>جمع کل واریزی شما:</span><strong style="color:var(--success);">${totalPaid.toLocaleString()} تومان</strong></div>
                <div class="price-row" style="margin-bottom: 12px; font-size:13px;"><span>جمع کل مبالغ کسر شده:</span><strong style="color:var(--warning);">${totalDeduction.toLocaleString()} تومان</strong></div>
                <div class="price-row" style="margin-top: 15px; font-size: 14px; background: rgba(0, 0, 0, 0.4); padding: 15px; border-radius: 12px; border: 1px dashed var(--primary);">
                    <span>مبلغ نهایی قابل عودت:</span><strong style="color:var(--primary); direction:ltr; font-size: 16px;">${refundText}</strong>
                </div>
            </div>
            <div style="font-size:11px; color:var(--text-muted); text-align:justify; line-height: 1.8; background: rgba(245, 158, 11, 0.1); padding: 12px; border-radius: 12px; border: 1px solid rgba(245, 158, 11, 0.2); margin-top: 15px;">
                <strong style="color:var(--warning);">توجه:</strong> با تایید این بخش، قرارداد شما فوراً لغو نمی‌شود. محاسبات فوق برای مدیریت ارسال شده و پس از بررسی و توافق نهایی، این مبلغ به کیف پول شما واریز و میز شما آزاد می‌گردد.
            </div>
        `;

        document.getElementById('cancelModalBody').innerHTML = html;
        document.getElementById('mainLoader').style.display = 'none';
        document.getElementById('cancelModal').style.display = 'flex';
    } catch (e) {
        console.error(e);
        document.getElementById('mainLoader').style.display = 'none';
        alert('خطا در ارتباط با دیتابیس برای محاسبه حساب‌ها.');
    }
}

function closeCancelModal() { document.getElementById('cancelModal').style.display = 'none'; }

async function submitCancellation() {
    document.getElementById('mainLoader').style.display = 'flex';
    if (document.getElementById('loaderTxt')) document.getElementById('loaderTxt').innerText = 'در حال ارسال درخواست...';

    try {
        let cancelData = window.pendingCancellationData;

        const { error } = await supabaseClient.from('cancellation_requests').insert([{
            phone_number: currentUser.phone_number,
            refund_amount: cancelData.refundAmount,
            total_paid: cancelData.totalPaid,
            total_deduction: cancelData.totalDeduction,
            status: 'pending'
        }]);
        if (error) throw error;

        await supabaseClient.from('messages').insert([{
            phone_number: currentUser.phone_number,
            title: '⏳ ثبت درخواست لغو قرارداد',
            body: 'درخواست لغو قرارداد شما در سیستم ثبت شد. وضعیت قرارداد شما همچنان فعال است. پس از بررسی درخواست توسط مدیریت و انجام هماهنگی‌های لازم، مبلغ محاسبه شده به کیف پول شما عودت داده خواهد شد.',
            is_read: false,
            created_at: new Date().toISOString()
        }]);

        const gasUrl = "https://script.google.com/macros/s/AKfycbz2CXGMkNTKY8Pn--zI4R2l-we9f6jjaCXxYpljlO5trI4IcFxcO46bYm_ogPOHVAm5/exec";
        const payload = {
            text: `⚠️ درخواست لغو قرارداد ⚠️\n👤 نام: ${currentUser.full_name}\n📱 موبایل: ${currentUser.phone_number}\n💸 مبلغ عودت محاسبه شده: ${cancelData.refundAmount.toLocaleString()} تومان`
        };
        fetch(gasUrl, { method: 'POST', mode: 'no-cors', body: JSON.stringify(payload) }).catch(e => console.log(e));

        document.getElementById('mainLoader').style.display = 'none';
        alert('درخواست لغو با موفقیت برای مدیریت ارسال شد.');
        window.location.reload();
    } catch (e) {
        console.error(e);
        document.getElementById('mainLoader').style.display = 'none';
        alert('خطا در ثبت درخواست.');
    }
}

// ==========================================
// 💰 امور مالی و برداشت وجه
// ==========================================
function openWithdrawModal() { document.getElementById('withdrawModal').style.display = 'flex'; }
function closeWithdrawModal() { document.getElementById('withdrawModal').style.display = 'none'; }

async function submitWithdraw() {
    const card = document.getElementById('withdrawCard').value.trim();
    const accHolder = document.getElementById('withdrawName').value.trim();
    const amount = parseInt(document.getElementById('withdrawAmount').value);
    const userPhone = currentUser.phone_number;

    if (!card || card.length !== 16 || !accHolder || !amount) {
        return alert('اطلاعات نامعتبر است. لطفاً شماره کارت، نام و مبلغ را به درستی وارد کنید.');
    }
    if (amount > currentUser.wallet_balance || amount < 50000) {
        return alert('مبلغ درخواستی نامعتبر است (موجودی ناکافی یا کمتر از ۵۰ هزار تومان).');
    }

    document.getElementById('mainLoader').style.display = 'flex';
    if (document.getElementById('loaderTxt')) document.getElementById('loaderTxt').innerText = 'در حال ثبت درخواست و کسر از کیف پول...';

    try {
        const { error: insertError } = await supabaseClient.from('withdraw_requests').insert([{
            student_nid: userPhone,
            amount: amount,
            card_number: card,
            account_holder: accHolder,
            shaba_number: '',
            status: 'pending'
        }]);
        if (insertError) throw insertError;

        const newBalance = Number(currentUser.wallet_balance) - amount;
        const { error: updateError } = await supabaseClient.from('users')
            .update({ wallet_balance: newBalance })
            .eq('phone_number', userPhone);
        if (updateError) throw updateError;

        alert('✅ درخواست برداشت ثبت و مبلغ از کیف پول شما کسر شد.');
        document.getElementById('mainLoader').style.display = 'none';
        closeWithdrawModal();
        window.location.reload();
    } catch (e) {
        console.error(e);
        document.getElementById('mainLoader').style.display = 'none';
        alert('خطا در ثبت درخواست. لطفاً دوباره تلاش کنید.');
    }
}

// ==========================================
// 💰 مدیریت و پرداخت اقساط
// ==========================================
let instPayMethod = 'card';

function openInstallmentModal(id, amount) {
    currentInstallmentId = id;
    currentInstallmentAmount = amount;
    instBase64Image = "";

    document.getElementById('instPayAmount').innerText = `${amount.toLocaleString()} تومان`;
    document.getElementById('installmentModal').style.display = 'flex';

    let uploadText = document.getElementById('instUploadText');
    let uploadBox = document.getElementById('instUploadBox');
    if (uploadText) uploadText.innerText = 'آپلود رسید واریز';
    if (uploadBox) {
        uploadBox.style.borderColor = 'var(--glass-border)';
        uploadBox.style.background = 'var(--glass-highlight)';
    }

    selectInstPayMethod('card');
}

function closeInstallmentModal() { document.getElementById('installmentModal').style.display = 'none'; }

function selectInstPayMethod(method) {
    instPayMethod = method;
    let btnCard = document.getElementById('btnInstCard');
    let btnWallet = document.getElementById('btnInstWallet');
    let cardSection = document.getElementById('instCardSection');
    let walletBadge = document.getElementById('instWalletStatusBadge');

    if (btnCard && btnWallet) {
        btnCard.className = 'btn-action';
        btnWallet.className = 'btn-action';

        if (method === 'card') {
            btnCard.className = 'btn-action primary';
            cardSection.style.display = 'block';
            walletBadge.innerText = '';
        } else {
            btnWallet.className = 'btn-action primary';
            cardSection.style.display = 'none';
            let wBal = Number(currentUser.wallet_balance || 0);
            if (wBal < currentInstallmentAmount) {
                walletBadge.style.color = 'var(--danger)';
                walletBadge.innerText = `موجودی ناکافی (موجودی شما: ${wBal.toLocaleString()} تومان)`;
            } else {
                walletBadge.style.color = 'var(--success)';
                walletBadge.innerText = `موجودی کافی است (کسر: ${currentInstallmentAmount.toLocaleString()} تومان)`;
            }
        }
    }
    validateInstSubmit();
}

function copyCardInst(btnElement) {
    navigator.clipboard.writeText('6219861810380484').then(() => {
        const originalText = btnElement.innerHTML;
        btnElement.innerHTML = '✅ کپی شد!';
        btnElement.style.background = 'var(--success)';
        btnElement.style.color = 'white';
        setTimeout(() => {
            btnElement.innerHTML = originalText;
            btnElement.style.background = '';
            btnElement.style.color = '';
        }, 2000);
    });
}

function handleInstFileSelect(event) {
    const file = event.target.files[0];
    if (file) {
        document.getElementById('instUploadText').innerText = `⏳ در حال فشرده‌سازی...`;
        const reader = new FileReader();
        reader.onload = function(e) {
            const img = new Image();
            img.onload = function() {
                const canvas = document.createElement('canvas');
                let w = img.width, h = img.height;
                const MAX_SIZE = 800;
                if (w > h && w > MAX_SIZE) { h *= MAX_SIZE / w; w = MAX_SIZE; }
                else if (h > MAX_SIZE) { w *= MAX_SIZE / h; h = MAX_SIZE; }
                canvas.width = w; canvas.height = h;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, w, h);
                instBase64Image = canvas.toDataURL('image/jpeg', 0.5).split(',')[1];
                document.getElementById('instUploadText').innerText = `✅ فیش آماده ارسال`;
                document.getElementById('instUploadBox').style.borderColor = 'var(--success)';
                document.getElementById('instUploadBox').style.background = 'rgba(16, 185, 129, 0.05)';
                validateInstSubmit();
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    }
}

function validateInstSubmit() {
    let btn = document.getElementById('btnSubmitInst');
    if (!btn) return;
    if (instPayMethod === 'wallet') {
        btn.disabled = (Number(currentUser.wallet_balance || 0) < currentInstallmentAmount);
    } else {
        btn.disabled = (instBase64Image === "");
    }
}

async function submitInstallment() {
    document.getElementById('mainLoader').style.display = 'flex';
    if (document.getElementById('loaderTxt')) document.getElementById('loaderTxt').innerText = 'در حال پرداخت قسط...';

    try {
        if (instPayMethod === 'wallet') {
            let newBalance = Number(currentUser.wallet_balance || 0) - currentInstallmentAmount;
            const { error: wError } = await supabaseClient.from('users').update({ wallet_balance: newBalance }).eq('phone_number', currentUser.phone_number);
            if (wError) throw wError;
        }

        const { error } = await supabaseClient.from('pan_installments')
            .update({ status: 'paid' })
            .eq('id', currentInstallmentId);
        if (error) throw error;

        const gasUrl = "https://script.google.com/macros/s/AKfycbz2CXGMkNTKY8Pn--zI4R2l-we9f6jjaCXxYpljlO5trI4IcFxcO46bYm_ogPOHVAm5/exec";
        const payTypeFa = instPayMethod === 'wallet' ? 'کیف پول' : 'کارت به کارت';
        const payload = {
            text: `🚨 پرداخت قسط جدید 🚨\n👤 نام: ${currentUser.full_name}\n📱 موبایل: ${currentUser.phone_number}\n💰 مبلغ: ${currentInstallmentAmount.toLocaleString()} تومان\n💳 روش: ${payTypeFa}`,
            image_base64: instPayMethod === 'card' ? instBase64Image : ""
        };
        fetch(gasUrl, { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).catch(err => console.log(err));

        document.getElementById('mainLoader').style.display = 'none';
        alert('✅ پرداخت قسط با موفقیت در سیستم ثبت شد.');
        window.location.reload();
    } catch (e) {
        console.error(e);
        document.getElementById('mainLoader').style.display = 'none';
        alert('خطا در ارتباط با سرور.');
    }
}

function renderInstallments(installmentsData) {
    const container = document.getElementById('installmentsContainer');
    if (!installmentsData || installmentsData.length === 0) {
        container.innerHTML = '<div style="text-align: center; color: var(--text-muted); margin-top: 30px; font-weight: bold;">شما هیچ قسط ثبت‌شده‌ای ندارید.</div>';
        return;
    }

    let html = '';
    installmentsData.sort((a, b) => a.due_date.localeCompare(b.due_date));
    let todayShamsi = getShamsiDateSafe(new Date());

    installmentsData.forEach(inst => {
        let statusObj = { text: 'در انتظار پرداخت', color: 'var(--warning)', bg: 'rgba(245, 158, 11, 0.1)', showBtn: true };
        if (inst.status === 'paid' || inst.status === 'approved') {
            statusObj = { text: 'پرداخت شده', color: 'var(--success)', bg: 'rgba(16, 185, 129, 0.1)', showBtn: false };
        } else if (inst.due_date < todayShamsi) {
            statusObj = { text: 'سررسید گذشته', color: 'var(--danger)', bg: 'rgba(239, 68, 68, 0.1)', showBtn: true };
        }

        let btnHtml = statusObj.showBtn ? `<button class="btn-action primary" style="width:100%; margin-top:15px;" onclick="openInstallmentModal('${inst.id}', ${inst.amount})">پرداخت قسط</button>` : '';
        let displayDate = inst.due_date.replace(/-/g, '/');

        html += `<div class="status-card glass-panel" style="margin-bottom: 15px; border-right: 4px solid ${statusObj.color};">
                    <div class="status-header" style="margin-bottom: 10px;">
                        <div class="srv-title" style="font-size: 14px;">قسط شماره ${inst.installment_number}</div>
                        <div class="srv-badge" style="background: ${statusObj.bg}; color: ${statusObj.color}; border: none;">${statusObj.text}</div>
                    </div>
                    <div style="font-size: 22px; font-weight: 900; color: var(--text-main); margin-bottom: 10px;">${Number(inst.amount).toLocaleString()} <span style="font-size: 12px; color: var(--text-muted);">تومان</span></div>
                    <div style="font-size: 12px; color: var(--text-muted); font-weight: bold; margin-bottom: 15px;">تاریخ سررسید: ${displayDate}</div>
                    ${btnHtml}
                 </div>`;
    });

    container.innerHTML = html;
}

// ==========================================
// 📜 تاریخچه و پروفایل
// ==========================================
function openHistoryModal() {
    document.getElementById('historyModal').style.display = 'flex';
    const container = document.getElementById('historyListContainer');
    if (globalUserPastReservations && globalUserPastReservations.length > 0) {
        let html = ''; let sortedPast = [...globalUserPastReservations].sort().reverse(); let todayShamsi = getShamsiDateSafe(new Date());
        sortedPast.forEach(dateStr => {
            let isUpcoming = (dateStr >= todayShamsi);
            html += `<div class="history-item"><div class="history-date">${getRelativeDayText(dateStr)}</div><div class="history-status ${isUpcoming ? 'status-upcoming' : 'status-done'}">${isUpcoming ? 'در انتظار مراجعه' : 'استفاده شده'}</div></div>`;
        });
        container.innerHTML = html;
    } else { container.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 13px; margin-top: 10px;">تاریخچه‌ای یافت نشد.</div>'; }
}
function closeHistoryModal() { document.getElementById('historyModal').style.display = 'none'; }

function renderProfile() {
    if (!currentUser) return;
    document.getElementById('profNameTitle').innerText = currentUser.full_name || 'کاربر راهینو';
    document.getElementById('profPhoneTitle').innerText = currentUser.phone_number || '--';

    document.getElementById('profName').value = currentUser.full_name || '';
    document.getElementById('profGrade').value = currentUser.grade || '';
    document.getElementById('profMajor').value = currentUser.major || '';
    document.getElementById('profSchool').value = currentUser.school_name || '';
    document.getElementById('profProvince').value = currentUser.province || '';
    document.getElementById('profCity').value = currentUser.city || '';
    document.getElementById('profFather').value = currentUser.father_phone || '';
    document.getElementById('profMother').value = currentUser.mother_phone || '';

    let refSourceGroup = document.getElementById('profRefSourceGroup');
    if (refSourceGroup) refSourceGroup.style.display = !currentUser.referral_source ? 'block' : 'none';

    let refCode = currentUser.referral_code || 'در حال صدور...';
    document.getElementById('profReferralCode').innerText = refCode;
    document.getElementById('txtCodeSpan').innerText = refCode;
}

async function submitProfileUpdate() {
    const payload = {
        full_name: document.getElementById('profName').value.trim(),
        major: document.getElementById('profMajor').value.trim(),
        school_name: document.getElementById('profSchool').value.trim(),
        province: document.getElementById('profProvince').value.trim(),
        city: document.getElementById('profCity').value.trim(),
        father_phone: toEngDigits(document.getElementById('profFather').value.trim()),
        mother_phone: toEngDigits(document.getElementById('profMother').value.trim())
    };

    if (!currentUser.referral_source) {
        let refSourceVal = document.getElementById('profRefSource').value;
        if (refSourceVal) payload.referral_source = refSourceVal;
    }

    document.getElementById('mainLoader').style.display = 'flex';
    try {
        const { error } = await supabaseClient.from('users').update(payload).eq('phone_number', currentUser.phone_number);
        document.getElementById('mainLoader').style.display = 'none';
        if (!error) {
            alert('اطلاعات با موفقیت ذخیره شد.');
            window.location.reload();
        } else { alert('خطا در بروزرسانی.'); }
    } catch (e) {
        document.getElementById('mainLoader').style.display = 'none';
        alert('خطا در ارتباط با سرور.');
    }
}

function copyReferral() {
    const refCode = currentUser.referral_code || 'RH-XXXXX';
    const textToCopy = `سلام! من تو پانسیون مطالعاتی راهینو ثبت‌نام کردم.\n\nاگه موقع ثبت‌نام کد معرف من رو وارد کنی، همون اول ۱۰۰ هزار تومان برای رزرو ماهانه و ۲۰ هزار تومان برای رزرو روزانه تخفیف می‌گیری!\n\nکد معرف اختصاصی من: ${refCode}\nلینک ثبت‌نام: https://booking.rahinovip.ir`;
    navigator.clipboard.writeText(textToCopy).then(() => alert('متن دعوت کپی شد.'));
}
