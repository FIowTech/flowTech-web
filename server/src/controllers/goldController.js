"use strict";

const gold = require("../service/goldService");
const embarcadoModel = require("../models/embarcadoModel");

function inteiroEntre(valor, padrao, min, max) {
  const n = Number.parseInt(valor, 10);
  return Number.isNaN(n) ? padrao : Math.min(max, Math.max(min, n));
}

function responderErro(res, error, contexto) {
  if (error instanceof gold.ErroValidacao) {
    return res.status(422).json({ message: error.message });
  }

  console.error(`[goldController] ${contexto}:`, error.message || error);
  return res
    .status(502)
    .json({ message: "Não foi possível obter os dados do S3 no momento." });
}

// só devolve o servidor se ele for da empresa do usuário logado.
async function carregarEmbarcado(req, res) {
  const { empresa_id } = req.usuario;
  const { embarcadoId } = req.params;

  const existe = await embarcadoModel.existePorId(empresa_id, embarcadoId);
  if (!existe) {
    res
      .status(404)
      .json({ message: "Nenhum Servidor encontrado para o ID informado." });
    return null;
  }

  const { data } = await embarcadoModel.buscarPorId(empresa_id, embarcadoId);
  return data;
}

// GET /api/gold/embarcados/:embarcadoId
async function snapshot(req, res) {
  try {
    const embarcado = await carregarEmbarcado(req, res);
    if (!embarcado) return;

    const result = await gold.ultimoSnapshot(embarcado.endereco_mac);

    res.status(200).json({
      message:
        result.nivel === "sem_dados"
          ? "Nenhum dado recente encontrado para este Servidor."
          : "Dados encontrados.",
      result,
    });
  } catch (error) {
    responderErro(res, error, "snapshot");
  }
}

// GET /api/gold/embarcados/:embarcadoId/serie?componente=cpu&horas=3&pontos=30
async function serie(req, res) {
  const { componente } = req.query;

  if (!gold.COMPONENTES.includes(componente)) {
    return res.status(400).json({
      message: `O parâmetro 'componente' é obrigatório. Use: ${gold.COMPONENTES.join(", ")}.`,
    });
  }

  try {
    const embarcado = await carregarEmbarcado(req, res);
    if (!embarcado) return;

    const result = await gold.serie(embarcado.endereco_mac, componente, {
      horas: inteiroEntre(req.query.horas, undefined, 1, 24),
      maxPontos: inteiroEntre(req.query.pontos, 30, 1, 200),
    });

    res.status(200).json({ message: "Série encontrada.", result });
  } catch (error) {
    responderErro(res, error, "serie");
  }
}

async function serie(req, res) {
  const { componente } = req.query;

  if (!gold.COMPONENTES.includes(componente)) {
    return res.status(400).json({
      message: `O parâmetro 'componente' é obrigatório. Use: ${gold.COMPONENTES.join(", ")}.`,
    });
  }

  try {
    const embarcado = await carregarEmbarcado(req, res);
    if (!embarcado) return;

    const result = await gold.serie(embarcado.endereco_mac, componente, {
      // antes era: undefined e 24
      horas: inteiroEntre(req.query.horas, 3, 1, 168),
      dias: inteiroEntre(req.query.dias, 1, 1, 30),
      maxPontos: inteiroEntre(req.query.pontos, 30, 1, 200),
    });

    return res.status(200).json({
      message: "Série encontrada.",
      result,
    });
  } catch (error) {
    responderErro(res, error, "serie");
  }
}

// GET /api/gold/embarcados/:embarcadoId/alertas
async function alertas(req, res) {
  try {
    const embarcado = await carregarEmbarcado(req, res);
    if (!embarcado) return;

    const result = await gold.alertas(embarcado.endereco_mac, {
      maxAlertas: 10,
    });
    res.status(200).json({ message: "Alertas encontrados.", result });
  } catch (error) {
    responderErro(res, error, "alertas");
  }
}

// GET /api/gold/resumo
// async function resumo0(req, res) {
//   const { empresa_id } = req.usuario;

//   try {
//     const { data: embarcados } = await embarcadoModel.buscar(empresa_id);

//     const servidores = await gold.mapaComLimite(
//       embarcados,
//       4,
//       async (embarcado) => {
//         try {
//           const s = await gold.ultimoSnapshot(embarcado.endereco_mac);
//           return {
//             id_embarcado: embarcado.id_embarcado,
//             status: s.status,
//             nivel: s.nivel,
//             ultima_leitura: s.ultima_leitura,
//             alertas: s.alertas,
//           };
//         } catch (error) {
//           console.error(
//             `[goldController] resumo falhou para embarcado ${embarcado.id_embarcado}:`,
//             error.message,
//           );
//           return {
//             id_embarcado: embarcado.id_embarcado,
//             status: null,
//             nivel: "sem_dados",
//             ultima_leitura: null,
//             alertas: [],
//           };
//         }
//       },
//     );

//     const contar = (nivel) =>
//       servidores.filter((s) => s.nivel === nivel).length;
//     const todosAlertas = servidores.flatMap((s) => s.alertas);

//     res.status(200).json({
//       message: "Resumo gerado com sucesso.",
//       result: {
//         servidores,
//         totais: {
//           controlado: contar("normal"),
//           alerta: contar("alerta"),
//           critico: contar("critico"),
//           sem_dados: contar("sem_dados"),
//           total: servidores.length,
//         },
//         alertas: {
//           amarelo: todosAlertas.filter((a) => a.nivel === "alerta").length,
//           vermelho: todosAlertas.filter((a) => a.nivel === "critico").length,
//           total: todosAlertas.length,
//         },
//         atualizado_em: new Date().toISOString(),
//       },
//     });
//   } catch (error) {
//     responderErro(res, error, "resumo");
//   }
// }

async function resumo(req, res) {
  const { empresa_id } = req.usuario;

  try {
    const { data: embarcados } = await embarcadoModel.buscar(empresa_id);
    const servidores = await gold.resumoEmpresa(empresa_id, embarcados);

    const contar = (nivel) =>
      servidores.filter((s) => s.nivel === nivel).length;
    const todosAlertas = servidores.flatMap((s) => s.alertas);

    res.status(200).json({
      message: "Resumo gerado com sucesso.",
      result: {
        servidores,
        totais: {
          controlado: contar("normal"),
          alerta: contar("alerta"),
          critico: contar("critico"),
          sem_dados: contar("sem_dados"),
          total: servidores.length,
        },
        capturas: {
          recebidas: servidores.filter((s) => s.recente).length,
          esperadas: servidores.length,
          porticos: servidores.length,
        },
        alertas: {
          amarelo: todosAlertas.filter((a) => a.nivel === "alerta").length,
          vermelho: todosAlertas.filter((a) => a.nivel === "critico").length,
          total: todosAlertas.length,
        },
        atualizado_em: new Date().toISOString(),
      },
    });
  } catch (error) {
    responderErro(res, error, "resumo");
  }
}
// GET /api/gold/alertas-componentes
async function alertasComponentes(req, res) {
  const { empresa_id } = req.usuario;

  const periodo = req.query.periodo ?? "atual";
  const embarcadoId = req.query.embarcadoId ?? "todos";

  try {
    let embarcados;

    if (embarcadoId === "todos") {
      const resultado = await embarcadoModel.buscar(empresa_id);

      embarcados = resultado.data;
    } else {
      const existe = await embarcadoModel.existePorId(empresa_id, embarcadoId);

      if (!existe) {
        return res.status(404).json({
          message: "Nenhum Servidor encontrado para o ID informado.",
        });
      }

      const resultado = await embarcadoModel.buscarPorId(
        empresa_id,
        embarcadoId,
      );

      embarcados = [resultado.data];
    }

    const result = await gold.alertasComponentes(embarcados, periodo);

    res.status(200).json({
      message: "Alertas por componente encontrados.",
      result,
    });
  } catch (error) {
    responderErro(res, error, "alertasComponentes");
  }
}

// GET /api/gold/exposicao?periodo=mes-atual
async function exposicao(req, res) {
  const { empresa_id } = req.usuario;
  const periodo = req.query.periodo ?? "mes-atual";

  try {
    const { data: embarcados } = await embarcadoModel.buscar(empresa_id);
    const result = await gold.exposicao(embarcados, periodo);

    res.status(200).json({
      message: "Exposição de veículos calculada com sucesso.",
      result,
    });
  } catch (error) {
    responderErro(res, error, "exposicao");
  }
}

module.exports = {
  snapshot,
  serie,
  // resumo0,
  resumo,
  alertas,
  alertasComponentes,
  exposicao,
};
