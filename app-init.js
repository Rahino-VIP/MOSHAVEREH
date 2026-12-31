// ==========================================
// 🚀 نقطه شروع برنامه
// ==========================================
window.onload = async function () {
    const userPhone = localStorage.getItem('rahino_user_phone');
    if (!userPhone) {
        setLoading(false);
        toggleAppLayout(false);
    } else {
        toggleAppLayout(true);
        await loadRealDashboardData(userPhone);
    }
};
