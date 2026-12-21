import Elysia from "elysia";
import { loadConfig } from "../../libs";
import xTestHandlers from "./handlers";

const config = await loadConfig("test");

export default config.service.enabled ? new Elysia() : xTestHandlers;
