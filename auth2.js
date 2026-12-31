// ==========================================
// 🔐 توابع احراز هویت (متصل به Supabase Auth)
// ==========================================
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
    setLoading(true, 'در حال بررسی شماره...');

    try {
        const { data, error } = await supabaseClient.rpc('check_user_status', { p_phone: phone });
        setLoading(false);

        if (error) {
            console.error('Supabase Error:', error);
            return alert('ارتباط با سرور برقرار نشد. لطفاً وضعیت اینترنت یا VPN خود را بررسی کنید.');
        }

        if (!data || data.length === 0) {
            goToAuthStep('view-register', 'تکمیل اطلاعات پرونده', 'جهت صدور دسترسی، فرم زیر را تکمیل نمایید');
            return;
        }

        const user = data[0];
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
        setLoading(false);
        alert('خطای اتصال به اینترنت یا سرور');
    }
}

async function submitSetPassword() {
    const phone = document.getElementById('recovPhoneStore').value;
    const pass = document.getElementById('setNewPass').value.trim();
    const secQ = document.getElementById('setSecQ').value;
    const secA = document.getElementById('setSecA').value.trim();

    if (!pass || pass.length < 6 || !secQ || !secA) return alert('لطفاً تمام فیلدها را به درستی تکمیل کنید.');

    setLoading(true, 'در حال ثبت رمز عبور...');
    try {
        const { error: authError } = await supabaseClient.auth.signUp({
            email: `${phone}@rahino.ir`,
            password: pass
        });
        if (authError) throw authError;

        const { data: existingUser } = await supabaseClient.from('users').select('referral_code').eq('phone_number', phone).single();
        const refCode = (existingUser && existingUser.referral_code) ? existingUser.referral_code : generateReferralCode();

        const { error: dbError } = await supabaseClient.from('users')
            .update({
                password: pass,
                security_question: secQ,
                security_answer: secA,
                referral_code: refCode
            })
            .eq('phone_number', phone);
        if (dbError) throw dbError;

        setLoading(false);
        localStorage.setItem('rahino_user_phone', phone);
        alert('رمز عبور با موفقیت ثبت شد.');
        window.location.reload();
    } catch (e) {
        setLoading(false);
        alert('خطا در ثبت اطلاعات.');
    }
}

async function submitRegistration() {
    const phone = toEngDigits(document.getElementById('inpPhone').value.trim());
    const gradeVal = document.getElementById('regGrade').value === '' ? null : document.getElementById('regGrade').value;
    const secQVal = document.getElementById('regSecQ').value === '' ? null : document.getElementById('regSecQ').value;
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

    setLoading(true, 'در حال ثبت‌نام...');
    try {
        const { error: authError } = await supabaseClient.auth.signUp({
            email: `${phone}@rahino.ir`,
            password: pass
        });
        if (authError) throw authError;

        const { error: dbError } = await supabaseClient.from('users')
            .update(userData)
            .eq('phone_number', phone);
        if (dbError) throw dbError;

        await supabaseClient.auth.signOut();

        sendBaleReport('🆕 ثبت‌نام کاربر جدید', [
            `👤 نام: ${userData.full_name}`,
            `📱 موبایل: ${phone}`,
            `🎓 پایه: ${userData.grade} | رشته: ${userData.major}`,
            `🏫 مدرسه: ${userData.school_name}`,
            `🎁 کد معرف واردشده: ${userData.invited_by || 'ندارد'}`,
            `🔑 کد معرف صادرشده: ${userData.referral_code}`,
            '⏳ وضعیت: در انتظار تایید مدیریت'
        ]);

        document.getElementById('regDoneName').innerText = userData.full_name;
        document.getElementById('regDonePhone').innerText = phone;
        document.getElementById('regDonePass').innerText = pass;
        document.getElementById('regDoneSecQ').innerText = userData.security_question;
        document.getElementById('regDoneSecA').innerText = userData.security_answer;

        setLoading(false);
        goToAuthStep('registerSuccessCard', 'ثبت‌نام تکمیل شد', 'از این صفحه اسکرین‌شات بگیرید');
    } catch (e) {
        setLoading(false);
        alert('خطا در ثبت‌نام.');
    }
}

async function submitLogin() {
    const phone = toEngDigits(document.getElementById('inpPhone').value.trim());
    const pass = document.getElementById('inpLoginPass').value.trim();
    if (!pass || pass.length < 6) return alert('رمز عبور باید حداقل ۶ کاراکتر باشد.');

    setLoading(true, 'در حال ورود...');
    try {
        const { error: authError } = await supabaseClient.auth.signInWithPassword({
            email: `${phone}@rahino.ir`,
            password: pass
        });

        if (authError) {
            const { data: isOldUser } = await supabaseClient.rpc('verify_old_password', { p_phone: phone, p_pass: pass });
            if (isOldUser) {
                const { error: signUpError } = await supabaseClient.auth.signUp({
                    email: `${phone}@rahino.ir`,
                    password: pass
                });
                if (signUpError) {
                    setLoading(false);
                    return alert('خطا در همگام‌سازی حساب کاربری.');
                }
            } else {
                setLoading(false);
                return alert('رمز عبور اشتباه است.');
            }
        }

        const { data: userData } = await supabaseClient.from('users').select('status').eq('phone_number', phone).single();
        if (userData && userData.status !== 'active') {
            await supabaseClient.auth.signOut();
            setLoading(false);
            return alert('حساب شما در انتظار تایید است یا مسدود شده است.');
        }

        localStorage.setItem('rahino_user_phone', phone);
        window.location.reload();
    } catch (e) {
        setLoading(false);
        alert('خطا در ارتباط با دیتابیس');
    }
}

async function submitRecovery() {
    const phone = document.getElementById('recovPhoneStore').value;
    const answer = document.getElementById('inpRecoveryAns').value.trim();
    const newPass = document.getElementById('inpRecoveryNewPass').value.trim();
    if (!phone || !answer || newPass.length < 6) return alert('اطلاعات ناقص است.');

    setLoading(true, 'در حال بازیابی رمز...');
    try {
        const { data, error: fetchError } = await supabaseClient.from('users').select('security_answer').eq('phone_number', phone).single();
        if (fetchError || !data || data.security_answer.trim() !== answer.trim()) {
            setLoading(false);
            return alert('پاسخ سوال امنیتی اشتباه است.');
        }
        const { error: updateError } = await supabaseClient.from('users').update({ password: newPass }).eq('phone_number', phone);
        setLoading(false);
        if (!updateError) {
            alert('✅ رمز تغییر کرد. لطفاً با رمز جدید وارد شوید.');
            document.getElementById('inpLoginPass').value = '';
            goToAuthStep('view-login', 'ورود به حساب کاربری', 'لطفاً رمز عبور خود را وارد کنید');
        } else {
            alert('خطا در تغییر رمز عبور.');
        }
    } catch (e) {
        setLoading(false);
        alert('خطا در ارتباط با دیتابیس');
    }
}

function logout() {
    if (confirm('آیا از حساب کاربری خود خارج می‌شوید؟')) {
        localStorage.removeItem('rahino_user_phone');
        window.location.reload();
    }
}
