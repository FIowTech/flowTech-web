import GerentePage from "@/pages/gerente-page";
import TecnicoPage from "@/pages/tecnico-page";
import { useAuth } from "@/store/auth-store";
import { useState } from "react";

const VISOES = {
  gerente: "gerente",
  tecnico: "tecnico",
};
const VIEW_MODE_STORAGE_KEY = "flowtech:view-mode";

export default function HomePage() {
  const usuario = useAuth((state) => state.usuario);

  const podeAlternarVisao = (usuario?.nivel_acesso ?? 2) <= 1;
  const [visaoSelecionada, setVisaoSelecionada] = useState(() => {
    try {
      const valorSalvo = sessionStorage.getItem(VIEW_MODE_STORAGE_KEY);
      return valorSalvo === VISOES.tecnico || valorSalvo === VISOES.gerente
        ? valorSalvo
        : VISOES.gerente;
    } catch (error) {
      void error;
      return VISOES.gerente;
    }
  });

  const handleViewModeChange = (value) => {
    setVisaoSelecionada(value);
    try {
      sessionStorage.setItem(VIEW_MODE_STORAGE_KEY, value);
    } catch (error) {
      void error;
    }
  };

  const visaoAtual = podeAlternarVisao ? visaoSelecionada : VISOES.tecnico;

  if (visaoAtual === VISOES.gerente) {
    return (
      <GerentePage
        canSwitchView={podeAlternarVisao}
        viewMode={visaoSelecionada}
        onViewModeChange={handleViewModeChange}
      />
    );
  }

  return (
    <TecnicoPage
      canSwitchView={podeAlternarVisao}
      viewMode={visaoSelecionada}
      onViewModeChange={handleViewModeChange}
    />
  );
}
