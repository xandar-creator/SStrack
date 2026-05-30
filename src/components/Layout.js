import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogOut, LayoutDashboard, Package, ShoppingCart, AlertTriangle, Menu, X, History, ShieldCheck, MessageSquare, User, Sun, Moon, ChevronDown, Volume2, VolumeX } from 'lucide-react';
import { cn } from '../lib/utils';
import NotificationBell from './NotificationBell';
import { useAuth } from '../contexts/AuthContext';
import { apiFetch } from '../lib/api';

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(true);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = React.useState(false);
  const location = useLocation();

  const [isProfileDropdownOpen, setIsProfileDropdownOpen] = React.useState(false);
  const profileDropdownRef = React.useRef(null);
  const [isBeepEnabled, setIsBeepEnabled] = React.useState(() => {
    return localStorage.getItem('scan_beep_enabled') !== 'false';
  });

  const toggleBeep = () => {
    setIsBeepEnabled(prev => {
      const next = !prev;
      localStorage.setItem('scan_beep_enabled', String(next));
      return next;
    });
  };

  React.useEffect(() => {
    function handleClickOutside(event) {
      if (profileDropdownRef.current && !profileDropdownRef.current.contains(event.target)) {
        setIsProfileDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  const [stats, setStats] = React.useState(null);

  const [isDarkMode, setIsDarkMode] = React.useState(() => {
    const saved = localStorage.getItem('theme');
    if (saved) {
      return saved === 'dark';
    }
    return false;
  });

  React.useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    }
  }, [isDarkMode]);

  const toggleDarkMode = () => {
    setIsDarkMode(prev => !prev);
  };

  React.useEffect(() => {
    apiFetch('/api/dashboard/stats')
      .then(res => res.json())
      .then(setStats)
      .catch(err => console.error('Error fetching layout badges:', err));
  }, [location.pathname]); // Re-fetch badges on navigation to keep alerts live!

  const navItems = [
    { name: 'Dashboard', path: '/', icon: LayoutDashboard },
    { name: 'Inventory', path: '/stock', icon: History },
    { name: 'Sales', path: '/sales', icon: ShoppingCart },
    { 
      name: 'Expiry Alerts', 
      path: '/alerts', 
      icon: AlertTriangle,
      badge: stats ? (stats.expiredStock > 0 || stats.expiringSoon > 0 ? stats.expiredStock + stats.expiringSoon : null) : null,
      badgeColor: stats?.expiredStock > 0 ? "bg-rose-500 animate-pulse" : "bg-amber-500"
    },
    { name: 'Staff Forum', path: '/forum', icon: MessageSquare },
    { name: 'Staff Control', path: '/staff', icon: ShieldCheck, adminOnly: true },
  ].filter(item => !item.adminOnly || user?.role === 'admin');

  // Generate dynamic gradient avatar and initials
  const getInitials = (name) => {
    if (!name) return 'U';
    return name
      .trim()
      .split(' ')
      .map(part => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  const initials = getInitials(user?.name);

  // Nav item list component to avoid repetition between mobile and desktop sidebars
  const renderNavLinks = (closeMobileDrawer = false) => {
    return (
      <nav className="space-y-1.5 px-3">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => {
                if (closeMobileDrawer) {
                  setIsMobileDrawerOpen(false);
                }
              }}
              className={cn(
                "flex items-center p-3 rounded-xl transition-all duration-200 relative group",
                isActive
                  ? "bg-indigo-50 text-indigo-700 font-semibold shadow-xs"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/70"
              )}
              title={!isSidebarOpen && !closeMobileDrawer ? item.name : undefined}
            >
              {/* Active indicator bar */}
              {isActive && (
                <span className="absolute left-0 top-2 bottom-2 w-1.2 rounded-r-md bg-indigo-600" />
              )}

              <Icon 
                size={20} 
                className={cn(
                  "transition-all duration-200", 
                  isActive ? "text-indigo-600 scale-110" : "text-slate-400 group-hover:text-slate-600"
                )} 
              />
              
              {/* Text label: visible if desktop sidebar is open, or in mobile menu */}
              {(isSidebarOpen || closeMobileDrawer) && (
                <span className="ml-3 text-xs md:text-[13px] tracking-wide flex-1">{item.name}</span>
              )}

              {/* Badges */}
              {item.badge && (
                <span className={cn(
                  "flex items-center justify-center rounded-full text-[10px] font-bold text-white shadow-xs",
                  (isSidebarOpen || closeMobileDrawer) ? "px-2 py-0.5" : "absolute top-1 right-1 w-4 h-4 text-[8px]",
                  item.badgeColor
                )}>
                  {item.badge}
                </span>
              )}

              {/* Expanded name tooltip for icon-only layout on desktop hover */}
              {!isSidebarOpen && !closeMobileDrawer && (
                <div className="absolute left-16 top-1/2 -translate-y-1/2 pointer-events-none opacity-0 group-hover:opacity-100 transition-all duration-200 bg-slate-900 text-white text-[11px] font-medium px-2.5 py-1.5 rounded-md whitespace-nowrap shadow-md z-50">
                  {item.name}
                  <div className="absolute -left-1 top-1/2 -translate-y-1/2 w-2 h-2 bg-slate-900 rotate-45" />
                </div>
              )}
            </Link>
          );
        })}
      </nav>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 flex font-sans">
      
      {/* 1. OFF-CANVAS MOBILE DRAWER & BACKDROP */}
      {isMobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          {/* Backdrop blur overlay */}
          <div 
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity duration-300"
            onClick={() => setIsMobileDrawerOpen(false)}
          />
          
          {/* Slide-over menu panel */}
          <div className="relative flex-1 flex flex-col max-w-[280px] w-full bg-white h-full shadow-2xl animate-in slide-in-from-left duration-300">
            {/* Header branding */}
            <div className="p-5 flex items-center justify-between border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-md shadow-indigo-200">
                  <Package className="text-white" size={18} />
                </div>
                <span className="font-extrabold text-lg text-slate-800 tracking-tight">StockMaster</span>
              </div>
              <button
                onClick={() => setIsMobileDrawerOpen(false)}
                className="p-1.5 hover:bg-slate-100 text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
                aria-label="Close menu"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrolling Navigation Links */}
            <div className="flex-1 py-4 overflow-y-auto">
              {renderNavLinks(true)}
            </div>

            {/* Profile widget in bottom of mobile drawer */}
            <div className="p-4 border-t border-slate-100 bg-slate-50/50">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-500 to-indigo-600 text-white font-bold text-sm tracking-wide flex items-center justify-center shadow-md shadow-indigo-100 uppercase select-none">
                    {initials}
                  </div>
                  <span className="absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-white animate-pulse" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-800 truncate leading-tight">{user?.name}</p>
                  <p className="text-[10px] text-slate-400 font-extrabold uppercase tracking-wider">{user?.role}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. PERSISTENT DESKTOP SIDEBAR */}
      <aside
        className={cn(
          "hidden lg:flex flex-col bg-white border-r border-slate-200/90 transition-all duration-300 z-10 shrink-0",
          isSidebarOpen ? "w-64" : "w-20"
        )}
      >
        {/* Branding block */}
        <div className="p-5 flex items-center justify-between h-16 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-100/80 shrink-0">
              <Package className="text-white" size={18} />
            </div>
            {isSidebarOpen && (
              <span className="font-extrabold text-base text-slate-800 tracking-tight animate-in fade-in duration-300 whitespace-nowrap">
                Stock<span className="text-indigo-600">Master</span>
              </span>
            )}
          </div>
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            title={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          >
            {isSidebarOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>

        {/* Actionable items list */}
        <div className="flex-1 py-5 overflow-y-auto">
          {renderNavLinks(false)}
        </div>

        {/* Bottom Profile details or Quick indicator */}
        <div className="p-4 border-t border-slate-100 bg-slate-50/40 shrink-0">
          <div className="flex items-center gap-3">
            <div className="relative shrink-0">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-500 to-indigo-600 text-white font-bold text-sm tracking-wide flex items-center justify-center shadow-md shadow-indigo-100 select-none">
                {initials}
              </div>
              <span className="absolute -right-0.5 -bottom-0.5 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-white animate-pulse" />
            </div>
            {isSidebarOpen && (
              <div className="flex-1 min-w-0 animate-in fade-in duration-300">
                <p className="text-xs font-bold text-slate-800 truncate leading-tight mb-0.5">{user?.name}</p>
                <span className={cn(
                  "inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase tracking-wide",
                  user?.role === 'admin' 
                    ? "bg-purple-50 text-purple-700 border border-purple-100" 
                    : "bg-emerald-50 text-emerald-700 border border-emerald-100"
                )}>
                  {user?.role}
                </span>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* 3. CORE VIEWPORT CONTAINER */}
      <main className="flex-1 flex flex-col min-w-0">
        
        {/* Dynamic header row */}
        <header className="h-16 bg-white border-b border-slate-200/90 flex items-center px-4 md:px-8 justify-between shrink-0 shadow-xs">
          
          {/* Leftside action: burger toggler on mobile, page title on desktop */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setIsMobileDrawerOpen(true)}
              className="lg:hidden p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer"
              aria-label="Open sidebar"
            >
              <Menu size={20} />
            </button>
            <h1 className="text-sm md:text-base font-bold text-slate-800 tracking-tight">
              {navItems.find(i => i.path === location.pathname)?.name || 'Dashboard'}
            </h1>
          </div>

          {/* Rightside controls: notification bell, user avatar, sign out */}
          <div className="flex items-center gap-3 md:gap-4">
            
            <button
              onClick={toggleDarkMode}
              className="w-10 h-10 rounded-xl bg-slate-50 text-slate-500 hover:text-indigo-600 hover:bg-slate-100 transition-all flex items-center justify-center border border-slate-200/80 cursor-pointer shadow-xs shrink-0"
              title={isDarkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              {isDarkMode ? (
                <Sun size={17} className="text-amber-500 animate-[spin_10s_linear_infinite]" />
              ) : (
                <Moon size={17} className="text-indigo-600" />
              )}
            </button>

            <div className="flex items-center">
              <NotificationBell />
            </div>

            <div className="relative pl-3 border-l border-slate-200 h-10 flex items-center" ref={profileDropdownRef}>
              <button
                onClick={() => setIsProfileDropdownOpen(!isProfileDropdownOpen)}
                className="flex items-center gap-2 md:gap-3 px-2 py-1.5 rounded-xl hover:bg-slate-50 active:scale-98 transition-all duration-200 cursor-pointer"
                title="User Profile & Settings"
              >
                {/* Visual Avatar */}
                <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-500 to-indigo-600 text-white font-bold text-xs flex items-center justify-center shadow-sm select-none uppercase">
                  {initials}
                </div>
                
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-bold text-slate-800 leading-none">{user?.name}</p>
                  <p className="text-[9px] text-slate-450 uppercase font-extrabold tracking-wider mt-1.5 leading-none">{user?.role}</p>
                </div>
                
                <ChevronDown size={14} className={cn("text-slate-400 transition-transform duration-200", isProfileDropdownOpen && "rotate-180")} />
              </button>

              {/* Profile Dropdown panel */}
              {isProfileDropdownOpen && (
                <div className="absolute right-0 top-12 mt-2 w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl z-50 py-3 animate-in fade-in slide-in-from-top-3 duration-200">
                  {/* Header / User summary */}
                  <div className="px-4 py-2 flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-500 to-indigo-600 text-white font-bold text-sm flex items-center justify-center shadow-md select-none uppercase-none">
                      {initials}
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-800 dark:text-slate-150">{user?.name}</p>
                      <p className="text-[10px] text-slate-400 dark:text-slate-400 truncate max-w-[150px]">{user?.email || "No Email Provided"}</p>
                      <span className="inline-flex mt-1 items-center px-1.5 py-0.5 rounded text-[8px] font-extrabold uppercase tracking-wide bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-400 border border-indigo-100 dark:border-indigo-900/30">
                        {user?.role}
                      </span>
                    </div>
                  </div>

                  <div className="h-px bg-slate-100 dark:bg-slate-800 my-2" />

                  {/* Settings section */}
                  <div className="px-4 py-2">
                    <p className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">POS Settings</p>
                    <div className="flex items-center justify-between p-2 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-xl transition-colors">
                      <div className="flex items-center gap-2.5">
                        <span className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-850 text-slate-600 dark:text-slate-400">
                          {isBeepEnabled ? <Volume2 size={15} className="text-indigo-600 dark:text-indigo-400" /> : <VolumeX size={15} className="text-slate-400" />}
                        </span>
                        <div>
                          <p className="text-xs font-bold text-slate-700 dark:text-slate-300">Terminal Beep</p>
                          <p className="text-[9px] text-slate-400">Beep on success scan</p>
                        </div>
                      </div>
                      
                      {/* Interactive toggle switch button */}
                      <button
                        onClick={toggleBeep}
                        className={cn(
                          "w-9 h-5 rounded-full p-0.5 transition-colors duration-200 focus:outline-none cursor-pointer relative",
                          isBeepEnabled ? "bg-indigo-600" : "bg-slate-200 dark:bg-slate-700"
                        )}
                        aria-label="Toggle scan-success beep"
                      >
                        <div
                          className={cn(
                            "bg-white w-4 h-4 rounded-full shadow-xs transform transition-transform duration-200",
                            isBeepEnabled ? "translate-x-4" : "translate-x-0"
                          )}
                        />
                      </button>
                    </div>
                  </div>

                  <div className="h-px bg-slate-100 dark:bg-slate-800 my-2" />

                  {/* Actions / Log out */}
                  <div className="px-2">
                    <button
                      onClick={() => {
                        setIsProfileDropdownOpen(false);
                        logout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 active:scale-98 rounded-xl transition-all duration-150 text-left cursor-pointer"
                    >
                      <LogOut size={15} />
                      <span className="text-xs font-bold">Sign Out</span>
                    </button>
                  </div>

                </div>
              )}
            </div>
          </div>
        </header>

        {/* Central screen content container */}
        <div className="flex-1 p-4 md:p-8 overflow-auto animate-in fade-in duration-300">
          <div className="max-w-7xl mx-auto w-full">
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}
