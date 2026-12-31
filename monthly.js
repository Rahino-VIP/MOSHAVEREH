// ==========================================
// 💎 اشتراک ماهانه، تمدید، لغو قرارداد، VIP/CIP و طرح دانش‌آموزی
// ==========================================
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
    ).forEach(r => {
        rules.push(...r.rule_text.split(/\n|\*/).filter(x => x.trim() !== ''));
    });

    const el = document.getElementById('dynamicRules');
    if (el) {
        el.innerHTML = rules.length
            ? rules.map(r => `<li>${r.trim()}</li>`).join('')
            : '<li>قوانین آموزشگاه را می‌پذیرم.</li>';
    }
}

function initMonthlyBooking() {
    const today = new Date();
    const options = [
        { text: 'امروز', date: getShamsiDateSafe(today) },
        { text: 'فردا', date: getShamsiDateSafe(new Date(today.getTime() + 86400000)) },
        { text: 'پس‌فردا', date: getShamsiDateSafe(new Date(today.getTime() + 172800000)) }
    ];

    AppState.monState.startDate = options[0].date;
    AppState.monState.startDateIndex = 0;

    document.getElementById('monDateChipsContainer').innerHTML = options.map((o, index) => `
        <div class="date-chip ${index === 0 ? 'active' : ''}" onclick="setMonDate('${o.date}', ${index}, this)">
            <div style="font-size:13px; font-weight:900;">${o.text}</div>
            <div style="font-size:10px; font-weight:normal; margin-top:4px;">${o.date.replace(/-/g, '/')}</div>
        </div>`).join('');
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

    const displayType = pType === 'vip_exclusive'
        ? 'VIP (انعطاف‌پذیر)'
        : (pType === 'vip_shared' ? 'VIP (اقتصادی)' : pType.toUpperCase());

    document.getElementById('gwCardContainer').innerHTML = `
        <div class="gateway-card">
            <div class="gw-header">
                <div>
                    <div style="font-size: 11px; opacity: 0.9;">پانسیون و میز اختصاصی</div>
                    <div class="gw-title" style="direction: rtl;">طرح <span style="direction: ltr; display: inline-block; font-family: sans-serif;">${displayType}</span></div>
                </div>
                <div class="gw-status">✔ فعال</div>
            </div>
            <div class="gw-progress-container">
                <div class="gw-progress-texts"><span>تا ${pansion.end_date.replace(/-/g, '/')}</span><span>${remainDays} روز مانده</span></div>
                <div class="progress-track"><div class="progress-fill" style="width: 100%;"></div></div>
            </div>
        </div>`;

    const btnVip = document.getElementById('btnVipAbsence');
    const btnCip = document.getElementById('btnCipInvite');
    const btnStu = document.getElementById('btnStudentPlanDays');

    if (btnVip) btnVip.style.display = (isVip && isExclusive) ? 'block' : 'none';
    if (btnCip) btnCip.style.display = isCip ? 'block' : 'none';
    if (btnStu) btnStu.style.display = (pType === 'student_plan') ? 'block' : 'none';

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
        setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 100);
    }
}

function renderGatewayInactive(plans, userGrade) {
    document.getElementById('activeSubGateway').style.display = 'none';
    document.getElementById('noSubGateway').style.display = 'block';
    const container = document.getElementById('newPlansContainer');
    container.innerHTML = '';
    container.className = 'store-grid';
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
        const sharedPlan = AppState.groupedPlanVariants[grp.key]?.shared;
        const exclPlan = AppState.groupedPlanVariants[grp.key]?.exclusive;
        const primaryPlan = sharedPlan || exclPlan || grp.variants[0];
        if (!primaryPlan) return;

        const totalCapacity = grp.variants.reduce((sum, p) => sum + (parseInt(p.capacity, 10) || 0), 0);
        const isFull = totalCapacity <= 0;
        const capHtml = isFull
            ? '<div class="cap-status cap-full">تکمیل ظرفیت</div>'
            : `<div class="cap-status cap-available">موجودی کل: ${totalCapacity} نفر</div>`;

        let priceHtml = `${Number(primaryPlan.base_price).toLocaleString()} <span style="font-size: 12px; color: var(--text-muted);">/ ماه</span>`;
        if (grp.key === 'vip' && sharedPlan && exclPlan) {
            const sCap = parseInt(sharedPlan.capacity, 10) || 0;
            const eCap = parseInt(exclPlan.capacity, 10) || 0;
            priceHtml = `
                <div style="font-size:14px; font-weight:900; color:var(--primary);">اقتصادی: ${Number(sharedPlan.base_price).toLocaleString()} (${sCap > 0 ? sCap + ' جا' : 'تکمیل'})</div>
                <div style="font-size:13px; font-weight:800; color:var(--accent); margin-top:4px;">انعطاف‌پذیر: ${Number(exclPlan.base_price).toLocaleString()} (${eCap > 0 ? eCap + ' جا' : 'تکمیل'})</div>
                <div style="font-size:10.5px; color:var(--text-muted); margin-top:3px;">تومان / ماه</div>
            `;
        }

        let featuresHtml = '';
        if (grp.features) {
            const listItems = grp.features.split('\n').map(l => {
                const text = l.replace('✅', '').trim();
                if (!text) return '';
                return `<li style="display:flex; align-items:flex-start; gap:6px; margin-bottom:8px;"><span style="color:var(--success); flex-shrink:0;">✔️</span><span>${text}</span></li>`;
            }).join('');
            featuresHtml = `<details class="feat-details"><summary class="feat-summary">مشاهده امکانات و توضیحات طرح 🔻</summary><ul class="feat-list" style="list-style:none; padding:0; margin-top:10px; font-size:11px; text-align:right;">${listItems}</ul></details>`;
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

function setPlanPolicy(policy) {
    const baseGroup = AppState.selectedBasePlanGroup || (AppState.monState.planType || '').replace(/_(shared|exclusive)$/, '');
    const variants = AppState.groupedPlanVariants[baseGroup] || {};
    const sharedPlan = variants.shared;
    const exclPlan = variants.exclusive;

    const btnShared = document.getElementById('segPolicyShared');
    const btnExcl = document.getElementById('segPolicyExclusive');
    const sharedCap = sharedPlan ? (parseInt(sharedPlan.capacity, 10) || 0) : 0;
    const exclCap = exclPlan ? (parseInt(exclPlan.capacity, 10) || 0) : 0;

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
    const chosenCap = chosen ? (parseInt(chosen.capacity, 10) || 0) : 0;

    if (!chosen || chosenCap <= 0) {
        const fb = policy === 'shared' && exclCap > 0 ? 'exclusive' : (policy === 'exclusive' && sharedCap > 0 ? 'shared' : null);
        if (fb) {
            showToast('ظرفیت این مدل تکمیل است؛ مدل دارای ظرفیت انتخاب شد.', 'warning');
            policy = fb;
        } else {
            AppState.selectedAbsencePolicy = policy;
            AppState.monState.selectedVariantCapacity = 0;
            btnShared?.classList.toggle('active', policy === 'shared');
            btnExcl?.classList.toggle('active', policy === 'exclusive');
            const descEl = document.getElementById('planPolicyDesc');
            if (descEl) descEl.innerHTML = '<span style="color:var(--danger); font-weight:900;">ظرفیت هر دو مدل اقتصادی و انعطاف‌پذیر تکمیل است.</span>';
            validateMonSubmit();
            return;
        }
    }

    const activePlan = variants[policy];
    AppState.selectedAbsencePolicy = policy;
    AppState.monState.planType = activePlan.type;
    AppState.monState.basePrice = Number(activePlan.base_price) || 0;
    AppState.monState.selectedVariantCapacity = parseInt(activePlan.capacity, 10) || 0;

    btnShared?.classList.toggle('active', policy === 'shared');
    btnExcl?.classList.toggle('active', policy === 'exclusive');

    const descEl = document.getElementById('planPolicyDesc');
    if (descEl) {
        descEl.innerHTML = policy === 'exclusive'
            ? `در <strong>مدل انعطاف‌پذیر VIP</strong> (موجودی: ${AppState.monState.selectedVariantCapacity} نفر)، در پنل می‌توانید روزهای عدم حضور را ثبت کنید و ۵۰٪ سهم روزانه به کیف پول شما واریز می‌شود.`
            : `در <strong>مدل اقتصادی VIP</strong> (موجودی: ${AppState.monState.selectedVariantCapacity} نفر)، هزینه کمتر است؛ در سایت گزینه اعلام عدم حضور ندارد و در صورت غیبت، پانسیون می‌تواند روزانه بگیرد (بدون سهم ۵۰٪).`;
    }
    calculateMonthly();
}

function selectNewPlan(type, price) {
    AppState.monState.txType = 'new';
    AppState.selectedBasePlanGroup = type;

    const checkoutBox = document.getElementById('bookingCheckoutSection');
    if (checkoutBox) document.getElementById('view-monthly').appendChild(checkoutBox);

    const dateBox = document.getElementById('monDateSelectionBox');
    if (dateBox) dateBox.style.display = 'block';

    document.querySelectorAll('.store-card').forEach(c => c.classList.remove('selected'));
    document.getElementById(`card_${type}`)?.classList.add('selected');

    const policyBox = document.getElementById('planPolicyBox');
    const variants = AppState.groupedPlanVariants[type];

    if (type === 'vip' && variants && (variants.shared || variants.exclusive)) {
        if (policyBox) policyBox.style.display = 'block';
        const sharedCap = variants.shared ? (parseInt(variants.shared.capacity, 10) || 0) : 0;
        const exclCap = variants.exclusive ? (parseInt(variants.exclusive.capacity, 10) || 0) : 0;
        const initialPolicy = sharedCap > 0 ? 'shared' : (exclCap > 0 ? 'exclusive' : 'shared');
        setPlanPolicy(initialPolicy);
    } else {
        if (policyBox) policyBox.style.display = 'none';
        AppState.selectedAbsencePolicy = 'exclusive';
        const planObj = (AppState.availablePansionPlans || []).find(p => p.type === type);
        AppState.monState.planType = type;
        AppState.monState.basePrice = planObj ? Number(planObj.base_price) : (Number(price) || 0);
        AppState.monState.selectedVariantCapacity = planObj ? (parseInt(planObj.capacity, 10) || 0) : 1;
        calculateMonthly();
    }

    if (checkoutBox) checkoutBox.style.display = 'block';
    updateRules();
    setTimeout(() => checkoutBox?.scrollIntoView({ behavior: 'smooth' }), 100);
}

function openRenewal() {
    const p = AppState.activePansion;
    if (!p) return;

    const pType = (p.plan_type || p.service_type || 'vip').toLowerCase();
    const lookupType = pType === 'vip' ? (p.absence_policy === 'exclusive' ? 'vip_exclusive' : 'vip_shared') : pType;
    const planData =
        AppState.availablePansionPlans.find(x => x.type === lookupType) ||
        AppState.availablePansionPlans.find(x => x.type === pType) ||
        { base_price: 3600000 };

    const remainDays = calcShamsiRemainDays(p.end_date);
    AppState.monState.txType = 'renew';
    AppState.monState.planType = lookupType;
    AppState.monState.basePrice = Number(planData.base_price) || 3600000;
    AppState.selectedAbsencePolicy = lookupType.endsWith('exclusive') ? 'exclusive' : 'shared';
    AppState.monState.startDate = remainDays <= 0 ? getShamsiDateSafe(new Date()) : calcSimpleShamsi(p.end_date, 0, 1);
    AppState.monState.renewRemainDays = remainDays;

    const policyBox = document.getElementById('planPolicyBox');
    if (policyBox) policyBox.style.display = 'none';
    const dateBox = document.getElementById('monDateSelectionBox');
    if (dateBox) dateBox.style.display = 'none';
    const checkoutBox = document.getElementById('bookingCheckoutSection');
    if (checkoutBox) {
        document.getElementById('view-monthly').appendChild(checkoutBox);
        checkoutBox.style.display = 'block';
    }

    updateRules();
    calculateMonthly();
    setTimeout(() => checkoutBox?.scrollIntoView({ behavior: 'smooth' }), 100);
}

function setMonDur(dur) {
    AppState.monState.duration = dur;
    document.querySelectorAll('.dur-seg').forEach(e => e.classList.remove('active'));
    document.getElementById(`segDur${dur}`)?.classList.add('active');
    calculateMonthly();
}

function setMonDate(dateStr, index, element) {
    AppState.monState.startDate = dateStr;
    AppState.monState.startDateIndex = index;
    document.querySelectorAll('.date-chip').forEach(e => e.classList.remove('active'));
    element.classList.add('active');
    calculateMonthly();
}

function setMonPlan(plan) {
    AppState.monState.payPlan = plan;
    document.getElementById('segPayCash')?.classList.remove('active');
    document.getElementById('segPayInst')?.classList.remove('active');
    if (plan === 'cash') document.getElementById('segPayCash')?.classList.add('active');
    else document.getElementById('segPayInst')?.classList.add('active');
    calculateMonthly();
}

function calculateMonthly() {
    const s = AppState.monState;
    const duration = parseInt(s.duration, 10);
    const totalBase = s.basePrice * duration;
    let finalPrice = totalBase;

    const segPayInst = document.getElementById('segPayInst');
    if (totalBase < 3400000) {
        if (segPayInst) segPayInst.style.display = 'none';
        if (s.payPlan === 'monthly') setMonPlan('cash');
    } else if (segPayInst) {
        segPayInst.style.display = 'block';
    }

    let timeDiscountRate = 0;
    let badgeText = '۱ ماهه';
    if (duration === 9) { timeDiscountRate = s.payPlan === 'cash' ? 0.15 : 0.08; badgeText = `۹ ماهه - ${s.payPlan === 'cash' ? '۱۵٪ تخفیف' : '۸٪ تخفیف قسطی'}`; }
    else if (duration === 6) { timeDiscountRate = s.payPlan === 'cash' ? 0.10 : 0.06; badgeText = `۶ ماهه - ${s.payPlan === 'cash' ? '۱۰٪ تخفیف' : '۶٪ تخفیف قسطی'}`; }
    else if (duration === 3) { timeDiscountRate = s.payPlan === 'cash' ? 0.05 : 0.03; badgeText = `۳ ماهه - ${s.payPlan === 'cash' ? '۵٪ تخفیف' : '۳٪ تخفیف قسطی'}`; }

    const badgeEl = document.getElementById('monLblDurationBadge');
    if (badgeEl) badgeEl.innerText = badgeText;

    const timeDiscountAmount = totalBase * timeDiscountRate;
    finalPrice -= timeDiscountAmount;

    let noticeMsg = '';
    let referralDiscountAmount = 0;
    const isFirstMonthlyReg = !document.getElementById('pansionActiveData') || document.getElementById('pansionActiveData').style.display === 'none';
    if (s.isFirstMonthly && AppState.currentUser?.invited_by && isFirstMonthlyReg) {
        referralDiscountAmount = 100000;
        finalPrice -= referralDiscountAmount;
        noticeMsg += '🎁 ۱۰۰ هزار تومان هدیه اولین ثبت‌نام (معرف) اعمال شد!<br>';
    }

    let promoDiscountAmount = 0;
    if (AppState.currentMonPromoData && finalPrice > 0) {
        promoDiscountAmount = AppState.currentMonPromoData.discount_type === 'percent'
            ? finalPrice * (AppState.currentMonPromoData.discount_value / 100)
            : AppState.currentMonPromoData.discount_value;
        finalPrice -= promoDiscountAmount;
        noticeMsg += '✅ کد تخفیف اعمال شد.<br>';
    }

    finalPrice = Math.max(0, finalPrice);
    const originalFinal = finalPrice;
    finalPrice = Math.round(finalPrice / 50000) * 50000;
    const totalDiscount = timeDiscountAmount + promoDiscountAmount + referralDiscountAmount + (originalFinal - finalPrice);

    AppState.monFinance = { totalBase, discount: totalDiscount, finalPrice, upfront: finalPrice, installments: [] };
    let listHtml = '<div style="text-align:center; color:var(--text-muted);">فاقد اقساط بعدی (تسویه کامل)</div>';

    if (s.payPlan === 'monthly' && totalBase >= 3400000) {
        let baseInstDate = s.startDate || getShamsiDateSafe(new Date());
        if (s.txType !== 'renew' && s.startDateIndex > 0) baseInstDate = calcSimpleShamsi(baseInstDate, 0, s.startDateIndex);

        if (duration === 1 || duration === 3) {
            const upfront = Math.ceil((finalPrice * 0.50) / 50000) * 50000;
            const rem = finalPrice - upfront;
            const d1 = calcSimpleShamsi(baseInstDate, duration === 1 ? 0 : 1, duration === 1 ? 10 : 0);
            AppState.monFinance.upfront = upfront;
            AppState.monFinance.installments = [{ due_date: d1, amount: rem, installment_number: 1 }];
            listHtml = `<li><strong style="color:var(--danger)">پیش‌پرداخت نقد:</strong> ${upfront.toLocaleString()} تومان</li><li>موعد قسط اول (${rem.toLocaleString()} تومان): <b>${d1.replace(/-/g, '/')}</b></li>`;
        } else if (duration === 6) {
            const upfront = Math.ceil((finalPrice * 0.25) / 50000) * 50000;
            const chk = Math.round((finalPrice * 0.25) / 50000) * 50000;
            const last = finalPrice - upfront - (chk * 2);
            const d1 = calcSimpleShamsi(baseInstDate, 1, 0), d2 = calcSimpleShamsi(baseInstDate, 2, 0), d3 = calcSimpleShamsi(baseInstDate, 4, 0);
            AppState.monFinance.upfront = upfront;
            AppState.monFinance.installments = [{ due_date: d1, amount: chk, installment_number: 1 }, { due_date: d2, amount: chk, installment_number: 2 }, { due_date: d3, amount: last, installment_number: 3 }];
            listHtml = `<li>پیش‌پرداخت: ${upfront.toLocaleString()}</li><li>قسط ۱: ${chk.toLocaleString()} (${d1.replace(/-/g, '/')})</li><li>قسط ۲: ${chk.toLocaleString()} (${d2.replace(/-/g, '/')})</li><li>قسط ۳: ${last.toLocaleString()} (${d3.replace(/-/g, '/')})</li>`;
        } else if (duration === 9) {
            const upfront = Math.ceil((finalPrice * 0.20) / 50000) * 50000;
            const chk = Math.round((finalPrice * 0.20) / 50000) * 50000;
            const last = finalPrice - upfront - (chk * 3);
            const d1 = calcSimpleShamsi(baseInstDate, 1, 0), d2 = calcSimpleShamsi(baseInstDate, 2, 0), d3 = calcSimpleShamsi(baseInstDate, 4, 0), d4 = calcSimpleShamsi(baseInstDate, 6, 0);
            AppState.monFinance.upfront = upfront;
            AppState.monFinance.installments = [{ due_date: d1, amount: chk, installment_number: 1 }, { due_date: d2, amount: chk, installment_number: 2 }, { due_date: d3, amount: chk, installment_number: 3 }, { due_date: d4, amount: last, installment_number: 4 }];
            listHtml = `<li>پیش‌پرداخت: ${upfront.toLocaleString()}</li><li>قسط ۱: ${chk.toLocaleString()} (${d1.replace(/-/g, '/')})</li><li>قسط ۲: ${chk.toLocaleString()} (${d2.replace(/-/g, '/')})</li><li>قسط ۳: ${chk.toLocaleString()} (${d3.replace(/-/g, '/')})</li><li>قسط ۴: ${last.toLocaleString()} (${d4.replace(/-/g, '/')})</li>`;
        }
    }

    document.getElementById('monLblBase').innerText = `${totalBase.toLocaleString()} تومان`;
    document.getElementById('monLblDisc').innerText = `${totalDiscount.toLocaleString()} تومان`;
    document.getElementById('monLblFinal').innerText = finalPrice.toLocaleString();
    if (document.getElementById('monDiscountNotice')) document.getElementById('monDiscountNotice').innerHTML = noticeMsg;
    document.getElementById('monLblUpfront').innerText = `${AppState.monFinance.upfront.toLocaleString()} تومان`;
    document.getElementById('monInstList').innerHTML = `<ul style="list-style:none; padding:0; margin:0; line-height:2;">${listHtml}</ul>`;

    const wBal = Number(AppState.currentUser?.wallet_balance || 0);
    const monWLabel = document.getElementById('monWalletAdjLabel');
    const monWVal = document.getElementById('monWalletAdjVal');
    if (wBal < 0) {
        AppState.monFinalPayNow = AppState.monFinance.upfront + Math.abs(wBal);
        if (monWLabel) monWLabel.innerText = 'بدهی کیف پول (بوفه):';
        if (monWVal) { monWVal.style.color = 'var(--danger)'; monWVal.innerText = `+ ${Math.abs(wBal).toLocaleString()} تومان`; }
    } else if (wBal > 0) {
        const used = Math.min(wBal, AppState.monFinance.upfront);
        AppState.monFinalPayNow = AppState.monFinance.upfront - used;
        if (monWLabel) monWLabel.innerText = 'کسر خودکار از کیف پول:';
        if (monWVal) { monWVal.style.color = 'var(--success)'; monWVal.innerText = `- ${used.toLocaleString()} تومان`; }
    } else {
        AppState.monFinalPayNow = AppState.monFinance.upfront;
        if (monWLabel) monWLabel.innerText = 'موجودی کیف پول:';
        if (monWVal) { monWVal.style.color = 'var(--text-muted)'; monWVal.innerText = '۰ تومان'; }
    }

    const payNowBig = document.getElementById('monLblPayNowBig');
    if (payNowBig) payNowBig.innerText = `${AppState.monFinalPayNow.toLocaleString()} تومان`;
    const ibanBox = document.getElementById('monIbanBox');
    if (ibanBox) ibanBox.style.display = AppState.monFinalPayNow >= 15000000 ? 'block' : 'none';
    const payCardBox = document.getElementById('monPayCardBox');
    const uploadBox = document.getElementById('monUploadBox');
    if (payCardBox) payCardBox.style.display = AppState.monFinalPayNow > 0 ? 'block' : 'none';
    if (uploadBox) uploadBox.style.display = AppState.monFinalPayNow > 0 ? 'flex' : 'none';

    validateMonSubmit();
}

async function applyMonDiscount() {
    const code = document.getElementById('monDiscountCode').value.trim().toUpperCase();
    if (!code) return;
    setLoading(true, 'بررسی کد تخفیف...');
    try {
        const { data: promo, error } = await supabaseClient.from('promos_codes').select('*').eq('code', code).eq('is_active', true).single();
        setLoading(false);
        if (error || !promo) return alert('کد تخفیف نامعتبر است یا منقضی شده.');
        if (promo.target_service !== 'all' && promo.target_service !== 'monthly') return alert('این کد برای خدمات ماهانه معتبر نیست.');
        if (promo.max_uses && promo.used_count >= promo.max_uses) return alert('ظرفیت استفاده از این کد به پایان رسیده است.');
        AppState.currentMonPromoData = promo;
        calculateMonthly();
    } catch (e) {
        setLoading(false);
        alert('خطا در ارتباط با سرور.');
    }
}

async function handleMonFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;
    document.getElementById('monUploadText').innerText = '⏳ در حال فشرده‌سازی و بهینه‌سازی...';
    AppState.monState.receiptBase64 = await compressImageToBase64(file);
    document.getElementById('monUploadText').innerText = '✅ فیش ضمیمه شد';
    document.getElementById('monUploadBox').style.borderColor = 'var(--success)';
    document.getElementById('monUploadBox').style.background = 'rgba(16, 185, 129, 0.05)';
    validateMonSubmit();
}

function validateMonSubmit() {
    const hasCapacity = (AppState.monState.selectedVariantCapacity === undefined) || (Number(AppState.monState.selectedVariantCapacity) > 0);
    const hasReceipt = (AppState.monFinalPayNow === 0) || (AppState.monState.receiptBase64 !== '');
    const rulesChecked = document.getElementById('monRulesCheckbox') ? document.getElementById('monRulesCheckbox').checked : true;
    document.getElementById('btnSubmitMonthly').disabled = !(hasCapacity && hasReceipt && rulesChecked);
}

async function submitMonthly() {
    setLoading(true, 'در حال پردازش قرارداد...');
    const s = AppState.monState;
    const u = AppState.currentUser;
    const duration = s.duration === 'konkur' ? s.konkurMonths : parseInt(s.duration, 10);
    const baseDateStr = s.startDate || getShamsiDateSafe(new Date());
    const endDateStr = calcSimpleShamsi(baseDateStr, duration, -1);

    try {
        const payMethodDB = AppState.monFinalPayNow === 0 ? 'wallet' : (s.payPlan === 'cash' ? 'cash' : 'monthly');
        const { data: invData, error: invError } = await supabaseClient.from('pan_invoices').insert([{
            phone_number: u.phone_number,
            invoice_type: s.txType === 'new' ? 'ثبت‌نام ماهانه' : 'تمدید ماهانه',
            total_amount: AppState.monFinance.totalBase,
            discount_amount: AppState.monFinance.discount,
            final_amount: AppState.monFinance.finalPrice,
            paid_upfront: AppState.monFinance.upfront,
            payment_method: payMethodDB,
            status: 'approved',
            details_text: `طرح: ${s.planType} | مدت: ${duration} ماه | شروع: ${baseDateStr}`
        }]).select('id').single();
        if (invError) throw invError;

        const { error: subError } = await supabaseClient.from('pan_monthly_subs').insert([{
            invoice_id: invData.id,
            phone_number: u.phone_number,
            plan_type: s.planType,
            absence_policy: AppState.selectedAbsencePolicy,
            start_date: baseDateStr,
            end_date: endDateStr,
            status: 'active'
        }]);
        if (subError) throw subError;

        if (AppState.monFinance.installments.length > 0) {
            await supabaseClient.from('pan_installments').insert(AppState.monFinance.installments.map(inst => ({
                invoice_id: invData.id,
                phone_number: u.phone_number,
                amount: inst.amount,
                due_date: inst.due_date,
                installment_number: inst.installment_number,
                status: 'pending_upload'
            })));
        }

        const wBal = Number(u.wallet_balance || 0);
        const buffetDebt = wBal < 0 ? Math.abs(wBal) : 0;
        const creditUsed = wBal > 0 ? Math.min(wBal, AppState.monFinance.upfront) : 0;
        if (wBal !== 0) {
            const newWBal = wBal < 0 ? 0 : Math.max(0, wBal - AppState.monFinance.upfront);
            const txAmt = wBal < 0 ? buffetDebt : -creditUsed;
            await supabaseClient.from('users').update({ wallet_balance: newWBal }).eq('phone_number', u.phone_number);
            await supabaseClient.from('wallet_transactions').insert([{
                phone_number: u.phone_number,
                amount: txAmt,
                tx_type: 'monthly_settlement',
                reference_id: 'mon_inv_' + invData.id,
                description: wBal < 0 ? 'تسویه بدهی کیف پول همراه با اشتراک ماهانه' : 'استفاده از موجودی کیف پول در اشتراک ماهانه'
            }]);
        }

        if (s.isFirstMonthly && u.invited_by) {
            await rewardReferrer(u.invited_by, 150000, 'یکی از دوستان شما با کد معرف شما اولین رزرو ماهانه خود را ثبت کرد. مبلغ ۱۵۰,۰۰۰ تومان به کیف پول شما اضافه شد!');
        }

        const { data: srv } = await supabaseClient.from('services').select('capacity').eq('type', s.planType).single();
        if (srv && srv.capacity > 0) {
            await supabaseClient.from('services').update({ capacity: srv.capacity - 1 }).eq('type', s.planType);
        }

        if (AppState.currentMonPromoData) {
            await supabaseClient.from('promos_codes').update({ used_count: AppState.currentMonPromoData.used_count + 1 }).eq('id', AppState.currentMonPromoData.id);
        }

        sendBaleReport('🚨 ثبت‌نام/تمدید ماهانه 🚨', [
            `👤 نام: ${u.full_name}`,
            `📱 موبایل: ${u.phone_number}`,
            `📦 طرح: ${s.planType} (${AppState.selectedAbsencePolicy}) | ${duration} ماهه`,
            `📅 بازه: ${baseDateStr} تا ${endDateStr}`,
            `💵 پیش‌پرداخت: ${AppState.monFinance.upfront.toLocaleString()} تومان`,
            `🍽️ بدهی بوفه: +${buffetDebt.toLocaleString()} تومان`,
            `💳 اعتبار کیف پول: -${creditUsed.toLocaleString()} تومان`,
            `💰 پرداختی الان: ${AppState.monFinalPayNow.toLocaleString()} تومان`
        ], AppState.monFinalPayNow > 0 ? s.receiptBase64 : '');

        setLoading(false);

        const successModalHtml = `
        <div class="modal-overlay" id="successChannelModal" style="display: flex; align-items: center; justify-content: center; z-index: 10000; background: rgba(0,0,0,0.8); backdrop-filter: blur(8px);">
            <div class="glass-panel" style="width: 90%; max-width: 400px; padding: 25px 20px; border-radius: 28px; text-align: center; border: 1px solid var(--success);">
                <div style="font-size: 50px; margin-bottom: 10px;">🎉</div>
                <h3 style="color: var(--success); margin-bottom: 10px; font-weight: 900;">ثبت‌نام با موفقیت انجام شد!</h3>
                <p style="font-size: 13px; color: var(--text-muted); margin-bottom: 20px; line-height: 1.8; font-weight: bold;">قرارداد شما فعال شد. لینک‌های کانال را کپی کنید:</p>
                <div style="background: rgba(42, 171, 238, 0.1); border: 1px dashed #2AABEE; padding: 12px; border-radius: 16px; display: flex; justify-content: space-between; margin-bottom: 12px;">
                    <span style="font-size: 12px; color: #2AABEE; direction: ltr;">https://t.me/+d8Ijxk_im8M3ZmQ0</span>
                    <button onclick="copyToClipboard('https://t.me/+d8Ijxk_im8M3ZmQ0')" style="background:#2AABEE; color:white; border:none; padding:6px 12px; border-radius:8px; font-size:11px;">کپی</button>
                </div>
                <div style="background: rgba(16, 185, 129, 0.1); border: 1px dashed #10b981; padding: 12px; border-radius: 16px; display: flex; justify-content: space-between; margin-bottom: 20px;">
                    <span style="font-size: 12px; color: #10b981; direction: ltr;">https://ble.ir/join/CghLcw3J4k</span>
                    <button onclick="copyToClipboard('https://web.bale.ai/ble.ir/join/CghLcw3J4k')" style="background:#10b981; color:white; border:none; padding:6px 12px; border-radius:8px; font-size:11px;">کپی</button>
                </div>
                <button class="btn-action" style="width: 100%;" onclick="window.location.reload()">بستن و ورود به داشبورد</button>
            </div>
        </div>`;
        document.body.insertAdjacentHTML('beforeend', successModalHtml);
    } catch (e) {
        console.error(e);
        setLoading(false);
        alert('خطا در ثبت پایگاه داده.');
    }
}

async function loadMyPrivateInvites() {
    const box = document.getElementById('myPrivateInvitesBox');
    const list = document.getElementById('myPrivateInvitesList');
    const upgBox = document.getElementById('myCipUpgradesBox');
    const upgList = document.getElementById('myCipUpgradesList');
    if (!AppState.currentUser) return;

    const todayShamsi = getShamsiDateSafe(new Date());
    const [invRes, setRes, upgRes] = await Promise.all([
        supabaseClient.from('pan_released_slots').select('*').eq('release_type', 'private').eq('target_friend_phone', AppState.currentUser.phone_number).eq('status', 'available').gte('target_date', todayShamsi).order('target_date', { ascending: true }),
        supabaseClient.from('pan_settings').select('key, value').in('key', ['cip_daily_price', 'owner_share_percent']),
        supabaseClient.from('pan_cip_transfers').select('*').eq('invite_mode', 'vip_upgrade').eq('guest_phone', AppState.currentUser.phone_number).eq('status', 'pending').gte('target_date', todayShamsi).order('target_date', { ascending: true })
    ]);

    const setMap = {};
    (setRes.data || []).forEach(r => { setMap[r.key] = Number(r.value); });
    const cipPrice = setMap.cip_daily_price || 350000;
    const sharePct = setMap.owner_share_percent || 50;

    const invites = invRes.data || [];
    if (box && list) {
        box.style.display = invites.length ? 'block' : 'none';
        list.innerHTML = invites.map(slot => {
            const isCip = (slot.owner_plan_type || '').toLowerCase() === 'cip';
            const price = slot.custom_price ? Number(slot.custom_price) : (isCip ? cipPrice : (AppState.pricingTiers[1] || 220) * 1000);
            return `<div class="history-item" style="gap:10px;"><div><div class="history-date">${slot.target_date.replace(/-/g, '/')} — ${isCip ? 'میز CIP' : 'میز روزانه'}</div><div style="font-size:11px; color:var(--success); margin-top:3px;">مبلغ: ${price.toLocaleString()} تومان</div></div><button class="btn-action primary" style="flex:0 0 auto; padding:8px 14px;" onclick="acceptPrivateInvite('${slot.id}', ${price}, '${slot.target_date}')">رزرو این روز</button></div>`;
        }).join('');
    }

    const upgrades = upgRes.data || [];
    if (upgBox && upgList) {
        upgBox.style.display = upgrades.length ? 'block' : 'none';
        upgList.innerHTML = upgrades.map(tr => {
            const isPaid = Boolean(tr.charge_guest) && !Boolean(tr.cip_waives_share);
            const amount = isPaid ? Math.round((Number(tr.custom_amount || cipPrice) * sharePct) / 100) : 0;
            return `<div class="history-item" style="gap:8px; flex-wrap:wrap;"><div><div class="history-date">${tr.target_date.replace(/-/g, '/')} — ${isPaid ? `پرداخت ${amount.toLocaleString()} تومان` : 'رایگان / توافقی'}</div></div><div style="display:flex; gap:6px;"><button class="btn-action primary" style="padding:7px 12px;" onclick="respondCipUpgrade('${tr.id}', true, ${amount}, '${tr.target_date}')">تأیید</button><button class="btn-action" style="padding:7px 12px; color:var(--danger);" onclick="respondCipUpgrade('${tr.id}', false, 0, '${tr.target_date}')">رد</button></div></div>`;
        }).join('');
    }
}

async function handleCipPayFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;
    const b64 = await compressImageToBase64(file);
    AppState.privateInviteReceiptBase64 = b64;
    if (!AppState.pendingPrivateInvite) AppState.monState.receiptBase64 = b64;
    document.getElementById('cipPayUploadText').innerText = '✅ فیش آماده ارسال';
    document.getElementById('btnConfirmCipPay').disabled = false;
}

function closeCipUpgradePayModal() {
    AppState.pendingPrivateInvite = null;
    AppState.privateInviteReceiptBase64 = '';
    document.getElementById('cipUpgradePayModal').style.display = 'none';
    document.getElementById('btnConfirmCipPay').onclick = confirmCipUpgradeWithReceipt;
}

async function respondCipUpgrade(transferId, accept, amount = 0, targetDate = '') {
    if (!accept) {
        setLoading(true, 'در حال رد دعوت...');
        await supabaseClient.from('pan_cip_transfers').update({ status: 'rejected', responded_at: new Date().toISOString() }).eq('id', transferId).eq('guest_phone', AppState.currentUser.phone_number);
        sendBaleReport('❌ رد ارتقای CIP', [`👤 ${AppState.currentUser.full_name}`, `📅 ${targetDate}`]);
        setLoading(false);
        showToast('دعوت ارتقای CIP رد شد.', 'info');
        return loadMyPrivateInvites();
    }

    if (amount > 0) {
        AppState.pendingPrivateInvite = { transferId, amount, targetDate, isUpgrade: true };
        AppState.privateInviteReceiptBase64 = '';
        document.getElementById('cipPayAmountTxt').innerText = `${amount.toLocaleString()} تومان`;
        document.getElementById('cipPayUploadText').innerText = 'آپلود تصویر فیش واریزی';
        document.getElementById('btnConfirmCipPay').disabled = true;
        document.getElementById('btnConfirmCipPay').onclick = confirmCipUpgradeWithReceipt;
        document.getElementById('cipUpgradePayModal').style.display = 'flex';
        return;
    }
    await executeCipUpgradeRpc(transferId, 0, '', targetDate);
}

async function confirmCipUpgradeWithReceipt() {
    const p = AppState.pendingPrivateInvite;
    if (!p?.isUpgrade || !AppState.privateInviteReceiptBase64) return;
    const receipt = AppState.privateInviteReceiptBase64;
    closeCipUpgradePayModal();
    await executeCipUpgradeRpc(p.transferId, p.amount, receipt, p.targetDate);
}

async function executeCipUpgradeRpc(transferId, amount, receiptBase64, targetDate = '') {
    setLoading(true, 'در حال تأیید ارتقا...');
    try {
        const { data, error } = await supabaseClient.rpc('accept_vip_to_cip_transfer', { p_transfer_id: transferId, p_vip_phone: AppState.currentUser.phone_number });
        if (error) throw error;
        sendBaleReport(amount > 0 ? '💳 تأیید ارتقای VIP به CIP (پولی)' : '🎁 تأیید ارتقای VIP به CIP (رایگان)', [
            `👑 از: ${data?.cip_name || 'صاحب CIP'}`,
            `👤 به: ${data?.guest_name || AppState.currentUser.full_name}`,
            `📅 تاریخ: ${(data?.target_date || targetDate).replace(/-/g, '/')}`,
            `💰 مبلغ: ${amount.toLocaleString()} تومان`
        ], amount > 0 ? receiptBase64 : '');
        setLoading(false);
        showToast('ارتقای CIP تأیید و ۱ ظرفیت روزانه از میز VIP باز شد.', 'success');
        await loadMyPrivateInvites();
        await loadMyReleasedSlots();
    } catch (e) {
        setLoading(false);
        showToast(e.message || 'خطا در تأیید دعوت.', 'error');
    }
}

async function acceptPrivateInvite(slotId, price, targetDate) {
    const wBal = Number(AppState.currentUser.wallet_balance || 0);
    const buffetDebt = wBal < 0 ? Math.abs(wBal) : 0;
    const walletCreditUsed = wBal > 0 ? Math.min(wBal, price) : 0;
    const payable = Math.max(0, price + buffetDebt - walletCreditUsed);

    if (payable > 0) {
        AppState.pendingPrivateInvite = { slotId, price, payable, buffetDebt, walletCreditUsed, targetDate };
        AppState.privateInviteReceiptBase64 = '';
        document.getElementById('cipPayAmountTxt').innerText = `${payable.toLocaleString()} تومان`;
        document.getElementById('cipPayUploadText').innerText = 'آپلود تصویر فیش واریزی';
        document.getElementById('btnConfirmCipPay').disabled = true;
        document.getElementById('btnConfirmCipPay').onclick = confirmPrivateInviteWithReceipt;
        document.getElementById('cipUpgradePayModal').style.display = 'flex';
        return;
    }
    await finalizePrivateInviteBooking(slotId, price, 0, buffetDebt, walletCreditUsed, '');
}

async function confirmPrivateInviteWithReceipt() {
    const p = AppState.pendingPrivateInvite;
    if (!p || p.isUpgrade || !AppState.privateInviteReceiptBase64) return;
    const receipt = AppState.privateInviteReceiptBase64;
    closeCipUpgradePayModal();
    await finalizePrivateInviteBooking(p.slotId, p.price, p.payable, p.buffetDebt, p.walletCreditUsed, receipt);
}

async function finalizePrivateInviteBooking(slotId, price, payable, buffetDebt, walletCreditUsed, receiptBase64) {
    setLoading(true, 'در حال ثبت رزرو دعوت...');
    const { data, error } = await supabaseClient.from('pan_released_slots')
        .update({ status: 'booked', booked_by_phone: AppState.currentUser.phone_number, booked_price: price })
        .eq('id', slotId).eq('status', 'available').select('id, target_date');

    if (error || !data?.length) {
        setLoading(false);
        showToast('این دعوت‌نامه قبلاً رزرو یا لغو شده است.', 'error');
        return loadMyPrivateInvites();
    }

    const wBal = Number(AppState.currentUser.wallet_balance || 0);
    if (wBal !== 0) {
        const newBal = wBal < 0 ? 0 : Math.max(0, wBal - price);
        await supabaseClient.from('users').update({ wallet_balance: newBal }).eq('phone_number', AppState.currentUser.phone_number);
        AppState.currentUser.wallet_balance = newBal;
    }

    sendBaleReport('🎟️ رزرو دعوت اختصاصی', [
        `👤 کاربر: ${AppState.currentUser.full_name}`,
        `📅 تاریخ: ${(data[0].target_date || '').replace(/-/g, '/')}`,
        `💵 مبلغ پایه رزرو: ${Number(price).toLocaleString()} تومان`,
        `🍽️ بدهی بوفه (تسویه اجباری): +${Number(buffetDebt).toLocaleString()} تومان`,
        `💳 کسر از اعتبار کیف پول: -${Number(walletCreditUsed).toLocaleString()} تومان`,
        `💰 جمع واریزی/قابل پرداخت: ${Number(payable).toLocaleString()} تومان`
    ], receiptBase64);

    setLoading(false);
    showToast('دعوت‌نامه با موفقیت رزرو شد.', 'success');
    await loadMyPrivateInvites();
}

function toggleFriendPhoneInput() {
    document.getElementById('vipFriendPhoneGroup').style.display = document.getElementById('chkVipPrivate').checked ? 'block' : 'none';
}

function renderVipAbsenceGrid() {
    const grid = document.getElementById('vipAbsenceGrid');
    if (!grid) return;
    grid.innerHTML = '';
    for (let i = 0; i < 14; i++) {
        const d = new Date(); d.setDate(d.getDate() + i);
        const shamsi = getShamsiDateSafe(d);
        const miladi = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' });
        const isReleased = vipAlreadyReleasedDates.includes(shamsi);
        const isSelected = vipSelectedDays.some(item => item.shamsi === shamsi);
        const cls = isReleased ? 'compact-day-cell disabled' : (isSelected ? 'compact-day-cell selected' : 'compact-day-cell');
        grid.innerHTML += `<div class="${cls}" ${isReleased ? '' : `onclick="toggleVipAbsenceDate('${shamsi}','${miladi}')"`}><div class="c-weekday">${getShortWeekday(d)}</div><div class="c-num">${shamsi.split('-')[2]}</div><div class="c-sub">${isReleased ? 'ثبت‌شده' : (isSelected ? 'عدم حضور' : 'آزاد')}</div></div>`;
    }
    const btn = document.getElementById('btnSubmitVipAbs');
    btn.disabled = vipSelectedDays.length === 0;
    btn.innerText = vipSelectedDays.length > 0 ? `ثبت عدم حضور (${vipSelectedDays.length} روز)` : 'ثبت عدم حضور (۰ روز)';
}

function toggleVipAbsenceDate(shamsi, miladi) {
    vipSelectedDays = vipSelectedDays.some(item => item.shamsi === shamsi) ? vipSelectedDays.filter(item => item.shamsi !== shamsi) : [...vipSelectedDays, { shamsi, miladi }];
    renderVipAbsenceGrid();
}

async function loadMyReleasedSlots() {
    const container = document.getElementById('vipReleasedList');
    const { data } = await supabaseClient.from('pan_released_slots').select('*').eq('owner_phone', AppState.currentUser.phone_number).neq('status', 'cancelled').order('target_date', { ascending: false });
    vipAlreadyReleasedDates = (data || []).map(s => s.target_date);
    renderVipAbsenceGrid();

    if (!data?.length) { container.innerHTML = '<div style="text-align:center; font-size:11px; color:#94a3b8;">موردی ثبت نشده است.</div>'; return; }
    const statusMap = { available: 'منتظر رزرو روزانه', booked: 'رزرو شد', attended: 'تسویه شد', no_show: 'عدم حضور' };
    container.innerHTML = data.map(slot => {
        const isCipUpgrade = slot.source_type === 'cip_upgrade';
        const actions = (!isCipUpgrade && slot.status === 'available')
            ? `<div style="display:flex; gap:6px;">${slot.release_type === 'private' ? `<button class="btn-action" style="padding:5px 8px; font-size:10px;" onclick="makeSlotPublic('${slot.id}')">عمومی</button>` : ''}<button class="btn-action" style="padding:5px 8px; font-size:10px; color:var(--danger);" onclick="cancelVipSlot('${slot.id}')">لغو</button></div>`
            : '';
        return `<div class="history-item" style="flex-direction:column; align-items:stretch; gap:6px;"><div style="display:flex; justify-content:space-between;"><span class="history-date">${slot.target_date.replace(/-/g, '/')} (${slot.release_type})</span><span class="history-status status-upcoming">${statusMap[slot.status] || slot.status}</span></div>${actions}</div>`;
    }).join('');
}

async function submitVipAbsence() {
    if (!vipSelectedDays.length) return;
    const isPrivate = document.getElementById('chkVipPrivate').checked;
    const friendPhone = toEngDigits(document.getElementById('vipFriendPhone').value.trim());
    if (isPrivate && friendPhone.length < 10) return showToast('شماره موبایل دوست نامعتبر است.', 'warning');

    const rows = vipSelectedDays.map(item => ({
        owner_phone: AppState.currentUser.phone_number,
        owner_plan_type: 'vip',
        target_date: item.shamsi,
        target_date_miladi: item.miladi,
        release_type: isPrivate ? 'private' : 'public',
        target_friend_phone: isPrivate ? friendPhone : null
    }));

    setLoading(true, 'در حال ثبت عدم حضور...');
    const { error } = await supabaseClient.from('pan_released_slots').insert(rows);
    setLoading(false);
    if (error) return showToast('خطا در ثبت عدم حضور.', 'error');

    sendBaleReport('🏖️ اعلام عدم حضور VIP', [
        `👤 ${AppState.currentUser.full_name}`,
        `📅 روزها: ${rows.map(r => r.target_date).join(' ، ')}`,
        `🔒 نوع: ${isPrivate ? `اختصاصی (${friendPhone})` : 'عمومی'}`
    ]);
    vipSelectedDays = [];
    document.getElementById('chkVipPrivate').checked = false;
    document.getElementById('vipFriendPhoneGroup').style.display = 'none';
    await loadMyReleasedSlots();
}

async function cancelVipSlot(slotId) {
    const { data } = await supabaseClient.from('pan_released_slots').update({ status: 'cancelled' }).eq('id', slotId).eq('status', 'available').select('id, target_date');
    if (!data?.length) {
        sendBaleReport('⚠️ تلاش ناموفق برای لغو عدم حضور', [`👤 ${AppState.currentUser.full_name}`, `🆔 ${slotId}`, 'دلیل: هم‌زمان رزرو شده است']);
        showToast('هم‌زمان رزرو شد و امکان لغو آن وجود ندارد.', 'warning');
    } else {
        sendBaleReport('↩️ لغو اعلام عدم حضور VIP', [`👤 ${AppState.currentUser.full_name}`, `📅 ${data[0].target_date}`]);
        showToast('درخواست عدم حضور لغو شد.', 'info');
    }
    await loadMyReleasedSlots();
}

async function makeSlotPublic(slotId) {
    await supabaseClient.from('pan_released_slots').update({ release_type: 'public', target_friend_phone: null }).eq('id', slotId).eq('status', 'available');
    showToast('ظرفیت به حالت عمومی تبدیل شد.', 'success');
    await loadMyReleasedSlots();
}

function toggleCipInviteMode() {
    const mode = document.getElementById('cipInviteMode').value;
    document.getElementById('cipExternalPhoneGroup').style.display = mode === 'external' ? 'block' : 'none';
    document.getElementById('cipVipSelectGroup').style.display = mode === 'vip_upgrade' ? 'block' : 'none';
}

async function loadVipMembersForCip() {
    const sel = document.getElementById('cipVipMemberSelect');
    if (!sel) return;
    const { data } = await supabaseClient.rpc('get_active_vip_members_for_cip');
    const list = (data || []).filter(r => r.phone_number !== AppState.currentUser.phone_number);
    cipGuestNameMap = {};
    list.forEach(r => { cipGuestNameMap[r.phone_number] = r.full_name || 'عضو VIP'; });
    sel.innerHTML = list.length
        ? '<option value="">انتخاب عضو VIP...</option>' + list.map(r => `<option value="${r.phone_number}">${cipGuestNameMap[r.phone_number]}</option>`).join('')
        : '<option value="">عضو VIP فعالی یافت نشد</option>';
}

function renderCipInviteGrid() {
    const grid = document.getElementById('cipInviteGrid');
    if (!grid) return;
    grid.innerHTML = '';
    for (let i = 0; i < 14; i++) {
        const d = new Date(); d.setDate(d.getDate() + i);
        const shamsi = getShamsiDateSafe(d);
        const miladi = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' });
        const isUsed = cipAlreadyDates.includes(shamsi);
        const isSelected = cipSelectedDays.some(item => item.shamsi === shamsi);
        const cls = isUsed ? 'compact-day-cell disabled' : (isSelected ? 'compact-day-cell selected' : 'compact-day-cell');
        grid.innerHTML += `<div class="${cls}" ${isUsed ? '' : `onclick="toggleCipInviteDate('${shamsi}','${miladi}')"`}><div class="c-weekday">${getShortWeekday(d)}</div><div class="c-num">${shamsi.split('-')[2]}</div><div class="c-sub">${isUsed ? 'ثبت‌شده' : (isSelected ? 'دعوت' : 'انتخاب')}</div></div>`;
    }
    const btn = document.getElementById('btnSubmitCipInvite');
    btn.disabled = cipSelectedDays.length === 0;
    btn.innerText = cipSelectedDays.length > 0 ? `ثبت دعوت CIP (${cipSelectedDays.length} روز)` : 'ثبت دعوت CIP (۰ روز)';
}

function toggleCipInviteDate(shamsi, miladi) {
    cipSelectedDays = cipSelectedDays.some(item => item.shamsi === shamsi) ? cipSelectedDays.filter(item => item.shamsi !== shamsi) : [...cipSelectedDays, { shamsi, miladi }];
    renderCipInviteGrid();
}

async function loadMyCipInvites() {
    await loadVipMembersForCip();
    const [slotRes, trRes] = await Promise.all([
        supabaseClient.from('pan_released_slots').select('*').eq('owner_phone', AppState.currentUser.phone_number).eq('owner_plan_type', 'cip').neq('status', 'cancelled'),
        supabaseClient.from('pan_cip_transfers').select('*').eq('cip_owner_phone', AppState.currentUser.phone_number).neq('status', 'cancelled')
    ]);
    cipAlreadyDates = [...new Set([...(slotRes.data || []).map(s => s.target_date), ...(trRes.data || []).filter(t => t.status !== 'rejected').map(t => t.target_date)])];
    renderCipInviteGrid();
    document.getElementById('cipReleasedList').innerHTML = [
        ...(slotRes.data || []).map(s => `<div class="history-item">${s.target_date} — مهمان: ${s.target_friend_phone}</div>`),
        ...(trRes.data || []).map(t => `<div class="history-item">${t.target_date} — ${cipGuestNameMap[t.guest_phone] || t.guest_phone} (${t.status})</div>`)
    ].join('') || '<div style="text-align:center; font-size:11px; color:#94a3b8;">دعوت‌نامه‌ای ثبت نشده است.</div>';
}

async function submitCipInvite() {
    if (!cipSelectedDays.length) return;
    const mode = document.getElementById('cipInviteMode').value;
    const billingMode = document.getElementById('cipBillingMode').value;
    const daysSnapshot = [...cipSelectedDays];
    const vipPhone = document.getElementById('cipVipMemberSelect').value;

    setLoading(true, 'در حال ثبت دعوت CIP...');
    try {
        if (mode === 'external') {
            const friendPhone = toEngDigits(document.getElementById('cipFriendPhone').value.trim());
            if (friendPhone.length < 10) throw new Error('شماره موبایل مهمان نامعتبر است.');
            const cipPrice = AppState.panSettings.cip_daily_price || 350000;
            await supabaseClient.from('pan_released_slots').insert(daysSnapshot.map(item => ({
                owner_phone: AppState.currentUser.phone_number,
                owner_plan_type: 'cip',
                source_type: 'cip_external',
                target_date: item.shamsi,
                target_date_miladi: item.miladi,
                release_type: 'private',
                target_friend_phone: friendPhone,
                custom_price: billingMode === 'free_waived' ? Math.round(cipPrice * 0.5) : cipPrice
            })));
            sendBaleReport('👑 دعوت مهمان بیرونی CIP', [`👑 ${AppState.currentUser.full_name}`, `📱 مهمان: ${friendPhone}`, `📅 ${daysSnapshot.map(d => d.shamsi).join(' ، ')}`, `⚙️ ${billingMode}`]);
        } else {
            if (!vipPhone) throw new Error('لطفاً عضو VIP را انتخاب کنید.');
            await supabaseClient.from('pan_cip_transfers').insert(daysSnapshot.map(item => ({
                cip_owner_phone: AppState.currentUser.phone_number,
                target_date: item.shamsi,
                target_date_miladi: item.miladi,
                invite_mode: 'vip_upgrade',
                guest_phone: vipPhone,
                charge_guest: billingMode === 'charged',
                cip_waives_share: billingMode === 'free_waived'
            })));
            sendBaleReport('👑 دعوت ارتقای VIP به CIP', [`👑 ${AppState.currentUser.full_name}`, `👤 مهمان: ${cipGuestNameMap[vipPhone] || vipPhone}`, `📅 ${daysSnapshot.map(d => d.shamsi).join(' ، ')}`, `⚙️ ${billingMode}`]);
        }
        cipSelectedDays = [];
        setLoading(false);
        showToast('دعوت‌نامه با موفقیت ثبت شد.', 'success');
        await loadMyCipInvites();
    } catch (e) {
        setLoading(false);
        showToast(e.message || 'خطا در ثبت دعوت‌نامه.', 'error');
    }
}

async function loadStudentPlanDays() {
    const { data } = await supabaseClient.from('pan_student_plan_days').select('target_date, status, is_locked').eq('phone_number', AppState.currentUser.phone_number);
    studentPlannedDates = (data || []).filter(r => r.status === 'planned').map(r => r.target_date);
    studentLockedMissedDates = (data || []).filter(r => r.is_locked || r.status === 'locked_missed').map(r => r.target_date);
    renderStudentPlanGrid();
}

function renderStudentPlanGrid() {
    const grid = document.getElementById('studentPlanGrid');
    if (!grid) return;
    grid.innerHTML = '';
    const remain = Math.max(0, 15 - studentPlannedDates.length);
    document.getElementById('studentPlanQuotaInfo').innerText = `انتخاب‌شده: ${studentPlannedDates.length} از ۱۵ روز (باقی‌مانده: ${remain} روز)`;
    for (let i = 0; i < 14; i++) {
        const d = new Date(); d.setDate(d.getDate() + i);
        const shamsi = getShamsiDateSafe(d);
        const sel = studentPlannedDates.includes(shamsi);
        const locked = i < 3 || studentLockedMissedDates.includes(shamsi);
        grid.innerHTML += `<div class="compact-day-cell ${locked ? 'disabled' : (sel ? 'selected' : '')}" onclick="toggleStudentPlanDate('${shamsi}', ${i})"><div class="c-weekday">${getShortWeekday(d)}</div><div class="c-num">${shamsi.split('-')[2]}</div><div class="c-sub">${locked ? 'قفل' : (sel ? 'حضور' : 'آزاد')}</div></div>`;
    }
}

function toggleStudentPlanDate(dateStr, dayOffset) {
    if (dayOffset < 3 || studentLockedMissedDates.includes(dateStr)) return showToast('کمتر از ۳ روز مانده قفل است؛ برای حضور از رزرو روزانه استفاده کنید.', 'warning');
    if (studentPlannedDates.includes(dateStr)) studentPlannedDates = studentPlannedDates.filter(d => d !== dateStr);
    else {
        if (studentPlannedDates.length >= 15) return showToast('سقف ۱۵ روزه این ماه تکمیل شده است.', 'warning');
        studentPlannedDates.push(dateStr);
    }
    renderStudentPlanGrid();
}

async function saveStudentPlanDays() {
    if (isSavingStudentPlan) return;
    isSavingStudentPlan = true;
    setLoading(true, 'در حال ذخیره برنامه حضور...');
    try {
        const uniqueDates = [...new Set(studentPlannedDates)].slice(0, 15);
        await supabaseClient.from('pan_student_plan_days').delete().eq('phone_number', AppState.currentUser.phone_number).neq('status', 'locked_missed');
        if (uniqueDates.length > 0) {
            await supabaseClient.from('pan_student_plan_days').upsert(uniqueDates.map(dt => ({ phone_number: AppState.currentUser.phone_number, target_date: dt, status: 'planned', is_locked: false })), { onConflict: 'phone_number,target_date' });
        }
        sendBaleReport('📆 ذخیره برنامه طرح دانش‌آموزی', [`👤 ${AppState.currentUser.full_name}`, `📅 ${uniqueDates.join(' ، ') || 'هیچ روزی انتخاب نشد'}`]);
        showToast('برنامه حضور شما ذخیره شد.', 'success');
        await loadStudentPlanDays();
    } finally {
        isSavingStudentPlan = false;
        setLoading(false);
    }
}

async function openCancellation() {
    const p = AppState.activePansion;
    if (!p?.all_subs) return;
    setLoading(true, 'در حال محاسبه دقیق حساب‌ها...');
    try {
        let totalPaid = 0, totalDeduction = 0, detailsHtml = '';
        for (const sub of p.all_subs) {
            const planData = AppState.availablePansionPlans.find(x => x.type === sub.plan_type) || { base_price: 3600000 };
            const { data: inv } = await supabaseClient.from('pan_invoices').select('paid_upfront').eq('id', sub.invoice_id).single();
            const { data: insts } = await supabaseClient.from('pan_installments').select('amount').eq('invoice_id', sub.invoice_id).in('status', ['paid', 'approved']);
            const subPaid = Number(inv?.paid_upfront || 0) + (insts || []).reduce((s, i) => s + Number(i.amount || 0), 0);
            const rawDiff = calcShamsiPassedDays(sub.start_date);
            const subDed = rawDiff < 0 ? 0 : (rawDiff <= 3 ? Math.max(1, rawDiff) * 200000 : Math.ceil(rawDiff / 30) * Number(planData.base_price));
            totalPaid += subPaid; totalDeduction += subDed;
            detailsHtml += `<div style="background:rgba(0,0,0,0.2); padding:10px; border-radius:10px; margin-bottom:8px;">شروع: ${sub.start_date} | پرداختی: ${subPaid.toLocaleString()} | کسری: ${subDed.toLocaleString()}</div>`;
        }
        const refund = totalPaid - totalDeduction;
        window.pendingCancellationData = { totalPaid, totalDeduction, refundAmount: refund > 0 ? refund : 0 };
        document.getElementById('cancelModalBody').innerHTML = `${detailsHtml}<div>جمع واریزی: <b>${totalPaid.toLocaleString()}</b> | کسری: <b>${totalDeduction.toLocaleString()}</b> | عودت: <b>${Math.max(0, refund).toLocaleString()} تومان</b></div>`;
        setLoading(false);
        document.getElementById('cancelModal').style.display = 'flex';
    } catch (e) { setLoading(false); alert('خطا در محاسبه حساب‌ها.'); }
}
function closeCancelModal() { document.getElementById('cancelModal').style.display = 'none'; }

async function submitCancellation() {
    setLoading(true, 'در حال ارسال درخواست لغو...');
    const d = window.pendingCancellationData;
    const u = AppState.currentUser;
    await supabaseClient.from('cancellation_requests').insert([{ phone_number: u.phone_number, refund_amount: d.refundAmount, total_paid: d.totalPaid, total_deduction: d.totalDeduction, status: 'pending' }]);
    sendBaleReport('⚠️ درخواست لغو قرارداد', [`👤 ${u.full_name}`, `📱 ${u.phone_number}`, `💵 واریزی: ${d.totalPaid.toLocaleString()}`, `📉 کسری: ${d.totalDeduction.toLocaleString()}`, `💸 عودت: ${d.refundAmount.toLocaleString()} تومان`]);
    setLoading(false);
    alert('درخواست لغو با موفقیت برای مدیریت ارسال شد.');
    window.location.reload();
}
