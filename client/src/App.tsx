import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import ProtectedRoute from "./auth/ProtectedRoute";
import AppLayout from "./components/AppLayout";
import LoginPage from "./pages/LoginPage";
import ComingSoonPage from "./pages/ComingSoonPage";
import ProductsPage from "./pages/products/ProductsPage";
import OrdersPage from "./pages/orders/OrdersPage";
import NewOrderPage from "./pages/orders/NewOrderPage";
import OrderDetailPage from "./pages/orders/OrderDetailPage";
import DashboardPage from "./pages/dashboard/DashboardPage";
import AuditLogsPage from "./pages/audit/AuditLogsPage";
import UsersPage from "./pages/users/UsersPage";

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user?.role === "staff" ? "/orders" : "/dashboard"} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<HomeRedirect />} />
          <Route element={<ProtectedRoute roles={["admin", "manager"]} />}>
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="audit-logs" element={<AuditLogsPage />} />
          </Route>
          <Route path="products" element={<ProductsPage />} />
          <Route path="orders" element={<OrdersPage />} />
          <Route path="orders/new" element={<NewOrderPage />} />
          <Route path="orders/:id" element={<OrderDetailPage />} />
          <Route element={<ProtectedRoute roles={["admin"]} />}>
            <Route path="users" element={<UsersPage />} />
          </Route>
          <Route
            path="*"
            element={<ComingSoonPage title="Page not found" description="That page doesn't exist." />}
          />
        </Route>
      </Route>
    </Routes>
  );
}