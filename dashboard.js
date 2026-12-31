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
            AppState.activePansion = { ...subs[0], service_type: subs[0].plan_type, end_date: subs[subs.length - 1].end_date, all_subs: subs };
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
        document.getElementById('uiWalletBalance').innerHTML = `${wBal.toLocaleString()} <span>تومان</span>`;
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

        const consult = consultRes.data?.[0];
        if (consult) {
            document.getElementById('badgeConsult').innerText = 'فعال';
            document.getElementById('badgeConsult').className = 'srv-badge';
            document.getElementById('consultActiveData').style.display = 'block';
            document.getElementById('consultInactiveData').style.display = 'none';
            document.getElementById('uiConType').innerText = `طرح ${consult.service_type}`;
            if (consult.end_date) document.getElementById('uiConDays').innerText = getShamsiDateSafe(new Date(consult.end_date)).replace(/-/g, '/');
        }
    } catch (e) { setLoading(false); showToast('خطا در دریافت اطلاعات.', 'error'); console.error(e); }
}

function renderMessages(messages) {
    const container = document.getElementById('messagesContainer');
    if (!messages?.length) { container.innerHTML = '<div style="text-align:center; color:var(--text-muted); font-size:12px; padding:20px;">پیامی ندارید.</div>'; return; }
    container.innerHTML = messages.map(msg => `
        <div onclick="markNotificationRead('${msg.id}', this)" style="cursor:pointer; padding:15px; border-bottom:1px solid var(--glass-border); ${msg.is_read ? 'opacity:0.6;' : ''}">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <strong style="color:var(--text-main); font-size:13px;">${msg.title} ${msg.is_read ? '' : '<span class="unread-badge" style="color:var(--danger); font-size:10px;">(جدید)</span>'}</strong>
                <span style="font-size:10px; color:var(--text-muted);">${msg.created_at ? getShamsiDateSafe(new Date(msg.created_at)).replace(/-/g, '/') : ''}</span>
            </div>
            <div style="font-size:11px; color:var(--text-muted); line-height:1.8; text-align:justify;">${msg.body}</div>
        </div>`).join('');
}

async function markNotificationRead(notifId, el) {
    const badge = el?.querySelector('.unread-badge');
    if (!notifId || !badge) return;
    badge.remove();
    el.style.opacity = '0.6';
    await supabaseClient.from('pan_notifications').update({ is_read: true }).eq('id', notifId).eq('phone_number', AppState.currentUser.phone_number);
}

function openHistoryModal() {
    document.getElementById('historyModal').style.display = 'flex';
    const container = document.getElementById('historyListContainer');
    const past = AppState.globalUserPastReservations;
    if (!past?.length) { container.innerHTML = '<div style="text-align:center; color:var(--text-muted); font-size:13px; margin-top:10px;">تاریخچه‌ای یافت نشد.</div>'; return; }
    const todayShamsi = getShamsiDateSafe(new Date());
    container.innerHTML = [...past].sort().reverse().map(d => `<div class="history-item"><div class="history-date">${getRelativeDayText(d)}</div><div class="history-status ${d >= todayShamsi ? 'status-upcoming' : 'status-done'}">${d >= todayShamsi ? 'در انتظار مراجعه' : 'استفاده شده'}</div></div>`).join('');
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
    const refGroup = document.getElementById('profRefSourceGroup');
    if (refGroup) refGroup.style.display = !u.referral_source ? 'block' : 'none';
    const code = u.referral_code || 'در حال صدور...';
    document.getElementById('profReferralCode').innerText = code;
    document.getElementById('txtCodeSpan').innerText = code;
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
        const refVal = document.getElementById('profRefSource').value;
        if (refVal) payload.referral_source = refVal;
    }
    setLoading(true, 'در حال ذخیره...');
    const { error } = await supabaseClient.from('users').update(payload).eq('phone_number', AppState.currentUser.phone_number);
    setLoading(false);
    if (!error) { alert('اطلاعات با موفقیت ذخیره شد.'); window.location.reload(); } else alert('خطا در بروزرسانی.');
}

function copyReferral() {
    const code = AppState.currentUser.referral_code || 'RH-XXXXX';
    navigator.clipboard.writeText(`سلام! من تو پانسیون مطالعاتی راهینو ثبت‌نام کردم.\nکد معرف من: ${code}\nلینک: https://booking.rahinovip.ir`).then(() => alert('متن دعوت کپی شد.'));
}

function openWithdrawModal() { document.getElementById('withdrawModal').style.display = 'flex'; }
function closeWithdrawModal() { document.getElementById('withdrawModal').style.display = 'none'; }

async function submitWithdraw() {
    const card = document.getElementById('withdrawCard').value.trim();
    const accHolder = document.getElementById('withdrawName').value.trim();
    const amount = parseInt(document.getElementById('withdrawAmount').value, 10);
    const u = AppState.currentUser;
    if (!card || card.length !== 16 || !accHolder || !amount || amount > u.wallet_balance || amount < 50000) return alert('اطلاعات یا مبلغ نامعتبر است.');
    setLoading(true, 'در حال ثبت درخواست برداشت...');
    try {
        await supabaseClient.from('withdraw_requests').insert([{ student_nid: u.phone_number, amount, card_number: card, account_holder: accHolder, shaba_number: '', status: 'pending' }]);
        await supabaseClient.from('users').update({ wallet_balance: Number(u.wallet_balance) - amount }).eq('phone_number', u.phone_number);
        sendBaleReport('💸 درخواست برداشت وجه', [`👤 نام: ${u.full_name}`, `📱 موبایل: ${u.phone_number}`, `💳 کارت: ${card}`, `💰 مبلغ: ${amount.toLocaleString()} تومان`]);
        setLoading(false);
        alert('✅ درخواست برداشت ثبت شد.');
        window.location.reload();
    } catch (e) { setLoading(false); alert('خطا در ثبت درخواست.'); }
}

function openInstallmentModal(id, amount) {
    AppState.currentInstallmentId = id;
    AppState.currentInstallmentAmount = amount;
    AppState.instBase64Image = '';
    document.getElementById('instPayAmount').innerText = `${amount.toLocaleString()} تومان`;
    document.getElementById('installmentModal').style.display = 'flex';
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
    if (method === 'card') badge.innerText = '';
    else {
        const wBal = Number(AppState.currentUser.wallet_balance || 0);
        badge.style.color = wBal < AppState.currentInstallmentAmount ? 'var(--danger)' : 'var(--success)';
        badge.innerText = wBal < AppState.currentInstallmentAmount ? `موجودی ناکافی (${wBal.toLocaleString()})` : `کسر از کیف پول (${AppState.currentInstallmentAmount.toLocaleString()})`;
    }
    validateInstSubmit();
}

function copyCardInst(btn) { navigator.clipboard.writeText('6219861810380484').then(() => { btn.innerHTML = '✅ کپی شد!'; }); }

async function handleInstFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;
    AppState.instBase64Image = await compressImageToBase64(file);
    document.getElementById('instUploadText').innerText = '✅ فیش آماده ارسال';
    validateInstSubmit();
}

function validateInstSubmit() {
    const btn = document.getElementById('btnSubmitInst');
    btn.disabled = AppState.instPayMethod === 'wallet' ? (Number(AppState.currentUser.wallet_balance || 0) < AppState.currentInstallmentAmount) : !AppState.instBase64Image;
}

async function submitInstallment() {
    setLoading(true, 'در حال پرداخت قسط...');
    try {
        const u = AppState.currentUser;
        if (AppState.instPayMethod === 'wallet') {
            await supabaseClient.from('users').update({ wallet_balance: Number(u.wallet_balance || 0) - AppState.currentInstallmentAmount }).eq('phone_number', u.phone_number);
        }
        await supabaseClient.from('pan_installments').update({ status: 'paid' }).eq('id', AppState.currentInstallmentId);
        sendBaleReport('💳 پرداخت قسط', [
            `👤 نام: ${u.full_name}`,
            `📱 موبایل: ${u.phone_number}`,
            `💰 مبلغ: ${AppState.currentInstallmentAmount.toLocaleString()} تومان`,
            `💳 روش: ${AppState.instPayMethod === 'wallet' ? 'کیف پول' : 'کارت به کارت'}`
        ], AppState.instPayMethod === 'card' ? AppState.instBase64Image : '');
        setLoading(false);
        alert('✅ پرداخت قسط ثبت شد.');
        window.location.reload();
    } catch (e) { setLoading(false); alert('خطا در پرداخت قسط.'); }
}

function renderInstallments(data) {
    const container = document.getElementById('installmentsContainer');
    if (!data?.length) { container.innerHTML = '<div style="text-align:center; color:var(--text-muted); margin-top:30px; font-weight:bold;">قسطی ثبت نشده است.</div>'; return; }
    const todayShamsi = getShamsiDateSafe(new Date());
    container.innerHTML = [...data].sort((a, b) => a.due_date.localeCompare(b.due_date)).map(inst => {
        const paid = inst.status === 'paid' || inst.status === 'approved';
        const overdue = !paid && inst.due_date < todayShamsi;
        const color = paid ? 'var(--success)' : (overdue ? 'var(--danger)' : 'var(--warning)');
        const text = paid ? 'پرداخت شده' : (overdue ? 'سررسید گذشته' : 'در انتظار پرداخت');
        return `<div class="status-card glass-panel" style="margin-bottom:15px; border-right:4px solid ${color};">
            <div class="status-header"><div class="srv-title">قسط شماره ${inst.installment_number}</div><div class="srv-badge" style="color:${color};">${text}</div></div>
            <div style="font-size:22px; font-weight:900;">${Number(inst.amount).toLocaleString()} <span>تومان</span></div>
            <div style="font-size:12px; color:var(--text-muted);">سررسید: ${inst.due_date.replace(/-/g, '/')}</div>
            ${!paid ? `<button class="btn-action primary" style="width:100%; margin-top:15px;" onclick="openInstallmentModal('${inst.id}', ${inst.amount})">پرداخت قسط</button>` : ''}
        </div>`;
    }).join('');
}
