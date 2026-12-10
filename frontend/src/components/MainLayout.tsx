'use client';

import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Navigation from './Navigation';
import { fetchTopbarSummary, DATA_CHANGED_EVENT } from '../lib/api';

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isMemberRoute = pathname.startsWith('/member');
  const [isLoading, setIsLoading] = useState(!isMemberRoute);
  const [masterPin, setMasterPin] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [inputPin, setInputPin] = useState('');
  const [pinError, setPinError] = useState(false);

  const [period, setPeriod] = useState('');
  const [totalRecv, setTotalRecv] = useState(0);
  const [totalSent, setTotalSent] = useState(0);
  const [totalKeep, setTotalKeep] = useState(0);

  useEffect(() => {
    if (isMemberRoute) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    const loadData = () => {
      fetchTopbarSummary()
        .then((summary) => {
          if (cancelled) return;
          if (summary.master_pin && summary.master_pin.trim() !== '') {
            setMasterPin(summary.master_pin);
            const savedAuth = sessionStorage.getItem('master_auth');
            if (savedAuth === 'true') {
              setIsAuthenticated(true);
            }
          } else {
            setIsAuthenticated(true);
          }

          if (summary.period) setPeriod(summary.period);
          setTotalRecv(summary.totalRecv || 0);
          setTotalSent(summary.totalSent || 0);
          setTotalKeep(summary.totalKeep || 0);
        })
        .catch(console.error)
        .finally(() => {
          if (!cancelled) setIsLoading(false);
        });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadData();
      }
    };

    loadData();
    window.addEventListener(DATA_CHANGED_EVENT, loadData);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadData();
      }
    }, 60000);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener(DATA_CHANGED_EVENT, loadData);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isMemberRoute]);

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (inputPin === masterPin) {
      setIsAuthenticated(true);
      sessionStorage.setItem('master_auth', 'true');
      setPinError(false);
    } else {
      setPinError(true);
    }
  };
  
  if (pathname.startsWith('/member')) {
    return <main className="flex-1">{children}</main>;
  }

  if (isLoading) {
    return <div className="flex items-center justify-center h-full bg-[#0a0e14] text-[#cdd6f4]">กำลังโหลดข้อมูล...</div>;
  }

  if (masterPin && !isAuthenticated) {
    return (
      <div className="flex items-center justify-center h-full bg-[#0a0e14] p-4">
        <form onSubmit={handleLogin} className="bg-[#11151e] border border-[#f38ba8] p-8 rounded-xl shadow-lg max-w-sm w-full text-center">
          <div className="text-4xl mb-4">🛡️</div>
          <h1 className="text-xl font-bold text-[#f38ba8] mb-2">Master Login</h1>
          <p className="text-sm text-[#6c7086] mb-6">กรุณาใส่รหัสผ่านเจ้ามือเพื่อเข้าระบบ</p>
          
          <input 
            type="password" 
            value={inputPin}
            onChange={e => setInputPin(e.target.value)}
            placeholder="รหัสผ่านเจ้ามือ (Master PIN)"
            className="w-full bg-[#0d1117] border border-[#2a3244] rounded-lg px-4 py-3 text-center text-xl tracking-widest text-[#cdd6f4] outline-none focus:border-[#f38ba8] mb-4"
            autoFocus
          />
          {pinError && <p className="text-xs text-[#f38ba8] mb-4">รหัสผ่านไม่ถูกต้อง</p>}
          
          <button type="submit" className="w-full bg-[#f38ba8] text-[#0d1117] font-bold rounded-lg px-4 py-3 hover:bg-[#eba0b8] transition-colors">
            เข้าสู่ระบบ
          </button>
        </form>
      </div>
    );
  }

  return (
    <>
      {/* Topbar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#0d1117] border-b border-[#1e2433]">
        <div className="text-[#89b4fa] font-bold tracking-wide hidden sm:block">◈ LOTTO DEALER PRO</div>
        <div className="text-[#89b4fa] font-bold tracking-wide sm:hidden">◈ LDP</div>
        <div className="bg-[#1e2d3d] text-[#89b4fa] px-3 py-1 rounded text-xs font-bold border border-[#2a4a6b]">
          งวด {period || '-'}
        </div>
        <div className="text-[10px] sm:text-xs text-[#6c7086] flex gap-2 sm:gap-3">
          <span>รับ:<b className="text-[#cdd6f4]"> ฿{totalRecv.toLocaleString()}</b></span>
          <span>ส่ง:<b className="text-[#cdd6f4]"> ฿{totalSent.toLocaleString()}</b></span>
          <span>เก็บ:<b className="text-[#cdd6f4]"> ฿{totalKeep.toLocaleString()}</b></span>
        </div>
      </div>

      {/* Navigation */}
      <Navigation />

      {/* Content Area */}
      <main className="flex-1">
        {children}
      </main>
    </>
  );
}
