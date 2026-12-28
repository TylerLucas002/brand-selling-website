document.addEventListener('DOMContentLoaded', () => {
    initMobileMenu();
    initTouchSwipe();
});

// --- 1. Xử lý Menu Mobile (Hamburger) ---
function initMobileMenu() {
    function openMenu() {
        const mobileMenu = document.getElementById('mobile-menu-drawer');
        const backdrop = document.getElementById('mobile-menu-backdrop');
        if (!mobileMenu) return;
        mobileMenu.classList.remove('translate-x-full'); // Trượt vào
        if (backdrop) {
            backdrop.classList.remove('hidden');
            setTimeout(() => {
                backdrop.classList.remove('opacity-0');
            }, 10);
        }
        document.body.style.overflow = 'hidden'; // Khóa cuộn trang chính
    }

    function closeMenu() {
        const mobileMenu = document.getElementById('mobile-menu-drawer');
        const backdrop = document.getElementById('mobile-menu-backdrop');
        if (!mobileMenu) return;
        mobileMenu.classList.add('translate-x-full'); // Trượt ra
        if (backdrop) {
            backdrop.classList.add('opacity-0');
            setTimeout(() => {
                backdrop.classList.add('hidden');
            }, 300);
        }
        document.body.style.overflow = ''; // Mở khóa cuộn
    }

    // Dùng event delegation để hỗ trợ mở/đóng menu trên toàn bộ các trang (kể cả menu tiêm động)
    document.addEventListener('click', (e) => {
        if (e.target.closest('#mobile-menu-btn')) {
            e.preventDefault();
            openMenu();
        } else if (e.target.closest('#close-mobile-menu') || e.target.closest('#mobile-menu-backdrop')) {
            e.preventDefault();
            closeMenu();
        }
    });
}

// --- 2. Xử lý Vuốt (Swipe) cho Slider Sản phẩm ---
function initTouchSwipe() {
    // Tìm tất cả các container có class product-scroll hoặc id scrollContainer
    const sliders = document.querySelectorAll('.product-scroll, #scrollContainer, #recommendationGrid');

    sliders.forEach(slider => {
        let isDown = false;
        let startX;
        let scrollLeft;

        // Touch events (Mobile)
        slider.addEventListener('touchstart', (e) => {
            isDown = true;
            startX = e.touches[0].pageX - slider.offsetLeft;
            scrollLeft = slider.scrollLeft;
        }, { passive: true });

        slider.addEventListener('touchend', () => {
            isDown = false;
        });

        slider.addEventListener('touchmove', (e) => {
            if (!isDown) return;
            const x = e.touches[0].pageX - slider.offsetLeft;
            const walk = (x - startX) * 1.5; // Tốc độ vuốt
            slider.scrollLeft = scrollLeft - walk;
        }, { passive: true });
    });
}