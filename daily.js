// ==========================================
// 📅 رزرو روزانه (اتمیک + نرخ ثابت ۱۸۰k دانش‌آموزی + نرخ CIP + تسویه کیف پول)
// ==========================================
function normalizePricingTiers(raw) {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object') return null;
    const out = {};
    Object.keys(parsed).forEach(k => {
        const dayKey = parseInt(k, 10);
        const val = Number(parsed[k]);
        if (!Number.isNaN(dayKey) && !Number.isNaN(val)) out[dayKey] = val;
    });
    return Object.keys(out).length ? out : null;
}

async function initializeBookingEngine() {
    AppState.window14Dates = [];
    for (let i = 0; i < 14; i++) {
        const d = new Date(); d.setDate(d.getDate() + i);
        const parts = new Intl.DateTimeFormat('fa-IR', { weekday: 'long' }).formatToParts(d);
        AppState.window14Dates.push({
            date: getShamsiDateSafe(d),
            miladi: d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tehran' }),
            dayName: parts.find(p => p.type === 'weekday').value
        });
    }

    const justDates = AppState.window14Dates.map(d => d.date);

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
                        if (normalized) AppState.pricingTiers = normalized;
                    } catch (e) {}
                } else {
                    const num = Number(s.value);
                    if (!Number.isNaN(num)) AppState.panSettings[s.key] = num;
                }
            });
        }

        AppState.dailyCapacities = {};
        (capRes.data || []).forEach(d => { AppState.dailyCapacities[d.target_date] = d; });

        AppState.releasedSlotsPublicCount = {};
        AppState.releasedSlotsPrivateForMe = {};
        AppState.privateCipSlotPriceMap = {};

        (relRes.data || []).forEach(slot => {
            if (slot.release_type === 'public') {
                AppState.releasedSlotsPublicCount[slot.target_date] = (AppState.releasedSlotsPublicCount[slot.target_date] || 0) + 1;
            } else if (slot.release_type === 'private' && slot.target_friend_phone === AppState.currentUser.phone_number) {
                AppState.releasedSlotsPrivateForMe[slot.target_date] = (AppState.releasedSlotsPrivateForMe[slot.target_date] || 0) + 1;
                if ((slot.owner_plan_type || '').toLowerCase() === 'cip') {
                    const cipRate = slot.custom_price ? Number(slot.custom_price) : (AppState.panSettings.cip_daily_price || 350000);
                    AppState.privateCipSlotPriceMap[slot.target_date] = cipRate;
                }
            }
        });

        AppState.lockerUsedCounts = {};
        (lockRes.data || []).forEach(l => {
            AppState.lockerUsedCounts[l.target_date] = (AppState.lockerUsedCounts[l.target_date] || 0) + 1;
        });
    } catch (e) {
        console.error('خطا در دریافت ظرفیت‌ها', e);
    }

    renderCalendar();
}

function renderCalendar() {
    const grid = document.getElementById('calendarGrid');
    grid.innerHTML = '';
    AppState.selectedNewDates = [];

    AppState.window14Dates.forEach(d => {
        const baseCap = AppState.dailyCapacities[d.date] ? AppState.dailyCapacities[d.date].available_capacity : AppState.panSettings.base_daily_capacity;
        const pubRel = AppState.releasedSlotsPublicCount[d.date] || 0;
        const privRel = AppState.releasedSlotsPrivateForMe[d.date] || 0;
        const totalAvailable = baseCap + pubRel + privRel;
        const isPastBooked = AppState.globalUserPastReservations.some(past => past.replace(/\//g, '-') === d.date);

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
            if (privRel > 0) privateLine = `<div class="private-slot-inline">اختصاصی (${privRel})</div>`;
        }

        const displayDateStr = d.date.replace(/-/g, '/').substring(5);
        grid.innerHTML += `<div class="${cardClass}" ${onclickEvent}><div class="cal-day">${d.dayName}</div><div class="cal-date">${displayDateStr}</div>${privateLine}<div class="cal-cap">${statusText}</div></div>`;
    });
    updatePricing();
}

function toggleDate(dateStr, element) {
    if (element.classList.contains('selected')) {
        element.classList.remove('selected');
        AppState.selectedNewDates = AppState.selectedNewDates.filter(d => d !== dateStr);
    } else {
        element.classList.add('selected');
        AppState.selectedNewDates.push(dateStr);
    }
    updatePricing();
}

function getContiguousDateRange(selectedDates) {
    if (!selectedDates || selectedDates.length === 0) return [];
    const indices = selectedDates
        .map(dt => AppState.window14Dates.findIndex(w => w.date === dt))
        .filter(i => i >= 0);
    if (!indices.length) return [];
    const minIdx = Math.min(...indices);
    const maxIdx = Math.max(...indices);
    const range = [];
    for (let i = minIdx; i <= maxIdx; i++) range.push(AppState.window14Dates[i].date);
    return range;
}

function updatePricing() {
    const isStudentPlanMember = Boolean(
        AppState.activePansion &&
        (AppState.activePansion.plan_type === 'student_plan' || AppState.activePansion.service_type === 'student_plan')
    );

    const activeBookedDaysInWindow = AppState.globalUserPastReservations.filter(pastDate =>
        AppState.window14Dates.some(w => w.date === pastDate.replace(/\//g, '-'))
    ).length;

    const newSelectedDays = AppState.selectedNewDates.length;
    const totalD = activeBookedDaysInWindow + newSelectedDays;

    const applicableRate = totalD > 0
        ? (isStudentPlanMember ? 180 : (AppState.pricingTiers[totalD] || AppState.pricingTiers[7] || 180))
        : 0;

    let seatsTotal = 0;
    let cipDaysCount = 0;
    AppState.selectedNewDates.forEach(dt => {
        if (AppState.privateCipSlotPriceMap[dt] !== undefined) {
            seatsTotal += Number(AppState.privateCipSlotPriceMap[dt]);
            cipDaysCount += 1;
        } else {
            seatsTotal += applicableRate * 1000;
        }
    });

    let discountMsg = '';
    if (cipDaysCount > 0) discountMsg += `👑 نرخ دعوت اختصاصی CIP برای ${cipDaysCount} روز اعمال شد.<br>`;
    if (isStudentPlanMember && newSelectedDays > 0) discountMsg += `🎓 نرخ ثابت طرح دانش‌آموزی (۱۸۰ هزار تومان / روز) اعمال شد.<br>`;

    const isFirstEverDaily = AppState.globalUserPastReservations.length === 0;
    if (isFirstEverDaily && newSelectedDays > 0) {
        seatsTotal -= 50000;
        discountMsg += '۵۰,۰۰۰ تومان هدیه اولین رزرو اعمال شد.<br>';
    } else if (!isStudentPlanMember && activeBookedDaysInWindow > 0 && newSelectedDays > 0) {
        discountMsg += `روزهای عادی با نرخ پلکانی (${applicableRate} هزار تومان) محاسبه شد.<br>`;
    }

    if (isFirstEverDaily && AppState.currentUser?.invited_by && newSelectedDays > 0) {
        seatsTotal -= 20000;
        discountMsg += '۲۰,۰۰۰ تومان هدیه کد معرف کسر شد.<br>';
    }

    if (AppState.currentPromoData && seatsTotal > 0) {
        const promoDisc = AppState.currentPromoData.discount_type === 'percent'
            ? seatsTotal * (AppState.currentPromoData.discount_value / 100)
            : AppState.currentPromoData.discount_value;
        seatsTotal -= promoDisc;
        discountMsg += 'کد تخفیف اعمال شد.<br>';
    }

    seatsTotal = Math.max(0, seatsTotal);
    AppState.calculatedSeatPricePerDay = newSelectedDays > 0 ? Math.round(seatsTotal / newSelectedDays) : 0;

    // کمد فعلاً مخفی است و هزینه‌اش صفر محاسبه می‌شود
    AppState.calculatedLockerDates = [];
    AppState.calculatedLockerCost = 0;

    AppState.calculatedNetBill = seatsTotal;
    const wBal = Number(AppState.currentUser?.wallet_balance || 0);
    const wLabel = document.getElementById('walletAdjLabel');
    const wVal = document.getElementById('walletAdjVal');

    if (wBal < 0) {
        const debt = Math.abs(wBal);
        AppState.finalAmountToPay = AppState.calculatedNetBill + debt;
        if (wLabel) wLabel.innerText = 'بدهی کیف پول (بوفه):';
        if (wVal) { wVal.style.color = 'var(--danger)'; wVal.innerText = `+ ${debt.toLocaleString()} تومان`; }
    } else if (wBal > 0) {
        const used = Math.min(wBal, AppState.calculatedNetBill);
        AppState.finalAmountToPay = AppState.calculatedNetBill - used;
        if (wLabel) wLabel.innerText = 'کسر خودکار از کیف پول:';
        if (wVal) { wVal.style.color = 'var(--success)'; wVal.innerText = `- ${used.toLocaleString()} تومان`; }
    } else {
        AppState.finalAmountToPay = AppState.calculatedNetBill;
        if (wLabel) wLabel.innerText = 'موجودی کیف پول:';
        if (wVal) { wVal.style.color = 'var(--text-muted)'; wVal.innerText = '۰ تومان'; }
    }

    const payBox = document.getElementById('paymentInfoBox');
    if (payBox) payBox.style.display = AppState.finalAmountToPay > 0 ? 'block' : 'none';

    document.getElementById('newDaysCountTxt').innerText = `${newSelectedDays} روز`;
    document.getElementById('pastDaysCountTxt').innerText = `${activeBookedDaysInWindow} روز`;
    document.getElementById('rateAppliedTxt').innerText = cipDaysCount > 0 ? `CIP + ${applicableRate}k` : `${applicableRate} هزار تومان`;
    if (document.getElementById('netBillTxt')) document.getElementById('netBillTxt').innerText = `${AppState.calculatedNetBill.toLocaleString()} تومان`;
    document.getElementById('finalPriceTxt').innerText = AppState.finalAmountToPay.toLocaleString();
    if (document.getElementById('discountNotice')) document.getElementById('discountNotice').innerHTML = discountMsg;

    validateSubmitButton();
}

async function applyDiscount() {
    const code = document.getElementById('discountCode').value.trim().toUpperCase();
    if (!code) return;
    if (AppState.selectedNewDates.length === 0) return alert('ابتدا روزهای مورد نظر خود را از تقویم انتخاب کنید.');

    setLoading(true, 'بررسی کد تخفیف...');
    try {
        const { data: promo, error } = await supabaseClient.from('promos_codes')
            .select('*')
            .eq('code', code)
            .eq('is_active', true)
            .single();
        setLoading(false);

        if (error || !promo) return alert('کد تخفیف نامعتبر است یا منقضی شده.');
        if (promo.target_service !== 'all' && promo.target_service !== 'daily') return alert('این کد برای خدمات روزانه معتبر نیست.');
        if (promo.max_uses && promo.used_count >= promo.max_uses) return alert('ظرفیت استفاده از این کد به پایان رسیده است.');

        AppState.currentPromoData = promo;
        updatePricing();
    } catch (e) {
        setLoading(false);
        alert('خطا در ارتباط با سرور.');
    }
}

async function handleFileSelect(event) {
    const file = event.target.files[0];
    if (!file) return;
    document.getElementById('uploadText').innerText = '⏳ در حال فشرده‌سازی و بهینه‌سازی...';
    AppState.base64Image = await compressImageToBase64(file);
    document.getElementById('uploadText').innerText = '✅ فیش پرداختی ضمیمه شد';
    document.getElementById('uploadBox').style.borderColor = 'var(--success)';
    document.getElementById('uploadBox').style.background = 'rgba(16, 185, 129, 0.05)';
    validateSubmitButton();
}

function validateSubmitButton() {
    const btn = document.getElementById('btnSubmitBooking');
    const isRulesChecked = document.getElementById('rulesCheckbox') ? document.getElementById('rulesCheckbox').checked : true;
    let isValid = AppState.selectedNewDates.length > 0 && isRulesChecked;
    if (AppState.finalAmountToPay > 0) isValid = isValid && AppState.base64Image !== '';
    btn.disabled = !isValid;
}

async function submitBooking() {
    setLoading(true, 'در حال ثبت رزرو...');
    try {
        const u = AppState.currentUser;
        const wBal = Number(u.wallet_balance || 0);
        const buffetDebt = wBal < 0 ? Math.abs(wBal) : 0;
        const creditUsed = wBal > 0 ? Math.min(wBal, AppState.calculatedNetBill) : 0;
        const dbSelectedDates = AppState.selectedNewDates.map(d => d.replace(/\//g, '-'));

        const { error } = await supabaseClient.rpc('book_daily_atomic', {
            p_phone: u.phone_number,
            p_dates: dbSelectedDates,
            p_seat_price_per_day: AppState.calculatedSeatPricePerDay,
            p_net_bill: AppState.calculatedNetBill,
            p_needs_locker: false,
            p_locker_dates: [],
            p_locker_cost: 0,
            p_receipt_base64: AppState.finalAmountToPay > 0 ? AppState.base64Image : null
        });
        if (error) throw error;

        const isFirstEverDaily = AppState.globalUserPastReservations.length === 0;
        if (isFirstEverDaily && u.invited_by) {
            await rewardReferrer(u.invited_by, 50000, `یکی از دوستان شما با کد معرف شما اولین رزرو روزانه خود را ثبت کرد. مبلغ ۵۰,۰۰۰ تومان به کیف پول شما اضافه شد!`);
        }

        if (AppState.currentPromoData) {
            await supabaseClient.from('promos_codes').update({ used_count: AppState.currentPromoData.used_count + 1 }).eq('id', AppState.currentPromoData.id);
        }

        sendBaleReport('🚨 رزرو جدید روزانه 🚨', [
            `👤 نام: ${u.full_name}`,
            `📱 موبایل: ${u.phone_number}`,
            `📅 روزها: ${AppState.selectedNewDates.join(' ، ')}`,
            `💵 هزینه خالص رزرو: ${AppState.calculatedNetBill.toLocaleString()} تومان`,
            `🍽️ بدهی بوفه (تسویه اجباری): +${buffetDebt.toLocaleString()} تومان`,
            `💳 کسر از اعتبار کیف پول: -${creditUsed.toLocaleString()} تومان`,
            `💰 پرداختی نهایی: ${AppState.finalAmountToPay.toLocaleString()} تومان`
        ], AppState.finalAmountToPay > 0 ? AppState.base64Image : '');

        setLoading(false);
        alert('🎉 رزرو با موفقیت انجام شد.\n⏰ ما از ۷ صبح تا ۱۰ شب هستیم.');
        window.location.reload();
    } catch (e) {
        setLoading(false);
        alert(e.message || 'خطا در ثبت رزرو. لطفاً دوباره تلاش کنید.');
        await initializeBookingEngine();
    }
}
