
import { Card, CardContent, CardHeader } from "@/components/ui/card";

const cards = [
  {
    id: "alerta",
    title: "Alerta",
    description: "Precisam de atenção",
    color: "text-yellow-600",
    border: "border-yellow-500",
    background: "bg-yellow-500",
  },
  {
    id: "critico",
    title: "Crítico",
    description: "Exigem atenção imediata",
    color: "text-red-600",
    border: "border-red-500",
    background: "bg-red-500",
  },
];

export default function SummaryCards({
  selectedFilter,
  onFilter,
  quantidadeAlerta,
  quantidadeCritico,
}) {
  const handleSelecionarFiltro = (id) => {
    onFilter(selectedFilter === id ? null : id);
  };

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {cards.map((card) => (
        <Card
          key={card.id}
          role="button"
          tabIndex={0}
          onClick={() => handleSelecionarFiltro(card.id)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              handleSelecionarFiltro(card.id);
            }
          }}
          className={`h-auto w-full cursor-pointer gap-3 rounded-xl border bg-card p-0 text-left whitespace-normal transition-all hover:-translate-y-1 hover:shadow-md ${
            selectedFilter === card.id
              ? `${card.border} ring-1 ring-current`
              : "border-border"
          }`}
        >
          <CardHeader className="flex flex-row items-center justify-between p-5 pb-0">
            <span className="text-sm font-medium text-muted-foreground">
              {card.title}
            </span>

            <span className={`size-2.5 rounded-full ${card.background}`} />
          </CardHeader>

          <CardContent className="p-5 pt-3">
            <span className={`block text-3xl font-bold ${card.color}`}>
              {card.id === "alerta" ? quantidadeAlerta : quantidadeCritico}
            </span>

            <span className="mt-2 block text-xs text-muted-foreground">
              {card.description}
            </span>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
