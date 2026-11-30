import React, { useState } from 'react';
import Login from '../../components/Login';
import AdminGate from '../AdminGate';
import { REGISTER_DEMO_USER, createDemoRegistrationApi, readRegisterDemo } from './registerDemo';

// Dev-server-only: shows the registration screens with the stand-in from ./registerDemo.js.
// AdminRoute loads this file lazily behind `import.meta.env.DEV`.
export default function RegisterDemo() {
  const [scenario] = useState(() => readRegisterDemo(window.location.search) ?? 'notice');
  const [api] = useState(() => createDemoRegistrationApi(scenario));

  if (scenario.startsWith('signup')) {
    return <Login initialView="signup" api={api} />;
  }
  return <AdminGate key={REGISTER_DEMO_USER.id} registerDemo={{ api, user: REGISTER_DEMO_USER }} />;
}
