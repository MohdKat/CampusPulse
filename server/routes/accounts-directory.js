const express = require("express");
const authRouter = require("./auth");
const resourcesRouter = require("./resources");

const router = express.Router();
router.use("/auth", authRouter);
router.use("/resources", resourcesRouter);

module.exports = router;
