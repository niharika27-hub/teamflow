import { fileUrl } from '../../services/api.js';
import { initials } from '../../utils/format.js';
import { cn } from './Button.jsx';

const sizes = { xs: 'size-5 text-[9px]', sm: 'size-7 text-[11px]', md: 'size-9 text-xs', lg: 'size-16 text-lg' };
const hues = [250, 200, 160, 30, 330, 280];

/** Shows the uploaded picture, or colourful initials generated from the name. */
export function Avatar({ name = '', src, kind = 'avatars', size = 'md', square, className }) {
  const hue = hues[(name.charCodeAt(0) || 0) % hues.length];
  const radius = square ? 'rounded-lg' : 'rounded-full';
  if (src) {
    return <img src={fileUrl(kind, src)} alt={name ? `${name}` : ''} className={cn('shrink-0 object-cover', sizes[size], radius, className)} />;
  }
  return (
    <span
      aria-hidden={!name}
      title={name}
      style={{ backgroundColor: `hsl(${hue} 70% 92%)`, color: `hsl(${hue} 55% 30%)` }}
      className={cn('inline-flex shrink-0 select-none items-center justify-center font-semibold', sizes[size], radius, className)}
    >
      {initials(name)}
    </span>
  );
}
