const {
  PERIODOS_VALIDOS,
  TIMEZONE,
  normalizarMac,
  parseTimestampSaoPaulo,
  listarObjetosPorPrefixo,
  lerObjetoTextoPorKey,
  parseJsonSeguro,
} = require("../utils/s3-utils");

const PREFIXO_FALHAS = (
  process.env.ALERTAS_FALHAS_PREFIXO ?? "03-gold/falhas"
).replace(/\/+$/, "");
const ALERTAS_S3_READ_CONCURRENCY = Number(
  process.env.ALERTAS_S3_READ_CONCURRENCY ?? 12,
);
const ALERTAS_LAST_MODIFIED_MARGEM_HORAS = Number(
  process.env.ALERTAS_LAST_MODIFIED_MARGEM_HORAS ?? 48,
);

// 7d é específico da fila de alertas; os demais serviços mantêm seus períodos.
const PERIODOS_FALHAS = { ...PERIODOS_VALIDOS, "7d": 7 * 24 };

// Aceita qualquer subpasta (ex.: em_andamento/, encerrado/) dentro de falhas/.
function isChaveValida(key) {
  return key.startsWith(`${PREFIXO_FALHAS}/`) && key.endsWith("_falha.json");
}

function validarConcorrencia(valor, fallback = 12) {
  if (!Number.isFinite(valor) || valor < 1) return fallback;
  return Math.floor(valor);
}

async function mapComLimite(itens, limite, mapper) {
  if (!Array.isArray(itens) || itens.length === 0) return [];

  const concorrencia = Math.min(
    validarConcorrencia(limite, 12),
    itens.length,
  );
  const resultados = new Array(itens.length);
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= itens.length) return;
      resultados[idx] = await mapper(itens[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: concorrencia }, () => worker()));
  return resultados;
}

function extrairDataDaChave(key) {
  if (!key) return null;

  // padrão mais comum: .../ano=YYYY/mes=MM/dia=DD/...
  const porMesDia = key.match(/ano=(\d{4})\/mes=(\d{2})\/dia=(\d{2})\//);
  if (porMesDia) {
    const [, ano, mes, dia] = porMesDia;
    return new Date(`${ano}-${mes}-${dia}T00:00:00-03:00`);
  }

  // fallback: .../ano=YYYY/dia=DDD/... (dia do ano)
  const porDiaAno = key.match(/ano=(\d{4})\/dia=(\d{1,3})\//);
  if (porDiaAno) {
    const [, ano, dia] = porDiaAno;
    const base = new Date(`${ano}-01-01T00:00:00-03:00`);
    base.setDate(base.getDate() + Number(dia) - 1);
    return base;
  }

  return null;
}

function objetoPodeConterDadosNoPeriodo(objeto, inicio, fim) {
  const key = objeto?.Key;
  if (!key) return false;

  const dataNaChave = extrairDataDaChave(key);
  if (dataNaChave) {
    const margemMs = 24 * 60 * 60 * 1000;
    return (
      dataNaChave.getTime() >= inicio.getTime() - margemMs &&
      dataNaChave.getTime() <= fim.getTime() + margemMs
    );
  }

  if (objeto?.LastModified) {
    const margemMs = Math.max(0, ALERTAS_LAST_MODIFIED_MARGEM_HORAS) * 3600000;
    const lastModifiedMs = new Date(objeto.LastModified).getTime();
    if (Number.isFinite(lastModifiedMs)) {
      return (
        lastModifiedMs >= inicio.getTime() - margemMs &&
        lastModifiedMs <= fim.getTime() + margemMs
      );
    }
  }

  return true;
}

// O exemplo do contrato (13:25:20 -> 13:25:58 = "00:38") usa MINUTOS:SEGUNDOS.
function formatarDuracao(inicio, fim) {
  if (!inicio || !fim) return "00:00";

  const inicioMs = inicio.getTime();
  const fimMs = fim.getTime();
  if (Number.isNaN(inicioMs) || Number.isNaN(fimMs)) return "00:00";

  const totalSegundos = Math.max(0, Math.floor((fimMs - inicioMs) / 1000));
  const minutos = Math.floor(totalSegundos / 60);
  const segundos = totalSegundos % 60;

  return `${String(minutos).padStart(2, "0")}:${String(segundos).padStart(2, "0")}`;
}

// A chave não inclui a situação: um evento "normal" precisa encontrar o
// episódio aberto para encerrá-lo mantendo o último estado alerta/crítico.
function chaveEpisodio(evento) {
  return [
    evento.id_embarcado,
    normalizarMac(evento.endereco_mac),
    evento.componente,
  ].join("|");
}

function normalizarSituacao(situacao) {
  return String(situacao ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function criarEpisodio(evento) {
  const emAndamento = evento.em_andamento === true;

  return {
    id: `${normalizarMac(evento.endereco_mac)}_${evento.componente}_${evento.data_inicio}`,
    id_empresa: evento.id_empresa,
    id_embarcado: evento.id_embarcado,
    endereco_mac: evento.endereco_mac,
    componente: evento.componente,
    situacao: normalizarSituacao(evento.situacao),
    em_andamento: emAndamento,
    data_inicio: evento.data_inicio,
    // data_fim vem do próprio JSON; só muda quando um novo evento chega.
    data_fim: evento.data_fim ?? null,
  };
}

function converterEpisodio(episodio) {
  const inicio = parseTimestampSaoPaulo(episodio.data_inicio);

  if (!episodio.data_fim) {
    return { ...episodio, duracao: "—" };
  }

  const fim = parseTimestampSaoPaulo(episodio.data_fim);
  return {
    ...episodio,
    duracao: formatarDuracao(inicio, fim),
  };
}

async function getAlertas({
  empresa_id,
  periodo = "7d",
  situacao,
  limit = 50,
  offset = 0,
  fim = new Date(),
}) {
  if (!process.env.AWS_S3_BUCKET) {
    throw new Error(
      "[alertasService] A variável AWS_S3_BUCKET não foi definida.",
    );
  }

  const horasPeriodo = PERIODOS_FALHAS[periodo];
  if (!horasPeriodo) {
    throw new Error(
      "[alertasService] Período inválido. Use: 1h, 24h, 7d, 15d ou 30d.",
    );
  }

  const inicio = new Date(fim.getTime() - horasPeriodo * 60 * 60 * 1000);

  // Listagem genérica: o prefixo pode conter subpastas como em_andamento/.
  const objetos = await listarObjetosPorPrefixo({
    bucket: process.env.AWS_S3_BUCKET,
    prefixo: `${PREFIXO_FALHAS}/`,
    keyFilter: isChaveValida,
  });

  const objetosCandidatos = objetos.filter((objeto) =>
    objetoPodeConterDadosNoPeriodo(objeto, inicio, fim),
  );

  const eventos = (
    await mapComLimite(
      objetosCandidatos,
      ALERTAS_S3_READ_CONCURRENCY,
      async (objeto) => {
        if (!objeto?.Key) return null;

        const evento = await lerObjetoTextoPorKey({
          bucket: process.env.AWS_S3_BUCKET,
          key: objeto.Key,
        }).then(parseJsonSeguro);

        if (!evento) return null;
        if (String(evento.id_empresa) !== String(empresa_id)) return null;

        // Não filtrar "normal" aqui: ele encerra o episódio aberto.
        // O filtro por situação é aplicado depois do agrupamento.
        const dataInicio = parseTimestampSaoPaulo(evento.data_inicio);
        if (!dataInicio || dataInicio < inicio || dataInicio > fim) return null;

        return { evento, dataInicio };
      },
    )
  ).filter(Boolean);

  eventos.sort((a, b) => a.dataInicio.getTime() - b.dataInicio.getTime());

  const episodios = [];
  const abertos = new Map();
  const situacaoFiltroNormalizada = isMissingSituacao(situacao)
    ? null
    : normalizarSituacao(situacao);

  for (const { evento } of eventos) {
    const chave = chaveEpisodio(evento);
    const aberto = abertos.get(chave);
    const situacaoEvento = normalizarSituacao(evento.situacao);

    // "normal" encerra o episódio, mas não vira item e não apaga o último
    // estado alerta/crítico.
    if (situacaoEvento === "normal") {
      if (aberto) {
        aberto.em_andamento = false;
        aberto.data_fim =
          evento.data_fim ?? aberto.data_fim ?? evento.data_inicio;
        abertos.delete(chave);
      }
      continue;
    }

    if (evento.em_andamento === true) {
      if (aberto) {
        // Continuação: mantém o início original, congela o fim no último JSON
        // e reflete o último estado não-normal (ex.: Alerta -> Crítico).
        aberto.situacao = situacaoEvento;
        aberto.data_fim = evento.data_fim ?? aberto.data_fim;
        continue;
      }

      const episodio = criarEpisodio(evento);
      episodios.push(episodio);
      abertos.set(chave, episodio);
      continue;
    }

    // em_andamento !== true encerra o episódio aberto; não cria um novo.
    if (aberto) {
      aberto.situacao = situacaoEvento;
      aberto.em_andamento = false;
      aberto.data_fim =
        evento.data_fim ?? aberto.data_fim ?? evento.data_inicio;
      abertos.delete(chave);
      continue;
    }

    // Episódio curto que já nasce encerrado.
    episodios.push(criarEpisodio(evento));
  }

  const episodiosFiltrados = !situacaoFiltroNormalizada
    ? episodios
    : episodios.filter(
        (episodio) => episodio.situacao === situacaoFiltroNormalizada,
      );

  episodiosFiltrados.sort((a, b) => {
    const dataA = parseTimestampSaoPaulo(a.data_inicio);
    const dataB = parseTimestampSaoPaulo(b.data_inicio);
    return (dataB?.getTime() ?? 0) - (dataA?.getTime() ?? 0);
  });

  const total = episodiosFiltrados.length;
  const result = episodiosFiltrados
    .slice(offset, offset + limit)
    .map((episodio) => converterEpisodio(episodio));

  return {
    timezone: TIMEZONE,
    periodo,
    inicio: inicio.toISOString(),
    fim: fim.toISOString(),
    total,
    limit,
    offset,
    count: result.length,
    has_next: offset + result.length < total,
    result,
  };
}

function isMissingSituacao(valor) {
  return valor === undefined || valor === null || String(valor).trim() === "";
}

module.exports = {
  getAlertas,
  PERIODOS_VALIDOS: Object.keys(PERIODOS_FALHAS),
};
