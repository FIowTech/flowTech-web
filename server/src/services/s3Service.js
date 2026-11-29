const {
  GetObjectCommand,
  NoSuchKey,
  S3ServiceException,
  paginateListObjectsV2,
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");

const { getS3Client } = require("../aws/s3-client");
const client = getS3Client();

// BUCKET_NAME_ETL é o nome atual; AWS_S3_BUCKET continua aceito como alternativa.
const BUCKET = process.env.BUCKET_NAME_ETL || process.env.AWS_S3_BUCKET;

if (!BUCKET) {
  throw new Error(
    "Nenhum bucket definido: configure BUCKET_NAME_ETL (ou AWS_S3_BUCKET).",
  );
}

// Logs de diagnóstico só com S3_DEBUG=true (listObjects roda a cada refresh do front).
const DEBUG = process.env.S3_DEBUG === "true";
const debug = (...args) => {
  if (DEBUG) console.log("[S3 DEBUG]", ...args);
};

debug("Bucket:", BUCKET, "| Região:", process.env.AWS_REGION);

// Converte JSONL (um objeto JSON por linha) em array, apontando a linha com problema.
function parseJsonl(conteudo, key) {
  return conteudo
    .split(/\r?\n/)
    .filter((linha) => linha.trim() !== "")
    .map((linha, index) => {
      try {
        return JSON.parse(linha);
      } catch (error) {
        throw new Error(
          `JSONL inválido no arquivo "${key}", linha ${index + 1}: ${error.message}`,
        );
      }
    });
}

async function getUrlS3(key) {
  // Criação de comando, pega um novo objeto do bucket s3
  // Na criação do objeto precisa passar o nome do bucket e a key que deseja consultar
  const command = new GetObjectCommand({
    Bucket: BUCKET,
    Key: key,
  });

  // Cria url pelo cliente s3 e o comando, essa url expira em 3600 segundos, 1 hora
  return getSignedUrl(client, command, { expiresIn: 3600 });
}

// Lê um objeto: JSON convencional (objeto ou array) ou JSONL.
// Os arquivos GOLD atuais são JSONL; tenta-se primeiro JSON convencional
// para manter compatibilidade com objetos antigos.
// Retorna null se a chave não existir, se o arquivo estiver vazio ou em erro do S3.
async function getObject(key) {
  try {
    const response = await client.send(
      new GetObjectCommand({
        Bucket: BUCKET,
        Key: key,
      }),
    );

    // O Body vem como stream
    const conteudo = await response.Body.transformToString();

    if (!conteudo.trim()) return null;

    try {
      return JSON.parse(conteudo);
    } catch {
      return parseJsonl(conteudo, key);
    }
  } catch (error) {
    // Validações da documentação da aws sdk
    if (error instanceof NoSuchKey) {
      console.error(`Objeto não encontrado no S3: ${key}`);
      return null;
    }

    if (error instanceof S3ServiceException) {
      console.error(`Erro S3 (${BUCKET}): ${error.name}: ${error.message}`);
      return null;
    }

    throw error;
  }
}

// Lê um arquivo sempre como JSONL. Diferente do getObject, propaga os erros do S3.
async function getJsonLines(key) {
  const response = await client.send(
    new GetObjectCommand({
      Bucket: BUCKET,
      Key: key,
    }),
  );

  const conteudo = await response.Body.transformToString();

  return parseJsonl(conteudo, key);
}

// Lista TODOS os objetos de um prefixo (o S3 devolve no máximo 1000 por chamada,
// o paginate cuida das páginas seguintes). Cada item tem Key, LastModified, Size...
async function listObjects(prefix) {
  const objetos = [];

  debug("Prefix:", prefix);

  for await (const page of paginateListObjectsV2(
    { client },
    { Bucket: BUCKET, Prefix: prefix },
  )) {
    debug("KeyCount:", page.KeyCount);

    for (const objeto of page.Contents ?? []) {
      if (objeto.Key && !objeto.Key.endsWith("/")) {
        objetos.push(objeto); // ignora "pastas" vazias
      }
    }
  }

  debug("Total de objetos:", objetos.length);

  return objetos;
}

// Pegar o objeto mais recente de um prefixo (null se não houver nenhum - tratar no controller)
async function getMostRecentObject(prefix) {
  const objetos = await listObjects(prefix);

  return objetos.reduce(
    (maisRecente, objeto) =>
      !maisRecente || objeto.LastModified > maisRecente.LastModified
        ? objeto
        : maisRecente,
    null,
  );
}

module.exports = {
  getUrlS3,
  getObject,
  getMostRecentObject,
  listObjects,
  getJsonLines,
};
