import { useEffect, useState, type ReactElement } from 'react';
import { HashRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { PortShipsPage, PortWeatherPage } from './port/PortInfo';
import StaffAlerts from './port/StaffAlerts';
import BottomNavigation from './components/BottomNavigation';
import { useTabSwipe } from './components/useTabSwipe';
import CalendarPage from './pages/Calendar/CalendarPage';
import HomePage from './pages/Home/HomePage';
import SettingsPage from './pages/Settings/SettingsPage';
import SetupPage from './pages/Setup/SetupPage';
import StatisticsPage from './pages/Statistics/StatisticsPage';
import WorkInputPage from './pages/WorkInput/WorkInputPage';
import { APP_VERSION } from './appVersion';
import ReleaseAnnouncement from './components/ReleaseAnnouncement';
import { hasReleaseNotice, shouldShowReleaseNotice } from './utils/releaseAnnouncement';
import { initializeAutomaticBackup } from './storage/automaticBackup';
import { getSettings } from './storage/SettingsStorage';

function guardSetup(element: ReactElement, isSetupCompleted: boolean) {
  return isSetupCompleted ? element : <Navigate replace to="/setup" />;
}

function AppRoutes() {
  const location = useLocation();
  const settings = getSettings();
  const showBottomNavigation = settings.isSetupCompleted && location.pathname !== '/setup';
  const [noticeOpen, setNoticeOpen] = useState(() => shouldShowReleaseNotice(APP_VERSION));
  const showNotice = showBottomNavigation && noticeOpen;
  const { preview, swipeProps } = useTabSwipe(location.pathname, showBottomNavigation && !showNotice);

  const renderRoutes = (overrideLocation?: string) => (
      <Routes location={overrideLocation}>
        <Route element={<SetupPage />} path="/setup" />
        <Route element={guardSetup(<HomePage />, settings.isSetupCompleted)} path="/" />
        <Route element={guardSetup(<WorkInputPage />, settings.isSetupCompleted)} path="/input" />
        <Route element={guardSetup(<CalendarPage />, settings.isSetupCompleted)} path="/calendar" />
        <Route element={guardSetup(<StatisticsPage />, settings.isSetupCompleted)} path="/statistics" />
        <Route element={guardSetup(<PortShipsPage />, settings.isSetupCompleted)} path="/port-ships" />
        <Route element={guardSetup(<PortWeatherPage />, settings.isSetupCompleted)} path="/port-weather" />
        <Route element={guardSetup(<SettingsPage onShowReleaseNotice={hasReleaseNotice(APP_VERSION) ? () => setNoticeOpen(true) : undefined} />, settings.isSetupCompleted)} path="/settings" />
      </Routes>
  );

  return (
    <>
    <div {...swipeProps}>
      {renderRoutes()}
      {preview ? (
        <div className={`tab-swipe-preview from-${preview.direction}`} aria-hidden="true"
          ref={(element) => { if (element) element.inert = true; }}>
          {renderRoutes(preview.path)}
        </div>
      ) : null}
      {showBottomNavigation ? <BottomNavigation /> : null}
    </div>
    {showBottomNavigation && <StaffAlerts hidden={showNotice || !!preview} />}
    {showNotice ? <ReleaseAnnouncement onDismiss={() => setNoticeOpen(false)} /> : null}
    </>
  );
}

function App() {
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    void initializeAutomaticBackup();
    const timerId = window.setTimeout(() => setShowSplash(false), 1500);

    return () => window.clearTimeout(timerId);
  }, []);

  if (showSplash) {
    return (
      <main className="splash-screen" aria-label="앱 시작 화면">
        <div className="splash-layout">
          <div className="splash-hero">
            <div className="splash-photo">
              <img
                alt=""
                className="splash-carrier-photo"
                fetchPriority="high"
                src={`${import.meta.env.BASE_URL}branding/gwangyang-car-carrier-v1.webp`}
                width={1448}
                height={1086}
              />
            </div>
            <p className="splash-ship-caption">PURE CAR &amp; TRUCK CARRIER</p>
          </div>
          <div className="splash-brand">
            <p className="splash-port-label">GWANGYANG PORT</p>
            <div className="splash-logo-wrap">
              <img
                alt="KFTWU Gwang Yang"
                className="splash-company-logo"
                src={`${import.meta.env.BASE_URL}branding/company-mark-color.png`}
              />
            </div>
            <div className="splash-copy">
              <h1>운휴매니저</h1>
              <p>광양항 근태관리</p>
            </div>
            <div className="splash-accent" aria-hidden="true"><i /><i /><i /></div>
          </div>
          <p className="splash-version">Version {APP_VERSION}</p>
        </div>
      </main>
    );
  }

  return (
    <HashRouter>
      <AppRoutes />
    </HashRouter>
  );
}

export default App;
