import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { FeatureGuard, FullPageLoader, GuestRoute, ProtectedRoute, RoleGuard, SuperAdminRoute } from './routes/guards.jsx';
import { AdminLayout, AppLayout } from './components/layout/AppLayout.jsx';
import { PublicLayout } from './components/layout/PublicLayout.jsx';
import AppHome from './routes/AppHome.jsx';

// Route-level code splitting: each page is downloaded only when first visited.
const page = (loader) => lazy(loader);
const Landing = page(() => import('./pages/public/Landing.jsx'));
const Features = page(() => import('./pages/public/Features.jsx'));
const Pricing = page(() => import('./pages/public/Pricing.jsx'));
const Privacy = page(() => import('./pages/public/Privacy.jsx'));
const NotFound = page(() => import('./pages/public/NotFound.jsx'));
const Login = page(() => import('./pages/auth/Login.jsx'));
const Register = page(() => import('./pages/auth/Register.jsx'));
const VerifyEmail = page(() => import('./pages/auth/VerifyEmail.jsx'));
const ForgotPassword = page(() => import('./pages/auth/ForgotPassword.jsx'));
const ResetPassword = page(() => import('./pages/auth/ResetPassword.jsx'));
const AcceptInvitation = page(() => import('./pages/auth/AcceptInvitation.jsx'));

const CreateOrganisation = page(() => import('./pages/dashboard/CreateOrganisation.jsx'));
const Overview = page(() => import('./pages/dashboard/Overview.jsx'));
const Workspaces = page(() => import('./pages/dashboard/Workspaces.jsx'));
const WorkspaceDetail = page(() => import('./pages/dashboard/WorkspaceDetail.jsx'));
const Team = page(() => import('./pages/dashboard/Team.jsx'));
const Invitations = page(() => import('./pages/dashboard/Invitations.jsx'));
const Usage = page(() => import('./pages/dashboard/Usage.jsx'));
const Plans = page(() => import('./pages/dashboard/Plans.jsx'));
const Billing = page(() => import('./pages/dashboard/Billing.jsx'));
const Notifications = page(() => import('./pages/dashboard/Notifications.jsx'));
const AuditLogs = page(() => import('./pages/dashboard/AuditLogs.jsx'));
const OrgSettings = page(() => import('./pages/dashboard/OrgSettings.jsx'));
const Profile = page(() => import('./pages/dashboard/Profile.jsx'));
const Security = page(() => import('./pages/dashboard/Security.jsx'));

const AdminOverview = page(() => import('./pages/admin/AdminOverview.jsx'));
const AdminUsers = page(() => import('./pages/admin/AdminUsers.jsx'));
const AdminOrganisations = page(() => import('./pages/admin/AdminOrganisations.jsx'));
const AdminSubscriptions = page(() => import('./pages/admin/AdminSubscriptions.jsx'));
const AdminFlags = page(() => import('./pages/admin/AdminFlags.jsx'));
const AdminAudit = page(() => import('./pages/admin/AdminAudit.jsx'));
const AdminHealth = page(() => import('./pages/admin/AdminHealth.jsx'));

export default function App() {
  return (
    <Suspense fallback={<FullPageLoader />}>
      <Routes>
        {/* Public marketing pages */}
        <Route element={<PublicLayout />}>
          <Route path="/" element={<Landing />} />
          <Route path="/features" element={<Features />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/privacy" element={<Privacy />} />
        </Route>

        {/* Auth pages (signed-in users are redirected to the app) */}
        <Route element={<GuestRoute />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
        </Route>
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/invitations/accept" element={<AcceptInvitation />} />

        {/* Organisation app */}
        <Route path="/app" element={<ProtectedRoute />}>
          <Route index element={<AppHome />} />
          <Route path="new" element={<CreateOrganisation />} />
          <Route path=":orgId" element={<AppLayout />}>
            <Route index element={<Overview />} />
            <Route path="workspaces" element={<Workspaces />} />
            <Route path="workspaces/:workspaceId" element={<WorkspaceDetail />} />
            <Route path="team" element={<Team />} />
            <Route path="invitations" element={<RoleGuard roles={['owner', 'admin']}><Invitations /></RoleGuard>} />
            <Route path="usage" element={<RoleGuard roles={['owner', 'admin']}><Usage /></RoleGuard>} />
            <Route path="plans" element={<Plans />} />
            <Route path="billing" element={<RoleGuard roles={['owner']}><Billing /></RoleGuard>} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="audit-logs" element={<RoleGuard roles={['owner', 'admin']}><FeatureGuard feature="audit_logs" title="Audit logs are not available"><AuditLogs /></FeatureGuard></RoleGuard>} />
            <Route path="settings" element={<RoleGuard roles={['owner', 'admin']}><OrgSettings /></RoleGuard>} />
            <Route path="account/profile" element={<Profile />} />
            <Route path="account/security" element={<Security />} />
            <Route path="*" element={<NotFound inApp />} />
          </Route>
        </Route>

        {/* Super admin */}
        <Route path="/admin" element={<SuperAdminRoute><AdminLayout /></SuperAdminRoute>}>
          <Route index element={<AdminOverview />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="organisations" element={<AdminOrganisations />} />
          <Route path="subscriptions" element={<AdminSubscriptions />} />
          <Route path="feature-flags" element={<AdminFlags />} />
          <Route path="audit-logs" element={<AdminAudit />} />
          <Route path="health" element={<AdminHealth />} />
        </Route>

        <Route path="/home" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}
