import { useState, useEffect } from 'react';
import { AnimatePresence } from 'framer-motion';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { supabase } from './lib/supabase';
import { getDefaultRouteForRole, needsRoleSelection, useAuthStore, type AuthUser } from './stores/useAuthStore';
import { getCleanHistoryPath } from './stores/auth-session-core';
import { useTripStore } from './stores/useTripStore';
import ProtectedRoute from './components/auth/ProtectedRoute';
import PwaUpdateBanner from './components/pwa/PwaUpdateBanner';
import BrandSplashScreen from './components/ui/BrandSplashScreen';
import { SyncStatusPill } from './components/ui/SyncStatusPill';

// Pages
import LoginPhone from './pages/auth/LoginPhone';
import LoginEmail from './pages/auth/LoginEmail';
import OTPVerify from './pages/auth/OTPVerify';
import CompleteProfile from './pages/auth/CompleteProfile';
import RoleSelection from './pages/auth/RoleSelection';
import DriverDashboard from './pages/driver/Dashboard';
import FleetDashboard from './pages/fleet/FleetDashboard';
// Passenger Pages
import HomePassenger from './pages/passenger/Home';
import PassengerTrips from './pages/passenger/Trips';
import PassengerProfile from './pages/passenger/Profile';

import PassengerSettings from './pages/passenger/Settings';
import PassengerMenu from './pages/passenger/Menu';
import PassengerSupport from './pages/passenger/Support';
import PassengerFAQ from './pages/passenger/FAQ';
import ContactSupport from './pages/passenger/ContactSupport';
import ReportAccident from './pages/passenger/ReportAccident';
import PassengerTickets from './pages/passenger/Tickets';

import AddCard from './pages/passenger/AddCard';
import Wallet from './pages/passenger/Wallet';
import PassengerPromotions from './pages/passenger/Promotions';
import ImproveMap from './pages/passenger/ImproveMap';

// Driver Pages
import DriverEarnings from './pages/driver/Earnings';
import DriverProfile from './pages/driver/Profile';
import DriverDocuments from './pages/driver/Documents';
// Admin Pages
import AdminDashboard from './pages/admin/AdminDashboard';
import AdminVerifications from './pages/admin/AdminVerifications';
import AdminMapContributions from './pages/admin/AdminMapContributions';
import AdminTickets from './pages/admin/Tickets';
import AdminFleets from './pages/admin/AdminFleets';
import AdminFinancials from './pages/admin/Financials';
import AdminLayout from './components/admin/AdminLayout';

import Terms from './pages/Terms';

const PUBLIC_ROUTES = new Set(['/', '/auth/login-email', '/auth/otp', '/terms']);
const AUTH_ENTRY_ROUTES = new Set(['/', '/auth/login-email', '/auth/otp']);

function AuthProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, profileError, setUser, setLoading, loading, initialized } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const cleanAuthUrlIfNeeded = () => {
      if (typeof window === 'undefined') return;
      const cleanPath = getCleanHistoryPath(window.location.href);
      if (cleanPath) {
        window.history.replaceState(null, '', cleanPath);
      }
    };

    // 1. Initial Session Check
    supabase.auth.getSession().then(({ data: { session } }: { data: { session: { user: AuthUser } | null } }) => {
      if (session) {
        setUser(session.user);
        cleanAuthUrlIfNeeded();
      } else {
        setLoading(false);
        if (!PUBLIC_ROUTES.has(window.location.pathname)) {
          navigate('/');
        }
      }
    });

    // 2. Auth State Listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event: string, session: { user: AuthUser } | null) => {
      if (session) {
        if (event === 'TOKEN_REFRESHED') {
          setUser(session.user, { skipProfileFetch: true });
          return;
        }
        setUser(session.user);
        cleanAuthUrlIfNeeded();
      } else {
        void useAuthStore.getState().clearClientAuthState();
        if (!PUBLIC_ROUTES.has(window.location.pathname)) {
          navigate('/');
        }
      }
    });

    // 3. Keep JWT auto-refresh aligned with mobile PWA foreground/background lifecycle
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void supabase.auth?.startAutoRefresh?.();
      } else {
        void supabase.auth?.stopAutoRefresh?.();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      subscription.unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [navigate, setLoading, setUser]);

  useEffect(() => {
    const isAuthPage = AUTH_ENTRY_ROUTES.has(location.pathname);

    if (initialized && user && isAuthPage) {
      if (profileError && !profile) {
        return;
      }

      if (!profile) {
        navigate('/auth/complete-profile');
        return;
      }

      if (needsRoleSelection(profile)) {
        navigate('/auth/role');
        return;
      }

      navigate(getDefaultRouteForRole(profile.role));
    }
  }, [user, profile, profileError, initialized, location.pathname, navigate]);

  if (loading && !initialized) {
    return <BrandSplashScreen />;
  }

  return <>{children}</>;
}

export default function App() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const isSyncing = useTripStore((state) => state.isSyncing);
  const tripsConnectionIssue = useTripStore((state) => state.tripsConnectionIssue);
  const offlineQueueCount = useTripStore((state) => state.offlineQueue.length);
  const [bootSplashDone, setBootSplashDone] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('elift_boot_splash_done') === '1';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (bootSplashDone) return;
    const timer = window.setTimeout(() => {
      try {
        window.sessionStorage.setItem('elift_boot_splash_done', '1');
      } catch {
        // Ignore storage errors in private contexts.
      }
      setBootSplashDone(true);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [bootSplashDone]);

  return (
    <div className="relative font-sans antialiased text-gray-900 bg-[#f7f8f6] overflow-x-clip min-h-dvh w-full flex flex-col">
      <AnimatePresence>
        {!bootSplashDone && <BrandSplashScreen />}
      </AnimatePresence>

      <div className="fixed top-[max(10px,env(safe-area-inset-top))] lg:top-[68px] left-1/2 -translate-x-1/2 z-[9990] pointer-events-none">
        <SyncStatusPill
          isOnline={isOnline}
          isSyncing={isSyncing}
          hasConnectionIssue={tripsConnectionIssue}
          pendingCount={offlineQueueCount}
        />
      </div>

      <PwaUpdateBanner />

      <div className="flex-1 flex flex-col relative w-full min-h-full">
        <BrowserRouter>
          <AuthProvider>
            <Routes>
              <Route path="/" element={<LoginEmail />} />
              <Route path="/auth/login-email" element={<LoginEmail />} />
              <Route path="/auth/login-phone" element={<LoginPhone />} />
              <Route path="/auth/otp" element={<OTPVerify />} />
              <Route path="/auth/complete-profile" element={<CompleteProfile />} />
              <Route path="/auth/role" element={<RoleSelection />} />
              {/* Dashboard Motorista */}
              <Route path="/driver/dashboard" element={<ProtectedRoute allowedRoles={['DRIVER', 'SUPER_ADMIN']}><DriverDashboard /></ProtectedRoute>} />
              <Route path="/driver/earnings" element={<ProtectedRoute allowedRoles={['DRIVER', 'SUPER_ADMIN']}><DriverEarnings /></ProtectedRoute>} />
              <Route path="/driver/profile" element={<ProtectedRoute allowedRoles={['DRIVER', 'SUPER_ADMIN']}><DriverProfile /></ProtectedRoute>} />
              <Route path="/driver/documents" element={<ProtectedRoute allowedRoles={['DRIVER', 'SUPER_ADMIN']}><DriverDocuments /></ProtectedRoute>} />

              {/* Dashboard Frotista */}
              <Route path="/fleet/dashboard" element={<ProtectedRoute allowedRoles={['FLEET_MANAGER', 'SUPER_ADMIN']}><FleetDashboard /></ProtectedRoute>} />

              {/* Admin Panel (Persistent Layout) */}
              <Route element={<ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']}><AdminLayout /></ProtectedRoute>}>
                <Route path="/admin" element={<AdminDashboard />} />
                <Route path="/admin/verifications" element={<AdminVerifications />} />
                <Route path="/admin/map-contributions" element={<AdminMapContributions />} />
                <Route path="/admin/tickets" element={<AdminTickets />} />
                <Route path="/admin/fleets" element={<AdminFleets />} />
                <Route path="/admin/financials" element={<AdminFinancials />} />
              </Route>

              {/* Passageiro */}
              <Route path="/home" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><HomePassenger /></ProtectedRoute>} />
              <Route path="/passenger/trips" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><PassengerTrips /></ProtectedRoute>} />
              <Route path="/passenger/profile" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><PassengerProfile /></ProtectedRoute>} />
              <Route path="/passenger/settings" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><PassengerSettings /></ProtectedRoute>} />
              <Route path="/passenger/menu" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><PassengerMenu /></ProtectedRoute>} />
              <Route path="/passenger/support" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><PassengerSupport /></ProtectedRoute>} />
              <Route path="/passenger/faq" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><PassengerFAQ /></ProtectedRoute>} />
              <Route path="/passenger/contact" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><ContactSupport /></ProtectedRoute>} />
              <Route path="/passenger/report-accident" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><ReportAccident /></ProtectedRoute>} />
              <Route path="/passenger/tickets" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><PassengerTickets /></ProtectedRoute>} />

              <Route path="/passenger/payment/add-card" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><AddCard /></ProtectedRoute>} />
              <Route path="/passenger/wallet" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><Wallet /></ProtectedRoute>} />
              <Route path="/passenger/promotions" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><PassengerPromotions /></ProtectedRoute>} />
              <Route path="/improve-map" element={<ProtectedRoute allowedRoles={['PASSENGER', 'DRIVER', 'FLEET_MANAGER', 'SERVICE_ADMIN', 'SUPER_ADMIN']}><ImproveMap /></ProtectedRoute>} />
              <Route path="/passenger/improve-map" element={<ProtectedRoute allowedRoles={['PASSENGER', 'DRIVER', 'FLEET_MANAGER', 'SERVICE_ADMIN', 'SUPER_ADMIN']}><ImproveMap /></ProtectedRoute>} />

              <Route path="/terms" element={<Terms />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AuthProvider>
        </BrowserRouter>
      </div>
    </div>
  );
}
