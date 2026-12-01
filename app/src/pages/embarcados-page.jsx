import { EmbarcadoCreateForm } from "@/components/embarcados/forms/embarcado-create-form";
import { EmbarcadoEditForm } from "@/components/embarcados/forms/embarcado-edit-form";
import MetricasEmbarcado from "@/components/embarcados/metricas-embarcado";
import { Relogio } from "@/components/relogio";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useFetchEmbarcados } from "@/hooks/useFetchEmbarcados";
import { useFetchEmpresa } from "@/hooks/useFetchEmpresa";
import { useAuth } from "@/store/auth-store";
import { pegarStatusServidor } from "@/utils/status-servidor";
import {
  ArrowsCounterClockwiseIcon,
  CaretDownIcon,
  CaretUpIcon,
  CheckIcon,
  MapPinIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";

const AUTO_REFRESH_MS = Number(
  import.meta.env.VITE_EMBARCADOS_REFRESH_MS ?? 300000,
);
const VIEW_MODE_STORAGE_KEY = "flowtech:view-mode";

function formatarNumero(valor) {
  if (valor === null || valor === undefined || valor === "") return "—";
  const numero = Number(valor);
  return Number.isFinite(numero)
    ? new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(
        numero,
      )
    : String(valor);
}

function obterLimites(servidor, componente, limiteMaxPadrao) {
  const parametro = servidor.parametros?.find(
    (item) =>
      item.status === 1 &&
      `${item.nome ?? ""} ${item.descricao ?? ""}`
        .toLowerCase()
        .includes(componente),
  );

  return {
    limiteMax:
      parametro?.limite_max ?? servidor[`limite_max_${componente}`] ?? null,
    limiteMin: parametro?.limite_min ?? null,
    limiteMaxPadrao,
  };
}

export default function EmbarcadosPage() {
  const navigate = useNavigate();
  const token = useAuth((state) => state.token);
  const [searchParams] = useSearchParams();
  const idUrl = searchParams.get("id");

  const { empresa } = useFetchEmpresa();
  const {
    embarcados,
    isLoading: isLoadingEmbarcados,
    refetch,
  } = useFetchEmbarcados();
  const [busca, setBusca] = useState("");
  const [expandidoId, setExpandidoId] = useState(idUrl);
  const [abaDetalhe, setAbaDetalhe] = useState("processos");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [alertas, setAlertas] = useState([]);
  const [alertasLoading, setAlertasLoading] = useState(false);
  const [alertasError, setAlertasError] = useState(null);
  const [alertasRefresh, setAlertasRefresh] = useState(0);

  useEffect(() => {
    if (abaDetalhe !== "alertas" || !expandidoId || !token) return undefined;

    const controller = new AbortController();

    async function carregarAlertas() {
      setAlertasLoading(true);
      setAlertasError(null);
      try {
        const response = await fetch(
          `${import.meta.env.VITE_BASE_API_URL}/gold/embarcados/${expandidoId}/alertas`,
          {
            headers: { Authorization: `Bearer ${token}` },
            signal: controller.signal,
          },
        );
        const data = await response.json();
        if (!response.ok) {
          throw new Error(
            data.message || "Não foi possível buscar os alertas.",
          );
        }
        if (!Array.isArray(data.result)) {
          throw new Error(
            "A resposta da API de alertas está em formato inválido.",
          );
        }
        setAlertas(data.result);
      } catch (error) {
        if (!controller.signal.aborted) {
          setAlertasError(
            error.message || "Não foi possível buscar os alertas.",
          );
        }
      } finally {
        if (!controller.signal.aborted) setAlertasLoading(false);
      }
    }

    carregarAlertas();
    return () => controller.abort();
  }, [abaDetalhe, expandidoId, token, alertasRefresh]);

  useEffect(() => {
    if (!token) return undefined;

    const timerId = setInterval(() => {
      refetch();
      setAlertasRefresh((atual) => atual + 1);
    }, AUTO_REFRESH_MS);

    return () => clearInterval(timerId);
  }, [token, refetch]);

  const handleVerNoMapa = (idEmbarcado) => {
    try {
      sessionStorage.setItem(VIEW_MODE_STORAGE_KEY, "tecnico");
    } catch (error) {
      void error;
    }
    navigate(`/?selecionado=${idEmbarcado}`);
  };

  const embarcadosFiltrados = useMemo(() => {
    if (!embarcados) return [];

    const termo = busca.trim().toLowerCase();

    const filtrados = embarcados.filter((servidor) => {
      const endereco = servidor.endereco ?? {};
      const texto = [
        servidor.apelido,
        servidor.modelo,
        endereco.localidade,
        servidor.endereco_mac,
      ].join(" ");

      return texto.toLowerCase().includes(termo);
    });

    return filtrados.sort((a, b) => {
      const obterPeso = (servidorItem) => {
        const st = pegarStatusServidor(servidorItem);
        if (st === "critico") return 1;
        if (st === "alerta") return 2;
        return 3;
      };

      return obterPeso(a) - obterPeso(b);
    });
  }, [busca, embarcados]);

  return (
    <div className="w-full flex flex-col gap-6">
      <Card className="w-full bg-background border border-border rounded-md">
        <CardContent className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs text-text-muted">Embarcados de</p>
            <h2 className="font-heading text-xl font-semibold">
              {empresa?.razao_social}
            </h2>
          </div>

          <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center">
            <div className="hidden sm:block">
              <Relogio />
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="bg-background p-4 flex flex-col gap-6 rounded-md border-2 border-border">
        <div className="w-full flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-xl font-semibold">
            Embarcados encontrados (
            <span className="text-primary-hover font-heading font-semibold">
              {embarcadosFiltrados.length}
            </span>
            )
          </h2>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <EmbarcadoCreateForm refetchHandler={refetch} />

            <Button
              variant="outline"
              className="flex items-center gap-2 cursor-pointer"
              disabled={isRefreshing}
              onClick={async () => {
                setIsRefreshing(true);
                setAlertasRefresh((atual) => atual + 1);
                refetch();
                setTimeout(() => setIsRefreshing(false), 500);
              }}
            >
              <ArrowsCounterClockwiseIcon className={isRefreshing} />
            </Button>
          </div>
        </div>

        <div className="w-full">
          <Input
            type="text"
            placeholder="Buscar por apelido, modelo ou localidade..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full"
          />
        </div>

        {isLoadingEmbarcados ? (
          <div className="flex justify-center p-8">
            <Spinner />
          </div>
        ) : (
          <div className="flex flex-col space-y-3">
            {embarcadosFiltrados.map((servidor) => {
              const isExpanded =
                String(expandidoId) === String(servidor.id_embarcado);
              const statusString = pegarStatusServidor(servidor);
              return (
                <div key={servidor.id_embarcado} className="flex flex-col">
                  <div className="flex flex-col gap-4 bg-background border border-border rounded-md p-4 shadow-sm hover:border-primary/50 transition-all sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-4">
                      <div
                        className={`p-2 rounded-md border flex items-center justify-center ${
                          statusString === "critico"
                            ? "border-red-500 text-red-500 bg-red-500/10"
                            : statusString === "alerta"
                              ? "border-yellow-500 text-yellow-500 bg-yellow-500/10"
                              : "border-green-500 text-green-500 bg-green-500/10"
                        }`}
                      >
                        {statusString === "critico" ||
                        statusString === "alerta" ? (
                          <WarningCircleIcon className="w-5 h-5" />
                        ) : (
                          <CheckIcon className="w-5 h-5" />
                        )}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-heading font-semibold text-base">
                            {servidor.apelido}
                          </h3>
                          <Badge
                            variant="outline"
                            className={`text-xs ${
                              statusString === "critico"
                                ? "border-red-500 text-red-500"
                                : statusString === "alerta"
                                  ? "border-yellow-500 text-yellow-500"
                                  : "border-green-500 text-green-500"
                            }`}
                          >
                            {statusString === "critico"
                              ? "Crítico"
                              : statusString === "alerta"
                                ? "Atenção"
                                : "Controlado"}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground break-all">
                          {servidor.endereco_mac ??
                            "Endereço MAC não informado"}{" "}
                          | {servidor.modelo ?? "Nome do servidor"}
                        </p>
                      </div>
                    </div>

                    <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                      <Button
                        variant="outline"
                        size="icon"
                        className="cursor-pointer"
                        title="Ver no Mapa / Localização"
                        onClick={() => handleVerNoMapa(servidor.id_embarcado)}
                      >
                        <MapPinIcon className="w-4 h-4" />
                      </Button>

                      <EmbarcadoEditForm
                        embarcado={servidor}
                        refetchHandler={refetch}
                      />

                      <Button
                        variant="outline"
                        className="flex items-center gap-2 cursor-pointer w-full sm:w-auto"
                        onClick={() =>
                          setExpandidoId(
                            isExpanded ? null : servidor.id_embarcado,
                          )
                        }
                      >
                        <span>Mais Detalhes</span>
                        {isExpanded ? <CaretUpIcon /> : <CaretDownIcon />}
                      </Button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-2 p-4 border border-border rounded-md bg-background/50 flex flex-col gap-4">
                      <div className="flex items-center justify-center gap-4 py-2 border-b border bg-background p-1 rounded-lg">
                        <div className="flex w-full flex-wrap items-center justify-center gap-2 py-2 border-b border-border">
                          <Button
                            type="button"
                            size="sm"
                            variant={
                              abaDetalhe === "processos" ? "outline" : "ghost"
                            }
                            onClick={() => setAbaDetalhe("processos")}
                            className={
                              abaDetalhe === "processos"
                                ? "border-primary text-primary"
                                : ""
                            }
                          >
                            Processos
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant={
                              abaDetalhe === "alertas" ? "outline" : "ghost"
                            }
                            onClick={() => setAbaDetalhe("alertas")}
                            className={
                              abaDetalhe === "alertas"
                                ? "border-primary text-primary"
                                : ""
                            }
                          >
                            Alertas
                          </Button>
                        </div>
                      </div>

                      {abaDetalhe === "processos" ? (
                        <MetricasEmbarcado
                          key={servidor.id_embarcado}
                          servidor={servidor}
                          obterLimites={obterLimites}
                        />
                      ) : (
                        <div className="flex flex-col space-y-3 py-2">
                          {alertasLoading ? (
                            <div className="flex justify-center p-4">
                              <Spinner />
                            </div>
                          ) : alertasError ? (
                            <p className="p-3 text-sm text-destructive">
                              {alertasError}
                            </p>
                          ) : alertas.length === 0 ? (
                            <p className="p-3 text-sm text-muted-foreground">
                              Nenhum alerta recente encontrado.
                            </p>
                          ) : (
                            alertas.slice(0, 10).map((alerta, index) => {
                              const nivel = String(
                                alerta.nivel ?? "",
                              ).toLowerCase();
                              const critico = nivel === "critico";
                              const unidade = alerta.unidade_medida
                                ? ` ${alerta.unidade_medida}`
                                : "";

                              return (
                                <div
                                  key={`${alerta.momento}-${alerta.componente}-${alerta.parametro}-${index}`}
                                  className="flex flex-col justify-between gap-2 rounded-md border border-border bg-background p-3 sm:flex-row sm:items-center"
                                >
                                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                                    {alerta.momento ?? "Horário não informado"}
                                  </span>
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                                    <span
                                      className={`rounded-full border px-2 py-0.5 text-xs ${
                                        critico
                                          ? "border-red-500 text-red-500"
                                          : "border-yellow-500 text-yellow-600"
                                      }`}
                                    >
                                      {critico ? "Crítico" : "Alerta"}
                                    </span>
                                    <span className="font-medium">
                                      {String(
                                        alerta.componente ?? "Componente",
                                      ).toUpperCase()}
                                      {alerta.parametro
                                        ? ` · ${alerta.parametro}`
                                        : ""}
                                    </span>
                                    <span className="text-muted-foreground">
                                      Atual: {formatarNumero(alerta.valor)}
                                      {unidade}
                                      {" · "}Limite máx.:{" "}
                                      {formatarNumero(alerta.limite_max)}
                                      {unidade}
                                      {" · "}Ocorrências:{" "}
                                      {formatarNumero(alerta.ocorrencias)}
                                    </span>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
