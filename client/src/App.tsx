import { useSyncExternalStore } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { getCurrency, subscribeToCurrency } from "./lib/format";
import { AuthProvider } from "./context/AuthContext";
import { ThemeProvider } from "./context/ThemeContext";
import { ToastProvider } from "./context/ToastContext";
import ProtectedRoute from "./components/ProtectedRoute";
import AppLayout from "./components/AppLayout";
import Login from "../src/Pages/Login";
import Dashboard from "../src/Pages/Dashboard";
import Transactions from "../src/Pages/Transactions";
import Budgets from "../src/Pages/Budgets";
import ImportTransactions from "../src/Pages/ImportTransactions";
import Recurring from "../src/Pages/Recurring";
import Categories from "../src/Pages/Categories";
import Settings from "../src/Pages/Settings";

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