import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '../../components/ui/States.jsx';
import { Button } from '../../components/ui/Button.jsx';

export default function NotFound({ inApp }) {
  return (
    <div className={inApp ? 'pt-10' : 'mx-auto max-w-md pt-32'}>
      <EmptyState
        icon={Compass}
        title="404 - Page not found"
        description="The page you are looking for does not exist or has moved."
        action={<Link to={inApp ? '/app' : '/'}><Button variant="secondary">{inApp ? 'Back to dashboard' : 'Back to home'}</Button></Link>}
      />
    </div>
  );
}
