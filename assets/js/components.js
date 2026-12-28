// ==========================================
// 1. PATH RESOLVER & GLOBAL STATE
// ==========================================
const isRoot = !window.location.pathname.includes('/pages/');
const root = isRoot ? './' : '../../';
const pages = isRoot ? 'pages/' : '../';

// ==========================================
// 2. STORAGE INTERCEPTOR & CLOUD SYNC
// ==========================================
const _origSetItem = localStorage.setItem.bind(localStorage);
const _origRemoveItem = localStorage.removeItem.bind(localStorage);
let _isSyncingFromServer = false;
let _syncTimeout = null;

// Tự động đồng bộ giỏ hàng và danh sách yêu thích lên MongoDB khi có thay đổi
function _scheduleServerSync() {
    if (_isSyncingFromServer) return;
    clearTimeout(_syncTimeout);
    _syncTimeout = setTimeout(() => {
        if (window.syncUserDataToServer) {
            window.syncUserDataToServer();
        }
    }, 400);
}

// Bắt sự kiện thay đổi dữ liệu giỏ hàng hoặc yêu thích trong localStorage
localStorage.setItem = function (key, val) {
    _origSetItem(key, val);
    if (key === 'nike_cart' || key === 'nike_favorites') {
        window.updateHeaderCounts && window.updateHeaderCounts();
        _scheduleServerSync();
    }
};

localStorage.removeItem = function (key) {
    _origRemoveItem(key);
    if (key === 'nike_cart' || key === 'nike_favorites') {
        window.updateHeaderCounts && window.updateHeaderCounts();
        _scheduleServerSync();
    }
};

// Cập nhật số lượng trên các badge giỏ hàng và yêu thích
window.updateHeaderCounts = function () {
    let cart = [];
    let favs = [];
    try { cart = JSON.parse(localStorage.getItem('nike_cart')) || []; } catch (e) { }
    try { favs = JSON.parse(localStorage.getItem('nike_favorites')) || []; } catch (e) { }

    const totalCart = cart.reduce((sum, item) => sum + (parseInt(item.quantity) || 1), 0);
    const totalFav = favs.length;

    document.querySelectorAll('#navCartCount').forEach(el => {
        el.textContent = totalCart;
        el.classList.toggle('opacity-0', totalCart === 0);
        el.classList.toggle('opacity-100', totalCart > 0);
    });

    document.querySelectorAll('#navFavCount').forEach(el => {
        el.textContent = totalFav;
        el.classList.toggle('opacity-0', totalFav === 0);
        el.classList.toggle('opacity-100', totalFav > 0);
    });
};

// Gửi dữ liệu giỏ hàng + yêu thích hiện tại lên server
window.syncUserDataToServer = async function () {
    let user = null;
    try { user = JSON.parse(localStorage.getItem('user')); } catch (e) { }
    if (!user || !user.id) return;

    let cart = [];
    let favorites = [];
    try { cart = JSON.parse(localStorage.getItem('nike_cart')) || []; } catch (e) { }
    try { favorites = JSON.parse(localStorage.getItem('nike_favorites')) || []; } catch (e) { }

    try {
        await fetch(`http://localhost:5000/api/v1/users/${user.id}/data`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ cart, favorites })
        });
    } catch (err) {
        console.warn('Không thể đồng bộ dữ liệu lên máy chủ:', err);
    }
};

// Lấy dữ liệu mới nhất từ server khi mở trang (nếu đã đăng nhập)
window.fetchUserDataFromServer = async function () {
    let user = null;
    try { user = JSON.parse(localStorage.getItem('user')); } catch (e) { }
    if (!user || !user.id) return;

    try {
        const res = await fetch(`http://localhost:5000/api/v1/users/${user.id}/data`);
        if (!res.ok) return;
        const data = await res.json();

        const serverCart = Array.isArray(data.cart) ? data.cart : [];
        const serverFavs = Array.isArray(data.favorites) ? data.favorites : [];

        let localCart = [];
        let localFavs = [];
        try { localCart = JSON.parse(localStorage.getItem('nike_cart')) || []; } catch (e) { }
        try { localFavs = JSON.parse(localStorage.getItem('nike_favorites')) || []; } catch (e) { }

        // Hợp nhất dữ liệu thông minh
        let finalCart = serverCart;
        let finalFavs = serverFavs;
        let needPushToServer = false;

        if (localCart.length > 0) {
            finalCart = [...serverCart];
            localCart.forEach(localItem => {
                const localId = String(localItem.id || localItem._id);
                const localSize = localItem.size || 'N/A';
                const found = finalCart.find(c => String(c.id || c._id) === localId && (c.size || 'N/A') === localSize);
                if (found) {
                    found.quantity = Math.max(parseInt(found.quantity) || 1, parseInt(localItem.quantity) || 1);
                } else {
                    finalCart.push(localItem);
                    needPushToServer = true;
                }
            });
        }

        if (localFavs.length > 0) {
            finalFavs = [...serverFavs];
            localFavs.forEach(localItem => {
                const localId = String(localItem.id || localItem._id);
                if (!finalFavs.some(f => String(f.id || f._id) === localId)) {
                    finalFavs.push(localItem);
                    needPushToServer = true;
                }
            });
        }

        _isSyncingFromServer = true;
        _origSetItem('nike_cart', JSON.stringify(finalCart));
        _origSetItem('nike_favorites', JSON.stringify(finalFavs));
        _isSyncingFromServer = false;

        window.updateHeaderCounts();
        window.dispatchEvent(new CustomEvent('nike:data-synced', { detail: { cart: finalCart, favorites: finalFavs } }));

        if (needPushToServer) {
            window.syncUserDataToServer();
        }
    } catch (err) {
        console.warn('Lỗi khi tải dữ liệu người dùng từ máy chủ:', err);
    }
};

// Đăng xuất: xóa phiên người dùng và làm sạch giỏ hàng/yêu thích trên trình duyệt
window.logoutUser = function () {
    localStorage.removeItem('user');
    localStorage.removeItem('nike_cart');
    localStorage.removeItem('nike_favorites');
    localStorage.removeItem('nike_selected_product');
    const homeUrl = isRoot ? './index.html' : '../../index.html';
    window.location.href = homeUrl;
};

// Bắt sự kiện click vào nút Đăng xuất (cả trên desktop lẫn mobile)
document.addEventListener('click', (e) => {
    if (e.target.closest('#logoutBtn') || e.target.closest('#mobileLogoutBtn')) {
        e.preventDefault();
        window.logoutUser();
    }
});

// Cập nhật trạng thái hiển thị trong Drawer Menu Mobile
function updateMobileDrawerAuth() {
    const mobileDrawer = document.getElementById('mobile-menu-drawer');
    if (!mobileDrawer) return;

    let user = null;
    try { user = JSON.parse(localStorage.getItem('user')); } catch (e) { }

    let authSection = mobileDrawer.querySelector('#mobileAuthSection');
    if (!authSection) {
        const existingBottom = mobileDrawer.querySelector('.mt-auto');
        if (existingBottom) {
            // Kiểm tra xem đã có div con chứa các nút chưa
            const btnGroup = existingBottom.querySelector('.mt-3, .mt-6, .pt-8');
            if (btnGroup) {
                btnGroup.id = 'mobileAuthSection';
                authSection = btnGroup;
            } else {
                existingBottom.id = 'mobileAuthSection';
                authSection = existingBottom;
            }
        }
    }

    if (authSection) {
        if (user) {
            authSection.innerHTML = `
                <div class="border-t border-gray-100 pt-6">
                    <div class="flex items-center gap-3 mb-4">
                        <div class="w-10 h-10 rounded-full bg-black text-white flex items-center justify-center font-bold text-sm">
                            ${(user.name || 'U').charAt(0).toUpperCase()}
                        </div>
                        <div class="min-w-0">
                            <p class="font-bold text-gray-900 text-sm truncate leading-tight">${user.name}</p>
                            <p class="text-xs text-gray-500 truncate">${user.email}</p>
                        </div>
                    </div>
                    <button id="mobileLogoutBtn" class="w-full bg-gray-100 hover:bg-gray-200 text-gray-900 font-bold py-2.5 px-4 rounded-full text-sm transition-colors text-center">
                        Log Out
                    </button>
                </div>
            `;
        } else {
            authSection.innerHTML = `
                <div class="border-t border-gray-100 pt-6 text-sm text-gray-400">
                    <p>Become a Nike Member for the best products, inspiration and stories in sport.</p>
                    <div class="mt-3 flex gap-3">
                        <button onclick="location.href='${pages}login/register.html'" class="bg-black text-white px-4 py-2.5 rounded-full font-bold flex-1 text-center">Join Us</button>
                        <button onclick="location.href='${pages}login/login.html'" class="border border-gray-300 px-4 py-2.5 rounded-full font-bold flex-1 text-center">Sign In</button>
                    </div>
                </div>
            `;
        }
    }
}

// Tự động tiêm Mobile Menu Drawer nếu trang chưa có (như detail.html, favor.html)
function ensureMobileDrawerExists() {
    if (document.getElementById('mobile-menu-drawer')) return;

    let user = null;
    try { user = JSON.parse(localStorage.getItem('user')); } catch (e) { }

    const authHTML = user
        ? `
        <div class="border-t border-gray-100 pt-6">
            <div class="flex items-center gap-3 mb-4">
                <div class="w-10 h-10 rounded-full bg-black text-white flex items-center justify-center font-bold text-sm">
                    ${(user.name || 'U').charAt(0).toUpperCase()}
                </div>
                <div class="min-w-0">
                    <p class="font-bold text-gray-900 text-sm truncate leading-tight">${user.name}</p>
                    <p class="text-xs text-gray-500 truncate">${user.email}</p>
                </div>
            </div>
            <button id="mobileLogoutBtn" class="w-full bg-gray-100 hover:bg-gray-200 text-gray-900 font-bold py-2.5 px-4 rounded-full text-sm transition-colors text-center">
                Log Out
            </button>
        </div>`
        : `
        <div class="border-t border-gray-100 pt-6 text-sm text-gray-400">
            <p>Become a Nike Member for the best products, inspiration and stories in sport.</p>
            <div class="mt-3 flex gap-3">
                <button onclick="location.href='${pages}login/register.html'" class="bg-black text-white px-4 py-2.5 rounded-full font-bold flex-1 text-center">Join Us</button>
                <button onclick="location.href='${pages}login/login.html'" class="border border-gray-300 px-4 py-2.5 rounded-full font-bold flex-1 text-center">Sign In</button>
            </div>
        </div>`;

    const drawerHTML = `
    <div id="mobile-menu-backdrop" class="fixed inset-0 bg-black/50 z-[150] hidden opacity-0 transition-opacity duration-300 backdrop-blur-sm"></div>
    <div id="mobile-menu-drawer" class="fixed top-0 right-0 h-full w-[85%] max-w-sm bg-white z-[160] transform translate-x-full transition-transform duration-300 ease-in-out shadow-2xl overflow-y-auto">
        <div class="p-6 flex flex-col h-full">
            <div class="flex justify-between items-center mb-8">
                <a href="${root}index.html" class="font-bold text-xl tracking-tighter">NIKE</a>
                <button id="close-mobile-menu" class="p-2 rounded-full hover:bg-gray-100 transition-colors">
                    <svg class="h-6 w-6 text-gray-900" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
                    </svg>
                </button>
            </div>
            <nav class="flex flex-col space-y-6 text-xl font-bold text-gray-900">
                <a href="${root}index.html" class="flex items-center justify-between group hover:text-gray-600">Home</a>
                <a href="${pages}products/products.html" class="flex items-center justify-between group hover:text-gray-600">All Products</a>
                <a href="${pages}products/products.html?category=men" class="flex items-center justify-between group hover:text-gray-600">Men</a>
                <a href="${pages}products/products.html?category=women" class="flex items-center justify-between group hover:text-gray-600">Women</a>
                <a href="${pages}products/products.html?category=kids" class="flex items-center justify-between group hover:text-gray-600">Kids</a>
                <a href="${pages}products/products.html?category=sale" class="flex items-center justify-between text-red-600 group hover:text-red-700">Sale</a>
            </nav>
            <div class="mt-auto pt-6 border-t border-gray-100">
                <div class="flex flex-col space-y-4 text-gray-600 font-medium mb-4">
                    <a href="${pages}cart/cart.html" class="hover:text-black flex items-center gap-3">
                        <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"></path></svg>
                        Bag
                    </a>
                    <a href="${pages}favor/favor.html" class="hover:text-black flex items-center gap-3">
                        <svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"></path></svg>
                        Favorites
                    </a>
                </div>
                <div id="mobileAuthSection">
                    ${authHTML}
                </div>
            </div>
        </div>
    </div>`;

    document.body.insertAdjacentHTML('beforeend', drawerHTML);
}

// ==========================================
// 3. HEADER COMPONENT
// ==========================================
class AppHeader extends HTMLElement {
    connectedCallback() {
        // CSS layout riêng cho header (không phụ thuộc vào bản build Tailwind)
        if (!document.getElementById('app-header-style')) {
            const st = document.createElement('style');
            st.id = 'app-header-style';
            st.textContent = `
                .nk-nav-grid{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;height:4rem;gap:1rem}
                .nk-nav-tabs{display:none;align-items:center;justify-content:center;gap:2rem}
                .nk-nav-right{grid-column:3;display:flex;align-items:center;justify-content:flex-end;gap:.25rem}
                .nk-nav-right > *{flex-shrink:0}
                .nk-account{display:none;align-items:center;height:2.5rem;margin-left:.75rem;padding-left:1rem;border-left:1px solid #e5e7eb;gap:.75rem;flex-shrink:0}
                .nk-burger{display:inline-flex;flex-shrink:0}
                #navFavCount,#navCartCount{position:absolute;top:2px;right:2px;box-shadow:0 0 0 2px #fff}
                @media (min-width:1024px){
                    .nk-nav-tabs{display:flex}
                    .nk-account{display:flex}
                    .nk-burger{display:none}
                }
            `;
            document.head.appendChild(st);
        }
        let user = null;
        try { user = JSON.parse(localStorage.getItem('user')); } catch (e) { }

        const topBarHTML = `
        <div class="bg-black text-white text-xs md:text-sm py-2 px-4">
            <div class="max-w-7xl mx-auto flex items-center justify-between">
                <span class="text-gray-300 hidden sm:inline text-xs font-medium tracking-wide">Nike Member Club</span>
                <span class="mx-auto sm:mx-0 font-medium">Free Shipping & 60-Day Free Returns.</span>
                <div class="hidden sm:flex items-center gap-3 text-xs">
                    ${user
                ? `<span class="text-gray-300">Welcome, <b>${user.name}</b></span>`
                : `<a href="${pages}login/register.html" class="hover:underline font-medium">Join Us</a>
                           <span class="text-gray-500">|</span>
                           <a href="${pages}login/login.html" class="hover:underline font-medium">Sign In</a>`
            }
                </div>
            </div>
        </div>`;

        const accountHTML = user
            ? `<div class="nk-account">
                   <div class="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 transition-colors h-9 px-3.5 rounded-full text-sm font-semibold text-gray-900 cursor-default" title="${user.email}">
                       <svg class="h-4 w-4 text-gray-700 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                           <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"></path>
                       </svg>
                       <span class="whitespace-nowrap font-medium text-gray-900 max-w-[120px] truncate">Hi, ${user.name || 'Member'}</span>
                   </div>
                   <button id="logoutBtn" class="text-xs font-bold text-gray-500 hover:text-black transition-colors whitespace-nowrap" title="Đăng xuất">Logout</button>
               </div>`
            : `<div class="nk-account">
                   <a href="${pages}login/login.html" class="text-sm font-bold text-gray-700 hover:text-black h-9 px-4 inline-flex items-center rounded-full hover:bg-gray-100 transition-colors whitespace-nowrap" title="Đăng nhập">Sign In</a>
               </div>`;

        this.innerHTML = `
        ${topBarHTML}

        <nav class="sticky top-0 z-50 bg-white/90 backdrop-blur-md border-b border-gray-100 shadow-sm transition-all duration-300">
            <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div class="nk-nav-grid">

                    <!-- Logo bên trái -->
                    <div class="flex items-center justify-start">
                        <a href="${root}index.html" class="flex items-center">
                            <img src="${root}assets/images/logo.png" alt="SGD Logo" class="h-9 sm:h-10 w-auto min-w-[36px] object-contain transition-transform hover:scale-105">
                        </a>
                    </div>

                    <!-- Category Tabs ở giữa -->
                    <div class="nk-nav-tabs" id="categoryTabs">
                        <a href="${pages}products/products.html" data-category="all" class="tab text-sm font-semibold transition-colors text-gray-800 hover:text-black py-2">All</a>
                        <a href="${pages}products/products.html?category=men" data-category="men" class="tab text-sm font-semibold transition-colors text-gray-800 hover:text-black py-2">Men</a>
                        <a href="${pages}products/products.html?category=women" data-category="women" class="tab text-sm font-semibold transition-colors text-gray-800 hover:text-black py-2">Women</a>
                        <a href="${pages}products/products.html?category=kids" data-category="kids" class="tab text-sm font-semibold transition-colors text-gray-800 hover:text-black py-2">Kids</a>
                        <a href="${pages}products/products.html?category=sale" data-category="sale" class="tab text-sm font-semibold transition-colors text-red-600 hover:text-red-700 py-2">Sale</a>
                    </div>

                    <!-- Icon bên phải -->
                    <div class="nk-nav-right">
                        <!-- Tìm kiếm -->
                        <button class="search-trigger-btn shrink-0 w-10 h-10 inline-flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-700 hover:text-black transition-colors" title="Tìm kiếm">
                            <svg class="block h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"></path>
                            </svg>
                        </button>

                        <!-- Yêu thích -->
                        <a href="${pages}favor/favor.html" class="relative shrink-0 w-10 h-10 inline-flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-700 hover:text-black transition-colors" title="Yêu thích">
                            <svg class="block h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"></path>
                            </svg>
                            <span id="navFavCount" class="absolute top-0.5 right-0.5 bg-red-500 text-white text-[10px] font-bold rounded-full h-4 min-w-[16px] px-1 flex items-center justify-center opacity-0 transition-opacity pointer-events-none leading-none ring-2 ring-white">0</span>
                        </a>

                        <!-- Giỏ hàng -->
                        <a href="${pages}cart/cart.html" class="relative shrink-0 w-10 h-10 inline-flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-700 hover:text-black transition-colors" title="Giỏ hàng">
                            <svg class="block h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"></path>
                            </svg>
                            <span id="navCartCount" class="absolute top-0.5 right-0.5 bg-black text-white text-[10px] font-bold rounded-full h-4 min-w-[16px] px-1 flex items-center justify-center opacity-0 transition-opacity pointer-events-none leading-none ring-2 ring-white">0</span>
                        </a>

                        <!-- Tài khoản (Desktop) -->
                        ${accountHTML}

                        <!-- Hamburger (Mobile) -->
                        <button id="mobile-menu-btn" class="nk-burger w-10 h-10 items-center justify-center rounded-full hover:bg-gray-100 text-gray-900 focus:outline-none" title="Menu">
                            <svg class="block h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"></path>
                            </svg>
                        </button>
                    </div>
                </div>
            </div>
        </nav>
        `;

        // Khởi tạo các bộ đếm số lượng giỏ hàng/yêu thích
        window.updateHeaderCounts();

        // Khởi tạo mobile menu nếu cần và cập nhật phần đăng nhập mobile
        setTimeout(() => {
            ensureMobileDrawerExists();
            updateMobileDrawerAuth();
        }, 10);

        // Tải dữ liệu giỏ hàng/yêu thích đồng bộ từ đám mây nếu người dùng đã đăng nhập
        if (user && user.id) {
            window.fetchUserDataFromServer();
        }
    }
}

// ==========================================
// 4. FOOTER COMPONENT
// ==========================================
class AppFooter extends HTMLElement {
    connectedCallback() {
        this.innerHTML = `
        <footer class="bg-black text-white py-10 mt-12">
            <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div class="grid grid-cols-1 md:grid-cols-4 gap-8">
                    <div>
                        <h3 class="font-bold text-lg mb-4">Find A Store</h3>
                        <ul class="space-y-2 text-gray-400">
                            <li><a href="#" class="hover:text-white transition-colors duration-200">Become a Member</a></li>
                            <li><a href="#" class="hover:text-white transition-colors duration-200">Sign Up for Email</a></li>
                            <li><a href="#" class="hover:text-white transition-colors duration-200">Student Discounts</a></li>
                        </ul>
                    </div>
                    
                    <div>
                        <h3 class="font-bold text-lg mb-4">Get Help</h3>
                        <ul class="space-y-2 text-gray-400">
                            <li><a href="#" class="hover:text-white transition-colors duration-200">Order Status</a></li>
                            <li><a href="#" class="hover:text-white transition-colors duration-200">Delivery</a></li>
                            <li><a href="#" class="hover:text-white transition-colors duration-200">Returns</a></li>
                            <li><a href="#" class="hover:text-white transition-colors duration-200">Payment Options</a></li>
                        </ul>
                    </div>
                    
                    <div>
                        <h3 class="font-bold text-lg mb-4">About Nike</h3>
                        <ul class="space-y-2 text-gray-400">
                            <li><a href="#" class="hover:text-white transition-colors duration-200">News</a></li>
                            <li><a href="#" class="hover:text-white transition-colors duration-200">Careers</a></li>
                            <li><a href="#" class="hover:text-white transition-colors duration-200">Investors</a></li>
                            <li><a href="#" class="hover:text-white transition-colors duration-200">Sustainability</a></li>
                        </ul>
                    </div>
                    
                    <div>
                        <h3 class="font-bold text-lg mb-4">Follow Us</h3>
                        <div class="flex space-x-4">
                            <a href="#" class="hover:text-white transition-colors duration-200">
                                <svg class="h-6 w-6" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                    <path fill-rule="evenodd" d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" clip-rule="evenodd" />
                                </svg>
                            </a>
                        </div>
                    </div>
                </div>
                
                <div class="mt-10 pt-6 border-t border-gray-800 text-center text-gray-400 text-sm">
                    <p>© 2023 Nike, Inc. All Rights Reserved</p>
                    <div class="mt-2">
                        <a href="#" class="hover:text-white mx-2 transition-colors duration-200">Guides</a>
                        <a href="#" class="hover:text-white mx-2 transition-colors duration-200">Terms of Sale</a>
                        <a href="#" class="hover:text-white mx-2 transition-colors duration-200">Terms of Use</a>
                        <a href="#" class="hover:text-white mx-2 transition-colors duration-200">Privacy Policy</a>
                    </div>
                </div>
            </div>
        </footer>
        `;
    }
}

// Đăng ký Custom Elements
customElements.define('app-header', AppHeader);
customElements.define('app-footer', AppFooter);