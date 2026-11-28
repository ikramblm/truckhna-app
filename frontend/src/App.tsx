import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { I18nProvider, useI18n } from './lib/i18n';
import { AuthProvider } from './lib/auth';
import { DataProvider, vehicleLabel, cargoLabel, VEHICLE_TYPES, CARGO_TYPES } from './lib/data';
import { PublicLayout } from './components/Layout';
import { Icon, useAsync } from './components/ui';
import { api } from './lib/api';
import Home from './pages/Home';
import Market from './pages/Market';
import Subscribe, { PaymentPage, PaymentReturn } from './pages/Subscribe';
import { Login, Register, RequireAuth } from './pages/Auth';
import { CargoDetail, OfferDetail, ProviderProfile } from './pages/Details';
import DashLayout from './pages/dashboard/DashLayout';
import { Messages, Notifications, Overview, Settings, SubscriptionPage } from './pages/dashboard/Shared';
import { Favorites, MyRequests, RequestForm } from './pages/dashboard/Customer';
import { AvailableCargo, Deliveries, MyOffers, OfferForm, Trucks } from './pages/dashboard/Provider';
import { AdminActivity, AdminContent, AdminLayout, AdminListings, AdminOverview, AdminPayments, AdminPlans, AdminReports, AdminSubscriptions, AdminUserDetail, AdminUsers } from './pages/admin/Admin';

function ContentPage({ kind }: { kind: 'services' | 'help' }) {
  const { t, lang } = useI18n();
  const { data } = useAsync(() => api('/public/content'), []);
  const body = data?.items?.[`${kind}.body`]?.[lang];
  return (
    <div className="container-x space-y-8 py-12">
      <h1 className="text-3xl font-black">{t(kind === 'services' ? 'nav.services' : 'nav.help')}</h1>
      {body && <p className="card max-w-3xl whitespace-pre-line p-6 leading-8 text-neutral-700">{body}</p>}
      {kind === 'services' ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card p-6"><h2 className="mb-3 flex items-center gap-2 font-black"><Icon name="truck" className="text-brand-600" />{t('search.vehicle')}</h2>
            <div className="flex flex-wrap gap-2">{VEHICLE_TYPES.map((v) => <span key={v} className="chip bg-brand-50 text-brand-800">{vehicleLabel(v, lang)}</span>)}</div></div>
          <div className="card p-6"><h2 className="mb-3 flex items-center gap-2 font-black"><Icon name="box" className="text-amber-600" />{t('search.cargoType')}</h2>
            <div className="flex flex-wrap gap-2">{CARGO_TYPES.map((v) => <span key={v} className="chip bg-amber-50 text-amber-800">{cargoLabel(v, lang)}</span>)}</div></div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {[['user', t('nav.register'), t('auth.paidNotice')], ['card', t('pricing.title'), t('sub.renewNote')], ['chat', t('dash.messages'), t('benefits.3.d')]].map(([i, h, p]) => (
            <div key={h} className="card p-5"><Icon name={i} className="mb-2 text-brand-600" /><h2 className="font-black">{h}</h2><p className="mt-1 text-sm text-neutral-600">{p}</p></div>
          ))}
        </div>
      )}
      <Link to="/register" className="btn-primary">{t('nav.register')}</Link>
    </div>
  );
}

function NotFound() {
  const { t } = useI18n();
  return <div className="container-x py-24 text-center"><h1 className="text-3xl font-black">404</h1><p className="mt-2 text-neutral-500">{t('notfound')}</p><Link to="/" className="btn-primary mt-6">{t('nav.home')}</Link></div>;
}

export default function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <DataProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<PublicLayout />}>
                <Route index element={<Home />} />
                <Route path="trucks" element={<Market kind="trucks" />} />
                <Route path="trucks/:id" element={<OfferDetail />} />
                <Route path="cargo" element={<Market kind="cargo" />} />
                <Route path="cargo/:id" element={<CargoDetail />} />
                <Route path="providers/:id" element={<ProviderProfile />} />
                <Route path="services" element={<ContentPage kind="services" />} />
                <Route path="help" element={<ContentPage kind="help" />} />
                <Route path="login" element={<Login />} />
                <Route path="register" element={<Register />} />
                <Route path="subscribe" element={<Subscribe />} />
                <Route path="payment/return" element={<RequireAuth><PaymentReturn /></RequireAuth>} />
                <Route path="payment/:id" element={<RequireAuth><PaymentPage /></RequireAuth>} />
                <Route path="dashboard" element={<RequireAuth role={['customer', 'provider']}><DashLayout /></RequireAuth>}>
                  <Route index element={<Overview />} />
                  <Route path="requests" element={<MyRequests />} />
                  <Route path="requests/new" element={<RequestForm />} />
                  <Route path="requests/:id/edit" element={<RequestForm />} />
                  <Route path="favorites" element={<Favorites />} />
                  <Route path="trucks" element={<Trucks />} />
                  <Route path="offers" element={<MyOffers />} />
                  <Route path="offers/new" element={<OfferForm />} />
                  <Route path="offers/:id/edit" element={<OfferForm />} />
                  <Route path="available-cargo" element={<AvailableCargo />} />
                  <Route path="deliveries" element={<Deliveries />} />
                  <Route path="messages" element={<Messages />} />
                  <Route path="messages/:id" element={<Messages />} />
                  <Route path="notifications" element={<Notifications />} />
                  <Route path="subscription" element={<SubscriptionPage />} />
                  <Route path="settings" element={<Settings />} />
                </Route>
                <Route path="admin" element={<RequireAuth role="admin"><AdminLayout /></RequireAuth>}>
                  <Route index element={<AdminOverview />} />
                  <Route path="users" element={<AdminUsers />} />
                  <Route path="users/:id" element={<AdminUserDetail />} />
                  <Route path="subscriptions" element={<AdminSubscriptions />} />
                  <Route path="plans" element={<AdminPlans />} />
                  <Route path="payments" element={<AdminPayments />} />
                  <Route path="listings" element={<AdminListings />} />
                  <Route path="reports" element={<AdminReports />} />
                  <Route path="content" element={<AdminContent />} />
                  <Route path="activity" element={<AdminActivity />} />
                </Route>
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </BrowserRouter>
        </DataProvider>
      </AuthProvider>
    </I18nProvider>
  );
}
