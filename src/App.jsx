import React from 'react';
import { BrowserRouter, Navigate, Routes, Route } from 'react-router-dom';
import AdminRoute from './admin/AdminRoute';
import Login from './components/Login';
import GuestRegister from './components/GuestRegister';
import Landing from './components/Landing';
import PrivacyNotice from './components/PrivacyNotice';
import TermsOfUse from './components/TermsOfUse';
import ResetPassword from './components/ResetPassword';
import ConfirmEmail from './components/ConfirmEmail';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/privacy" element={<PrivacyNotice />} />
        <Route path="/terms" element={<TermsOfUse />} />
        <Route path="/admin/*" element={<AdminRoute />} />
        <Route path="/guest/register" element={<GuestRegister />} />
        <Route path="/forgot-password" element={<Login initialView="forgot" />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/confirm-email" element={<ConfirmEmail />} />
        {/* The home page has one address, without "index". */}
        <Route path="/index" element={<Navigate to="/" replace />} />
        <Route path="/index.html" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    </BrowserRouter>
  );
}
