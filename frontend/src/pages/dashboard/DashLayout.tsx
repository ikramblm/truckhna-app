import { NavLink, Outlet, Link } from 'react-router-dom';
import { useI18n } from '../../lib/i18n';
import { useAuth } from '../../lib/auth';
import { fmtDate } from '../../lib/data';
import { Icon } from '../../components/ui';
import { useUnread } from '../../components/Layout';

export default function DashLayout() {
  const { t, lang } = useI18n();
  const { user, hasAccess, subscription } = useAuth();
  const { unread, unreadMessages } = useUnread();
  if (!user) return null;
  const items = user.role === 'customer'
    ? [
        { to: '/dashboard', icon: 'home', label: t('dash.overview'), end: true },
        { to: '/dashboard/requests', icon: 'box', label: t('dash.requests') },
        { to: '/dashboard/requests/new', icon: 'plus', label: t('dash.newRequest') },
        { to: '/trucks', icon: 'truck', label: t('nav.trucks') },
        { to: '/dashboard/favorites', icon: 'heart', label: t('dash.favorites') },
        { to: '/dashboard/messages', icon: 'chat', label: t('dash.messages'), badge: unreadMessages },
        { to: '/dashboard/notifications', icon: 'bell', label: t('dash.notifications'), badge: unread },
        { to: '/dashboard/subscription', icon: 'card', label: t('dash.subscription') },
        { to: '/dashboard/settings', icon: 'settings', label: t('dash.settings') },
      ]
    : [
        { to: '/dashboard', icon: 'home', label: t('dash.overview'), end: true },
        { to: '/dashboard/trucks', icon: 'truck', label: t('dash.trucks') },
        { to: '/dashboard/offers', icon: 'route', label: t('dash.offers') },
        { to: '/dashboard/available-cargo', icon: 'box', label: t('dash.availableCargo') },
        { to: '/dashboard/deliveries', icon: 'check', label: t('dash.deliveries') },
        { to: '/dashboard/messages', icon: 'chat', label: t('dash.messages'), badge: unreadMessages },
        { to: '/dashboard/notifications', icon: 'bell', label: t('dash.notifications'), badge: unread },
        { to: '/dashboard/subscription', icon: 'card', label: t('dash.subscription') },
        { to: '/dashboard/settings', icon: 'settings', label: t('dash.settings') },
      ];

  return (
    <div className="container-x grid gap-6 py-6 lg:grid-cols-[250px_1fr]">
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <div className="card overflow-hidden">
          <div className="bg-brand-900 p-4 text-white">
            <p className="text-xs text-brand-200">{t(`role.${user.role}` as any)}</p>
            <p className="truncate font-black">{user.full_name}</p>
            <Link to="/dashboard/subscription" className={`chip mt-2 ${hasAccess ? 'bg-brand-500/30 text-brand-100' : 'bg-red-500/90 text-white'}`}>
              {hasAccess ? `${t('sub.until')} ${fmtDate(subscription?.access_ends_at || subscription?.expires_at, lang)}` : t('sub.inactive')}
            </Link>
          </div>
          <nav className="flex gap-1 overflow-x-auto p-2 lg:flex-col">
            {items.map((i) => (
              <NavLink key={i.to} to={i.to} end={i.end}
                className={({ isActive }) => `flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-bold ${isActive ? 'bg-brand-50 text-brand-800' : 'text-neutral-600 hover:bg-neutral-50'}`}>
                <Icon name={i.icon} className="size-4" /><span className="flex-1 whitespace-nowrap">{i.label}</span>
                {!!i.badge && <span className="grid min-w-5 place-items-center rounded-full bg-red-600 px-1.5 text-[10px] text-white">{i.badge}</span>}
              </NavLink>
            ))}
          </nav>
        </div>
      </aside>
      <section className="min-w-0"><Outlet /></section>
    </div>
  );
}

export function PageHead({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-black text-ink">{title}</h1>
      {action}
    </div>
  );
}
