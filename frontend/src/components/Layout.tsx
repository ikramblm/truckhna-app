import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { useAuth, dashboardHome } from '../lib/auth';
import { api } from '../lib/api';
import { Icon, Logo } from './ui';

export function LangToggle({ className = '' }: { className?: string }) {
  const { lang, setLang } = useI18n();
  return (
    <button className={`btn-ghost !px-2.5 ${className}`} onClick={() => setLang(lang === 'ar' ? 'fr' : 'ar')} aria-label="language">
      <Icon name="globe" className="size-4" /> {lang === 'ar' ? 'FR' : 'عربي'}
    </button>
  );
}

export function useUnread() {
  const { user } = useAuth();
  const [counts, setCounts] = useState({ unread: 0, unreadMessages: 0 });
  useEffect(() => {
    if (!user) return;
    let alive = true;
    const load = () => api('/notifications').then((r) => alive && setCounts({ unread: r.unread, unreadMessages: r.unreadMessages })).catch(() => {});
    load();
    const id = setInterval(load, 20000);
    const on = () => load();
    window.addEventListener('th:notifications-changed', on);
    return () => { alive = false; clearInterval(id); window.removeEventListener('th:notifications-changed', on); };
  }, [user]);
  return counts;
}

export function Navbar() {
  const { t } = useI18n();
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const { unread } = useUnread();
  useEffect(() => setOpen(false), [loc.pathname, loc.search]);

  const links = [
    { to: '/', label: t('nav.home'), end: true },
    { to: '/trucks', label: t('nav.trucks') },
    { to: '/cargo', label: t('nav.cargo') },
    { to: '/services', label: t('nav.services') },
    { to: '/help', label: t('nav.help') },
  ];
  const linkCls = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-bold transition ${isActive ? 'text-brand-700 bg-brand-50' : 'text-neutral-700 hover:text-brand-700'}`;

  return (
    <header className="sticky top-0 z-[500] border-b border-black/5 bg-white/90 backdrop-blur">
      <div className="container-x flex h-16 items-center justify-between gap-4">
        <Link to="/" aria-label="TRUCKhna"><Logo /></Link>
        <nav className="hidden items-center gap-1 xl:flex">
          {links.map((l) => <NavLink key={l.to} to={l.to} end={l.end} className={linkCls}>{l.label}</NavLink>)}
        </nav>
        <div className="hidden items-center gap-2 xl:flex">
          <LangToggle />
          {user ? (
            <>
              <Link to={user.role === 'admin' ? '/admin' : '/dashboard/notifications'} className="btn-ghost relative !p-2" aria-label={t('dash.notifications')}>
                <Icon name="bell" />
                {unread > 0 && <span className="absolute -top-0.5 -end-0.5 grid min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{unread}</span>}
              </Link>
              <Link to={dashboardHome(user.role)} className="btn-primary"><Icon name="user" className="size-4" />{user.role === 'admin' ? t('nav.admin') : t('nav.dashboard')}</Link>
              <button className="btn-ghost !p-2" title={t('nav.logout')} onClick={async () => { await logout(); nav('/'); }}><Icon name="logout" /></button>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-ghost">{t('nav.login')}</Link>
              <Link to="/register" className="btn-primary">{t('nav.register')}</Link>
            </>
          )}
        </div>
        <button className="btn-ghost !p-2 xl:hidden" onClick={() => setOpen(!open)} aria-label="menu" aria-expanded={open}><Icon name={open ? 'x' : 'menu'} /></button>
      </div>
      {open && (
        <div className="border-t border-black/5 bg-white xl:hidden">
          <nav className="container-x flex flex-col gap-1 py-3">
            {links.map((l) => <NavLink key={l.to} to={l.to} end={l.end} className={linkCls}>{l.label}</NavLink>)}
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-black/5 pt-3">
              <LangToggle />
              {user ? (
                <>
                  <Link to={dashboardHome(user.role)} className="btn-primary flex-1">{user.role === 'admin' ? t('nav.admin') : t('nav.dashboard')}{unread > 0 && ` (${unread})`}</Link>
                  <button className="btn-light" onClick={async () => { await logout(); nav('/'); }}>{t('nav.logout')}</button>
                </>
              ) : (
                <>
                  <Link to="/login" className="btn-light flex-1">{t('nav.login')}</Link>
                  <Link to="/register" className="btn-primary flex-1">{t('nav.register')}</Link>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}

export function Footer() {
  const { t, lang } = useI18n();
  const [contact, setContact] = useState<{ email?: string; phone?: string }>({});
  useEffect(() => {
    api('/public/content').then((r) => setContact({
      email: r.items['footer.contact_email']?.[lang], phone: r.items['footer.contact_phone']?.[lang],
    })).catch(() => {});
  }, [lang]);
  return (
    <footer className="mt-16 bg-ink text-neutral-300">
      <div className="container-x grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-3 lg:col-span-2">
          <Logo light />
          <p className="max-w-md text-sm leading-7 text-neutral-400">{t('footer.about')}</p>
          {(contact.email || contact.phone) && (
            <p className="flex flex-wrap gap-4 text-sm">
              {contact.email && <a className="hover:text-white" href={`mailto:${contact.email}`}>{contact.email}</a>}
              {contact.phone && <a className="hover:text-white" href={`tel:${contact.phone}`} dir="ltr">{contact.phone}</a>}
            </p>
          )}
        </div>
        <div>
          <h3 className="mb-3 font-bold text-white">{t('footer.links')}</h3>
          <ul className="space-y-2 text-sm">
            <li><Link className="hover:text-white" to="/trucks">{t('nav.trucks')}</Link></li>
            <li><Link className="hover:text-white" to="/cargo">{t('nav.cargo')}</Link></li>
            <li><Link className="hover:text-white" to="/services">{t('nav.services')}</Link></li>
            <li><Link className="hover:text-white" to="/help">{t('nav.help')}</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="mb-3 font-bold text-white">{t('footer.account')}</h3>
          <ul className="space-y-2 text-sm">
            <li><Link className="hover:text-white" to="/login">{t('nav.login')}</Link></li>
            <li><Link className="hover:text-white" to="/register">{t('nav.register')}</Link></li>
            <li><Link className="hover:text-white" to="/subscribe">{t('pricing.title')}</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-neutral-500">© {new Date().getFullYear()} TRUCKhna — {t('footer.rights')}</div>
    </footer>
  );
}

export function PublicLayout() {
  const loc = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex-1"><Outlet /></main>
      <Footer />
    </div>
  );
}
