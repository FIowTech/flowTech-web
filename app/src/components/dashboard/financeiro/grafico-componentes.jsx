import { useMemo } from "react";
import { Doughnut } from "react-chartjs-2";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useTheme } from "@/components/theme-provider";

const formatarNumero = (valor) => valor.toLocaleString("pt-BR");

export function GraficoComponentesHardware({
  porticos,
  porticoSelecionado,
  onSelectPortico,
  dadosPortico,
}) {
  const { theme } = useTheme();
  const isLight = theme === "light";

  const coresTema = useMemo(() => {
    return isLight
      ? {
          gargalos: [
            "hsl(0 82.72% 68.24%)",     // --chart-3
            "hsl(42.07 86.32% 62.75%)", // --chart-2
            "hsl(145.89 57.48% 49.8%)", // --chart-1
            "hsl(136.36 6.36% 33.92%)", // --chart-4
            "hsl(130.91 4.89% 44.12%)", // --muted-foreground
          ],
          textoPrincipal: "hsl(135 15.38% 5.1%)",     // --foreground
          textoSecundario: "hsl(130.91 4.89% 44.12%)", // --muted-foreground
          bordaFatia: "hsl(140 13.04% 90.98%)",      // --background
          tooltipBg: "hsl(140 12% 95.1%)",           // --popover
          tooltipBorda: "hsl(141.43 13.73% 80%)",    // --border
          tooltipTexto: "hsl(135 15.38% 5.1%)",      // --popover-foreground
        }
      : {
          gargalos: [
            "hsl(0 82.72% 68.24%)",     // --chart-3
            "hsl(42.07 86.32% 62.75%)", // --chart-2
            "hsl(145.89 57.48% 49.8%)", // --chart-1
            "hsl(136.36 6.36% 66.08%)", // --chart-4
            "hsl(130.91 4.89% 55.88%)", // --muted-foreground
          ],
          textoPrincipal: "hsl(132 20% 95.1%)",       // --foreground
          textoSecundario: "hsl(130.91 4.89% 55.88%)", // --muted-foreground
          bordaFatia: "hsl(140 13.04% 9.02%)",       // --background
          tooltipBg: "hsl(135 10.53% 14.9%)",        // --popover
          tooltipBorda: "hsl(136.36 10.89% 19.8%)",  // --border
          tooltipTexto: "hsl(132 20% 95.1%)",        // --popover-foreground
        };
  }, [isLight]);

  const componentesOrdenados = useMemo(() => {
    return [...(dadosPortico?.componentes || [])].sort(
      (a, b) => b.veiculos - a.veiculos
    );
  }, [dadosPortico]);

  const totalExposto = useMemo(() => {
    return componentesOrdenados.reduce((acc, item) => acc + item.veiculos, 0);
  }, [componentesOrdenados]);

  // Plugin para desenhar o total no centro da rosca
  const textoCentralPlugin = useMemo(
    () => ({
      id: "textoCentralDonut",
      afterDraw(chart) {
        const { ctx, chartArea } = chart;
        if (!chartArea) return;

        const centerX = (chartArea.left + chartArea.right) / 2;
        const centerY = (chartArea.top + chartArea.bottom) / 2;

        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        ctx.font = "700 20px sans-serif";
        ctx.fillStyle = coresTema.textoPrincipal;
        ctx.fillText(formatarNumero(totalExposto), centerX, centerY - 8);

        ctx.font = "500 11px sans-serif";
        ctx.fillStyle = coresTema.textoSecundario;
        ctx.fillText("veículos", centerX, centerY + 12);
        ctx.restore();
      },
    }),
    [totalExposto, coresTema]
  );

  const chartData = {
    labels: componentesOrdenados.map((item) => item.componente),
    datasets: [
      {
        data: componentesOrdenados.map((item) => item.veiculos),
        backgroundColor: componentesOrdenados.map(
          (_, idx) => coresTema.gargalos[idx % coresTema.gargalos.length]
        ),
        borderColor: coresTema.bordaFatia,
        borderWidth: 2,
        hoverOffset: 6,
      },
    ],
  };

  const opcoes = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: "72%",
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: coresTema.tooltipBg,
        borderColor: coresTema.tooltipBorda,
        titleColor: coresTema.tooltipTexto,
        bodyColor: coresTema.tooltipTexto,
        borderWidth: 1,
        padding: 12,
        titleFont: { size: 13, weight: "bold" },
        bodyFont: { size: 12 },
        bodySpacing: 6,
        callbacks: {
          label: (context) => {
            const item = componentesOrdenados[context.dataIndex];
            if (!item) return "";

            return [
              `Expostos: ${formatarNumero(item.veiculos)} (${formatarNumero(
                item.detalhes.comerciais
              )} Comerciais, ${formatarNumero(
                item.detalhes.passeios
              )} Passeios, ${formatarNumero(item.detalhes.motos)} Motos)`,
              `Tempo em alerta: ${item.tempoAlerta}`,
              `Frequência: ${item.frequencia}`,
              `Severidade: ${item.severidade}`,
            ];
          },
        },
      },
    },
  };

  return (
    <Card className="bg-background flex flex-col h-full">
      <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
        <div>
          <CardTitle className="text-base font-medium">
            Gargalos de Hardware
          </CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            Impacto por componente no pórtico selecionado.
          </p>
        </div>

        <select
          value={porticoSelecionado}
          onChange={(e) => onSelectPortico(e.target.value)}
          className="border border-border rounded-md px-2.5 py-1 text-xs font-medium bg-background text-foreground focus:ring-2 focus:ring-ring"
        >
          {porticos.map((portico) => (
            <option key={portico} value={portico}>
              {portico}
            </option>
          ))}
        </select>
      </CardHeader>

      <CardContent className="flex-1 flex flex-col justify-center pt-1">
        {/* Rosca + Lista Ordenada */}
        <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-4">
          <div className="sm:col-span-5 h-44 relative">
            <Doughnut
              key={`${porticoSelecionado}-${theme}`}
              data={chartData}
              options={opcoes}
              plugins={[textoCentralPlugin]}
            />
          </div>

          <div className="sm:col-span-7 flex flex-col gap-2.5">
            {componentesOrdenados.map((item, idx) => {
              const percentual =
                totalExposto > 0
                  ? Math.round((item.veiculos / totalExposto) * 100)
                  : 0;
              const cor = coresTema.gargalos[idx % coresTema.gargalos.length];

              return (
                <div
                  key={item.componente}
                  title={`${item.tempoAlerta} | ${item.frequencia}`}
                  className="flex items-center justify-between text-xs border-b border-border/50 pb-1.5 last:border-none last:pb-0"
                >
                  <div className="flex items-center gap-2 truncate pr-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: cor }}
                    />
                    <span className="font-medium text-foreground truncate">
                      {item.componente}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    <span className="font-semibold text-foreground">
                      {formatarNumero(item.veiculos)}
                    </span>
                    <span className="text-muted-foreground w-9 text-right">
                      ({percentual}%)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}