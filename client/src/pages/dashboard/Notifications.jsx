import { Bell, CheckCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, PageHeader } from '../../components/ui/Card.jsx';
import { EmptyState } from '../../components/ui/States.jsx';
import { useNotifications } from '../../hooks/useNotifications.js';
import { timeAgo } from '../../utils/format.js';

export default function Notifications() {
  const { notifications, unreadCount, markRead, markAllRead, refresh, toast } = useNotifications();
  return (
    <>
      <PageHeader title="Notifications" description={unreadCount ? `${unreadCount} unread` : 'You are all caught up.'}
        actions={<><Button variant="secondary" onClick={refresh}>Refresh</Button><Button icon={CheckCheck} disabled={!unreadCount} onClick={() => markAllRead().then(() => toast.success('All notifications marked as read'))}>Mark all as read</Button></>} />
      <Card>
        {notifications.length === 0 ? <EmptyState icon={Bell} title="No notifications" description="Invitations, task assignments, role changes and plan updates show up here." /> : (
          <ul className="divide-y divide-line">
            {notifications.map((n) => (
              <li key={n._id} className={`flex items-start gap-3 px-5 py-4 ${n.isRead ? '' : 'bg-accent-soft/40'}`}>
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.isRead ? 'bg-line' : 'bg-accent'}`} aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{n.title}</p>
                  <p className="mt-0.5 text-sm text-muted">{n.message}</p>
                  <p className="mt-1 text-xs text-muted">{timeAgo(n.createdAt)}</p>
                </div>
                {!n.isRead && <Button variant="ghost" size="sm" onClick={() => markRead(n._id)}>Mark as read</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
