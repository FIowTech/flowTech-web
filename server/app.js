const ambiente_processo =
  process.env.NODE_ENV === "production" ? "producao" : "desenvolvimento";
const caminho_env = ambiente_processo === "producao" ? ".env" : ".env.dev";

require("dotenv").config({ path: caminho_env });

const PORTA_APP = process.env.APP_PORT;
const HOST_APP = process.env.APP_HOST;

const express = require("express");
const cors = require("cors");

const path = require("path");
const app = express();
const router = require("./src/routes/router");
const cookieParser = require("cookie-parser");

if (ambiente_processo !== "producao") {
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN || `http://${HOST_APP}:5173`,
      credentials: true,
    }),
  );
}
app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use("/api", router);

const pasta_public = path.join(__dirname, "public");
app.use(express.static(pasta_public));

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api")) return next();
  res.sendFile(path.join(pasta_public, "index.html"));
});

app.listen(PORTA_APP, () => {
  console.log(
    `[⚙️ ambiente = ${ambiente_processo}] Servidor Rodando em: http://${HOST_APP}:${PORTA_APP}`,
  );
});
