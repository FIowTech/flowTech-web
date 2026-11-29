import GerentePage from "@/pages/gerente-page";
import TecnicoPage from "@/pages/tecnico-page";
import { useAuth } from "@/store/auth-store";
import { useState } from "react";

const VISOES = {
  gerente: "gerente",
  tecnico: "tecnico",
};

export default function HomePage() {
  const usuario = useAuth((state) => state.usuario);

  const podeAlternarVisao = (usuario?.nivel_acesso ?? 2) <= 1;
  const [visaoSelecionada, setVisaoSelecionada] = useState(VISOES.gerente);

  const visaoAtual = podeAlternarVisao ? visaoSelecionada : VISOES.tecnico;

  if (visaoAtual === VISOES.gerente) {
    return (
      <GerentePage
        canSwitchView={podeAlternarVisao}
        viewMode={visaoSelecionada}
        onViewModeChange={setVisaoSelecionada}
      />
    );
  }

  return (
    <TecnicoPage
      canSwitchView={podeAlternarVisao}
      viewMode={visaoSelecionada}
      onViewModeChange={setVisaoSelecionada}
    />
  );
}
