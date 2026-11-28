import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { GraficoLinha } from "@/components/dashboard/graficos";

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

  const linhas = [
    {
      nome: "Total de Veículos Expostos",
      valores: dadosCompletos.map((item) => item.total),
      cor: "hsl(0 82.72% 68.24%)",
    },
  ];

  return (
    <Card className="bg-background">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2">
        <div>
          <CardTitle className="text-base font-medium">
            Evolução da Exposição no Período{" "}
            {porticoSelecionado ? `— ${porticoSelecionado}` : ""}
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Tendência diária de tráfego afetado no pórtico selecionado para identificar degradação progressiva ou picos isolados
          </p>
        </div>
      </CardHeader>

      <CardContent>
        <div className="h-56 w-full pt-2">
          <GraficoLinha labels={labels} linhas={linhas} area={false} unidade="" />
        </div>
      </CardContent>
    </Card>
  );
}