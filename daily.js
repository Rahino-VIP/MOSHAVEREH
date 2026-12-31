async function initializeBookingEngine() {
    AppState.window14Dates = [];
    for (let i = 0; i < 14; i++) {
        const d = new Date(); d.setDate(d.getDate() + i);
        AppState.window14Dates.push({
            date: getShamsiDateSafe(d),
            miladi: d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' }),
            dayName: new Intl.DateTimeFormat('fa-IR', { weekday: 'long' }).formatToParts(d).find(p => p.type === 'weekday').value
        });
    }
    const justDates = AppState.window14Dates.map(d => d.date);
    const [setRes, capRes, relRes, lockRes] = await Promise.all([
        supabaseClient.from('pan_settings').select('key, value'),
        supabaseClient.from('pan_daily_capacity').select('*').in('target_date', justDates),
        supabaseClient.from('pan_released_slots').select('target_date, release_type, target_friend_phone, owner_plan_type, custom_price').in('target_date', justDates).eq('status', 'available'),
        supabaseClient.from('pan_locker_bookings').select('target_date').in('target_date', justDates)
    ]);

    (setRes.data || []).forEach(s => {
        if (s.key === 'daily_pricing_tiers') {
            try { AppState.pricingTiers = typeof s.value === 'string' ? JSON.parse(s.value) : s.value; } catch (e) {}
        } else {
            const n = Number(s.value);
            if (!Number.isNaN(n)) AppState.panSettings[s.key] = n;
        }
    });

    AppState.dailyCapacities = {};
    (capRes.data || []).forEach(d => { AppState.dailyCapacities[d.target_date] = d; });

    AppState.releasedSlotsPublicCount = {};
    AppState.releasedSlotsPrivateForMe = {};
    AppState.privateCipSlotPriceMap = {};
    (relRes.data || []).forEach(slot => {
        if (slot.release_type === 'public') AppState.releasedSlotsPublicCount[slot.target_date] = (AppState.releasedSlotsPublicCount[slot.target_date] || 0) + 1;
        else if (slot.release_type === 'private' && slot.target_friend_phone === AppState.currentUser.phone_number) {
            AppState.releasedSlotsPrivateForMe[slot.target_date] = (AppState.releasedSlotsPrivateForMe[slot.target_date] || 0) + 1;
            if ((slot.owner_plan_type || '').toLowerCase() === 'cip') AppState.privateCipSlotPriceMap[slot.target_date] = Number(slot.custom_price || AppState.panSettings.cip_daily_price || 350000);
        }
    });

    AppState.lockerUsedCounts = {};
    (lockRes.data || []).forEach(l => { AppState.lockerUsedCounts[l.target_date] = (AppState.lockerUsedCounts[l.target_date] || 0) + 1; });
    renderCalendar();
}

function renderCalendar() {
    const grid = document.getElementById('calendarGrid');
    grid.innerHTML = '';
    AppState.selectedNewDates = [];
    AppState.window14Dates.forEach(d => {
        const baseCap = AppState.dailyCapacities[d.date]?.available_capacity ?? AppState.panSettings.base_daily_capacity;
        const pubRel = AppState.releasedSlotsPublicCount[d.date] || 0;
        const privRel = AppState.releasedSlotsPrivateForMe[d.date] || 0;
        const totalAvail = baseCap + pubRel + privRel;
        const isPast = AppState.globalUserPastReservations.some(p => p.replace(/\//g, '-') === d.date);
        const cls = isPast ? 'cal-card past-booked' : (totalAvail <= 0 ? 'cal-card full' : 'cal-card available');
        grid.innerHTML += `<div class="${cls}" ${(!isPast && totalAvail > 0) ? `onclick="toggleDate('${d.date}', this)"` : ''}><div class="cal-day">${d.dayName}</div><div class="cal-date">${d.date.replace(/-/g, '/').substring(5)}</div>${privRel > 0 ? `<div class="private-slot-inline">اختصاصی (${privRel})</div>` : ''}<div class="cal-cap">${isPast ? 'رزرو شما ✅' : (totalAvail <= 0 ? 'تکمیل ❌' : `${totalAvail} نفر ظرفیت`)}</div></div>`;
    });
    updatePricing();
}

function toggleDate(dateStr, el) {
    el.classList.toggle('selected');
    AppState.selectedNewDates = AppState.selectedNewDates.includes(dateStr) ? AppState.selectedNewDates.filter(d => d !== dateStr) : [...AppState.selectedNewDates, dateStr];
    updatePricing();
}

function updatePricing() {
    const isStudentPlanMember = (AppState.activePansion?.plan_type === 'student_plan');
    const pastInWin = AppState.globalUserPastReservations.filter(p => AppState.window14Dates.some(w => w.date === p.replace(/\//g, '-'))).length;
    const newCount = AppState.selectedNewDates.length;
    const totalD = pastInWin + newCount;
    const rate = totalD > 0 ? (isStudentPlanMember ? 180 : (AppState.pricingTiers[totalD] || 180)) : 0;

    let seatsTotal = 0;
    let cipDays = 0;
    AppState.selectedNewDates.forEach(dt => {
        if (AppState.privateCipSlotPriceMap[dt] !== undefined) { seatsTotal += AppState.privateCipSlotPriceMap[dt]; cipDays += 1; }
        else seatsTotal += rate * 1000;
    });

    const isFirstEver = AppState.globalUserPastReservations.length === 0;
    if (isFirstEver && newCount > 0) seatsTotal -= 50000;
    if (isFirstEver && AppState.currentUser?.invited_by && newCount > 0) seatsTotal -= 20000;
    if (AppState.currentPromoData && seatsTotal > 0) seatsTotal -= AppState.currentPromoData.discount_type === 'percent' ? seatsTotal * (AppState.currentPromoData.discount_value / 100) : AppState.currentPromoData.discount_value;

    seatsTotal = Math.max(0, seatsTotal);
    AppState.calculatedSeatPricePerDay = newCount > 0 ? Math.round(seatsTotal / newCount) : 0;
    AppState.calculatedNetBill = seatsTotal;

    const wBal = Number(AppState.currentUser?.wallet_balance || 0);
    const buffetDebt = wBal < 0 ? Math.abs(wBal) : 0;
    const creditUsed = wBal > 0 ? Math.min(wBal, seatsTotal) : 0;
    AppState.finalAmountToPay = Math.max(0, seatsTotal + buffetDebt - creditUsed);

    document.getElementById('newDaysCountTxt').innerText = `${newCount} روز`;
    document.getElementById('pastDaysCountTxt').innerText = `${pastInWin} روز`;
    document.getElementById('rateAppliedTxt').innerText = cipDays > 0 ? `CIP + ${rate}k` : `${rate} هزار تومان`;
    document.getElementById('netBillTxt').innerText = `${seatsTotal.toLocaleString()} تومان`;
    document.getElementById('finalPriceTxt').innerText = AppState.finalAmountToPay.toLocaleString();
    document.getElementById('paymentInfoBox').style.display = AppState.finalAmountToPay > 0 ? 'block' : 'none';
    validateSubmitButton();
}

async function applyDiscount() {
    const code = document.getElementById('discountCode').value.trim().toUpperCase();
    if (!code || !AppState.selectedNewDates.length) return;
    const { data } = await supabaseClient.from('promos_codes').select('*').eq('code', code).eq('is_active', true).single();
    if (!data) return alert('کد تخفیف نامعتبر است.');
    AppState.currentPromoData = data;
    updatePricing();
}

async function handleFileSelect(e) {
    const file = e.target.files[0];
    if (!file) return;
    AppState.base64Image = await compressImageToBase64(file);
    document.getElementById('uploadText').innerText = '✅ فیش پرداختی ضمیمه شد';
    validateSubmitButton();
}

function validateSubmitButton() {
    const rules = document.getElementById('rulesCheckbox')?.checked ?? true;
    const hasRec = AppState.finalAmountToPay === 0 || Boolean(AppState.base64Image);
    document.getElementById('btnSubmitBooking').disabled = !(AppState.selectedNewDates.length > 0 && rules && hasRec);
}

async function submitBooking() {
    setLoading(true, 'در حال ثبت رزرو...');
    try {
        const u = AppState.currentUser;
        const wBal = Number(u.wallet_balance || 0);
        const buffetDebt = wBal < 0 ? Math.abs(wBal) : 0;
        const creditUsed = wBal > 0 ? Math.min(wBal, AppState.calculatedNetBill) : 0;

        await supabaseClient.rpc('book_daily_atomic', {
            p_phone: u.phone_number,
            p_dates: AppState.selectedNewDates,
            p_seat_price_per_day: AppState.calculatedSeatPricePerDay,
            p_net_bill: AppState.calculatedNetBill,
            p_needs_locker: false,
            p_locker_dates: [],
            p_locker_cost: 0,
            p_receipt_base64: AppState.finalAmountToPay > 0 ? AppState.base64Image : null
        });

        sendBaleReport('📅 رزرو جدید روزانه', [
            `👤 نام: ${u.full_name}`, `📱 موبایل: ${u.phone_number}`,
            `📆 روزها: ${AppState.selectedNewDates.join(' ، ')}`,
            `💵 مبلغ پایه: ${AppState.calculatedNetBill.toLocaleString()} تومان`,
            `🍽️ بدهی بوفه: +${buffetDebt.toLocaleString()} تومان`,
            `💳 اعتبار کیف پول: -${creditUsed.toLocaleString()} تومان`,
            `💰 پرداختی: ${AppState.finalAmountToPay.toLocaleString()} تومان`
        ], AppState.finalAmountToPay > 0 ? AppState.base64Image : '');
        setLoading(false);
        alert('🎉 رزرو با موفقیت انجام شد.');
        window.location.reload();
    } catch (e) { setLoading(false); alert(e.message || 'خطا در ثبت رزرو.'); }
}
