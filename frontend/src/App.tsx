import React, { useState, useEffect } from 'react';
import Login from './pages/login';
import Dashboard from './pages/dashboard';
import { verifySessionMeApi } from './services/api';

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      return localStorage.getItem('isAuthenticated') === 'true';
    } catch {
      return false;
    }
  });

  const [userRole, setUserRole] = useState<'customer' | 'admin'>(() => {
    try {
      const stored = localStorage.getItem('userRole');
      return stored === 'admin' ? 'admin' : 'customer';
    } catch {
      return 'customer';
    }
  });

  useEffect(() => {
    let mounted = true;
    const auth = localStorage.getItem('isAuthenticated');
    const token = localStorage.getItem('authToken');

    if (auth !== 'true') {
      setIsAuthenticated(false);
      return;
    }

    if (token) {
      verifySessionMeApi()
        .then((res: any) => {
          if (!mounted) return;
          if (res?.unauthorized) {
            // Token explicitly rejected by backend -> clear broken session cleanly
            try {
              localStorage.removeItem('isAuthenticated');
              localStorage.removeItem('userRole');
              localStorage.removeItem('authToken');
            } catch {}
            setIsAuthenticated(false);
            setUserRole('customer');
            return;
          }
          if (res?.success && res.user) {
            const verifiedRole = res.sessionRole === 'admin' || res.user.role === 'admin'
              ? (localStorage.getItem('userRole') === 'customer' ? 'customer' : 'admin')
              : 'customer';
            setUserRole(verifiedRole);
            try {
              localStorage.setItem('userRole', verifiedRole);
              if (res.user.identifier) {
                localStorage.setItem('userPhone', res.user.identifier);
              }
            } catch {}
          }
        })
        .catch(() => {});
    }

    return () => {
      mounted = false;
    };
  }, []);

  const handleLoginSuccess = (role: 'customer' | 'admin') => {
    try {
      localStorage.setItem('isAuthenticated', 'true');
      localStorage.setItem('userRole', role);
    } catch {}
    setIsAuthenticated(true);
    setUserRole(role);
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem('isAuthenticated');
      localStorage.removeItem('userRole');
      localStorage.removeItem('userPhone');
      localStorage.removeItem('authToken');
      localStorage.removeItem('sahooUserProfile');
    } catch {}
    setIsAuthenticated(false);
    setUserRole('customer');
  };

  // Strict Role-Based Access: Only Admin is permitted to toggle between Admin and Customer Storefront
  const handleSwitchRole = (newRole: 'customer' | 'admin') => {
    if (userRole !== 'admin') return;
    try {
      localStorage.setItem('userRole', newRole);
    } catch {}
    setUserRole(newRole);
  };

  if (!isAuthenticated) {
    return <Login onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <Dashboard
      userRole={userRole}
      onLogout={handleLogout}
      onSwitchRole={userRole === 'admin' ? handleSwitchRole : undefined}
    />
  );
}
