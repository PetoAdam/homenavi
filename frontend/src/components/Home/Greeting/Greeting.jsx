import React from 'react';
import './Greeting.css';
import { useAuth } from '../../../context/AuthContext';

export default function Greeting({ children, showProfileTextButton }) {
  const auth = useAuth();
  const user = auth?.user || {};
  const name = user?.first_name || user?.user_name || user?.name;
  return (
    <div
      className={`dashboard-greeting${showProfileTextButton ? ' dashboard-greeting--with-profile-btn' : ''}`}
    >
      <span className="dashboard-greeting__text">{children ? children : `Welcome back${name ? `, ${name}` : ''}!${globalThis.__HOMENAVI_DEMO__ ? '' : '👋'}`}</span>
    </div>
  );
}
