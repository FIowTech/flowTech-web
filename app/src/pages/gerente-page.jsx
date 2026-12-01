import {
  GraficoBarrasHorizontaisJira,
  GraficoDonut,
} from "@/components/dashboard/graficos";
import { InsightsChamados } from "@/components/dashboard/insights-chamados";
import { InsightsPeriodo } from "@/components/dashboard/insights-periodo";
import { Relogio } from "@/components/relogio";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useFetchEmbarcados } from "@/hooks/useFetchEmbarcados";
import { useFetchEmpresa } from "@/hooks/useFetchEmpresa";
import { useFetchGoldAlertasComponentes } from "@/hooks/useFetchGoldAlertasComponentes";
import { useFetchJiraEquipe } from "@/hooks/useFetchJiraEquipe";
import { useAuth } from "@/store/auth-store";
import { useState } from "react";

export default function HomePage({
  canSwitchView = false,
  viewMode = "gerente",
  onViewModeChange,
}) {
  const usuario = useAuth((state) => state.usuario);
  const { empresa } = useFetchEmpresa();
  const { embarcados } = useFetchEmbarcados();

  // Estados dos filtros
  const [open, setOpen] = useState(false);
  const [periodo, setPeriodo] = useState("atual");
  const [servidorSelecionado, setServidorSelecionado] = useState("todos");

  const servidorApelido =
    servidorSelecionado === "todos"
      ? "Todos os servidores"
      : embarcados?.find(
          (servidor) =>
            String(servidor.id_embarcado) === String(servidorSelecionado),
        )?.apelido || servidorSelecionado;

  const { componentes: componentesAlertas, totalAlertas } =
    useFetchGoldAlertasComponentes(periodo, servidorSelecionado);

  const { labels: labelsJira, valores: valoresJira } = useFetchJiraEquipe();

  // useMemo guarda o resultado e só refaz o filtro quando a busca ou os dados mudam.
  return (
    <div className="w-full flex flex-col gap-4">
      {/* topbar */}
      <Card className="w-full bg-background border border-border rounded-md">
        <CardContent className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs text-text-muted">
              Olá, {usuario?.nome ?? "usuário"}!
            </p>
            <h2 className="font-heading text-xl font-semibold">
              {empresa?.razao_social}
            </h2>
          </div>

          <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center">
            {canSwitchView && (
              <div className="flex items-center gap-2 sm:min-w-[220px] sm:justify-end">
                <Label
                  htmlFor="ver-como-home"
                  className="text-xs text-muted-foreground"
                >
                  Ver como
                </Label>
                <Select
                  value={viewMode}
                  onValueChange={(value) => onViewModeChange?.(value)}
                >
                  <SelectTrigger
                    id="ver-como-home"
                    className="w-full sm:w-[140px]"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="gerente">Gerente</SelectItem>
                    <SelectItem value="tecnico">Técnico</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="hidden sm:block">
              <Relogio />
            </div>
          </div>
        </CardContent>
      </Card>
      <section className="w-full">
        <Card size="sm" className="border border-border xl:col-span-8">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-medium">
                Quantidade de Capturas irregulares por Componente
              </span>
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger
                  render={
                    <Button type="button" className="cursor-pointer">
                      Filtros
                    </Button>
                  }
                />

                <DialogContent>
                  <DialogHeader>
                    <h1 className="font-bold text-2xl">Filtros da Dashboard</h1>
                    <h3 className="font-normal">Servidor</h3>

                    <Select
                      value={servidorSelecionado}
                      onValueChange={setServidorSelecionado}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Selecione um servidor" />
                      </SelectTrigger>

                      <SelectContent>
                        <SelectItem value="todos">
                          Todos os Servidores
                        </SelectItem>

                        {embarcados.map((embarcado) => (
                          <SelectItem
                            key={embarcado.id_embarcado}
                            value={String(embarcado.id_embarcado)}
                          >
                            {embarcado.apelido}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </DialogHeader>

                  <div className="space-y-5">
                    <div className="space-y-3">
                      <h3 className="font-normal">Período</h3>

                      <div className="grid grid-cols-2 gap-2">
                        {[
                          { label: "Atual", value: "atual" },
                          { label: "Últimos 7 dias", value: "7d" },
                          { label: "Últimos 15 dias", value: "15d" },
                          { label: "Últimos 30 dias", value: "30d" },
                        ].map((item) => (
                          <Button
                            key={item.value}
                            type="button"
                            variant={
                              periodo === item.value ? "default" : "outline"
                            }
                            onClick={() => setPeriodo(item.value)}
                          >
                            {item.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-between gap-2 pt-2">
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setServidorSelecionado("todos");
                        setPeriodo("atual");
                      }}
                    >
                      Limpar filtros
                    </Button>

                    <Button onClick={() => setOpen(false)}>
                      Aplicar filtros
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
            <div className="flex flex-col">
              <span className="text-muted-foreground text-sm">
                Servidor: {servidorApelido}
              </span>
              <span className="text-muted-foreground text-sm">
                Período: {periodo}
              </span>
            </div>
          </CardHeader>
          <CardContent className="flex justify-center p-2 sm:p-5 -space-y-2">
            <div className="m-2">
              <GraficoDonut
                labels={componentesAlertas.map((componente) =>
                  componente.nome.toUpperCase(),
                )}
                linhas={[
                  {
                    valores: componentesAlertas.map(
                      (componente) => componente.total,
                    ),
                    cores: ["#ef4444", "#f59e0b", "#3b82f6", "#8b5cf6"],
                  },
                ]}
              />
            </div>
          </CardContent>
        </Card>

        {/* <div className="xl:col-span-4">
          <InsightsPeriodo
            totalAlertas={totalAlertas}
            periodo={periodo}
            variacaoPercentual={null}
            servidoresSemAlertas={null}
            totalServidores={null}
          />
        </div> */}
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="border border-border xl:col-span-8">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="font-medium">Chamados da Equipe</span>
            </div>
            <div className="mt-4 h-[180px] sm:h-[280px]">
              <GraficoBarrasHorizontaisJira
                labels={labelsJira}
                valores={valoresJira}
                nomeSerie="Chamados em aberto"
                limiteChamados={5}
              />
            </div>
          </CardContent>
        </Card>
        <div className="xl:col-span-4">
          <InsightsChamados labels={labelsJira} valores={valoresJira} />
        </div>
      </section>
    </div>
  );
}
