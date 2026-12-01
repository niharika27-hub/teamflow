import { PageHeader } from '../../components/ui/Card.jsx';
import { AuditTable } from '../dashboard/AuditLogs.jsx';
import { adminApi } from '../../services/endpoints.js';

export default function AdminAudit() {
  return (
    <>
      <PageHeader title="Platform audit logs" description="Actions across every organisation and platform-level changes." />
      <AuditTable load={(p) => adminApi.auditLogs(p)} deps={[]} showOrg />
    </>
  );
}
