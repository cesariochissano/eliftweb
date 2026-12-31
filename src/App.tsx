import { useState, useEffect } from 'react';
import { AnimatePresence } from 'framer-motion';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { supabase } from './lib/supabase';
import { getDefaultRouteForRole, needsRoleSelection, useAuthStore, type AuthUser } from './stores/useAuthStore';
import { resolveFirstAllowedAdminRoute } from './services/admin-rbac-core';
import { getCleanHistoryPath } from './stores/auth-session-core';
import { useTripStore } from './stores/useTripStore';
import ProtectedRoute from './components/auth/ProtectedRoute';
import PwaUpdateBanner from './components/pwa/PwaUpdateBanner';
import BrandSplashScreen from './components/ui/BrandSplashScreen';
import { SyncStatusPill } from './components/ui/SyncStatusPill';
import { InAppNotificationToast } from './components/notifications/InAppNotificationToast';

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
import AdminPromotions from './pages/admin/AdminPromotions';
import AdminSafetyAlerts from './pages/admin/AdminSafetyAlerts';
import AdminNotifications from './pages/admin/AdminNotifications';
import AdminTeam from './pages/admin/AdminTeam';
import AdminUsers from './pages/admin/AdminUsers';
import AdminTrips from './pages/admin/AdminTrips';
import AdminLayout from './components/admin/AdminLayout';
import NotificationsPage from './pages/Notifications';

import Terms from './pages/Terms';

const PUBLIC_ROUTES = new Set(['/', '/auth/login-email', '/auth/otp', '/terms']);
const AUTH_ENTRY_ROUTES = new Set(['/', '/auth/login-email', '/auth/otp']);

function AuthProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, adminAccess, profileError, setUser, setLoading, loading, initialized } = useAuthStore();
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

      if (profile.role === 'SERVICE_ADMIN' && adminAccess) {
        navigate(resolveFirstAllowedAdminRoute(adminAccess));
        return;
      }

      navigate(getDefaultRouteForRole(profile.role));
    }
  }, [user, profile, adminAccess, profileError, initialized, location.pathname, navigate]);

  if (loading && !initialized) {
    return <BrandSplashScreen />;
  }

  return <>{children}</>;
}

const STATIC_NO_RECONNECT_PREFIXES = ['/driver/documents', '/auth/', '/terms', '/support', '/passenger/support', '/passenger/faq', '/passenger/contact'];

function SyncStatusOverlay({ isOnline }: { isOnline: boolean }) {
  const location = useLocation();
  const isSyncing = useTripStore((state) => state.isSyncing);
  const tripsConnectionIssue = useTripStore((state) => state.tripsConnectionIssue);
  const offlineQueueCount = useTripStore((state) => state.offlineQueue.length);

  const isStaticPage =
    location.pathname === '/' ||
    STATIC_NO_RECONNECT_PREFIXES.some((prefix) => location.pathname.startsWith(prefix));

  const showIssue = isStaticPage ? false : tripsConnectionIssue;
  const showSyncing = isStaticPage ? offlineQueueCount > 0 : isSyncing;

  return (
    <div className="fixed top-[max(10px,env(safe-area-inset-top))] lg:top-[68px] left-1/2 -translate-x-1/2 z-[9990] pointer-events-none">
      <SyncStatusPill
        isOnline={isOnline}
        isSyncing={showSyncing}
        hasConnectionIssue={showIssue}
        pendingCount={offlineQueueCount}
      />
    </div>
  );
}

export default function App() {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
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

      <PwaUpdateBanner />

      <div className="flex-1 flex flex-col relative w-full min-h-full">
        <BrowserRouter>
          <SyncStatusOverlay isOnline={isOnline} />
          <InAppNotificationToast />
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

              {/* Admin Panel (Persistent Layout + Module RBAC Guards) */}
              <Route element={<ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']}><AdminLayout /></ProtectedRoute>}>
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']} requiredAdminPermission="dashboard">
                      <AdminDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/verifications"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']} requiredAdminPermission="verifications">
                      <AdminVerifications />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/map-contributions"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']} requiredAdminPermission="maps">
                      <AdminMapContributions />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/tickets"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']} requiredAdminPermission="support">
                      <AdminTickets />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/fleets"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']} requiredAdminPermission="fleets">
                      <AdminFleets />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/financials"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']} requiredAdminPermission="financials">
                      <AdminFinancials />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/promotions"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']} requiredAdminPermission="promotions">
                      <AdminPromotions />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/safety-alerts"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']} requiredAdminPermission="safety_sos">
                      <AdminSafetyAlerts />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/notifications"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']} requiredAdminPermission="notifications">
                      <AdminNotifications />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/team"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN']} requiredAdminPermission="team">
                      <AdminTeam />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/users"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']} requiredAdminPermission="dashboard">
                      <AdminUsers />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/trips"
                  element={
                    <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'SERVICE_ADMIN']} requiredAdminPermission="dashboard">
                      <AdminTrips />
                    </ProtectedRoute>
                  }
                />
              </Route>

              {/* Suporte universal multi-papel */}
              <Route path="/support" element={<ProtectedRoute allowedRoles={['PASSENGER', 'DRIVER', 'FLEET_MANAGER', 'SERVICE_ADMIN', 'SUPER_ADMIN']}><PassengerSupport /></ProtectedRoute>} />
              <Route path="/support/faq" element={<ProtectedRoute allowedRoles={['PASSENGER', 'DRIVER', 'FLEET_MANAGER', 'SERVICE_ADMIN', 'SUPER_ADMIN']}><PassengerFAQ /></ProtectedRoute>} />
              <Route path="/support/contact" element={<ProtectedRoute allowedRoles={['PASSENGER', 'DRIVER', 'FLEET_MANAGER', 'SERVICE_ADMIN', 'SUPER_ADMIN']}><ContactSupport /></ProtectedRoute>} />
              <Route path="/support/tickets" element={<ProtectedRoute allowedRoles={['PASSENGER', 'DRIVER', 'FLEET_MANAGER', 'SERVICE_ADMIN', 'SUPER_ADMIN']}><PassengerTickets /></ProtectedRoute>} />

              {/* Notificações partilhadas */}
              <Route path="/notifications" element={<ProtectedRoute allowedRoles={['PASSENGER', 'DRIVER', 'FLEET_MANAGER', 'SERVICE_ADMIN', 'SUPER_ADMIN']}><NotificationsPage /></ProtectedRoute>} />
              <Route path="/passenger/notifications" element={<ProtectedRoute allowedRoles={['PASSENGER', 'SUPER_ADMIN']}><NotificationsPage /></ProtectedRoute>} />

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
