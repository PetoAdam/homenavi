import React, { useState, useEffect, useRef } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Sidebar from './components/Sidebar/Sidebar.jsx';
import Home from './components/Home/Home.jsx';
import Devices from './components/Devices/Devices.jsx';
import DeviceDetail from './components/Devices/DeviceDetail.jsx';
import Groups from './components/Groups/Groups.jsx';
import Map from './components/Map/Map.jsx';
import Spotify from './components/Spotify/Spotify.jsx';
import IntegrationHost from './components/Integrations/IntegrationHost.jsx';
import IntegrationsAdmin from './components/Admin/IntegrationsAdmin.jsx';
import Users from './components/Users/Users.jsx';
import Profile from './components/Profile/Profile.jsx';
import Automation from './components/Automation/Automation.jsx';
import About from './components/About/About.jsx';
import ProfileButton from './components/common/ProfileButton/ProfileButton.jsx';
import './App.css';
import { isPermanentSidebarWidth } from './breakpoints.js';
import { AuthProvider } from './context/AuthContext';
import OAuthAuthorize from './components/Auth/OAuthAuthorize/OAuthAuthorize.jsx';
import { DemoSpotifyPage } from './demo/DemoSpotify.jsx';

export default function App() {
  const location = useLocation();
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const isPermanentSidebar = isPermanentSidebarWidth(windowWidth);
  const prevIsPermanent = useRef(isPermanentSidebar);
  const sidebarRef = useRef();

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (!prevIsPermanent.current && isPermanentSidebar) {
      setSidebarOpen(false);
    }
    prevIsPermanent.current = isPermanentSidebar;
  }, [isPermanentSidebar]);

  useEffect(() => {
    if (!sidebarOpen || isPermanentSidebar) return;
    function handle(e) {
      if (
        sidebarRef.current &&
        !sidebarRef.current.contains(e.target)
      ) {
        setSidebarOpen(false);
      }
    }
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, [sidebarOpen, isPermanentSidebar]);

  if (location.pathname === '/oauth/authorize') {
    return <OAuthAuthorize />;
  }

  // Only pass what Sidebar needs; let Sidebar handle remounting if needed
  return (
    <AuthProvider>
      <div>
        <Sidebar
          menuOpen={isPermanentSidebar || sidebarOpen}
          setMenuOpen={setSidebarOpen}
          isPermanentSidebar={isPermanentSidebar}
          ref={sidebarRef}
        />
        {/* Profile button in top right */}
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 36,
            zIndex: 300,
            display: 'flex',
            alignItems: 'center',
            gap: '0.7rem',
          }}
        >
          {globalThis.__HOMENAVI_DEMO__ ? (
            <button type="button" className="hn-demo-reset" onClick={() => window.location.assign('/')}>
              Demo · Reset
            </button>
          ) : null}
          <ProfileButton />
        </div>
        {!isPermanentSidebar && !sidebarOpen && (
          <button
            className="menu-btn"
            aria-label="Open menu"
            onClick={() => setSidebarOpen(true)}
          >
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '100%',
                height: '100%',
                fontSize: 28,
                color: 'var(--color-glass-border)',
              }}
            >
              ☰
            </span>
          </button>
        )}
        <main
          style={{
            padding: '2rem 0 2rem 0',
            flex: 1,
            minWidth: 0,
            position: 'relative',
            zIndex: 1,
            height: '100vh',
            boxSizing: 'border-box',
            overflowY: 'auto',
            marginLeft: isPermanentSidebar ? 'calc(var(--sidebar-left) + var(--sidebar-width) + var(--sidebar-content-gap))' : 0,
          }}
        >
          <div className="hn-route-view" key={location.pathname}>
            <Routes location={location}>
              <Route path="/" element={<Home />} />
              <Route path="/devices" element={<Devices />} />
              <Route path="/devices/:deviceId" element={<DeviceDetail />} />
              <Route path="/groups" element={<Groups />} />
              <Route path="/groups/:groupId" element={<Groups />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/map" element={<Map />} />
              <Route path="/spotify" element={<Spotify />} />
              {/*
                Host route for embedding integrations inside the app shell.
                NOTE: /integrations/* is reserved for proxied integration content (nginx -> integration-proxy).
              */}
              {globalThis.__HOMENAVI_DEMO__ ? <Route path="/apps/spotify/*" element={<DemoSpotifyPage />} /> : null}
              <Route path="/apps/:integrationId/*" element={<IntegrationHost />} />
              <Route path="/admin/integrations" element={<IntegrationsAdmin />} />
              <Route path="/users" element={<Users />} />
              <Route path="/about" element={<About />} />
              <Route path="/automation" element={<Automation />} />
              <Route path="/automation/:workflowId" element={<Automation />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </div>
        </main>
      </div>
    </AuthProvider>
  );
}
