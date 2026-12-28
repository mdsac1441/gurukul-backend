import Elysia from "elysia";
import { loadConfig } from "../../libs";
import xLiveHandlers from "./handlers";

const config = await loadConfig("live");

export default config.service.enabled
  ? new Elysia()
  : xLiveHandlers;
