import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GraficoLinha0 } from "@/components/dashboard/graficos";

function obterIntervaloDatas(periodo) {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = agora.getMonth();
  const dia = agora.getDate();

  let inicio;
  let fim = new Date(Date.UTC(ano, mes, dia));

  if (periodo === "mes-atual") {
    inicio = new Date(Date.UTC(ano, mes, 1));
  } else if (periodo === "ultimo-mes") {
    inicio = new Date(Date.UTC(ano, mes - 1, 1));
    fim = new Date(Date.UTC(ano, mes, 0));
  } else {
    const mapaDias = {
      "7d": 7,
      "15d": 15,
      "30d": 30,
      "90d": 90,
    };
    const dias = mapaDias[periodo] ?? 30;
    inicio = new Date(Date.UTC(ano, mes, dia - dias));
  }

  return { inicio, fim };
}

function preencherDiasFaltantes(dados, periodo = "mes-atual") {
  const mapaPorData = new Map(
    (dados || []).map((item) => [item.data, item])
  );

  const { inicio, fim } = obterIntervaloDatas(periodo);
  const serieCompleta = [];
  const cursor = new Date(inicio.getTime());

  while (cursor.getTime() <= fim.getTime()) {
    const dia = String(cursor.getUTCDate()).padStart(2, "0");
    const mes = String(cursor.getUTCMonth() + 1).padStart(2, "0");
    const dataFormatada = `${dia}/${mes}`;

    const registroExistente = mapaPorData.get(dataFormatada);

    serieCompleta.push(
      registroExistente ?? {
        data: dataFormatada,
        total: 0,
      }
    );

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return serieCompleta;
}

export function GraficoEvolucaoExposicao({
  porticoSelecionado,
  dadosEvolucao,
  periodo = "mes-atual",
}) {
  const dadosCompletos = preencherDiasFaltantes(dadosEvolucao, periodo);

  const labels = dadosCompletos.map((item) => item.data);

  const totalPeriodo = dadosCompletos.reduce(
    (acc, item) => acc + (item.total || 0),
    0
  );

  const mediaDiaria =
    dadosCompletos.length > 0
      ? Number((totalPeriodo / dadosCompletos.length).toFixed(1))
      : 0;

const linhas = [
    {
      nome: "Total de Veículos Expostos",
      valores: dadosCompletos.map((item) => item.total),
      cor: "hsl(0 82.72% 68.24%)",
      corAcima: "hsl(0 82.72% 68.24%)",
      corAbaixo: "hsl(142 71% 45%)",
      limiar: mediaDiaria > 0 ? mediaDiaria : null,
      pointRadius: 3,
      tension: 0.3,
    },
    ...(mediaDiaria > 0
      ? [
          {
            nome: "Média Diária (Âncora)",
            valores: dadosCompletos.map(() => mediaDiaria),
            cor: "hsl(215 16% 57%)",
            borderDash: [6, 6],
            borderWidth: 1.5,
            pointRadius: 0,
            pointHoverRadius: 0,
            tension: 0,
          },
        ]
      : []),
  ];

  return (
    <Card className="bg-background">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2">
        <div>
          <CardTitle className="text-base font-medium">
            Evolução da Exposição no Período{" "}
            {porticoSelecionado ? `- ${porticoSelecionado}` : ""}
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Tendência diária de tráfego afetado no pórtico selecionado para identificar degradação progressiva ou picos isolados.
          </p>
        </div>

        {mediaDiaria > 0 && (
          <div className="text-xs text-muted-foreground bg-muted/50 border border-border/50 px-2.5 py-1 rounded-md shrink-0">
            Média diária:{" "}
            <span className="font-semibold text-foreground">
              {mediaDiaria.toLocaleString("pt-BR")} veíc./dia
            </span>
          </div>
        )}
      </CardHeader>

      <CardContent>
        <div className="h-56 w-full pt-2">
          <GraficoLinha0 labels={labels} linhas={linhas} area={false} unidade="" />
        </div>
      </CardContent>
    </Card>
  );
}