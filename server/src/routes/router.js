const express = require("express");
const router = express.Router();
const authMiddleware = require("../middlewares/auth");

const usuariosRouter = require("./usuarios");
const empresasRouter = require("./empresas");
const embarcadosRouter = require("./embarcados");
const codigoDeAcessoRouter = require("./codigos-acesso");
const componentesRouter = require("./componentes");
const jiraRouter = require("./jira");
const dashboardRouter = require("./dashboard");

const goldRouter = require("./gold");

const metricasRouter = require("./metricas");
const tracesRouter = require("./traces");
const logsRouter = require("./logs");
const alertasRouter = require("./alertas");

router.use("/usuarios", usuariosRouter);
router.use("/empresas", authMiddleware, empresasRouter);
router.use("/embarcados", authMiddleware, embarcadosRouter);
router.use("/codigos", authMiddleware, codigoDeAcessoRouter);
router.use("/componentes", authMiddleware, componentesRouter);
router.use("/jira", authMiddleware, jiraRouter);
router.use("/dashboard", authMiddleware, dashboardRouter);

router.use("/gold", authMiddleware, goldRouter);

router.use("/metricas", authMiddleware, metricasRouter);
router.use("/traces", authMiddleware, tracesRouter);
router.use("/logs", authMiddleware, logsRouter);
router.use("/alertas", authMiddleware, alertasRouter);

module.exports = router;
