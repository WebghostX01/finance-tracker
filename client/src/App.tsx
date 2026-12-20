import { lazy, useSyncExternalStore } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { getCurrency, subscribeToCurrency } from "./lib/format";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { ToastProvider } from "./context/ToastContext";
import ProtectedRoute from "./components/ProtectedRoute";
import AppLayout from "./components/AppLayout";
import Login from "./Pages/Login";

// Each page is its own file, downloaded the first time it's opened, so the login page doesn't
// wait for the charts library, the CSV parser and every other page. (AppLayout shows a skeleton
// while one loads.)
const Dashboard = lazy(() => import("./Pages/Dashboard"));
const Transactions = lazy(() => import("./Pages/Transactions"));
const Budgets = lazy(() => import("./Pages/Budgets"));
const ImportTransactions = lazy(() => import("./Pages/ImportTransactions"));
const Recurring = lazy(() => import("./Pages/Recurring"));
const Goals = lazy(() => import("./Pages/Goals"));
const Categories = lazy(() => import("./Pages/Categories"));
const Settings = lazy(() => import("./Pages/Settings"));

export default function App() {
  // switching currency re-renders every page, so amounts are re-formatted (and data refetched)
  const currency = useSyncExternalStore(subscribeToCurrency, getCurrency);

  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes key={currency}>
              <Route path="/login" element={<Login />} />
              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/" element={<Dashboard />} />
                <Route path="/transactions" element={<Transactions />} />
                <Route path="/budgets" element={<Budgets />} />
                <Route path="/import" element={<ImportTransactions />} />
                <Route path="/recurring" element={<Recurring />} />
                <Route path="/goals" element={<Goals />} />
                <Route path="/categories" element={<Categories />} />
                <Route path="/settings" element={<Settings />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}