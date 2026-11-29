"use strict";

const s3 = require("./s3Service");

const COMPONENTES = ["cpu", "ram", "disco", "rede"];

// ---------- Configuração ----------

const PASTA_GOLD = (process.env.GOLD_PREFIXO ?? "03-gold/metricas/").replace(/\/?$/, "/");
const PASTA_ALERTAS = (process.env.ALERTAS_PREFIXO ?? "03-gold/alertas/").replace(/\/?$/, "/");

const PASTA_FALHAS_TRAFEGO = (
  process.env.GOLD_FALHAS_TRAFEGO_PREFIXO ?? "03-gold/falhas_com_trafego/"
).replace(/\/?$/, "/");

const NOMES_COMPONENTES_EXIBICAO = {
  cpu: "CPU",
  ram: "Memória RAM",
  memoria: "Memória RAM",
  memoria_ram: "Memória RAM",
  swap: "Memória RAM",
  memoria_swap: "Memória RAM",
  disco: "Disco",
  rede: "Rede",
};

const HORAS_ATRAS = Number(process.env.GOLD_HORAS_ATRAS ?? 3);
const ALERTAS_HORAS_ATRAS = Number(process.env.ALERTAS_HORAS_ATRAS ?? 24);
const TTL_MS = Number(process.env.GOLD_CACHE_SEGUNDOS ?? 15) * 1000;
const DEFAULT_EXPECTED_PER_HOUR = Number(process.env.GOLD_EXPECTED_PER_HOUR ?? 12); // default: uma leitura a cada 5 minutos
const HORAS_DISP = Number(process.env.GOLD_DISP_HORAS ?? HORAS_ATRAS);

class ErroValidacao extends Error {}

// ---------- MAC & utilitários ----------

// O MAC no banco tem ":" ("5C:CD:5B:E5:3D:E1"); no S3 não ("5CCD5BE53DE1").
function normalizarMac(mac) {
  const limpo = String(mac ?? "")
    .replace(/[:-]/g, "")
    .toUpperCase();

  if (!/^[0-9A-F]{12}$/.test(limpo)) {
    throw new ErroValidacao("Endereço MAC inválido.");
  }

  return limpo;
}

const doisDigitos = (n) => String(n).padStart(2, "0");

function formatarDuracaoMinutos(totalMinutos) {
  const mins = Math.max(0, Math.round(totalMinutos));
  const horas = Math.floor(mins / 60);
  const resto = mins % 60;

  if (horas === 0) return `${resto}min acumulados no período`;
  if (resto === 0) return `${horas}h acumulados no período`;
  return `${horas}h ${doisDigitos(resto)}min acumulados no período`;
}

function formatarNumeroPtBr(valor) {
  return Math.round(valor || 0).toLocaleString("pt-BR");
}

// ---------- Fuso horário ----------

// Padrão: assume o mesmo fuso deste servidor. Se a ETL roda em outro fuso, defina GOLD_FUSO_ETL_HORAS (0 = UTC, -3 = Brasília).
function fusoEtlHoras() {
  const definido = process.env.GOLD_FUSO_ETL_HORAS;
  if (definido !== undefined && definido !== "") return Number(definido);
  return -new Date().getTimezoneOffset() / 60;
}

function converterTimestampETL(timestamp) {
  if (!timestamp) return null;

  // Se já possui timezone explícito, utiliza diretamente
  if (typeof timestamp === "string" && /Z$|[+-]\d{2}:\d{2}$/.test(timestamp)) {
    const data = new Date(timestamp);
    return Number.isNaN(data.getTime()) ? null : data;
  }

  const match = String(timestamp).match(
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/,
  );

  if (!match) return null;

  const [
    ,
    ano,
    mes,
    dia,
    hora,
    minuto,
    segundo,
    milissegundo = "0",
  ] = match;

  const fuso = fusoEtlHoras();

  return new Date(
    Date.UTC(
      Number(ano),
      Number(mes) - 1,
      Number(dia),
      Number(hora) - fuso,
      Number(minuto),
      Number(segundo),
      Number(milissegundo.padEnd(3, "0").slice(0, 3)),
    ),
  );
}

// ---------- Cache (evita 1 ida ao S3 a cada refresh/polling do front) ----------

const cache = new Map();
// Falhas já encerradas não mudam mais; ver lerArquivoFalha.
const cacheArquivosEncerrados = new Map();

function comCache(chave, fn) {
  const item = cache.get(chave);
  if (item && item.expira > Date.now()) return item.promessa;

  if (cache.size > 1000) {
    for (const [k, v] of cache) if (v.expira <= Date.now()) cache.delete(k);
  }

  const promessa = fn().catch((erro) => {
    cache.delete(chave); // não guarda falhas
    throw erro;
  });
  cache.set(chave, { promessa, expira: Date.now() + TTL_MS });

  return promessa;
}

function limparCache() {
  cache.clear();
}

// ---------- Concorrência ----------

// Executa fn nos itens, no máximo `limite` ao mesmo tempo.
async function mapaComLimite(lista, limite, fn) {
  const resultados = new Array(lista.length);
  let proximo = 0;

  const trabalhador = async () => {
    while (proximo < lista.length) {
      const i = proximo++;
      resultados[i] = await fn(lista[i], i);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(limite, lista.length) }, trabalhador),
  );

  return resultados;
}

// ---------- Prefixos & leitura S3 (métricas) ----------

// Um prefixo por hora, da hora atual para trás. Os JSONL agora guardam todos
// os componentes juntos, então basta filtrar pelo MAC no nome do arquivo.
function prefixosDasUltimasHoras(
  mac,
  { agora = new Date(), horas = HORAS_ATRAS } = {},
  pastaGold = PASTA_GOLD,
) {
  const fuso = fusoEtlHoras();
  const prefixos = [];

  for (let atras = 0; atras < horas; atras++) {
    // Converte a hora atual para o fuso da ETL e volta uma hora por iteração.
    const d = new Date(agora.getTime() + fuso * 3_600_000 - atras * 3_600_000);
    prefixos.push(
      `${pastaGold}ano=${d.getUTCFullYear()}/mes=${doisDigitos(d.getUTCMonth() + 1)}` +
        `/dia=${doisDigitos(d.getUTCDate())}/hora=${doisDigitos(d.getUTCHours())}` +
        `/${mac}_`,
    );
  }
  return prefixos;
}

function situacaoPorLimites(valor, metrica) {
  const limiteMin = Number(metrica.limite_min);
  const limiteMax = Number(metrica.limite_max);

  if (limiteMin > 0 && valor <= limiteMin) return "Crítico";
  if (limiteMax > 0) {
    if (valor >= limiteMax) return "Crítico";
    if (valor >= 0.7 * limiteMax) return "Alerta";
  }
  return "Normal";
}

function normalizarSnapshot(snapshot) {
  if (!snapshot?.componentes || typeof snapshot.componentes !== "object") {
    return snapshot;
  }

  const componentes = { ...snapshot.componentes };

  for (const grupo of ["ram", "swap", "disco"]) {
    const componente = componentes[grupo];
    const uso = componente?.metricas?.uso;
    if (
      !uso ||
      typeof uso.valor !== "number" ||
      typeof uso.total !== "number" ||
      uso.total <= 0
    ) {
      continue;
    }

    const percentualAusente =
      uso.valor_pct == null || (uso.valor_pct === 0 && uso.valor > 0);
    if (!percentualAusente) continue;

    const valorPct = (uso.valor / uso.total) * 100;
    if (!Number.isFinite(valorPct) || valorPct > 100) continue;

    const situacao = situacaoPorLimites(valorPct, uso);
    componentes[grupo] = {
      ...componente,
      situacao,
      metricas: {
        ...componente.metricas,
        uso: { ...uso, valor_pct: valorPct, situacao },
      },
    };
  }

  const rede = componentes.rede;
  if (rede?.metricas) {
    const metricas = { ...rede.metricas };
    for (const nome of ["download", "upload", "latencia"]) {
      if (metricas[nome]?.valor === 0) {
        metricas[nome] = {
          ...metricas[nome],
          valor: null,
          situacao: "Normal",
        };
      }
    }

    const pacotes = rede.pacotes
      ? Object.fromEntries(
          Object.entries(rede.pacotes).map(([nome, dados]) => [
            nome,
            dados && typeof dados === "object"
              ? Object.fromEntries(
                  Object.entries(dados).map(([campo, valor]) => [
                    campo,
                    valor === 0 ? null : valor,
                  ]),
                )
              : dados,
          ]),
        )
      : rede.pacotes;

    componentes.rede = { ...rede, metricas, pacotes };
  }

  return { ...snapshot, componentes };
}

// Aceita um registro ou uma lista, descarta o que não tem timestamp/componentes
// e corrige percentuais/zeros ausentes (normalizarSnapshot).
function normalizarRegistros(conteudo) {
  const lista = Array.isArray(conteudo)
    ? conteudo
    : conteudo && typeof conteudo === "object"
      ? [conteudo]
      : [];

  return lista
    .filter(
      (registro) =>
        registro &&
        typeof registro === "object" &&
        registro.timestamp &&
        registro.componentes,
    )
    .map(normalizarSnapshot);
}

function registroPertenceMac(registro, mac) {
  try {
    return normalizarMac(registro.endereco_mac) === mac;
  } catch {
    return false;
  }
}

// Remove duplicados (mesmo MAC + timestamp; o arquivo mais recente vence) e ordena por tempo.
function ordenarRegistros(registros) {
  const unicos = new Map();

  for (const registro of registros) {
    if (!registro.timestamp) continue;
    unicos.set(`${registro.endereco_mac ?? ""}|${registro.timestamp}`, registro);
  }

  return [...unicos.values()].sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp),
  );
}

// Lê os snapshots JSONL do MAC nas partições horárias solicitadas.
async function carregarSnapshots(mac, horas = HORAS_ATRAS) {
  return comCache(`leituras|${mac}|${horas}`, async () => {
    const listas = await Promise.all(
      prefixosDasUltimasHoras(mac, { horas }).map((prefixo) => s3.listObjects(prefixo)),
    );
    const objetos = listas
      .flat()
      .sort((a, b) => new Date(a.LastModified) - new Date(b.LastModified));

    const arquivos = await mapaComLimite(objetos, 8, (objeto) => s3.getObject(objeto.Key));

    const snapshots = ordenarRegistros(
      arquivos
        .flatMap((arquivo) => normalizarRegistros(arquivo))
        .filter((registro) => registroPertenceMac(registro, mac)),
    );

    const ultimoArquivoEm = objetos.length ? objetos.at(-1).LastModified : null;

    return { snapshots, ultimo_arquivo_em: ultimoArquivoEm };
  });
}

// ---------- Métricas & Situação ----------

function extrairMetricas(componente) {
  if (!componente?.metricas) return [];

  return Object.entries(componente.metricas)
    .filter(([, metrica]) => metrica && typeof metrica === "object")
    .map(([chave, metrica]) => {
      const valor =
        metrica.valor_pct !== null && metrica.valor_pct !== undefined
          ? metrica.valor_pct
          : metrica.valor;

      return {
        chave,
        nome: metrica.nome ?? chave,
        valor: valor ?? null,
        valor_bruto: metrica.valor ?? null,
        valor_pct: metrica.valor_pct ?? null,
        unidade_medida: metrica.unidade_medida ?? null,
        situacao: metrica.situacao ?? null,
        limite_min: metrica.limite_min ?? null,
        limite_max: metrica.limite_max ?? null,
      };
    });
}

// "Crítico" / "Alerta" / "Normal" (ou null, quando não há limite cadastrado) -> chave sem acento
function nivelDe(situacao) {
  if (!situacao) return null;

  const nivel = String(situacao)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  return ["critico", "alerta", "normal"].includes(nivel) ? nivel : null;
}

const PESO = { critico: 3, alerta: 2, normal: 1 };
// Mesma convenção que o front já usa em embarcados-page: 0 crítico | 1 ok | 2 atenção
const STATUS_NUMERICO = { critico: 0, normal: 1, alerta: 2 };

// Resume o snapshot JSONL no formato usado pelos endpoints atuais.
function montarSnapshot(snapshot) {
  if (!snapshot) {
    return {
      status: null,
      nivel: "sem_dados",
      ultima_leitura: null,
      componentes: {},
      alertas: [],
    };
  }

  const timestamp = snapshot.timestamp ?? null;
  const componentes = snapshot.componentes ?? {};
  const alertas = [];
  let pior = null;

  // Identificação do servidor, só quando o registro traz (não sobrescreve o que o chamador já tem).
  const identificacao = {};
  for (const campo of ["id_embarcado", "id_empresa", "endereco_mac"]) {
    if (snapshot[campo] !== undefined) identificacao[campo] = snapshot[campo];
  }

  for (const [nomeComponente, componente] of Object.entries(componentes)) {
    const nivelComponente = nivelDe(componente?.situacao);

    if (nivelComponente && (!pior || PESO[nivelComponente] > PESO[pior])) {
      pior = nivelComponente;
    }

    // Componente crítico no geral, mesmo sem nenhuma métrica crítica individual.
    if (nivelComponente === "critico") {
      alertas.push({
        componente: nomeComponente,
        parametro: "Componente",
        valor: null,
        unidade_medida: null,
        limite_min: null,
        limite_max: null,
        situacao: componente.situacao,
        nivel: "critico",
        momento: timestamp,
      });
    }

    for (const metrica of extrairMetricas(componente)) {
      const nivel = nivelDe(metrica.situacao);
      if (!nivel) continue;

      if (!pior || PESO[nivel] > PESO[pior]) pior = nivel;

      if (nivel !== "normal") {
        alertas.push({
          componente: nomeComponente,
          parametro: metrica.nome,
          valor: metrica.valor,
          unidade_medida: metrica.unidade_medida,
          limite_min: metrica.limite_min,
          limite_max: metrica.limite_max,
          situacao: metrica.situacao,
          nivel,
          momento: timestamp,
        });
      }
    }
  }

  alertas.sort((a, b) => PESO[b.nivel] - PESO[a.nivel]);

  return {
    ...identificacao,
    status: pior ? STATUS_NUMERICO[pior] : null, // null = sem dados
    nivel: pior ?? "sem_dados",
    ultima_leitura: timestamp,
    componentes,
    alertas,
    ip: snapshot.ip ?? null,
  };
}

// ---------- Disponibilidade ----------

// Calcula a porcentagem de horas com pelo menos uma leitura nas últimas `horas` horas.
function disponibilidadePorHoras(snapshots, horas = HORAS_ATRAS) {
  if (!Array.isArray(snapshots) || snapshots.length === 0) return 0;

  const horasSet = new Set();
  for (const s of snapshots) {
    if (!s?.timestamp) continue;
    const d = new Date(s.timestamp);
    const key = `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}-${d.getUTCHours()}`;
    horasSet.add(key);
  }

  const presentes = horasSet.size;
  const pct = Math.round((presentes / horas) * 100);
  return Math.max(0, Math.min(100, pct));
}

// Calcula disponibilidade baseada em leituras recebidas vs esperadas.
// expectedPerHour = leituras esperadas por hora (ex: 12 = 1 leitura a cada 5 minutos)
function disponibilidadePorEsperado(snapshots, horas = HORAS_DISP, expectedPerHour = DEFAULT_EXPECTED_PER_HOUR) {
  if (!Array.isArray(snapshots) || snapshots.length === 0) return 0.0;

  const now = Date.now();
  const cutoff = now - horas * 3_600_000;

  const eps = Number(expectedPerHour) || DEFAULT_EXPECTED_PER_HOUR;
  // janela em ms por slot esperado
  const windowMs = Math.max(1_000, Math.floor(3_600_000 / eps));

  const slots = new Set();
  for (const s of snapshots) {
    if (!s?.timestamp) continue;
    const t = new Date(s.timestamp).getTime();
    if (t < cutoff) continue;
    slots.add(Math.floor(t / windowMs));
  }

  const presentes = slots.size;
  const esperados = Math.max(1, Math.round(horas * eps));
  const raw = (presentes / esperados) * 100;
  const pct = Math.max(0, Math.min(100, raw));
  // uma casa decimal
  return Math.round(pct * 10) / 10;
}

// ---------- Snapshot ----------

// Último retrato do servidor: cpu, ram, disco e rede + situação geral + alertas.
async function ultimoSnapshot(macBruto) {
  const mac = normalizarMac(macBruto);

  return comCache(`snap|${mac}`, async () => {
    const { snapshots, ultimo_arquivo_em } = await carregarSnapshots(mac);
    const snapshot = snapshots.at(-1) ?? null;
    const resultado = montarSnapshot(snapshot);
    if (resultado) {
      resultado.ultimo_arquivo_em = ultimo_arquivo_em ? new Date(ultimo_arquivo_em).toISOString() : null;
      // Disponibilidade: porcentagem de horas com pelo menos uma leitura
      try {
        // calcular disponibilidade baseada em leituras recebidas vs esperadas
        resultado.disponibilidade_percent = disponibilidadePorEsperado(snapshots, HORAS_DISP, DEFAULT_EXPECTED_PER_HOUR);
        // meta para explicar: quantos slots recebidos / esperados
        // recalc slots/esperados for meta
        const windowMs = Math.max(1_000, Math.floor(3_600_000 / DEFAULT_EXPECTED_PER_HOUR));
        const cutoff = Date.now() - HORAS_DISP * 3_600_000;
        const slots = new Set();
        for (const s of snapshots) {
          if (!s?.timestamp) continue;
          const t = new Date(s.timestamp).getTime();
          if (t < cutoff) continue;
          slots.add(Math.floor(t / windowMs));
        }
        const presentes = slots.size;
        const esperados = Math.max(1, Math.round(HORAS_DISP * DEFAULT_EXPECTED_PER_HOUR));
        resultado.disponibilidade_meta = { recebidos: presentes, esperados, horas: HORAS_DISP };
      } catch (err) {
        resultado.disponibilidade_percent = 0;
        resultado.disponibilidade_meta = { recebidos: 0, esperados: HORAS_DISP * DEFAULT_EXPECTED_PER_HOUR, horas: HORAS_DISP };
      }
    }
    return resultado;
  });
}

// ---------- Série Histórica ----------

// Histórico de um componente, um ponto por snapshot, em ordem de tempo.
// Devolve `parametros` (uma série por métrica, alinhada por horário) e
// `leituras` (snapshots completos, formato anterior) para atender os dois consumidores.
async function serie(
  macBruto,
  componente,
  { horas = HORAS_ATRAS, maxPontos = 30 } = {},
) {
  if (!COMPONENTES.includes(componente)) {
    throw new ErroValidacao(
      `Componente inválido. Use: ${COMPONENTES.join(", ")}.`,
    );
  }

  const mac = normalizarMac(macBruto);

  return comCache(
    `serie|${mac}|${componente}|${horas}|${maxPontos}`,
    async () => {
      const { snapshots } = await carregarSnapshots(mac, horas);
      const selecionados = snapshots.slice(-maxPontos);

      const metricasPorRegistro = selecionados.map((registro) => {
        const grupo = registro.componentes?.[componente];
        return {
          timestamp: registro.timestamp,
          metricas: extrairMetricas(grupo),
        };
      });

      const nomes = [
        ...new Set(
          metricasPorRegistro.flatMap((registro) =>
            registro.metricas.map((metrica) => metrica.nome),
          ),
        ),
      ];

      const parametros = Object.fromEntries(
        nomes.map((nome) => [
          nome,
          {
            valores: [],
            valores_brutos: [],
            situacoes: [],
            unidades: [],
            limite_min: null,
            limite_max: null,
          },
        ]),
      );

      for (const registro of metricasPorRegistro) {
        const metricas = new Map(
          registro.metricas.map((metrica) => [metrica.nome, metrica]),
        );

        for (const nome of nomes) {
          const metrica = metricas.get(nome);
          const destino = parametros[nome];

          destino.valores.push(metrica?.valor ?? null);
          destino.valores_brutos.push(metrica?.valor_bruto ?? null);
          destino.situacoes.push(metrica?.situacao ?? null);
          destino.unidades.push(metrica?.unidade_medida ?? null);

          if (metrica) {
            destino.limite_min = metrica.limite_min;
            destino.limite_max = metrica.limite_max;
          }
        }
      }

      return {
        componente,
        horarios: selecionados.map((registro) => registro.timestamp),
        parametros,
        leituras: selecionados,
      };
    },
  );
}

// ---------- Alertas (gold/alertas) ----------

function alertas(macBruto, { horas = ALERTAS_HORAS_ATRAS, maxAlertas = 10 } = {}) {
  const mac = normalizarMac(macBruto);

  return comCache(`alertas|${mac}|${horas}|${maxAlertas}`, async () => {
    const listas = await Promise.all(
      prefixosDasUltimasHoras(mac, { horas }, PASTA_ALERTAS).map((prefixo) =>
        s3.listObjects(prefixo),
      ),
    );
    const objetos = listas
      .flat()
      .sort((a, b) => new Date(b.LastModified) - new Date(a.LastModified));
    const arquivos = await mapaComLimite(objetos, 8, (objeto) => s3.getObject(objeto.Key));
    const itens = arquivos.flatMap((arquivo) => arquivo?.alertas ?? []);

    return itens
      .sort((a, b) => String(b.momento ?? "").localeCompare(String(a.momento ?? "")))
      .slice(0, maxAlertas);
  });
}

// ---------- Alertas por Componente ----------

function obterPeriodo(periodo, agora = new Date()) {
  const dias = {
    atual: 1,
    "7d": 7,
    "15d": 15,
    "30d": 30,
  };

  if (!(periodo in dias)) {
    throw new ErroValidacao("Período inválido. Use atual, 7d, 15d ou 30d.");
  }

  const fuso = fusoEtlHoras();
  const diasPeriodo = dias[periodo];
  const dataLocalEtl = new Date(agora.getTime() + fuso * 3_600_000);

  const inicioLocal = new Date(
    Date.UTC(
      dataLocalEtl.getUTCFullYear(),
      dataLocalEtl.getUTCMonth(),
      dataLocalEtl.getUTCDate(),
    ),
  );

  inicioLocal.setUTCDate(inicioLocal.getUTCDate() - (diasPeriodo - 1));

  const inicio = new Date(inicioLocal.getTime() - fuso * 3_600_000);

  return {
    inicio,
    fim: agora,
    dias: diasPeriodo,
  };
}

function prefixosDoPeriodo(periodo) {
  const { inicio, fim } = obterPeriodo(periodo);
  const fuso = fusoEtlHoras();
  const prefixos = [];

  const cursor = new Date(inicio.getTime() + fuso * 3_600_000);
  const finalLocal = new Date(fim.getTime() + fuso * 3_600_000);

  cursor.setUTCMinutes(0, 0, 0);

  while (cursor.getTime() <= finalLocal.getTime()) {
    prefixos.push(
      `${PASTA_GOLD}` +
        `ano=${cursor.getUTCFullYear()}/` +
        `mes=${doisDigitos(cursor.getUTCMonth() + 1)}/` +
        `dia=${doisDigitos(cursor.getUTCDate())}/` +
        `hora=${doisDigitos(cursor.getUTCHours())}/`,
    );

    cursor.setUTCHours(cursor.getUTCHours() + 1);
  }

  return [...new Set(prefixos)];
}

function registroDentroDoPeriodo(registro, inicio, fim) {
  const timestamp = converterTimestampETL(registro.timestamp);
  if (!timestamp) return false;
  return timestamp >= inicio && timestamp <= fim;
}

function contarSituacoes(registros) {
  const resultado = Object.fromEntries(
    COMPONENTES.map((nome) => [
      nome,
      {
        alerta: 0,
        critico: 0,
        total: 0,
      },
    ]),
  );

  for (const registro of registros) {
    const componentes = registro.componentes ?? {};

    for (const nome of COMPONENTES) {
      const componente = componentes[nome];
      if (!componente) continue;

      const situacao = nivelDe(componente.situacao);
      if (situacao !== "alerta" && situacao !== "critico") continue;

      resultado[nome][situacao]++;
      resultado[nome].total++;
    }
  }

  return resultado;
}

async function alertasComponentes(embarcados, periodo = "atual") {
  if (!["atual", "7d", "15d", "30d"].includes(periodo)) {
    throw new ErroValidacao("Período inválido. Use atual, 7d, 15d ou 30d.");
  }

  const { inicio, fim } = obterPeriodo(periodo);
  const prefixos = prefixosDoPeriodo(periodo);

  const objetosPorPrefixo = await mapaComLimite(
    prefixos,
    5,
    async (prefixo) => s3.listObjects(prefixo),
  );

  const objetos = objetosPorPrefixo.flat();

  const embarcadosNormalizados = embarcados.map((embarcado) => ({
    ...embarcado,
    macNormalizado: normalizarMac(embarcado.endereco_mac),
  }));

  const macs = new Set(
    embarcadosNormalizados.map((embarcado) => embarcado.macNormalizado),
  );

  const objetosFiltrados = objetos.filter((objeto) => {
    const nomeArquivo = objeto.Key.split("/").pop();
    return [...macs].some((mac) => nomeArquivo.startsWith(`${mac}_`));
  });

  const registrosPorArquivo = await mapaComLimite(
    objetosFiltrados,
    8,
    async (objeto) => {
      const conteudo = await s3.getObject(objeto.Key);
      return normalizarRegistros(conteudo);
    },
  );

  const registros = ordenarRegistros(
    registrosPorArquivo
      .flat()
      .filter((registro) => registroDentroDoPeriodo(registro, inicio, fim)),
  );

  const registrosUnicos = new Map();
  for (const registro of registros) {
    const mac = normalizarMac(registro.endereco_mac);
    const chave = `${mac}|${registro.timestamp}`;
    registrosUnicos.set(chave, registro);
  }

  const registrosFinal = [...registrosUnicos.values()];
  const contagem = contarSituacoes(registrosFinal);

  const totalAlertas = COMPONENTES.reduce(
    (total, componente) => total + contagem[componente].total,
    0,
  );

  return {
    periodo,
    inicio: inicio.toISOString(),
    fim: fim.toISOString(),
    total_alertas: totalAlertas,
    componentes: COMPONENTES.map((nome) => ({
      nome,
      ...contagem[nome],
    })),
  };
}

// ---------- Exposição de Veículos nos Pórticos ----------

function obterPeriodoExposicao(periodo, agora = new Date()) {
  const fuso = fusoEtlHoras();
  const dataLocalEtl = new Date(agora.getTime() + fuso * 3_600_000);

  let inicioLocal;
  let fimLocal = dataLocalEtl;
  let inicioAnteriorLocal;
  let fimAnteriorLocal;
  let dias;

  if (periodo === "mes-atual") {
    const ano = dataLocalEtl.getUTCFullYear();
    const mes = dataLocalEtl.getUTCMonth();
    const diaAtual = dataLocalEtl.getUTCDate();

    inicioLocal = new Date(Date.UTC(ano, mes, 1));
    dias = diaAtual;

    const ultimoDiaMesAnterior = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    const diaEquivalente = Math.min(diaAtual, ultimoDiaMesAnterior);

    inicioAnteriorLocal = new Date(Date.UTC(ano, mes - 1, 1));
    fimAnteriorLocal = new Date(
      Date.UTC(
        ano,
        mes - 1,
        diaEquivalente,
        dataLocalEtl.getUTCHours(),
        dataLocalEtl.getUTCMinutes(),
        dataLocalEtl.getUTCSeconds(),
        dataLocalEtl.getUTCMilliseconds(),
      ),
    );
  } else if (periodo === "ultimo-mes") {
    const ano = dataLocalEtl.getUTCFullYear();
    const mes = dataLocalEtl.getUTCMonth();

    inicioLocal = new Date(Date.UTC(ano, mes - 1, 1));
    fimLocal = new Date(Date.UTC(ano, mes, 0, 23, 59, 59, 999));
    dias = fimLocal.getUTCDate();

    inicioAnteriorLocal = new Date(Date.UTC(ano, mes - 2, 1));
    fimAnteriorLocal = new Date(Date.UTC(ano, mes - 1, 0, 23, 59, 59, 999));
  } else {
    const mapaDias = {
      atual: 1,
      "7d": 7,
      "15d": 15,
      "30d": 30,
      "90d": 90,
    };

    if (!(periodo in mapaDias)) {
      throw new ErroValidacao(
        "Período inválido. Use mes-atual, ultimo-mes, atual, 7d, 15d, 30d ou 90d.",
      );
    }

    dias = mapaDias[periodo];
    inicioLocal = new Date(
      Date.UTC(
        dataLocalEtl.getUTCFullYear(),
        dataLocalEtl.getUTCMonth(),
        dataLocalEtl.getUTCDate(),
      ),
    );
    inicioLocal.setUTCDate(inicioLocal.getUTCDate() - (dias - 1));

    fimAnteriorLocal = new Date(inicioLocal.getTime() - 1);
    inicioAnteriorLocal = new Date(inicioLocal.getTime() - dias * 86_400_000);
  }

  const inicio = new Date(inicioLocal.getTime() - fuso * 3_600_000);
  const fim =
    periodo === "ultimo-mes"
      ? new Date(fimLocal.getTime() - fuso * 3_600_000)
      : agora;

  const inicioAnterior = new Date(
    inicioAnteriorLocal.getTime() - fuso * 3_600_000,
  );
  const fimAnterior = new Date(
    fimAnteriorLocal.getTime() - fuso * 3_600_000,
  );

  return { inicio, fim, inicioAnterior, fimAnterior, dias };
}

function prefixosAnuaisFalhas(prefixoBase, inicio, fim) {
  const fuso = fusoEtlHoras();
  const anoInicio = new Date(inicio.getTime() + fuso * 3_600_000).getUTCFullYear();
  const anoFim = new Date(fim.getTime() + fuso * 3_600_000).getUTCFullYear();

  const prefixos = [];
  for (let ano = anoInicio; ano <= anoFim; ano++) {
    prefixos.push(`${prefixoBase}ano=${ano}/`);
  }

  return prefixos;
}

function keyDentroDoIntervalo(key, inicio, fim) {
  const match = key.match(/ano=(\d{4})\/(?:mes=(\d{2})\/)?dia=(\d{1,3})\//);
  if (!match) return true;

  const [, ano, mes, dia] = match;
  const fuso = fusoEtlHoras();

  const dataArquivo = mes
    ? new Date(
        Date.UTC(Number(ano), Number(mes) - 1, Number(dia)) - fuso * 3_600_000,
      )
    : new Date(Date.UTC(Number(ano), 0, Number(dia)) - fuso * 3_600_000);

  const inicioComMargem = new Date(inicio.getTime() - 86_400_000);
  const fimComMargem = new Date(fim.getTime() + 86_400_000);
  return dataArquivo >= inicioComMargem && dataArquivo <= fimComMargem;
}

async function lerArquivoFalha(key) {
  const isEncerrada = key.includes("/encerradas/");

  if (isEncerrada && cacheArquivosEncerrados.has(key)) {
    return cacheArquivosEncerrados.get(key);
  }

  const conteudo = await s3.getObject(key);
  const lista = Array.isArray(conteudo) ? conteudo : conteudo ? [conteudo] : [];

  if (isEncerrada) {
    if (cacheArquivosEncerrados.size > 10_000) {
      const primeiraChave = cacheArquivosEncerrados.keys().next().value;
      cacheArquivosEncerrados.delete(primeiraChave);
    }
    cacheArquivosEncerrados.set(key, lista);
  }

  return lista;
}

function consolidarIntervalosPortico(eventos) {
  if (!eventos || eventos.length === 0) {
    return { total: 0, comerciais: 0, passeios: 0, motos: 0, minutos: 0 };
  }

  const ordenados = [...eventos].sort((a, b) => a.inicio - b.inicio);
  const fundidos = [{ ...ordenados[0] }];

  for (let i = 1; i < ordenados.length; i++) {
    const atual = ordenados[i];
    const ultimo = fundidos[fundidos.length - 1];

    if (atual.inicio <= ultimo.fim) {
      if (atual.fim <= ultimo.fim) {
        // Totalmente contida na falha anterior: mantém o maior volume registrado na janela
        ultimo.total = Math.max(ultimo.total, atual.total);
        ultimo.comerciais = Math.max(ultimo.comerciais, atual.comerciais);
        ultimo.passeios = Math.max(ultimo.passeios, atual.passeios);
        ultimo.motos = Math.max(ultimo.motos, atual.motos);
      } else {
        // Sobreposição parcial: soma apenas a fração de tempo que excede a falha anterior
        const duracaoAtual = Math.max(1, atual.fim - atual.inicio);
        const duracaoExcedente = atual.fim - ultimo.fim;
        const fator = duracaoExcedente / duracaoAtual;

        ultimo.fim = atual.fim;
        ultimo.total += Math.round(atual.total * fator);
        ultimo.comerciais += Math.round(atual.comerciais * fator);
        ultimo.passeios += Math.round(atual.passeios * fator);
        ultimo.motos += Math.round(atual.motos * fator);
      }
    } else {
      fundidos.push({ ...atual });
    }
  }

  return fundidos.reduce(
    (acc, item) => ({
      total: acc.total + item.total,
      comerciais: acc.comerciais + item.comerciais,
      passeios: acc.passeios + item.passeios,
      motos: acc.motos + item.motos,
      minutos: acc.minutos + Math.max(0, (item.fim - item.inicio) / 60_000),
    }),
    { total: 0, comerciais: 0, passeios: 0, motos: 0, minutos: 0 },
  );
}

async function exposicao(embarcados, periodo = "mes-atual") {
  const { inicio, fim, inicioAnterior, fimAnterior } =
    obterPeriodoExposicao(periodo);

  const macsEmpresa = new Map();
  for (const emb of embarcados) {
    try {
      const mac = normalizarMac(emb.endereco_mac);
      macsEmpresa.set(mac, {
        portico: emb.apelido || emb.nome || `EMB-${emb.id_embarcado}`,
        specs: {
          host: emb.hostname || emb.apelido || `SRV-${emb.id_embarcado}`,
          cpu: emb.cpu_info || emb.cpu || "-",
          ram: emb.ram_total_gb ? `${emb.ram_total_gb} GB` : emb.ram || "-",
          disco: emb.disco_total_gb
            ? `${emb.disco_total_gb} TB`
            : emb.disco || "-",
        },
      });
    } catch {
      // ignora embarcados sem MAC válido
    }
  }

  const chaveCache = `exposicao|${periodo}|${[...macsEmpresa.keys()].sort().join(",")}`;

  return comCache(chaveCache, async () => {
    const prefixoAtivas = `${PASTA_FALHAS_TRAFEGO}em_andamento/`;
    const prefixosEncerradas = prefixosAnuaisFalhas(
      `${PASTA_FALHAS_TRAFEGO}encerradas/`,
      inicioAnterior,
      fim,
    );

    // 1. Lista em_andamento + ano(s) cobrindo período anterior e atual
    const listasObjetos = await mapaComLimite(
      [prefixoAtivas, ...prefixosEncerradas],
      6,
      async (prefixo) => s3.listObjects(prefixo),
    );

    const macsSet = new Set(macsEmpresa.keys());

    // 2. Filtra por extensão, MAC e data da pasta ANTES de baixar qualquer JSON
    const objetosJson = listasObjetos.flat().filter((obj) => {
      const key = obj.Key;
      if (!key || !key.endsWith(".json")) return false;

      const nomeArquivo = key.split("/").pop();
      const macArquivo = nomeArquivo.split("_")[0];
      if (!macsSet.has(macArquivo)) return false;

      if (key.includes("/encerradas/")) {
        return keyDentroDoIntervalo(key, inicioAnterior, fim);
      }
      return true;
    });

    // 3. Baixa com concorrência maior e reaproveita o cache de encerradas
    const arquivosLidos = await mapaComLimite(
      objetosJson,
      25,
      async (obj) => lerArquivoFalha(obj.Key),
    );

    const falhas = arquivosLidos.flat().filter((f) => {
      if (!f || !f.endereco_mac || !f.data_inicio) return false;
      const dtInicio = converterTimestampETL(f.data_inicio);
      const dtFim = f.data_fim
        ? converterTimestampETL(f.data_fim)
        : f.em_andamento
          ? fim
          : dtInicio;
      if (!dtInicio || !dtFim) return false;

      return dtFim >= inicioAnterior && dtInicio <= fim;
    });

    // Estruturas de agregação
    let totalGeral = 0;
    let totalAnterior = 0;
    let totalComerciais = 0;
    let totalPasseios = 0;
    let totalMotos = 0;
    let totalMinutosIndisponiveis = 0;

    const porPortico = new Map();
    const porPorticoAnterior = new Map();
    const porPorticoComponente = new Map();
    const porPorticoDia = new Map();
    const intervalosAtualPorPortico = new Map();
    const intervalosAnteriorPorPortico = new Map();

    for (const falha of falhas) {
      let mac;
      try {
        mac = normalizarMac(falha.endereco_mac);
      } catch {
        continue;
      }

      const infoEmb = macsEmpresa.get(mac);
      if (!infoEmb) continue;

      const dtInicio = converterTimestampETL(falha.data_inicio);
      const dtFim = falha.data_fim
        ? converterTimestampETL(falha.data_fim)
        : falha.em_andamento
          ? fim
          : dtInicio;
      if (!dtInicio || !dtFim) continue;

      const portico = infoEmb.portico;
      const veiculos = Number(falha.trafego_total) || 0;
      const comerciais = Number(falha.trafego_comercial) || 0;
      const passeios = Number(falha.trafego_passeio) || 0;
      const motos = Number(falha.trafego_moto) || 0;
      const duracaoTotalMs = Math.max(1, dtFim.getTime() - dtInicio.getTime());

      // 1. Registra intervalo no período anterior equivalente
      if (dtFim >= inicioAnterior && dtInicio <= fimAnterior) {
        const iniAnt = Math.max(dtInicio.getTime(), inicioAnterior.getTime());
        const fimAnt = Math.min(dtFim.getTime(), fimAnterior.getTime());
        const fatorAnt = Math.min(
          1,
          Math.max(0, (fimAnt - iniAnt) / duracaoTotalMs),
        );

        const listaAnt = intervalosAnteriorPorPortico.get(portico) || [];
        listaAnt.push({
          inicio: iniAnt,
          fim: fimAnt,
          total: Math.round(veiculos * fatorAnt),
          comerciais: Math.round(comerciais * fatorAnt),
          passeios: Math.round(passeios * fatorAnt),
          motos: Math.round(motos * fatorAnt),
        });
        intervalosAnteriorPorPortico.set(portico, listaAnt);
      }

      // 2. Só segue para os detalhes se estiver dentro do período atual
      if (!(dtFim >= inicio && dtInicio <= fim)) continue;

      const iniAtual = Math.max(dtInicio.getTime(), inicio.getTime());
      const fimAtual = Math.min(dtFim.getTime(), fim.getTime());
      const fatorAtual = Math.min(
        1,
        Math.max(0, (fimAtual - iniAtual) / duracaoTotalMs),
      );

      const eventoAtual = {
        inicio: iniAtual,
        fim: fimAtual,
        total: Math.round(veiculos * fatorAtual),
        comerciais: Math.round(comerciais * fatorAtual),
        passeios: Math.round(passeios * fatorAtual),
        motos: Math.round(motos * fatorAtual),
      };

      const listaAtual = intervalosAtualPorPortico.get(portico) || [];
      listaAtual.push(eventoAtual);
      intervalosAtualPorPortico.set(portico, listaAtual);

      // Agregação por componente (unificando RAM e SWAP sem duplicidade)
      const compChave = String(falha.componente || "outros").toLowerCase();
      const compNome =
        NOMES_COMPONENTES_EXIBICAO[compChave] || compChave.toUpperCase();

      const compMap = porPorticoComponente.get(portico) || new Map();
      const atualComp = compMap.get(compNome) || {
        componente: compNome,
        eventos: [],
        ocorrencias: 0,
        ativas: 0,
        encerradas: 0,
      };

      atualComp.eventos.push(eventoAtual);
      atualComp.ocorrencias += 1;
      if (falha.em_andamento) {
        atualComp.ativas += 1;
      } else {
        atualComp.encerradas += 1;
      }

      compMap.set(compNome, atualComp);
      porPorticoComponente.set(portico, compMap);

      // Agrupa intervalos por dia para deduplicar o gráfico de evolução
      const fuso = fusoEtlHoras();
      const dtLocal = new Date(iniAtual + fuso * 3_600_000);
      const diaChave = `${doisDigitos(dtLocal.getUTCDate())}/${doisDigitos(
        dtLocal.getUTCMonth() + 1,
      )}`;
      const ordemDia = dtLocal.toISOString().slice(0, 10);

      const diaMap = porPorticoDia.get(portico) || new Map();
      const atualDia = diaMap.get(ordemDia) || {
        data: diaChave,
        eventos: [],
      };
      atualDia.eventos.push(eventoAtual);
      diaMap.set(ordemDia, atualDia);
      porPorticoDia.set(portico, diaMap);
    }

    // Consolida intervalos sem duplicar veículos/minutos em falhas simultâneas
    for (const [portico, lista] of intervalosAnteriorPorPortico.entries()) {
      const consolidadoAnt = consolidarIntervalosPortico(lista);
      totalAnterior += consolidadoAnt.total;
      porPorticoAnterior.set(portico, consolidadoAnt.total);
    }

    const consolidadoAtualPorPortico = new Map();
    for (const [portico, lista] of intervalosAtualPorPortico.entries()) {
      const consolidado = consolidarIntervalosPortico(lista);
      consolidadoAtualPorPortico.set(portico, consolidado);

      totalGeral += consolidado.total;
      totalComerciais += consolidado.comerciais;
      totalPasseios += consolidado.passeios;
      totalMotos += consolidado.motos;
      totalMinutosIndisponiveis += consolidado.minutos;
      porPortico.set(portico, consolidado.total);
    }

    let variacaoPct = null;
    if (totalAnterior > 0) {
      if (totalGeral === 0) {
        variacaoPct = -100;
      } else {
        const bruto = ((totalGeral - totalAnterior) / totalAnterior) * 100;
        variacaoPct = Number(bruto.toFixed(2));
      }
    }

    const ranking = [...porPortico.entries()]
      .map(([portico, veiculos]) => ({ portico, veiculos }))
      .sort((a, b) => b.veiculos - a.veiculos);

    const maiorPortico = ranking.length > 0 ? ranking[0].portico : "-";

    const minutosTotaisPeriodo =
      Math.max(1, macsEmpresa.size) *
      ((fim.getTime() - inicio.getTime()) / 60_000);
    const pctCobertura = Math.max(
      0,
      Math.min(
        100,
        Math.round(
          ((minutosTotaisPeriodo - totalMinutosIndisponiveis) /
            minutosTotaisPeriodo) *
            100,
        ),
      ),
    );

    const hardwarePorPortico = {};
    const evolucaoPorPortico = {};

    for (const infoEmb of macsEmpresa.values()) {
      const portico = infoEmb.portico;
      const compMap = porPorticoComponente.get(portico) || new Map();

      const componentes = [...compMap.values()]
        .map((c) => {
          const consolidadoComp = consolidarIntervalosPortico(c.eventos);
          const mediaMin =
            c.ocorrencias > 0
              ? Math.round(consolidadoComp.minutos / c.ocorrencias)
              : 0;

          return {
            componente: c.componente,
            veiculos: consolidadoComp.total,
            detalhes: {
              comerciais: consolidadoComp.comerciais,
              passeios: consolidadoComp.passeios,
              motos: consolidadoComp.motos,
            },
            tempoAlerta: formatarDuracaoMinutos(consolidadoComp.minutos),
            frequencia: `${c.ocorrencias} ocorrência(s) (média de ${mediaMin} min)`,
            severidade: `Encerradas (${c.encerradas}x) vs. Em andamento (${c.ativas}x)`,
          };
        })
        .sort((a, b) => b.veiculos - a.veiculos);

      const totaisPortico = consolidadoAtualPorPortico.get(portico) || {
        total: 0,
        comerciais: 0,
        passeios: 0,
        motos: 0,
      };
      const totalPorticoAnt = porPorticoAnterior.get(portico) || 0;

      let variacaoPortico = null;
      if (totalPorticoAnt > 0) {
        if (totaisPortico.total === 0) {
          variacaoPortico = -100;
        } else {
          const bruto =
            ((totaisPortico.total - totalPorticoAnt) / totalPorticoAnt) * 100;
          variacaoPortico = Number(bruto.toFixed(2));
        }
      }

      hardwarePorPortico[portico] = {
        specs: infoEmb.specs,
        variacaoPct: variacaoPortico,
        totais: {
          total: totaisPortico.total,
          comerciais: totaisPortico.comerciais,
          passeios: totaisPortico.passeios,
          motos: totaisPortico.motos,
        },
        componentes,
      };

      const diaMap = porPorticoDia.get(portico) || new Map();
      evolucaoPorPortico[portico] = [...diaMap.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, diaObj]) => {
          const consolidadoDia = consolidarIntervalosPortico(diaObj.eventos);
          return {
            data: diaObj.data,
            total: consolidadoDia.total,
            comerciais: consolidadoDia.comerciais,
          };
        });
    }

    return {
      resumo: {
        total: formatarNumeroPtBr(totalGeral),
        variacaoPct,
        comerciais: formatarNumeroPtBr(totalComerciais),
        passeios: formatarNumeroPtBr(totalPasseios),
        motos: formatarNumeroPtBr(totalMotos),
        maiorPortico,
        cobertura: `${pctCobertura}%`,
      },
      ranking,
      hardwarePorPortico,
      evolucaoPorPortico,
    };
  });
}

// ---------- Resumo da Empresa ----------

async function resumoEmpresa(empresaId, embarcados) {
  const servidores = await mapaComLimite(
    Array.isArray(embarcados) ? embarcados : [],
    8,
    async (embarcado) => {
      try {
        const resultado = await ultimoSnapshot(embarcado.endereco_mac);
        return {
          ...embarcado,
          ...resultado,
          recente: resultado.ultima_leitura !== null,
        };
      } catch (error) {
        if (error instanceof ErroValidacao) {
          return {
            ...embarcado,
            ...montarSnapshot(null),
            recente: false,
          };
        }
        throw error;
      }
    },
  );

  return servidores;
}

module.exports = {
  COMPONENTES,
  ErroValidacao,
  normalizarMac,
  prefixosDasUltimasHoras,
  extrairMetricas,
  montarSnapshot,
  mapaComLimite,
  ultimoSnapshot,
  serie,
  alertas,
  alertasComponentes,
  exposicao,
  resumoEmpresa,
  limparCache,
};
