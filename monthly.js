let vipSelectedDays = [];
let vipAlreadyReleasedDates = [];
let cipSelectedDays = [];
let cipAlreadyDates = [];
let cipGuestNameMap = {};
let studentPlannedDates = [];
let studentLockedMissedDates = [];
let isSavingStudentPlan = false;

function updateRules() {
    const rules = [];
    const nGrade = AppState.currentUser?.grade || 'all';
    (AppState.dbData.rules || []).filter(r =>
        (r.target_category === 'all' || (AppState.monState.planType !== 'none' && r.target_category === 'pansion')) &&
        (r.target_grade === 'all' || r.target_grade === nGrade)
    ).forEach(r => rules.push(...r.rule_text.split(/\n|\*/).filter(x => x.trim())));
    const el = document.getElementById('dynamicRules');
    if (el) el.innerHTML = rules.length ? rules.map(x => `<li>${x.trim()}</li>`).join('') : '<li>قوانین آموزشگاه را می‌پذیرم.</li>';
}

function initMonthlyBooking() {
    const today = new Date();
    const opts = [
        { text: 'امروز', date: getShamsiDateSafe(today) },
        { text: 'فردا', date: getShamsiDateSafe(new Date(today.getTime() + 86400000)) },
        { text: 'پس‌فردا', date: getShamsiDateSafe(new Date(today.getTime() + 172800000)) }
    ];
    AppState.monState.startDate = opts[0].date;
    AppState.monState.startDateIndex = 0;
    document.getElementById('monDateChipsContainer').innerHTML = opts.map((o, i) =>
        `<div class="date-chip ${i === 0 ? 'active' : ''}" onclick="setMonDate('${o.date}', ${i}, this)"><div style="font-size:13px; font-weight:900;">${o.text}</div><div style="font-size:10px; margin-top:4px;">${o.date.replace(/-/g, '/')}</div></div>`
    ).join('');
    updateRules();
}

function renderGatewayActive(pansion) {
    document.getElementById('activeSubGateway').style.display = 'block';
    document.getElementById('noSubGateway').style.display = 'none';
    const remainDays = calcShamsiRemainDays(pansion.end_date);
    const pType = (pansion.service_type || pansion.plan_type || '').toLowerCase();
    const isVip = pType === 'vip' || pType.startsWith('vip_');
    const isCip = pType === 'cip' || pType.startsWith('cip_');
    const isExclusive = (pansion.absence_policy || (pType.endsWith('_exclusive') ? 'exclusive' : 'shared')) === 'exclusive';
    const displayType = pType === 'vip_exclusive' ? 'VIP (انعطاف‌پذیر)' : (pType === 'vip_shared' ? 'VIP (اقتصادی)' : pType.toUpperCase());

    document.getElementById('gwCardContainer').innerHTML = `<div class="gateway-card"><div class="gw-header"><div><div style="font-size:11px; opacity:0.9;">پانسیون و میز اختصاصی</div><div class="gw-title">طرح <span>${displayType}</span></div></div><div class="gw-status">✔ فعال</div></div><div class="gw-progress-container"><div class="gw-progress-texts"><span>تا ${pansion.end_date.replace(/-/g, '/')}</span><span>${remainDays} روز مانده</span></div><div class="progress-track"><div class="progress-fill" style="width:100%;"></div></div></div></div>`;

    document.getElementById('btnVipAbsence').style.display = (isVip && isExclusive) ? 'block' : 'none';
    document.getElementById('btnCipInvite').style.display = isCip ? 'block' : 'none';
    document.getElementById('btnStudentPlanDays').style.display = (pType === 'student_plan') ? 'block' : 'none';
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
        if (drawerId === 'studentPlanDrawer') loadStudentPlanDays();
    }
}

function renderGatewayInactive(plans, userGrade) {
    document.getElementById('activeSubGateway').style.display = 'none';
    document.getElementById('noSubGateway').style.display = 'block';
    const container = document.getElementById('newPlansContainer');
    container.innerHTML = '';
    AppState.groupedPlanVariants = {};
    const isPostKonkurOrUni = userGrade && (userGrade.includes('پشت') || userGrade.includes('فارغ') || userGrade.includes('دانشجو'));

    const groups = [];
    const groupMap = {};
    plans.forEach(plan => {
        if (plan.type === 'student_plan' && isPostKonkurOrUni) return;
        if (plan.type === 'cip_shared' || plan.type === 'cip_exclusive') return;
        const baseKey = plan.type.startsWith('vip_') ? 'vip' : plan.type;
        const policy = plan.type.endsWith('_exclusive') ? 'exclusive' : 'shared';
        if (!AppState.groupedPlanVariants[baseKey]) AppState.groupedPlanVariants[baseKey] = {};
        if (baseKey === 'vip') AppState.groupedPlanVariants[baseKey][policy] = plan;
        if (!groupMap[baseKey]) {
            groupMap[baseKey] = { key: baseKey, title: baseKey === 'vip' ? 'طرح VIP' : (baseKey === 'cip' ? 'طرح CIP' : plan.title), description: plan.description || '', features: plan.features || '', variants: [] };
            groups.push(groupMap[baseKey]);
        }
        groupMap[baseKey].variants.push(plan);
    });

    groups.forEach(grp => {
        const sharedPlan = AppState.groupedPlanVariants[grp.key]?.shared;
        const exclPlan = AppState.groupedPlanVariants[grp.key]?.exclusive;
        const primaryPlan = sharedPlan || exclPlan || grp.variants[0];
        if (!primaryPlan) return;
        const totalCap = grp.variants.reduce((s, p) => s + (parseInt(p.capacity, 10) || 0), 0);
        const isFull = totalCap <= 0;
        let priceHtml = `${Number(primaryPlan.base_price).toLocaleString()} <span>/ ماه</span>`;
        if (grp.key === 'vip' && sharedPlan && exclPlan) {
            priceHtml = `<div style="font-size:14px; font-weight:900; color:var(--primary);">اقتصادی: ${Number(sharedPlan.base_price).toLocaleString()} (${sharedPlan.capacity || 0} جا)</div><div style="font-size:13px; font-weight:800; color:var(--accent); margin-top:4px;">انعطاف‌پذیر: ${Number(exclPlan.base_price).toLocaleString()} (${exclPlan.capacity || 0} جا)</div>`;
        }
        container.innerHTML += `<div class="${isFull ? 'store-card disabled' : 'store-card'}" id="card_${grp.key}" ${isFull ? '' : `onclick="selectNewPlan('${grp.key}', ${primaryPlan.base_price})"`}><div style="font-size:18px; font-weight:900; text-align:center;">${grp.title}</div><div style="font-size:11px; color:var(--text-muted); text-align:center;">${grp.description}</div><div style="margin-top:15px; text-align:center;">${priceHtml}</div><div class="cap-status ${isFull ? 'cap-full' : 'cap-available'}">${isFull ? 'تکمیل ظرفیت' : `موجودی کل: ${totalCap} نفر`}</div></div>`;
    });
}

function setPlanPolicy(policy) {
    const baseGroup = AppState.selectedBasePlanGroup || 'vip';
    const variants = AppState.groupedPlanVariants[baseGroup] || {};
    const sharedCap = parseInt(variants.shared?.capacity, 10) || 0;
    const exclCap = parseInt(variants.exclusive?.capacity, 10) || 0;
    if ((policy === 'shared' && sharedCap <= 0) || (policy === 'exclusive' && exclCap <= 0)) {
        const fb = policy === 'shared' && exclCap > 0 ? 'exclusive' : (policy === 'exclusive' && sharedCap > 0 ? 'shared' : null);
        if (fb) { showToast('ظرفیت این مدل تکمیل است؛ مدل دارای ظرفیت انتخاب شد.', 'warning'); policy = fb; }
    }
    const chosen = variants[policy] || variants.shared || variants.exclusive;
    AppState.selectedAbsencePolicy = policy;
    AppState.monState.planType = chosen.type;
    AppState.monState.basePrice = Number(chosen.base_price) || 0;
    AppState.monState.selectedVariantCapacity = parseInt(chosen.capacity, 10) || 0;
    document.getElementById('segPolicyShared')?.classList.toggle('active', policy === 'shared');
    document.getElementById('segPolicyExclusive')?.classList.toggle('active', policy === 'exclusive');
    calculateMonthly();
}

function selectNewPlan(type, price) {
    AppState.monState.txType = 'new';
    AppState.selectedBasePlanGroup = type;
    document.getElementById('monDateSelectionBox').style.display = 'block';
    document.querySelectorAll('.store-card').forEach(c => c.classList.remove('selected'));
    document.getElementById(`card_${type}`)?.classList.add('selected');
    const variants = AppState.groupedPlanVariants[type];
    const policyBox = document.getElementById('planPolicyBox');
    if (type === 'vip' && variants) {
        policyBox.style.display = 'block';
        setPlanPolicy((variants.shared?.capacity || 0) > 0 ? 'shared' : 'exclusive');
    } else {
        policyBox.style.display = 'none';
        AppState.selectedAbsencePolicy = 'exclusive';
        AppState.monState.planType = type;
        AppState.monState.basePrice = Number(price) || 0;
        calculateMonthly();
    }
    document.getElementById('bookingCheckoutSection').style.display = 'block';
    updateRules();
}

function openRenewal() {
    const p = AppState.activePansion;
    if (!p) return;
    const pType = (p.plan_type || p.service_type || 'vip').toLowerCase();
    const lookupType = pType === 'vip' ? (p.absence_policy === 'exclusive' ? 'vip_exclusive' : 'vip_shared') : pType;
    const planData = AppState.availablePansionPlans.find(x => x.type === lookupType) || { base_price: 3600000 };
    AppState.monState.txType = 'renew';
    AppState.monState.planType = lookupType;
    AppState.monState.basePrice = Number(planData.base_price) || 3600000;
    AppState.selectedAbsencePolicy = lookupType.endsWith('exclusive') ? 'exclusive' : 'shared';
    AppState.monState.startDate = calcShamsiRemainDays(p.end_date) <= 0 ? getShamsiDateSafe(new Date()) : calcSimpleShamsi(p.end_date, 0, 1);
    document.getElementById('planPolicyBox').style.display = 'none';
    document.getElementById('monDateSelectionBox').style.display = 'none';
    document.getElementById('bookingCheckoutSection').style.display = 'block';
    calculateMonthly();
}

function setMonDur(dur) { AppState.monState.duration = dur; document.querySelectorAll('.dur-seg').forEach(e => e.classList.remove('active')); document.getElementById(`segDur${dur}`)?.classList.add('active'); calculateMonthly(); }
function setMonDate(dateStr, idx, el) { AppState.monState.startDate = dateStr; AppState.monState.startDateIndex = idx; document.querySelectorAll('.date-chip').forEach(e => e.classList.remove('active')); el.classList.add('active'); calculateMonthly(); }
function setMonPlan(plan) { AppState.monState.payPlan = plan; calculateMonthly(); }

function calculateMonthly() {
    const s = AppState.monState;
    const duration = parseInt(s.duration, 10);
    const totalBase = s.basePrice * duration;
    let finalPrice = totalBase;
    const rate = duration === 9 ? (s.payPlan === 'cash' ? 0.15 : 0.08) : (duration === 6 ? (s.payPlan === 'cash' ? 0.10 : 0.06) : (duration === 3 ? (s.payPlan === 'cash' ? 0.05 : 0.03) : 0));
    finalPrice -= totalBase * rate;
    if (s.isFirstMonthly && AppState.currentUser?.invited_by && s.txType === 'new') finalPrice -= 100000;
    if (AppState.currentMonPromoData) finalPrice -= AppState.currentMonPromoData.discount_type === 'percent' ? finalPrice * (AppState.currentMonPromoData.discount_value / 100) : AppState.currentMonPromoData.discount_value;
    finalPrice = Math.round(Math.max(0, finalPrice) / 50000) * 50000;
    AppState.monFinance = { totalBase, discount: Math.max(0, totalBase - finalPrice), finalPrice, upfront: finalPrice, installments: [] };

    const wBal = Number(AppState.currentUser?.wallet_balance || 0);
    AppState.monFinalPayNow = wBal < 0 ? finalPrice + Math.abs(wBal) : Math.max(0, finalPrice - wBal);
    document.getElementById('monLblBase').innerText = `${totalBase.toLocaleString()} تومان`;
    document.getElementById('monLblDisc').innerText = `${AppState.monFinance.discount.toLocaleString()} تومان`;
    document.getElementById('monLblFinal').innerText = finalPrice.toLocaleString();
    document.getElementById('monLblUpfront').innerText = `${finalPrice.toLocaleString()} تومان`;
    document.getElementById('monLblPayNowBig').innerText = `${AppState.monFinalPayNow.toLocaleString()} تومان`;
    document.getElementById('monPayCardBox').style.display = AppState.monFinalPayNow > 0 ? 'block' : 'none';
    document.getElementById('monUploadBox').style.display = AppState.monFinalPayNow > 0 ? 'flex' : 'none';
    validateMonSubmit();
}

async function handleMonFileSelect(e) {
    const file = e.target.files[0];
    if (!file) return;
    AppState.monState.receiptBase64 = await compressImageToBase64(file);
    document.getElementById('monUploadText').innerText = '✅ فیش ضمیمه شد';
    validateMonSubmit();
}

function validateMonSubmit() {
    const hasCap = (AppState.monState.selectedVariantCapacity ?? 1) > 0;
    const hasRec = AppState.monFinalPayNow === 0 || Boolean(AppState.monState.receiptBase64);
    const rules = document.getElementById('monRulesCheckbox')?.checked ?? true;
    document.getElementById('btnSubmitMonthly').disabled = !(hasCap && hasRec && rules);
}

async function submitMonthly() {
    setLoading(true, 'در حال ثبت قرارداد...');
    try {
        const u = AppState.currentUser;
        const s = AppState.monState;
        const duration = parseInt(s.duration, 10);
        const endDate = calcSimpleShamsi(s.startDate, duration, -1);
        const { data: inv } = await supabaseClient.from('pan_invoices').insert([{
            phone_number: u.phone_number,
            invoice_type: s.txType === 'new' ? 'ثبت‌نام ماهانه' : 'تمدید ماهانه',
            total_amount: AppState.monFinance.totalBase,
            discount_amount: AppState.monFinance.discount,
            final_amount: AppState.monFinance.finalPrice,
            paid_upfront: AppState.monFinance.upfront,
            payment_method: AppState.monFinalPayNow === 0 ? 'wallet' : 'cash',
            status: 'approved',
            details_text: `طرح: ${s.planType} | مدت: ${duration} ماه`
        }]).select('id').single();

        await supabaseClient.from('pan_monthly_subs').insert([{
            invoice_id: inv.id, phone_number: u.phone_number, plan_type: s.planType,
            absence_policy: AppState.selectedAbsencePolicy, start_date: s.startDate, end_date: endDate, status: 'active'
        }]);

        const wBal = Number(u.wallet_balance || 0);
        if (wBal !== 0) {
            const newWBal = wBal < 0 ? 0 : Math.max(0, wBal - AppState.monFinance.upfront);
            await supabaseClient.from('users').update({ wallet_balance: newWBal }).eq('phone_number', u.phone_number);
        }

        sendBaleReport('📦 ثبت/تمدید اشتراک ماهانه', [
            `👤 نام: ${u.full_name}`, `📱 موبایل: ${u.phone_number}`,
            `🏷️ طرح: ${s.planType} (${AppState.selectedAbsencePolicy})`, `📅 مدت: ${duration} ماه (${s.startDate} تا ${endDate})`,
            `🍽️ تسویه بدهی بوفه: ${wBal < 0 ? Math.abs(wBal).toLocaleString() : 0} تومان`,
            `💰 پرداختی الان: ${AppState.monFinalPayNow.toLocaleString()} تومان`
        ], AppState.monFinalPayNow > 0 ? s.receiptBase64 : '');
        setLoading(false);
        alert('🎉 قرارداد ثبت شد.');
        window.location.reload();
    } catch (e) { setLoading(false); alert('خطا در ثبت قرارداد.'); }
}

async function loadMyPrivateInvites() {
    const today = getShamsiDateSafe(new Date());
    const [invRes, upgRes] = await Promise.all([
        supabaseClient.from('pan_released_slots').select('*').eq('release_type', 'private').eq('target_friend_phone', AppState.currentUser.phone_number).eq('status', 'available').gte('target_date', today),
        supabaseClient.from('pan_cip_transfers').select('*').eq('invite_mode', 'vip_upgrade').eq('guest_phone', AppState.currentUser.phone_number).eq('status', 'pending').gte('target_date', today)
    ]);
    const invBox = document.getElementById('myPrivateInvitesBox');
    const invList = document.getElementById('myPrivateInvitesList');
    if (invRes.data?.length) {
        invBox.style.display = 'block';
        invList.innerHTML = invRes.data.map(slot => `<div class="history-item"><div>${slot.target_date} — ${slot.custom_price || 350000} تومان</div><button class="btn-action primary" onclick="acceptPrivateInvite('${slot.id}', ${slot.custom_price || 350000}, '${slot.target_date}')">رزرو</button></div>`).join('');
    } else invBox.style.display = 'none';

    const upgBox = document.getElementById('myCipUpgradesBox');
    const upgList = document.getElementById('myCipUpgradesList');
    if (upgRes.data?.length) {
        upgBox.style.display = 'block';
        upgList.innerHTML = upgRes.data.map(tr => `<div class="history-item"><div>${tr.target_date}</div><button class="btn-action primary" onclick="respondCipUpgrade('${tr.id}', true, 0, '${tr.target_date}')">تأیید</button></div>`).join('');
    } else upgBox.style.display = 'none';
}

async function acceptPrivateInvite(slotId, price, targetDate) {
    const wBal = Number(AppState.currentUser.wallet_balance || 0);
    const buffetDebt = wBal < 0 ? Math.abs(wBal) : 0;
    const creditUsed = wBal > 0 ? Math.min(wBal, price) : 0;
    const payable = Math.max(0, price + buffetDebt - creditUsed);
    if (payable > 0) {
        AppState.pendingPrivateInvite = { slotId, price, payable, buffetDebt, creditUsed, targetDate };
        AppState.privateInviteReceiptBase64 = '';
        document.getElementById('cipPayAmountTxt').innerText = `${payable.toLocaleString()} تومان`;
        document.getElementById('btnConfirmCipPay').disabled = true;
        document.getElementById('btnConfirmCipPay').onclick = confirmPrivateInviteWithReceipt;
        document.getElementById('cipUpgradePayModal').style.display = 'flex';
        return;
    }
    await finalizePrivateInviteBooking(slotId, price, 0, buffetDebt, creditUsed, '');
}

async function handleCipPayFileSelect(e) {
    const file = e.target.files[0];
    if (!file) return;
    const b64 = await compressImageToBase64(file);
    if (AppState.pendingPrivateInvite) AppState.privateInviteReceiptBase64 = b64;
    document.getElementById('cipPayUploadText').innerText = '✅ فیش آماده ارسال';
    document.getElementById('btnConfirmCipPay').disabled = false;
}

async function confirmPrivateInviteWithReceipt() {
    const p = AppState.pendingPrivateInvite;
    if (!p || !AppState.privateInviteReceiptBase64) return;
    const receipt = AppState.privateInviteReceiptBase64;
    closeCipUpgradePayModal();
    await finalizePrivateInviteBooking(p.slotId, p.price, p.payable, p.buffetDebt, p.creditUsed, receipt);
}

function closeCipUpgradePayModal() {
    AppState.pendingPrivateInvite = null;
    AppState.privateInviteReceiptBase64 = '';
    document.getElementById('cipUpgradePayModal').style.display = 'none';
}

async function finalizePrivateInviteBooking(slotId, price, payable, buffetDebt, creditUsed, receiptBase64) {
    setLoading(true, 'در حال ثبت رزرو دعوت...');
    const { data } = await supabaseClient.from('pan_released_slots').update({ status: 'booked', booked_by_phone: AppState.currentUser.phone_number, booked_price: price }).eq('id', slotId).eq('status', 'available').select('id, target_date');
    if (!data?.length) { setLoading(false); return showToast('دعوت‌نامه در دسترس نیست.', 'error'); }
    const wBal = Number(AppState.currentUser.wallet_balance || 0);
    if (wBal !== 0) {
        const newBal = wBal < 0 ? 0 : Math.max(0, wBal - price);
        await supabaseClient.from('users').update({ wallet_balance: newBal }).eq('phone_number', AppState.currentUser.phone_number);
        AppState.currentUser.wallet_balance = newBal;
    }
    sendBaleReport('🎟️ رزرو دعوت اختصاصی', [
        `👤 کاربر: ${AppState.currentUser.full_name}`, `📅 تاریخ: ${data[0].target_date}`,
        `💵 پایه: ${price.toLocaleString()} تومان`, `🍽️ بدهی بوفه: +${buffetDebt.toLocaleString()} تومان`,
        `💳 اعتبار کیف پول: -${creditUsed.toLocaleString()} تومان`, `💰 واریزی: ${payable.toLocaleString()} تومان`
    ], receiptBase64);
    setLoading(false);
    showToast('رزرو انجام شد.', 'success');
    loadMyPrivateInvites();
}

async function respondCipUpgrade(transferId, accept, amount = 0, targetDate = '') {
    if (!accept) {
        await supabaseClient.from('pan_cip_transfers').update({ status: 'rejected' }).eq('id', transferId).eq('guest_phone', AppState.currentUser.phone_number);
        return loadMyPrivateInvites();
    }
    const { data } = await supabaseClient.rpc('accept_vip_to_cip_transfer', { p_transfer_id: transferId, p_vip_phone: AppState.currentUser.phone_number });
    sendBaleReport('👑 تأیید ارتقای VIP به CIP', [`👤 مهمان: ${AppState.currentUser.full_name}`, `📅 تاریخ: ${data?.target_date || targetDate}`, `💰 مبلغ: ${amount.toLocaleString()} تومان`]);
    loadMyPrivateInvites();
}

function toggleFriendPhoneInput() { document.getElementById('vipFriendPhoneGroup').style.display = document.getElementById('chkVipPrivate').checked ? 'block' : 'none'; }

function renderVipAbsenceGrid() {
    const grid = document.getElementById('vipAbsenceGrid');
    grid.innerHTML = '';
    for (let i = 0; i < 14; i++) {
        const d = new Date(); d.setDate(d.getDate() + i);
        const shamsi = getShamsiDateSafe(d);
        const miladi = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' });
        const rel = vipAlreadyReleasedDates.includes(shamsi);
        const sel = vipSelectedDays.some(x => x.shamsi === shamsi);
        grid.innerHTML += `<div class="compact-day-cell ${rel ? 'disabled' : (sel ? 'selected' : '')}" ${rel ? '' : `onclick="toggleVipAbsenceDate('${shamsi}','${miladi}')"`}><div class="c-weekday">${getShortWeekday(d)}</div><div class="c-num">${shamsi.split('-')[2]}</div><div class="c-sub">${rel ? 'ثبت‌شده' : (sel ? 'عدم حضور' : 'آزاد')}</div></div>`;
    }
    const btn = document.getElementById('btnSubmitVipAbs');
    btn.disabled = vipSelectedDays.length === 0;
    btn.innerText = `ثبت عدم حضور (${vipSelectedDays.length} روز)`;
}

function toggleVipAbsenceDate(shamsi, miladi) {
    vipSelectedDays = vipSelectedDays.some(x => x.shamsi === shamsi) ? vipSelectedDays.filter(x => x.shamsi !== shamsi) : [...vipSelectedDays, { shamsi, miladi }];
    renderVipAbsenceGrid();
}

async function loadMyReleasedSlots() {
    const { data } = await supabaseClient.from('pan_released_slots').select('*').eq('owner_phone', AppState.currentUser.phone_number).neq('status', 'cancelled').order('target_date', { ascending: false });
    vipAlreadyReleasedDates = (data || []).map(s => s.target_date);
    renderVipAbsenceGrid();
    document.getElementById('vipReleasedList').innerHTML = (data || []).map(slot => `<div class="history-item"><span>${slot.target_date} (${slot.release_type})</span>${slot.status === 'available' ? `<button class="btn-action" onclick="cancelVipSlot('${slot.id}')">لغو</button>` : `<span>${slot.status}</span>`}</div>`).join('');
}

async function submitVipAbsence() {
    const isPrivate = document.getElementById('chkVipPrivate').checked;
    const friendPhone = toEngDigits(document.getElementById('vipFriendPhone').value.trim());
    const rows = vipSelectedDays.map(i => ({ owner_phone: AppState.currentUser.phone_number, owner_plan_type: 'vip', target_date: i.shamsi, target_date_miladi: i.miladi, release_type: isPrivate ? 'private' : 'public', target_friend_phone: isPrivate ? friendPhone : null }));
    await supabaseClient.from('pan_released_slots').insert(rows);
    sendBaleReport('🏖️ اعلام عدم حضور VIP', [`👤 ${AppState.currentUser.full_name}`, `📅 ${rows.map(r => r.target_date).join(' ، ')}`, `🔒 نوع: ${isPrivate ? `اختصاصی (${friendPhone})` : 'عمومی'}`]);
    vipSelectedDays = [];
    loadMyReleasedSlots();
}

async function cancelVipSlot(slotId) {
    const { data } = await supabaseClient.from('pan_released_slots').update({ status: 'cancelled' }).eq('id', slotId).eq('status', 'available').select('id');
    showToast(data?.length ? 'لغو شد.' : 'هم‌زمان رزرو شد و قابل لغو نیست.', data?.length ? 'info' : 'warning');
    loadMyReleasedSlots();
}

function toggleCipInviteMode() {
    const mode = document.getElementById('cipInviteMode').value;
    document.getElementById('cipExternalPhoneGroup').style.display = mode === 'external' ? 'block' : 'none';
    document.getElementById('cipVipSelectGroup').style.display = mode === 'vip_upgrade' ? 'block' : 'none';
}

async function loadVipMembersForCip() {
    const sel = document.getElementById('cipVipMemberSelect');
    const { data } = await supabaseClient.rpc('get_active_vip_members_for_cip');
    const list = (data || []).filter(r => r.phone_number !== AppState.currentUser.phone_number);
    cipGuestNameMap = {};
    list.forEach(r => { cipGuestNameMap[r.phone_number] = r.full_name; });
    sel.innerHTML = '<option value="">انتخاب عضو VIP...</option>' + list.map(r => `<option value="${r.phone_number}">${r.full_name}</option>`).join('');
}

function renderCipInviteGrid() {
    const grid = document.getElementById('cipInviteGrid');
    grid.innerHTML = '';
    for (let i = 0; i < 14; i++) {
        const d = new Date(); d.setDate(d.getDate() + i);
        const shamsi = getShamsiDateSafe(d);
        const miladi = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' });
        const used = cipAlreadyDates.includes(shamsi);
        const sel = cipSelectedDays.some(x => x.shamsi === shamsi);
        grid.innerHTML += `<div class="compact-day-cell ${used ? 'disabled' : (sel ? 'selected' : '')}" ${used ? '' : `onclick="toggleCipInviteDate('${shamsi}','${miladi}')"`}><div class="c-weekday">${getShortWeekday(d)}</div><div class="c-num">${shamsi.split('-')[2]}</div><div class="c-sub">${used ? 'ثبت‌شده' : (sel ? 'دعوت' : 'انتخاب')}</div></div>`;
    }
    const btn = document.getElementById('btnSubmitCipInvite');
    btn.disabled = cipSelectedDays.length === 0;
    btn.innerText = `ثبت دعوت CIP (${cipSelectedDays.length} روز)`;
}

function toggleCipInviteDate(shamsi, miladi) {
    cipSelectedDays = cipSelectedDays.some(x => x.shamsi === shamsi) ? cipSelectedDays.filter(x => x.shamsi !== shamsi) : [...cipSelectedDays, { shamsi, miladi }];
    renderCipInviteGrid();
}

async function loadMyCipInvites() {
    await loadVipMembersForCip();
    const [slotRes, trRes] = await Promise.all([
        supabaseClient.from('pan_released_slots').select('*').eq('owner_phone', AppState.currentUser.phone_number).eq('owner_plan_type', 'cip').neq('status', 'cancelled'),
        supabaseClient.from('pan_cip_transfers').select('*').eq('cip_owner_phone', AppState.currentUser.phone_number).neq('status', 'cancelled')
    ]);
    cipAlreadyDates = [...new Set([...(slotRes.data || []).map(s => s.target_date), ...(trRes.data || []).map(t => t.target_date)])];
    renderCipInviteGrid();
    document.getElementById('cipReleasedList').innerHTML = [...(slotRes.data || []).map(s => `<div class="history-item">${s.target_date} — ${s.target_friend_phone}</div>`), ...(trRes.data || []).map(t => `<div class="history-item">${t.target_date} — ${cipGuestNameMap[t.guest_phone] || t.guest_phone} (${t.status})</div>`)].join('');
}

async function submitCipInvite() {
    const mode = document.getElementById('cipInviteMode').value;
    const billing = document.getElementById('cipBillingMode').value;
    const daysSnapshot = [...cipSelectedDays];
    if (mode === 'external') {
        const friendPhone = toEngDigits(document.getElementById('cipFriendPhone').value.trim());
        await supabaseClient.from('pan_released_slots').insert(daysSnapshot.map(i => ({ owner_phone: AppState.currentUser.phone_number, owner_plan_type: 'cip', source_type: 'cip_external', target_date: i.shamsi, target_date_miladi: i.miladi, release_type: 'private', target_friend_phone: friendPhone, custom_price: billing === 'free_waived' ? 175000 : 350000 })));
    } else {
        const vipPhone = document.getElementById('cipVipMemberSelect').value;
        await supabaseClient.from('pan_cip_transfers').insert(daysSnapshot.map(i => ({ cip_owner_phone: AppState.currentUser.phone_number, target_date: i.shamsi, target_date_miladi: i.miladi, invite_mode: 'vip_upgrade', guest_phone: vipPhone, charge_guest: billing === 'charged', cip_waives_share: billing === 'free_waived' })));
    }
    sendBaleReport('👑 دعوت CIP ثبت شد', [`👤 ${AppState.currentUser.full_name}`, `📅 ${daysSnapshot.map(d => d.shamsi).join(' ، ')}`, `⚙️ ${mode} / ${billing}`]);
    cipSelectedDays = [];
    loadMyCipInvites();
}

async function loadStudentPlanDays() {
    const { data } = await supabaseClient.from('pan_student_plan_days').select('target_date, status, is_locked').eq('phone_number', AppState.currentUser.phone_number);
    studentPlannedDates = (data || []).filter(r => r.status === 'planned').map(r => r.target_date);
    studentLockedMissedDates = (data || []).filter(r => r.is_locked || r.status === 'locked_missed').map(r => r.target_date);
    renderStudentPlanGrid();
}

function renderStudentPlanGrid() {
    const grid = document.getElementById('studentPlanGrid');
    grid.innerHTML = '';
    document.getElementById('studentPlanQuotaInfo').innerText = `انتخاب‌شده: ${studentPlannedDates.length} از ۱۵ روز`;
    for (let i = 0; i < 14; i++) {
        const d = new Date(); d.setDate(d.getDate() + i);
        const shamsi = getShamsiDateSafe(d);
        const sel = studentPlannedDates.includes(shamsi);
        const locked = i < 3 || studentLockedMissedDates.includes(shamsi);
        grid.innerHTML += `<div class="compact-day-cell ${locked ? 'disabled' : (sel ? 'selected' : '')}" onclick="toggleStudentPlanDate('${shamsi}', ${i})"><div class="c-weekday">${getShortWeekday(d)}</div><div class="c-num">${shamsi.split('-')[2]}</div><div class="c-sub">${locked ? 'قفل' : (sel ? 'حضور' : 'آزاد')}</div></div>`;
    }
}

function toggleStudentPlanDate(dateStr, offset) {
    if (offset < 3 || studentLockedMissedDates.includes(dateStr)) return showToast('کمتر از ۳ روز مانده قفل است.', 'warning');
    studentPlannedDates = studentPlannedDates.includes(dateStr) ? studentPlannedDates.filter(d => d !== dateStr) : [...studentPlannedDates.slice(0, 14), dateStr];
    renderStudentPlanGrid();
}

async function saveStudentPlanDays() {
    if (isSavingStudentPlan) return;
    isSavingStudentPlan = true;
    setLoading(true, 'در حال ذخیره برنامه...');
    try {
        await supabaseClient.from('pan_student_plan_days').delete().eq('phone_number', AppState.currentUser.phone_number).neq('status', 'locked_missed');
        if (studentPlannedDates.length) {
            await supabaseClient.from('pan_student_plan_days').upsert(studentPlannedDates.map(dt => ({ phone_number: AppState.currentUser.phone_number, target_date: dt, status: 'planned', is_locked: false })), { onConflict: 'phone_number,target_date' });
        }
        sendBaleReport('📆 برنامه طرح دانش‌آموزی', [`👤 ${AppState.currentUser.full_name}`, `📅 ${studentPlannedDates.join(' ، ') || 'بدون روز'}`]);
        showToast('برنامه ذخیره شد.', 'success');
        await loadStudentPlanDays();
    } finally { isSavingStudentPlan = false; setLoading(false); }
}

async function openCancellation() {
    const p = AppState.activePansion;
    if (!p) return;
    const rawDiff = calcShamsiPassedDays(p.start_date);
    const refund = Math.max(0, 3600000 - (rawDiff <= 3 ? Math.max(1, rawDiff) * 200000 : 3600000));
    window.pendingCancellationData = { refundAmount: refund, totalPaid: 3600000, totalDeduction: 3600000 - refund };
    document.getElementById('cancelModalBody').innerHTML = `<div>مبلغ قابل عودت تقریبی: <b>${refund.toLocaleString()} تومان</b></div>`;
    document.getElementById('cancelModal').style.display = 'flex';
}
function closeCancelModal() { document.getElementById('cancelModal').style.display = 'none'; }

async function submitCancellation() {
    const d = window.pendingCancellationData;
    await supabaseClient.from('cancellation_requests').insert([{ phone_number: AppState.currentUser.phone_number, refund_amount: d.refundAmount, total_paid: d.totalPaid, total_deduction: d.totalDeduction, status: 'pending' }]);
    sendBaleReport('⚠️ درخواست لغو قرارداد', [`👤 ${AppState.currentUser.full_name}`, `💸 عودت: ${d.refundAmount.toLocaleString()} تومان`]);
    alert('درخواست لغو ثبت شد.');
    window.location.reload();
}
