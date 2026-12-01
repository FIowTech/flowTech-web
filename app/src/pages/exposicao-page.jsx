import { GraficoComponentesHardware } from "@/components/dashboard/exposicao/grafico-componentes";
import { GraficoEvolucaoExposicao } from "@/components/dashboard/exposicao/grafico-evolucao";
import { GraficoRankingPorticos } from "@/components/dashboard/exposicao/grafico-ranking";
import { ResumoCards } from "@/components/dashboard/exposicao/resumo-card";
import { Relogio } from "@/components/relogio";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFetchGoldExposicao } from "@/hooks/useFetchGoldExposicao";
import { Info } from "lucide-react";
import { useEffect, useState } from "react";

const HARDWARE_VAZIO = {
  specs: {
    host: "-",
    cpu: "-",
    ram: "-",
    disco: "-",
  },
  componentes: [],
};

const OPCOES_PERIODO = [
  { label: "Mês atual", value: "mes-atual" },
  { label: "Último mês", value: "ultimo-mes" },
  { label: "Últimos 7 dias", value: "7d" },
  { label: "Últimos 30 dias", value: "30d" },
  { label: "Últimos 90 dias", value: "90d" },
];

export default function ExposicaoPage() {
  const [periodoGeral, setPeriodoGeral] = useState("mes-atual");
  const [porticoSelecionado, setPorticoSelecionado] = useState("");
  const [jaCarregouUmaVez, setJaCarregouUmaVez] = useState(false);

  // Estados do modal de Período
  const [openPeriodo, setOpenPeriodo] = useState(false);
  const [periodoTemp, setPeriodoTemp] = useState(periodoGeral);

  const {
    resumo,
    ranking,
    hardwarePorPortico,
    evolucaoPorPortico,
    isLoading,
    error,
  } = useFetchGoldExposicao(periodoGeral);

  // Marca quando a primeira busca termina
  useEffect(() => {
    if (!isLoading) {
      setJaCarregouUmaVez(true);
    }
  }, [isLoading]);

  // Mantém o pórtico selecionado sincronizado quando o ranking atualiza
  useEffect(() => {
    if (ranking.length === 0) {
      setPorticoSelecionado("");
      return;
    }

    const existeNoRanking = ranking.some(
      (item) => item.portico === porticoSelecionado,
    );

    if (!existeNoRanking) {
      setPorticoSelecionado(ranking[0].portico);
    }
  }, [ranking, porticoSelecionado]);

  const handleOpenPeriodoChange = (isOpen) => {
    if (isOpen) {
      setPeriodoTemp(periodoGeral);
    }
    setOpenPeriodo(isOpen);
  };

  const handleAplicarPeriodo = () => {
    setPeriodoGeral(periodoTemp);
    setOpenPeriodo(false);
  };

  const handleLimparPeriodo = () => {
    const periodoPadrao = "mes-atual";
    setPeriodoTemp(periodoPadrao);
    setPeriodoGeral(periodoPadrao);
  };

  const labelPeriodoAtual =
    OPCOES_PERIODO.find((p) => p.value === periodoGeral)?.label ?? periodoGeral;

  const dadosHardwareAtual =
    (porticoSelecionado && hardwarePorPortico[porticoSelecionado]) ||
    HARDWARE_VAZIO;

  const dadosEvolucaoAtual =
    (porticoSelecionado && evolucaoPorPortico[porticoSelecionado]) || [];

  const resumoPortico = (() => {
    const totais = dadosHardwareAtual?.totais;

    if (!porticoSelecionado || !totais) {
      return {
        ...resumo,
        portico: porticoSelecionado || null,
        variacaoPct: dadosHardwareAtual?.variacaoPct ?? null,
      };
    }

    return {
      ...resumo,
      portico: porticoSelecionado,
      variacaoPct: dadosHardwareAtual?.variacaoPct ?? null,
      total: totais.total.toLocaleString("pt-BR"),
      comerciais: totais.comerciais.toLocaleString("pt-BR"),
      passeios: totais.passeios.toLocaleString("pt-BR"),
      motos: totais.motos.toLocaleString("pt-BR"),
    };
  })();

  const carregamentoInicial = isLoading && !jaCarregouUmaVez;

  return (
    <div className="w-full min-h-dvh flex flex-col gap-4 bg-background-dark">
      <Card className="w-full bg-background border border-border rounded-md">
        <CardContent className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs text-text-muted">
              Período: {labelPeriodoAtual}
              {porticoSelecionado ? ` • Pórtico: ${porticoSelecionado}` : ""}
            </p>
            <div className="flex items-center gap-2">
              <h2 className="font-heading text-xl font-semibold">
                Exposição de Veículos nos Pórticos
              </h2>
              <Dialog>
                <DialogTrigger
                  render={
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Entenda o conceito de Exposição de Veículos nos Pórticos"
                    >
                      <Info className="h-4 w-4" />
                    </Button>
                  }
                />

                <DialogContent className="sm:max-w-md">
                  <DialogHeader>
                    <h2 className="font-bold text-lg">
                      O que é Exposição de Veículos nos Pórticos?
                    </h2>
                  </DialogHeader>

                  <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">
                    <p>
                      Representa o{" "}
                      <strong className="text-foreground">
                        volume de veículos
                      </strong>{" "}
                      (passeio, comerciais e motos) detectados passando pelos
                      pórticos de monitoramento durante falhas ou
                      irregularidades do servidor.
                    </p>
                    <p>
                      Esse indicador permite dimensionar o impacto operacional
                      de cada incidente de hardware (CPU, RAM, SWAP, disco ou
                      rede) sobre o fluxo viário monitorado no período
                      selecionado.
                    </p>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>

          <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center">
            {/* Filtro rápido de Pórtico */}
            {ranking.length > 0 && (
              <Select
                value={porticoSelecionado}
                onValueChange={setPorticoSelecionado}
                disabled={isLoading}
              >
                <SelectTrigger className="w-full sm:w-[180px] cursor-pointer bg-white dark:bg-white text-zinc-950">
                  <SelectValue placeholder="Selecione um pórtico" />
                </SelectTrigger>

                <SelectContent className="bg-white dark:bg-white text-zinc-950">
                  {ranking.map((item) => (
                    <SelectItem key={item.portico} value={item.portico}>
                      {item.portico}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            {/* Filtro de Período com Dialog */}
            <Dialog open={openPeriodo} onOpenChange={handleOpenPeriodoChange}>
              <DialogTrigger
                render={
                  <Button
                    type="button"
                    disabled={isLoading}
                    className="cursor-pointer"
                  >
                    Período
                  </Button>
                }
              />

              <DialogContent>
                <DialogHeader>
                  <h1 className="font-bold text-2xl">Filtrar por Período</h1>
                </DialogHeader>

                <div className="space-y-3">
                  <h3 className="font-normal">Período</h3>

                  <div className="grid grid-cols-2 gap-2">
                    {OPCOES_PERIODO.map((item) => (
                      <Button
                        key={item.value}
                        type="button"
                        variant={
                          periodoTemp === item.value ? "default" : "outline"
                        }
                        onClick={() => setPeriodoTemp(item.value)}
                      >
                        {item.label}
                      </Button>
                    ))}
                  </div>
                </div>

                <div className="flex justify-between gap-2 pt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={handleLimparPeriodo}
                  >
                    Limpar filtro
                  </Button>

                  <Button type="button" onClick={handleAplicarPeriodo}>
                    Aplicar filtro
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            <div className="hidden sm:block">
              <Relogio />
            </div>
          </div>
        </CardContent>
      </Card>

      {error && (
        <div className="border border-destructive/50 bg-destructive/10 text-destructive rounded-md px-4 py-3 text-sm">
          {error}
        </div>
      )}

      {carregamentoInicial ? (
        <div className="flex flex-col gap-4 animate-pulse">
          {/* Skeleton dos KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="h-28 rounded-lg bg-muted/50 border border-border/50" />
            <div className="h-28 rounded-lg bg-muted/50 border border-border/50" />
            <div className="h-28 rounded-lg bg-muted/50 border border-border/50" />
            <div className="h-28 rounded-lg bg-muted/50 border border-border/50" />
          </div>

          {/* Skeleton do Ranking e Hardware */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 h-80 rounded-lg bg-muted/50 border border-border/50" />
            <div className="lg:col-span-5 h-80 rounded-lg bg-muted/50 border border-border/50" />
          </div>

          {/* Skeleton da Evolução Temporal */}
          <div className="h-72 rounded-lg bg-muted/50 border border-border/50" />
        </div>
      ) : (
        <div
          className={`flex flex-col gap-4 transition-opacity duration-200 ${
            isLoading ? "opacity-50 pointer-events-none" : "opacity-100"
          }`}
        >
          {/* 1. TOPO: KPIs */}
          <ResumoCards resumo={resumoPortico} />

          {/* 2. MEIO: RANKING À ESQUERDA + HARDWARE À DIREITA */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-7">
              <GraficoRankingPorticos
                dados={ranking}
                porticoSelecionado={porticoSelecionado}
                onSelectPortico={setPorticoSelecionado}
              />
            </div>

            <div className="lg:col-span-5">
              <GraficoComponentesHardware
                porticos={ranking.map((item) => item.portico)}
                porticoSelecionado={porticoSelecionado}
                onSelectPortico={setPorticoSelecionado}
                dadosPortico={dadosHardwareAtual}
              />
            </div>
          </section>

          {/* 3. BASE: EVOLUÇÃO TEMPORAL DO PÓRTICO SELECIONADO */}
          <GraficoEvolucaoExposicao
            porticoSelecionado={porticoSelecionado}
            dadosEvolucao={dadosEvolucaoAtual}
            periodo={periodoGeral}
          />
        </div>
      )}
    </div>
  );
}
