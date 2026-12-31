// ==========================================
// ⚡ دریافت داده‌های داشبورد، صندوق پیام‌ها، پروفایل و امور مالی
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

        setLoading(false);
        if (userRes.error || !userRes.data) {
            showToast('اطلاعات کاربری یافت نشد.', 'error');
            logout();
            return;
        }

        AppState.currentUser = userRes.data;
        AppState.dbData.rules = rulesRes.data || [];
        AppState.monState.isFirstMonthly = !subsHistRes.data || subsHistRes.data.length === 0;
        AppState.globalUserInstallments = instRes.data || [];
        AppState.availablePansionPlans = servicesRes.data || [];

        const pansionData = pansionRes.data || [];
        if (pansionData.length > 0) {
            const subs = pansionData.sort((a, b) => a.start_date.localeCompare(b.start_date));
            AppState.activePansion = {
                ...subs[0],
                service_type: subs[0].plan_type,
                end_date: subs[subs.length - 1].end_date,
                all_subs: subs
            };
        } else {
            AppState.activePansion = null;
        }

        const allDailyDates = [];
        (dailyRes.data || []).forEach(r => {
            let dates = r.reserved_dates;
            try { if (typeof dates === 'string') dates = JSON.parse(dates); } catch (e) {}
            if (Array.isArray(dates)) allDailyDates.push(...dates);
        });
        AppState.globalUserPastReservations = allDailyDates;

        const u = AppState.currentUser;
        document.getElementById('uiUserFullName').innerText = `سلام، ${u.full_name.split(' ')[0]} عزیز`;
        document.getElementById('uiUserGradeMajor').innerText = `پایه ${u.grade || 'نامشخص'} (${u.major || 'نامشخص'})`;

        const wBal = Number(u.wallet_balance || 0);
        const wSign = wBal < 0 ? '-' : '';
        document.getElementById('uiWalletBalance').innerHTML = `<span style="direction:ltr; display:inline-block;">${wSign}${Math.abs(wBal).toLocaleString()}</span> <span>تومان</span>`;
        if (wBal >= 500000) document.getElementById('btnWithdraw').style.display = 'block';

        renderInstallments(AppState.globalUserInstallments);
        renderMessages(notifRes.data || []);
        initMonthlyBooking();
        renderProfile();

        if (AppState.activePansion) {
            const p = AppState.activePansion;
            document.getElementById('badgePansion').innerText = 'فعال';
            document.getElementById('badgePansion').className = 'srv-badge';
            document.getElementById('pansionActiveData').style.display = 'block';
            document.getElementById('pansionInactiveData').style.display = 'none';
            document.getElementById('uiPanType').innerHTML = `<span style="direction:ltr; display:inline-block;">${p.service_type.toUpperCase()}</span>`;
            document.getElementById('uiPanStart').innerText = p.start_date ? p.start_date.replace(/-/g, '/') : '--';
            document.getElementById('uiPanEnd').innerText = p.end_date ? p.end_date.replace(/-/g, '/') : '--';
            document.getElementById('uiPanRemainTxt').innerText = `${calcShamsiRemainDays(p.end_date)} روز`;
            document.getElementById('cardDaily').style.display = 'none';
            document.getElementById('navDaily').style.display = 'none';
            renderGatewayActive(p);
        } else {
            document.getElementById('cardDaily').style.display = 'block';
            document.getElementById('navDaily').style.display = 'flex';
            const todayShamsi = getShamsiDateSafe(new Date());
            const nextDaily = AppState.globalUserPastReservations.filter(d => d >= todayShamsi).sort()[0] || null;
            if (nextDaily) {
                document.getElementById('badgeDaily').innerText = 'دارای رزرو';
                document.getElementById('badgeDaily').className = 'srv-badge';
                document.getElementById('dailyActiveData').style.display = 'block';
                document.getElementById('dailyInactiveData').style.display = 'none';
                document.getElementById('uiNextDailyDate').innerText = getRelativeDayText(nextDaily);
            }
            await initializeBookingEngine();
            renderGatewayInactive(AppState.availablePansionPlans, u.grade);
        }

        const consult = (consultRes.data && consultRes.data.length > 0) ? consultRes.data[0] : null;
        if (consult) {
            document.getElementById('badgeConsult').innerText = 'فعال';
            document.getElementById('badgeConsult').className = 'srv-badge';
            document.getElementById('consultActiveData').style.display = 'block';
            document.getElementById('consultInactiveData').style.display = 'none';
            document.getElementById('uiConType').innerText = `طرح ${consult.service_type}`;
            if (consult.end_date) document.getElementById('uiConDays').innerText = getShamsiDateSafe(new Date(consult.end_date)).replace(/-/g, '/');
        }
    } catch (error) {
        setLoading(false);
        showToast('خطا در دریافت اطلاعات.', 'error');
        console.error(error);
    }
}

function renderMessages(messages) {
    const container = document.getElementById('messagesContainer');
    if (!messages || messages.length === 0) {
        container.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 12px; padding: 20px;">پیامی ندارید.</div>';
        return;
    }
    container.innerHTML = messages.map(msg => {
        const isRead = Boolean(msg.is_read);
        return `
            <div onclick="markNotificationRead('${msg.id}', this)" style="cursor:pointer; padding: 15px; border-bottom: 1px solid var(--glass-border); ${isRead ? 'opacity: 0.6;' : ''}">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                    <strong style="color: var(--text-main); font-size: 13px;">${msg.title} ${isRead ? '' : '<span class="unread-badge" style="color:var(--danger); font-size:10px;">(جدید)</span>'}</strong>
                    <span style="font-size: 10px; color: var(--text-muted);">${formatShamsiFromIso(msg.created_at)}</span>
                </div>
                <div style="font-size: 11px; color: var(--text-muted); line-height: 1.8; text-align: justify;">${msg.body}</div>
            </div>`;
    }).join('');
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
        .eq('phone_number', AppState.currentUser.phone_number);
    if (error) console.error('Mark read error:', error);
}

// ==========================================
// 📜 تاریخچه و پروفایل
// ==========================================
function openHistoryModal() {
    document.getElementById('historyModal').style.display = 'flex';
    const container = document.getElementById('historyListContainer');
    const past = AppState.globalUserPastReservations;
    if (past && past.length > 0) {
        const todayShamsi = getShamsiDateSafe(new Date());
        container.innerHTML = [...past].sort().reverse().map(dateStr => {
            const isUpcoming = dateStr >= todayShamsi;
            return `<div class="history-item"><div class="history-date">${getRelativeDayText(dateStr)}</div><div class="history-status ${isUpcoming ? 'status-upcoming' : 'status-done'}">${isUpcoming ? 'در انتظار مراجعه' : 'استفاده شده'}</div></div>`;
        }).join('');
    } else {
        container.innerHTML = '<div style="text-align: center; color: var(--text-muted); font-size: 13px; margin-top: 10px;">تاریخچه‌ای یافت نشد.</div>';
    }
}
function closeHistoryModal() { document.getElementById('historyModal').style.display = 'none'; }

function renderProfile() {
    const u = AppState.currentUser;
    if (!u) return;
    document.getElementById('profNameTitle').innerText = u.full_name || 'کاربر راهینو';
    document.getElementById('profPhoneTitle').innerText = u.phone_number || '--';
    document.getElementById('profName').value = u.full_name || '';
    document.getElementById('profGrade').value = u.grade || '';
    document.getElementById('profMajor').value = u.major || '';
    document.getElementById('profSchool').value = u.school_name || '';
    document.getElementById('profProvince').value = u.province || '';
    document.getElementById('profCity').value = u.city || '';
    document.getElementById('profFather').value = u.father_phone || '';
    document.getElementById('profMother').value = u.mother_phone || '';

    const refSourceGroup = document.getElementById('profRefSourceGroup');
    if (refSourceGroup) refSourceGroup.style.display = !u.referral_source ? 'block' : 'none';

    const refCode = u.referral_code || 'در حال صدور...';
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
    if (!AppState.currentUser.referral_source) {
        const refSourceVal = document.getElementById('profRefSource').value;
        if (refSourceVal) payload.referral_source = refSourceVal;
    }

    setLoading(true, 'در حال بروزرسانی پروفایل...');
    try {
        const { error } = await supabaseClient.from('users').update(payload).eq('phone_number', AppState.currentUser.phone_number);
        setLoading(false);
        if (!error) {
            alert('اطلاعات با موفقیت ذخیره شد.');
            window.location.reload();
        } else {
            alert('خطا در بروزرسانی.');
        }
    } catch (e) {
        setLoading(false);
        alert('خطا در ارتباط با سرور.');
    }
}

function copyReferral() {
    const refCode = AppState.currentUser.referral_code || 'RH-XXXXX';
    const textToCopy = `سلام! من تو پانسیون مطالعاتی راهینو ثبت‌نام کردم.\n\nاگه موقع ثبت‌نام کد معرف من رو وارد کنی، همون اول ۱۰۰ هزار تومان برای رزرو ماهانه و ۲۰ هزار تومان برای رزرو روزانه تخفیف می‌گیری!\n\nکد معرف اختصاصی من: ${refCode}\nلینک ثبت‌نام: https://booking.rahinovip.ir`;
    navigator.clipboard.writeText(textToCopy).then(() => alert('متن دعوت کپی شد.'));
}

// ==========================================
// 💰 امور مالی، برداشت وجه و اقساط
// ==========================================
function openWithdrawModal() { document.getElementById('withdrawModal').style.display = 'flex'; }
function closeWithdrawModal() { document.getElementById('withdrawModal').style.display = 'none'; }

async function submitWithdraw() {
    const card = document.getElementById('withdrawCard').value.trim();
    const accHolder = document.getElementById('withdrawName').value.trim();
    const amount = parseInt(document.getElementById('withdrawAmount').value, 10);
    const u = AppState.currentUser;

    if (!card || card.length !== 16 || !accHolder || !amount) {
        return alert('اطلاعات نامعتبر است. لطفاً شماره کارت، نام و مبلغ را به درستی وارد کنید.');
    }
    if (amount > u.wallet_balance || amount < 50000) {
        return alert('مبلغ درخواستی نامعتبر است (موجودی ناکافی یا کمتر از ۵۰ هزار تومان).');
    }

    setLoading(true, 'در حال ثبت درخواست برداشت...');
    try {
        const { error: insertError } = await supabaseClient.from('withdraw_requests').insert([{
            student_nid: u.phone_number,
            amount,
            card_number: card,
            account_holder: accHolder,
            shaba_number: '',
            status: 'pending'
        }]);
        if (insertError) throw insertError;

        const newBalance = Number(u.wallet_balance) - amount;
        const { error: updateError } = await supabaseClient.from('users')
            .update({ wallet_balance: newBalance })
            .eq('phone_number', u.phone_number);
        if (updateError) throw updateError;

        sendBaleReport('💸 درخواست برداشت وجه', [
            `👤 نام: ${u.full_name}`,
            `📱 موبایل: ${u.phone_number}`,
            `💳 کارت: ${card} (به نام: ${accHolder})`,
            `💰 مبلغ: ${amount.toLocaleString()} تومان`,
            `🏦 مانده جدید کیف پول: ${newBalance.toLocaleString()} تومان`
        ]);

        setLoading(false);
        alert('✅ درخواست برداشت ثبت و مبلغ از کیف پول شما کسر شد.');
        closeWithdrawModal();
        window.location.reload();
    } catch (e) {
        console.error(e);
        setLoading(false);
        alert('خطا در ثبت درخواست. لطفاً دوباره تلاش کنید.');
    }
}

function openInstallmentModal(id, amount) {
    AppState.currentInstallmentId = id;
    AppState.currentInstallmentAmount = amount;
    AppState.instBase64Image = '';

    document.getElementById('instPayAmount').innerText = `${amount.toLocaleString()} تومان`;
    document.getElementById('installmentModal').style.display = 'flex';

    const uploadText = document.getElementById('instUploadText');
    const uploadBox = document.getElementById('instUploadBox');
    if (uploadText) uploadText.innerText = 'آپلود رسید واریز';
    if (uploadBox) {
        uploadBox.style.borderColor = 'var(--glass-border)';
        uploadBox.style.background = 'var(--glass-highlight)';
    }
    selectInstPayMethod('card');
}
function closeInstallmentModal() { document.getElementById('installmentModal').style.display = 'none'; }

function selectInstPayMethod(method) {
    AppState.instPayMethod = method;
    const btnCard = document.getElementById('btnInstCard');
    const btnWallet = document.getElementById('btnInstWallet');
    const cardSection = document.getElementById('instCardSection');
    const badge = document.getElementById('instWalletStatusBadge');

    btnCard.className = method === 'card' ? 'btn-action primary' : 'btn-action';
    btnWallet.className = method === 'wallet' ? 'btn-action primary' : 'btn-action';
    cardSection.style.display = method === 'card' ? 'block' : 'none';

    if (method === 'card') {
        badge.innerText = '';
    } else {
        const wBal = Number(AppState.currentUser.wallet_balance || 0);
        if (wBal < AppState.currentInstallmentAmount) {
            badge.style.color = 'var(--danger)';
            badge.innerText = `موجودی ناکافی (موجودی شما: ${wBal.toLocaleString()} تومان)`;
        } else {
            badge.style.color = 'var(--success)';
            badge.innerText = `موجودی کافی است (کسر: ${AppState.currentInstallmentAmount.toLocaleString()} تومان)`;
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

async function handleInstFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;
    document.getElementById('instUploadText').innerText = '⏳ در حال فشرده‌سازی...';
    AppState.instBase64Image = await compressImageToBase64(file);
    document.getElementById('instUploadText').innerText = '✅ فیش آماده ارسال';
    document.getElementById('instUploadBox').style.borderColor = 'var(--success)';
    document.getElementById('instUploadBox').style.background = 'rgba(16, 185, 129, 0.05)';
    validateInstSubmit();
}

function validateInstSubmit() {
    const btn = document.getElementById('btnSubmitInst');
    if (!btn) return;
    if (AppState.instPayMethod === 'wallet') {
        btn.disabled = Number(AppState.currentUser.wallet_balance || 0) < AppState.currentInstallmentAmount;
    } else {
        btn.disabled = AppState.instBase64Image === '';
    }
}

async function submitInstallment() {
    setLoading(true, 'در حال پرداخت قسط...');
    try {
        const u = AppState.currentUser;
        if (AppState.instPayMethod === 'wallet') {
            const newBalance = Number(u.wallet_balance || 0) - AppState.currentInstallmentAmount;
            const { error: wError } = await supabaseClient.from('users').update({ wallet_balance: newBalance }).eq('phone_number', u.phone_number);
            if (wError) throw wError;
        }

        const { error } = await supabaseClient.from('pan_installments')
            .update({ status: 'paid' })
            .eq('id', AppState.currentInstallmentId);
        if (error) throw error;

        const payTypeFa = AppState.instPayMethod === 'wallet' ? 'کیف پول' : 'کارت به کارت';
        sendBaleReport('🚨 پرداخت قسط جدید 🚨', [
            `👤 نام: ${u.full_name}`,
            `📱 موبایل: ${u.phone_number}`,
            `💰 مبلغ: ${AppState.currentInstallmentAmount.toLocaleString()} تومان`,
            `💳 روش: ${payTypeFa}`
        ], AppState.instPayMethod === 'card' ? AppState.instBase64Image : '');

        setLoading(false);
        alert('✅ پرداخت قسط با موفقیت در سیستم ثبت شد.');
        window.location.reload();
    } catch (e) {
        console.error(e);
        setLoading(false);
        alert('خطا در ارتباط با سرور.');
    }
}

function renderInstallments(installmentsData) {
    const container = document.getElementById('installmentsContainer');
    if (!installmentsData || installmentsData.length === 0) {
        container.innerHTML = '<div style="text-align: center; color: var(--text-muted); margin-top: 30px; font-weight: bold;">شما هیچ قسط ثبت‌شده‌ای ندارید.</div>';
        return;
    }

    const todayShamsi = getShamsiDateSafe(new Date());
    container.innerHTML = [...installmentsData].sort((a, b) => a.due_date.localeCompare(b.due_date)).map(inst => {
        let statusObj = { text: 'در انتظار پرداخت', color: 'var(--warning)', bg: 'rgba(245, 158, 11, 0.1)', showBtn: true };
        if (inst.status === 'paid' || inst.status === 'approved') {
            statusObj = { text: 'پرداخت شده', color: 'var(--success)', bg: 'rgba(16, 185, 129, 0.1)', showBtn: false };
        } else if (inst.due_date < todayShamsi) {
            statusObj = { text: 'سررسید گذشته', color: 'var(--danger)', bg: 'rgba(239, 68, 68, 0.1)', showBtn: true };
        }
        const btnHtml = statusObj.showBtn ? `<button class="btn-action primary" style="width:100%; margin-top:15px;" onclick="openInstallmentModal('${inst.id}', ${inst.amount})">پرداخت قسط</button>` : '';
        return `
            <div class="status-card glass-panel" style="margin-bottom: 15px; border-right: 4px solid ${statusObj.color};">
                <div class="status-header" style="margin-bottom: 10px;">
                    <div class="srv-title" style="font-size: 14px;">قسط شماره ${inst.installment_number}</div>
                    <div class="srv-badge" style="background: ${statusObj.bg}; color: ${statusObj.color}; border: none;">${statusObj.text}</div>
                </div>
                <div style="font-size: 22px; font-weight: 900; color: var(--text-main); margin-bottom: 10px;">${Number(inst.amount).toLocaleString()} <span style="font-size: 12px; color: var(--text-muted);">تومان</span></div>
                <div style="font-size: 12px; color: var(--text-muted); font-weight: bold; margin-bottom: 15px;">تاریخ سررسید: ${inst.due_date.replace(/-/g, '/')}</div>
                ${btnHtml}
            </div>`;
    }).join('');
}
