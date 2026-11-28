import { Toaster } from "@/components/ui/toast";
import "@/index.css";
import AuthLayout from "@/pages/auth-layout";
import DashboardLayout from "@/pages/dashboard-layout";
import EmbarcadosDetalhesPage from "@/pages/embarcado-detalhes-page";
import EmbarcadosPage from "@/pages/embarcados-page";
import EmpresaPage from "@/pages/empresa-page";
import EquipePage from "@/pages/equipe-page";
// import HomePage from "@/pages/home-page";
import AlertasPage from "@/pages/alertas-page";
import LandingPage from "@/pages/landing-page";
import LoginPage from "@/pages/login-page";
import HomePage from "@/pages/marcio-page";
import NotFoundPage from "@/pages/not-found-page";
import RegisterPage from "@/pages/register-page";
import { useAuth } from "@/store/auth-store";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { ThemeProvider } from "./components/theme-provider";
import ExposicaoPage from "./pages/exposicao-page.jsx";
import JiraPage from "./pages/jira-page";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider defaultTheme="light">
        <App />
      </ThemeProvider>
    </BrowserRouter>
    <Toaster />
  </StrictMode>,
);

export function App() {
  const isLoggedIn = useAuth((state) => state.isLoggedIn);

  return (
    <Routes>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/cadastrar" element={<RegisterPage />} />
        <Route path="/cadastrar/empresa" element={<EmpresaPage />} />
      </Route>

      {isLoggedIn ? (
        <Route element={<DashboardLayout />}>
          <Route index element={<HomePage />} />
          <Route path="/embarcados" element={<EmbarcadosPage />} />
          <Route path="/embarcados/:id" element={<EmbarcadosDetalhesPage />} />
          {/* <Route path="/alertas" element={<AlertasPage />} /> */}
          <Route path="/equipe" element={<EquipePage />} />
          <Route path="/alertas" element={<AlertasPage />} />
          <Route path="/jira" element={<JiraPage />} />
          <Route path="/exposicao" element={<ExposicaoPage />} />
        </Route>
      ) : (
        <Route path="/" element={<LandingPage />} />
      )}

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
