import { Navigate, Route, Routes } from 'react-router-dom';
import GuestLayout from './components/GuestLayout';
import DiscoveryPage from './features/discovery/DiscoveryPage';
import RestaurantPage from './features/restaurant/RestaurantPage';
import TableEntryPage from './features/table/TableEntryPage';
import SessionLayout from './features/table/SessionLayout';
import SessionMenuPage from './features/menu/SessionMenuPage';
import CartPage from './features/cart/CartPage';
import OrdersPage from './features/orders/OrdersPage';
import BillPage from './features/orders/BillPage';
import ReviewPage from './features/orders/ReviewPage';
import StaffLoginPage from './features/staff/StaffLoginPage';
import StaffLayout from './features/staff/StaffLayout';
import BoardPage from './features/staff/BoardPage';
import StaffMenuPage from './features/staff/StaffMenuPage';
import StaffTablesPage from './features/staff/StaffTablesPage';
import { EmptyState } from './components/AsyncStates';

export default function App() {
  return (
    <Routes>
      <Route element={<GuestLayout />}>
        <Route index element={<DiscoveryPage />} />
        <Route path="r/:slug" element={<RestaurantPage />} />
        <Route path="t/:qrToken" element={<TableEntryPage />} />
        <Route path="s/:sessionId" element={<SessionLayout />}>
          <Route index element={<SessionMenuPage />} />
          <Route path="cart" element={<CartPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="bill" element={<BillPage />} />
          <Route path="review" element={<ReviewPage />} />
        </Route>
      </Route>

      <Route path="staff/login" element={<StaffLoginPage />} />
      <Route path="staff" element={<StaffLayout />}>
        <Route index element={<Navigate to="board" replace />} />
        <Route path="board" element={<BoardPage />} />
        <Route path="menu" element={<StaffMenuPage />} />
        <Route path="tables" element={<StaffTablesPage />} />
      </Route>

      <Route
        path="*"
        element={
          <div className="container py-5">
            <EmptyState title="Page not found" description="That link does not go anywhere." />
          </div>
        }
      />
    </Routes>
  );
}
