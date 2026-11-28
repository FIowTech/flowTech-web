import { ArrowDownIcon, ArrowUpIcon } from "@phosphor-icons/react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function ResumoCards({ resumo }) {
  const variacao = resumo.variacaoPct;
  const temVariacao =
    variacao !== null && variacao !== undefined && variacao !== 0;
  const melhorou = variacao < 0;

  return (
    <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {/* Card 1: Específico do pórtico selecionado */}
      <Card className="bg-background">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-medium">
              Veículos Expostos {resumo.portico ? `- ${resumo.portico}` : ""}
            </CardTitle>
            <span className="text-[11px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded shrink-0">
              Pórtico
            </span>
          </div>
        </CardHeader>

        <CardContent>
          <div className="flex items-baseline gap-2.5">
            <p className="text-2xl font-bold">{resumo.total}</p>

            {temVariacao && (
              <span
                title="Em relação ao período anterior equivalente neste pórtico"
                className={`inline-flex items-center gap-0.5 text-xs font-medium px-1.5 py-0.5 rounded-md ${
                  melhorou
                    ? "text-emerald-600 bg-emerald-500/10 dark:text-emerald-400"
                    : "text-red-600 bg-red-500/10 dark:text-red-400"
                }`}
              >
                {melhorou ? (
                  <ArrowDownIcon weight="bold" className="w-3 h-3" />
                ) : (
                  <ArrowUpIcon weight="bold" className="w-3 h-3" />
                )}
                {Math.abs(variacao).toLocaleString("pt-BR", {
                  maximumFractionDigits: 2,
                })}
                %
              </span>
            )}
          </div>

          <div className="mt-3 pt-2 border-t flex items-center justify-between text-xs text-muted-foreground">
            <p>
              <span className="font-semibold text-foreground">
                {resumo.comerciais}
              </span>{" "}
              Comerciais
            </p>
            <p>
              <span className="font-semibold text-foreground">
                {resumo.passeios}
              </span>{" "}
              Passeios
            </p>
            <p>
              <span className="font-semibold text-foreground">
                {resumo.motos}
              </span>{" "}
              Motos
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Card 2: Visão geral */}
      <Card className="bg-background flex flex-col">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-medium">
              Pórtico com Maior Tráfego Exposto
            </CardTitle>
            <span className="text-[11px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded shrink-0">
              Geral
            </span>
          </div>
        </CardHeader>
        <CardContent className="flex-1 flex items-center pb-8">
          <p className="text-2xl font-bold">{resumo.maiorPortico}</p>
        </CardContent>
      </Card>

      {/* Card 3: Visão geral */}
      <Card className="bg-background flex flex-col">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-medium">
              Índice de Cobertura Oficial
            </CardTitle>
            <span className="text-[11px] font-medium text-muted-foreground bg-muted px-2 py-0.5 rounded shrink-0">
              Geral
            </span>
          </div>
        </CardHeader>
        <CardContent className="flex-1 flex items-center pb-8">
          <p className="text-2xl font-bold">{resumo.cobertura}</p>
        </CardContent>
      </Card>
    </section>
  );
}