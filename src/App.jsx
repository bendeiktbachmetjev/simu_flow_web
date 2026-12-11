import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import AdminRoute from './admin/AdminRoute';
import Login from './components/Login';
import GuestRegister from './components/GuestRegister';
import Landing from './components/Landing';
import PrivacyNotice from './components/PrivacyNotice';
import TermsOfUse from './components/TermsOfUse';
import DeleteAccount from './components/DeleteAccount';
import ResetPassword from './components/ResetPassword';
import ConfirmEmail from './components/ConfirmEmail';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/privacy" element={<PrivacyNotice />} />
        <Route path="/terms" element={<TermsOfUse />} />
        <Route path="/delete-account" element={<DeleteAccount />} />
        <Route path="/admin/*" element={<AdminRoute />} />
        <Route path="/guest/register" element={<GuestRegister />} />
        <Route path="/forgot-password" element={<Login initialView="forgot" />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/confirm-email" element={<ConfirmEmail />} />
        <Route path="*" element={<Landing />} />
      </Routes>
    </BrowserRouter>
  );
}
