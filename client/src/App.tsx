import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./auth/AuthContext";
import ProtectedRoute from "./auth/ProtectedRoute";
import AppLayout from "./components/AppLayout";
import PageSpinner from "./components/PageSpinner";
import ComingSoonPage from "./pages/ComingSoonPage";
import LoginPage from "./pages/LoginPage";

const DashboardPage = lazy(() => import("./pages/dashboard/DashboardPage"));
const ProductsPage = lazy(() => import("./pages/products/ProductsPage"));
const OrdersPage = lazy(() => import("./pages/orders/OrdersPage"));
const NewOrderPage = lazy(() => import("./pages/orders/NewOrderPage"));
const OrderDetailPage = lazy(() => import("./pages/orders/OrderDetailPage"));
const AuditLogsPage = lazy(() => import("./pages/audit/AuditLogsPage"));
const UsersPage = lazy(() => import("./pages/users/UsersPage"));

function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user?.role === "staff" ? "/orders" : "/dashboard"} replace />;
}

export default function App() {
  return (
    <Suspense fallback={<PageSpinner />}>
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
    </Suspense>
  );
}